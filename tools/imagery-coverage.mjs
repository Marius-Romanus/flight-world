// Cobertura de las ortofotos nacionales (src/core/world/imagery/coverage.ts): el contorno
// simplificado de cada país o región que tiene un servicio de ortofoto abierto.
//
// Sale de Natural Earth 1:10m (dominio público), que no va en el repositorio por su tamaño:
//   https://raw.githubusercontent.com/nvkelso/natural-earth-vector/master/geojson/ne_10m_admin_0_countries.geojson
//   https://raw.githubusercontent.com/nvkelso/natural-earth-vector/master/geojson/ne_10m_admin_1_states_provinces.geojson
//
//   node tools/imagery-coverage.mjs <carpeta con los dos .geojson>
//
// Para añadir un país: una línea en REGIONS (id = el del proveedor en imagery/providers.ts) y
// volver a lanzarlo. El contorno solo tiene que ser aproximado (≈ 500 m): el juego trata una franja
// de unos 3 km a cada lado de la raya como «quizá» y allí mira los píxeles sin imagen de la tesela.

import { readFileSync, writeFileSync } from 'node:fs'
import { dirname, join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'

const dir = process.argv[2]
if (!dir) {
  console.error('uso: node tools/imagery-coverage.mjs <carpeta con los .geojson de Natural Earth>')
  process.exit(1)
}
const root = resolve(dirname(fileURLToPath(import.meta.url)), '..')
const countries = JSON.parse(readFileSync(join(dir, 'ne_10m_admin_0_countries.geojson'), 'utf8')).features
const states = JSON.parse(readFileSync(join(dir, 'ne_10m_admin_1_states_provinces.geojson'), 'utf8')).features

/** caja [oeste, sur, este, norte] para quedarse solo con una parte de un país (p. ej. sin islas lejanas) */
const REGIONS = [
  { id: 'es-pnoa', countries: ['Spain'] },
  { id: 'fr-ign', countries: ['France'] },
  { id: 'ch-swisstopo', countries: ['Switzerland'] },
  { id: 'nl-pdok', countries: ['Netherlands'], box: [2, 50, 8, 54] },
  { id: 'at-basemap', countries: ['Austria'] },
  { id: 'lu-act', countries: ['Luxembourg'] },
  // las Ortos 2025 son del continente (Azores y Madeira van aparte)
  { id: 'pt-dgt', countries: ['Portugal'], box: [-10, 36.8, -6, 42.3] },
  { id: 'be-vl', states: ['BE-VWV', 'BE-VOV', 'BE-VAN', 'BE-VLI', 'BE-VBR', 'BE-BRU'] },
  { id: 'be-wal', states: ['BE-WHT', 'BE-WNA', 'BE-WLX', 'BE-WLG', 'BE-WBR'] },
  { id: 'de-nw', states: ['DE-NW'] },
  { id: 'de-by', states: ['DE-BY'] },
  { id: 'de-bb', states: ['DE-BB', 'DE-BE'] },
  { id: 'de-he', states: ['DE-HE'] },
  { id: 'de-ni', states: ['DE-NI'] },
  { id: 'de-sn', states: ['DE-SN'] },
  { id: 'de-th', states: ['DE-TH'] },
  { id: 'de-rp', states: ['DE-RP'] },
  { id: 'de-hb', states: ['DE-HB'] },
  { id: 'pl-gugik', countries: ['Poland'] },
  { id: 'cz-cuzk', countries: ['Czechia'] },
  { id: 'us-usgs', countries: ['United States of America', 'Puerto Rico'] },
  { id: 'jp-gsi', countries: ['Japan'] },
]

/** tolerancia de la simplificación (grados) y área mínima de una isla (grados²) */
const TOL = 0.005
const MIN_AREA = 0.001

function polygonsOf(geom) {
  if (geom.type === 'Polygon') return [geom.coordinates]
  if (geom.type === 'MultiPolygon') return geom.coordinates
  return []
}

function simplify(pts, tol) {
  if (pts.length <= 3) return pts
  const keep = new Uint8Array(pts.length)
  keep[0] = keep[pts.length - 1] = 1
  const stack = [[0, pts.length - 1]]
  while (stack.length) {
    const [a, b] = stack.pop()
    const [ax, ay] = pts[a]
    const [bx, by] = pts[b]
    const dx = bx - ax
    const dy = by - ay
    const len = Math.hypot(dx, dy) || 1e-12
    let best = -1
    let bi = -1
    for (let i = a + 1; i < b; i++) {
      const d = Math.abs((pts[i][0] - ax) * dy - (pts[i][1] - ay) * dx) / len
      if (d > best) {
        best = d
        bi = i
      }
    }
    if (best > tol) {
      keep[bi] = 1
      stack.push([a, bi], [bi, b])
    }
  }
  return pts.filter((_, i) => keep[i])
}

const area = (ring) => {
  let s = 0
  for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) s += (ring[j][0] - ring[i][0]) * (ring[j][1] + ring[i][1])
  return Math.abs(s / 2)
}

const out = {}
let total = 0
for (const r of REGIONS) {
  const feats = [
    ...(r.countries ? countries.filter((f) => r.countries.includes(f.properties.ADMIN)) : []),
    ...(r.states ? states.filter((f) => r.states.includes(f.properties.iso_3166_2)) : []),
  ]
  const want = (r.countries?.length ?? 0) + (r.states?.length ?? 0)
  if (feats.length !== want) throw new Error(`${r.id}: ${feats.length} de ${want} contornos`)
  const polys = []
  for (const f of feats) {
    for (const poly of polygonsOf(f.geometry)) {
      if (area(poly[0]) < MIN_AREA) continue
      if (r.box) {
        const [w, s, e, n] = r.box
        const [x, y] = poly[0][0]
        if (x < w || x > e || y < s || y > n) continue
      }
      const rings = []
      for (const ring of poly) {
        if (area(ring) < MIN_AREA) continue
        // (anillo cerrado: se parte en dos mitades, que el primer y el último punto son el mismo)
        const mid = ring.length >> 1
        const sim = [...simplify(ring.slice(0, mid + 1), TOL).slice(0, -1), ...simplify(ring.slice(mid), TOL)]
        if (sim.length < 4) continue
        // anillo cerrado → sin repetir el primer punto; enteros en milésimas de grado, en diferencias
        const pts = sim.slice(0, -1).map(([x, y]) => [Math.round(x * 1000), Math.round(y * 1000)])
        const flat = [pts[0][0], pts[0][1]]
        for (let i = 1; i < pts.length; i++) flat.push(pts[i][0] - pts[i - 1][0], pts[i][1] - pts[i - 1][1])
        rings.push(flat.join(','))
        total += pts.length
      }
      if (rings.length) polys.push(rings.join(';'))
    }
  }
  out[r.id] = polys.join('|')
}

const lines = [
  '// Generado por tools/imagery-coverage.mjs a partir de Natural Earth 1:10m (dominio público).',
  '// No se edita a mano. Por región: polígonos separados por «|», anillos por «;» (el primero es el',
  '// exterior, los demás huecos), y en cada anillo enteros en milésimas de grado: lon,lat del primer',
  '// punto y luego diferencias.',
  '',
  'export const COVERAGE: Record<string, string> = {',
  ...Object.entries(out).map(([k, v]) => `  '${k}': '${v}',`),
  '}',
  '',
]
const file = join(root, 'src/core/world/imagery/coverage.ts')
writeFileSync(file, lines.join('\n'))
console.log(`${Object.keys(out).length} regiones, ${total} puntos, ${(lines.join('\n').length / 1024).toFixed(0)} KB → ${file}`)
