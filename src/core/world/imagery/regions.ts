// Dónde tiene imagen cada ortofoto nacional: contornos simplificados (coverage.ts, de Natural
// Earth) y una prueba rápida de «esta tesela cae dentro, fuera o en la raya».
//
// Los contornos son aproximados (≈ 500 m) y los servicios no cortan su foto justo en la frontera
// (unos se pasan, otros se quedan cortos y rellenan de blanco o de transparente). Por eso hay tres
// respuestas: 'in' (la tesela y una franja de MARGIN_M alrededor caen dentro: la foto nacional tal
// cual), 'out' (todo fuera: ni se pide) y 'band' (cerca de la raya: se pide y se mira píxel a píxel
// qué parte trae imagen, mosaic.ts).

// Los contornos (≈ 200 kB) van en su propio trozo del programa y solo se cargan cuando se usan
// (en la versión libre, nunca): coverageReady() antes de preguntar.
let COVERAGE: Record<string, string> | null = null
let loading: Promise<void> | null = null
export function coverageReady(): Promise<void> {
  loading ??= import('./coverage.ts').then((m) => {
    COVERAGE = m.COVERAGE
  })
  return loading
}
export function coverageLoaded(): boolean {
  return COVERAGE !== null
}

/** anchura de la franja dudosa a cada lado del contorno */
export const MARGIN_M = 3000

export type CoverageClass = 'in' | 'band' | 'out'

interface Ring {
  /** lon, lat alternados (grados) */
  pts: Float64Array
  w: number
  s: number
  e: number
  n: number
}
interface Region {
  /** polígonos: [exterior, huecos…] */
  polys: Ring[][]
  w: number
  s: number
  e: number
  n: number
}

const decoded = new Map<string, Region>()

function decodeRing(text: string): Ring {
  const v = text.split(',').map(Number)
  const pts = new Float64Array(v.length)
  let x = 0
  let y = 0
  let w = Infinity
  let s = Infinity
  let e = -Infinity
  let n = -Infinity
  for (let i = 0; i < v.length; i += 2) {
    x += v[i]
    y += v[i + 1]
    const lon = x / 1000
    const lat = y / 1000
    pts[i] = lon
    pts[i + 1] = lat
    if (lon < w) w = lon
    if (lon > e) e = lon
    if (lat < s) s = lat
    if (lat > n) n = lat
  }
  return { pts, w, s, e, n }
}

function region(id: string): Region | null {
  let r = decoded.get(id)
  if (r) return r
  const text = COVERAGE?.[id]
  if (!text) return null
  const polys = text.split('|').map((p) => p.split(';').map(decodeRing))
  r = { polys, w: Infinity, s: Infinity, e: -Infinity, n: -Infinity }
  for (const p of polys) {
    r.w = Math.min(r.w, p[0].w)
    r.s = Math.min(r.s, p[0].s)
    r.e = Math.max(r.e, p[0].e)
    r.n = Math.max(r.n, p[0].n)
  }
  decoded.set(id, r)
  return r
}

/** ¿El punto está dentro del anillo? (par-impar) */
function inRing(r: Ring, x: number, y: number): boolean {
  if (x < r.w || x > r.e || y < r.s || y > r.n) return false
  const p = r.pts
  const m = p.length
  let inside = false
  for (let i = 0, j = m - 2; i < m; j = i, i += 2) {
    const yi = p[i + 1]
    const yj = p[j + 1]
    if (yi > y !== yj > y && x < ((p[j] - p[i]) * (y - yi)) / (yj - yi) + p[i]) inside = !inside
  }
  return inside
}

/** ¿Algún lado del anillo corta (o toca) el rectángulo? */
function ringCrossesRect(r: Ring, w: number, s: number, e: number, n: number): boolean {
  if (r.e < w || r.w > e || r.n < s || r.s > n) return false
  const p = r.pts
  const m = p.length
  for (let i = 0, j = m - 2; i < m; j = i, i += 2) {
    const x0 = p[j]
    const y0 = p[j + 1]
    const x1 = p[i]
    const y1 = p[i + 1]
    if (Math.max(x0, x1) < w || Math.min(x0, x1) > e || Math.max(y0, y1) < s || Math.min(y0, y1) > n) continue
    // un extremo dentro: corta
    if ((x0 >= w && x0 <= e && y0 >= s && y0 <= n) || (x1 >= w && x1 <= e && y1 >= s && y1 <= n)) return true
    // si no, corta si las cuatro esquinas no quedan todas del mismo lado de la recta
    const dx = x1 - x0
    const dy = y1 - y0
    const c1 = dx * (s - y0) - dy * (w - x0)
    const c2 = dx * (s - y0) - dy * (e - x0)
    const c3 = dx * (n - y0) - dy * (w - x0)
    const c4 = dx * (n - y0) - dy * (e - x0)
    if (!((c1 > 0 && c2 > 0 && c3 > 0 && c4 > 0) || (c1 < 0 && c2 < 0 && c3 < 0 && c4 < 0))) return true
  }
  return false
}

function inRegion(r: Region, x: number, y: number): boolean {
  for (const poly of r.polys) {
    if (!inRing(poly[0], x, y)) continue
    let hole = false
    for (let k = 1; k < poly.length && !hole; k++) hole = inRing(poly[k], x, y)
    if (!hole) return true
  }
  return false
}

const cache = new Map<string, CoverageClass>()

/**
 * Cómo cae el rectángulo geográfico (grados) respecto a la cobertura `id`, con la franja de
 * MARGIN_M alrededor. `key` identifica el rectángulo para la caché (p. ej. "z/x/y").
 */
export function classify(id: string, key: string, w: number, s: number, e: number, n: number): CoverageClass {
  const ck = `${id}:${key}`
  const hit = cache.get(ck)
  if (hit) return hit
  const r = region(id)
  let c: CoverageClass = 'out'
  if (r) {
    const mLat = MARGIN_M / 111320
    const mLon = mLat / Math.max(0.05, Math.cos((((s + n) / 2) * Math.PI) / 180))
    const W = w - mLon
    const E = e + mLon
    const S = s - mLat
    const N = n + mLat
    if (!(r.e < W || r.w > E || r.n < S || r.s > N)) {
      let crosses = false
      for (const poly of r.polys) {
        for (const ring of poly) {
          if (ringCrossesRect(ring, W, S, E, N)) {
            crosses = true
            break
          }
        }
        if (crosses) break
      }
      // sin raya cerca: todo el rectángulo ampliado está dentro o todo fuera
      c = crosses ? 'band' : inRegion(r, (w + e) / 2, (s + n) / 2) ? 'in' : 'out'
    }
  }
  if (cache.size > 20000) cache.clear()
  cache.set(ck, c)
  return c
}

/** ¿El punto (grados) está dentro de la cobertura `id`? (sin franja) */
export function contains(id: string, lat: number, lon: number): boolean {
  const r = region(id)
  return !!r && inRegion(r, lon, lat)
}

/** Anillos (lon, lat alternados) de la cobertura `id` que pueden tocar el rectángulo. */
export function ringsNear(id: string, w: number, s: number, e: number, n: number): Float64Array[] {
  const r = region(id)
  if (!r) return []
  const out: Float64Array[] = []
  for (const poly of r.polys) {
    const o = poly[0]
    if (o.e < w || o.w > e || o.n < s || o.s > n) continue
    for (const ring of poly) out.push(ring.pts)
  }
  return out
}
