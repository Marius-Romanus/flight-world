// Nomenclátor del buscador del mapa (src/core/menu/places.ts): pueblos y ciudades del mundo de
// GeoNames (https://www.geonames.org, licencia CC BY 4.0, citando la fuente), con sus nombres en los
// seis idiomas del juego: con él el buscador funciona sin conexión y sin pedir nada a nadie.
//
// Volcados (unos 220 MB comprimidos; mejor en una carpeta temporal, no en el repositorio):
//   curl -O https://download.geonames.org/export/dump/cities500.zip          (y descomprimirlo)
//   curl -O https://download.geonames.org/export/dump/alternateNamesV2.zip   (ídem; ~790 MB)
//   curl -O https://download.geonames.org/export/dump/admin1CodesASCII.txt
//   node --experimental-strip-types tools/places.ts <carpeta con los tres .txt> [--force]
//
// Escribe public/places.bin (sin --force no pisa uno que ya exista): un TSV en UTF-8 comprimido con
// gzip (se descomprime en la página con fflate; .bin para que ningún servidor lo sirva con
// Content-Encoding). Primero una línea «#places 1» y las regiones (admin1), luego los lugares de más a
// menos importantes:
//   R \t nombre \t es \t en \t pt \t it \t fr \t de                      (región n.º 0, 1, 2…)
//   nombre \t lat·1e4 \t lon·1e4 \t población \t país \t región \t tipo \t es \t en \t pt \t it \t fr \t de
// Un nombre por idioma vacío = el mismo que el principal. Región: número de línea R, o vacío.
// Tipo: C capital, A capital de región o comarca, P pueblo, X barrio (no da nombre a un punto).

import { createReadStream, existsSync, readFileSync, writeFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { createInterface } from 'node:readline'
import { fileURLToPath } from 'node:url'
import { gzipSync } from 'node:zlib'

const LANGS = ['es', 'en', 'pt', 'it', 'fr', 'de'] as const
const dir = process.argv[2]
if (!dir) {
  console.error('uso: places.ts <carpeta con cities500.txt, alternateNamesV2.txt y admin1CodesASCII.txt> [--force]')
  process.exit(1)
}
const dst = join(dirname(fileURLToPath(import.meta.url)), '..', 'public', 'places.bin')
if (existsSync(dst) && !process.argv.includes('--force')) {
  console.error(`${dst} ya existe: para rehacerlo, añade --force`)
  process.exit(1)
}

const clean = (s: string | undefined) => (s ?? '').replace(/[\t\r\n]+/g, ' ').trim()

// --- lugares ---
interface Place {
  id: number
  name: string
  lat: number
  lon: number
  pop: number
  cc: string
  admin: string
  kind: string
  rank: number
}
/** Lo que no es un sitio habitado hoy: históricos, abandonados, destruidos, desaparecidos. */
const SKIP = new Set(['PPLH', 'PPLQ', 'PPLW', 'PPLCH'])
const KIND_RANK: Record<string, number> = { C: 3, A: 2, P: 1, X: 0 }
const places: Place[] = []
for (const line of readFileSync(join(dir, 'cities500.txt'), 'utf8').split('\n')) {
  const f = line.split('\t')
  if (f.length < 15 || f[6] !== 'P' || SKIP.has(f[7])) continue
  const lat = Number(f[4])
  const lon = Number(f[5])
  if (!Number.isFinite(lat) || !Number.isFinite(lon)) continue
  const code = f[7]
  const kind = code === 'PPLC' ? 'C' : /^PPLA\d?$|^PPLG$/.test(code) ? 'A' : code === 'PPLX' ? 'X' : 'P'
  const pop = Number(f[14]) || 0
  places.push({ id: Number(f[0]), name: clean(f[1]), lat, lon, pop, cc: f[8], admin: f[10] ? `${f[8]}.${f[10]}` : '', kind, rank: KIND_RANK[kind] })
}
// de más a menos importante: población y, a igualdad, capital antes que pueblo
places.sort((a, b) => b.pop - a.pop || b.rank - a.rank || a.name.localeCompare(b.name))

// --- regiones (admin1) que se usan ---
const adminRows = new Map<string, { id: number; name: string }>()
for (const line of readFileSync(join(dir, 'admin1CodesASCII.txt'), 'utf8').split('\n')) {
  const f = line.split('\t')
  if (f.length >= 4) adminRows.set(f[0], { name: clean(f[1]), id: Number(f[3]) })
}
const usedAdmins = [...new Set(places.map((p) => p.admin).filter((a) => adminRows.has(a)))]
const adminIndex = new Map(usedAdmins.map((a, i) => [a, i]))

// --- nombres en los seis idiomas (alternateNamesV2: id, geonameid, idioma, nombre, preferido, corto, coloquial, histórico, desde, hasta) ---
const wanted = new Set<number>([...places.map((p) => p.id), ...usedAdmins.map((a) => adminRows.get(a)!.id)])
/** por lugar y idioma: el mejor nombre visto (puntuación: preferido > normal > corto) */
const names = new Map<number, Map<string, { name: string; score: number }>>()
const rl = createInterface({ input: createReadStream(join(dir, 'alternateNamesV2.txt'), 'utf8'), crlfDelay: Infinity })
for await (const line of rl) {
  const f = line.split('\t')
  const lang = f[2]
  if (!(LANGS as readonly string[]).includes(lang)) continue
  const id = Number(f[1])
  if (!wanted.has(id)) continue
  // ni coloquiales ni históricos ni con fechas
  if (f[6] === '1' || f[7] === '1' || f[8] || f[9]) continue
  const name = clean(f[3])
  if (!name) continue
  const score = (f[4] === '1' ? 2 : 1) - (f[5] === '1' ? 0.5 : 0)
  let m = names.get(id)
  if (!m) names.set(id, (m = new Map()))
  const cur = m.get(lang)
  if (!cur || score > cur.score) m.set(lang, { name, score })
}
const langCols = (id: number, main: string) => LANGS.map((l) => {
  const n = names.get(id)?.get(l)?.name ?? ''
  return n === main ? '' : n
})

// --- salida ---
const lines: string[] = ['#places 1']
for (const a of usedAdmins) {
  const r = adminRows.get(a)!
  lines.push(['R', r.name, ...langCols(r.id, r.name)].join('\t'))
}
for (const p of places) {
  const cols = [p.name, String(Math.round(p.lat * 1e4)), String(Math.round(p.lon * 1e4)), p.pop ? String(p.pop) : '', p.cc, adminIndex.has(p.admin) ? String(adminIndex.get(p.admin)) : '', p.kind, ...langCols(p.id, p.name)]
  // (sin las columnas vacías del final)
  while (cols.length > 7 && cols[cols.length - 1] === '') cols.pop()
  lines.push(cols.join('\t'))
}
const raw = Buffer.from(lines.join('\n') + '\n', 'utf8')
const gz = gzipSync(raw, { level: 9 })
writeFileSync(dst, gz)
const withNames = places.filter((p) => names.has(p.id)).length
console.log(`${dst}: ${places.length} lugares (${withNames} con nombre en algún idioma del juego), ${usedAdmins.length} regiones; ${(raw.length / 1e6).toFixed(1)} MB → ${(gz.length / 1e6).toFixed(1)} MB con gzip`)
