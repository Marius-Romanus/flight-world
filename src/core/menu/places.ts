// Nomenclátor propio del buscador del mapa: pueblos y ciudades del mundo de GeoNames (CC BY 4.0) en
// public/places.bin, que hace tools/places.ts (formato allí). Se descarga (~5 MB) la primera vez que
// se usa el buscador o se pide el nombre de un punto, y desde entonces todo es local.
//
//   searchGazetteer   búsqueda sin acentos ni mayúsculas, por comienzo y por contenido, de más a
//                     menos importante (población), en cualquiera de los nombres de un sitio
//   nearestPlace      el pueblo más cercano a un punto (el «nombre de este punto» del mapa)
//
// Sin nada del DOM: las pruebas (tools/places-test.ts) lo cargan en Node con `parsePlaces`.

import { gunzipSync } from 'fflate'
import type { Lang } from '../i18n.ts'

export const PLACE_LANGS: readonly Lang[] = ['es', 'en', 'pt', 'it', 'fr', 'de']

/** C capital del país, A capital de región o comarca, P pueblo, X barrio */
export type PlaceKind = 'C' | 'A' | 'P' | 'X'

export interface Place {
  /** nombre principal (el de GeoNames) */
  name: string
  lat: number
  lon: number
  /** habitantes (0 si no se sabe) */
  pop: number
  /** país (ISO 3166-1 alfa-2) */
  cc: string
  kind: PlaceKind
  /** nombres en los idiomas del juego (vacío: el principal), en el orden de PLACE_LANGS */
  names: string[] | null
  /** región (admin1) o null */
  region: { name: string; names: string[] | null } | null
}

export interface Gazetteer {
  places: Place[]
  /** texto de búsqueda de cada lugar: todos sus nombres normalizados, separados por «|» */
  keys: string[]
  /** índice por celdas de 1° para el más cercano */
  grid: Map<number, number[]>
}

/** Minúsculas, sin acentos ni signos («Chamonix-Mont-Blanc» → «chamonix mont blanc»). */
export function foldName(s: string): string {
  return s
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .toLowerCase()
    .replace(/ß/g, 'ss')
    .replace(/[æ]/g, 'ae')
    .replace(/[œ]/g, 'oe')
    .replace(/[øǿ]/g, 'o')
    .replace(/[łľ]/g, 'l')
    .replace(/[đð]/g, 'd')
    .replace(/ı/g, 'i')
    .replace(/þ/g, 'th')
    .replace(/[-‐‑–—'’`´.,;:()/"«»]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
}

/** Nombre en un idioma (o el principal). */
export function localName(names: string[] | null, main: string, lang: string): string {
  const i = PLACE_LANGS.indexOf(lang as Lang)
  return (i >= 0 && names?.[i]) || main
}

const cell = (lat: number, lon: number) => (Math.floor(lat) + 90) * 360 + (Math.floor(lon) + 180)

/** Lee el TSV ya descomprimido (o comprimido con gzip, si se le pasa `gunzip`). */
export function parsePlaces(text: string): Gazetteer {
  const regions: { name: string; names: string[] | null }[] = []
  const places: Place[] = []
  const keys: string[] = []
  const grid = new Map<number, number[]>()
  const langNames = (f: string[], from: number): string[] | null => {
    const n = f.slice(from, from + PLACE_LANGS.length)
    return n.some((s) => s) ? PLACE_LANGS.map((_, i) => n[i] ?? '') : null
  }
  for (const line of text.split('\n')) {
    if (!line || line[0] === '#') continue
    const f = line.split('\t')
    if (f[0] === 'R') {
      regions.push({ name: f[1], names: langNames(f, 2) })
      continue
    }
    if (f.length < 7) continue
    const lat = Number(f[1]) / 1e4
    const lon = Number(f[2]) / 1e4
    if (!Number.isFinite(lat) || !Number.isFinite(lon)) continue
    const names = langNames(f, 7)
    const p: Place = {
      name: f[0],
      lat,
      lon,
      pop: Number(f[3]) || 0,
      cc: f[4],
      region: f[5] === '' ? null : (regions[Number(f[5])] ?? null),
      kind: (f[6] || 'P') as PlaceKind,
      names,
    }
    const i = places.length
    places.push(p)
    keys.push([...new Set([p.name, ...(names ?? []).filter(Boolean)].map(foldName))].join('|'))
    const c = cell(lat, lon)
    let list = grid.get(c)
    if (!list) grid.set(c, (list = []))
    list.push(i)
  }
  return { places, keys, grid }
}

/** Datos del archivo (bytes tal cual llegan): gzip o ya descomprimido. */
export async function decodePlaces(bytes: Uint8Array): Promise<Gazetteer> {
  let raw = bytes
  // (un servidor que lo mande con Content-Encoding: gzip lo deja ya descomprimido)
  if (bytes[0] === 0x1f && bytes[1] === 0x8b) raw = gunzipSync(bytes)
  return parsePlaces(new TextDecoder().decode(raw))
}

let loading: Promise<Gazetteer> | null = null

/** Carga public/places.bin (una vez; si falla, se reintenta la próxima). */
export function loadGazetteer(): Promise<Gazetteer> {
  loading ??= fetch(`${import.meta.env?.BASE_URL ?? '/'}places.bin`)
    .then((r) => {
      if (!r.ok) throw new Error(`HTTP ${r.status}`)
      return r.arrayBuffer()
    })
    .then((b) => decodePlaces(new Uint8Array(b)))
    .catch((e) => {
      loading = null
      throw e
    })
  return loading
}

/** El nomenclátor si ya está cargado (para la búsqueda mientras se escribe). */
let ready: Gazetteer | null = null
export function gazetteerReady(): Gazetteer | null {
  return ready
}
export function preloadGazetteer(): Promise<Gazetteer> {
  return loadGazetteer().then((g) => (ready = g))
}

export interface PlaceHit {
  place: Place
  /** 3 nombre exacto, 2 un nombre empieza por lo escrito, 1 alguna palabra empieza por ello, 0 lo contiene */
  match: number
}

/**
 * Busca `q` en todos los nombres (los seis idiomas del juego y el principal). Primero los que coinciden
 * del todo, luego los que empiezan por lo escrito, luego los que tienen una palabra que empieza así y
 * al final los que lo contienen; dentro de cada grupo, de más a menos habitantes. «Nombre, resto» filtra
 * por el país o la región («San José, Costa Rica»); `countryName` da el nombre del país para eso.
 */
export function searchGazetteer(g: Gazetteer, q: string, limit = 8, countryName?: (cc: string) => string): PlaceHit[] {
  const [head, ...rest] = q.split(',')
  const nq = foldName(head)
  const where = foldName(rest.join(' '))
  if (nq.length < 2) return []
  const tiers: PlaceHit[][] = [[], [], [], []]
  const contains = nq.length >= 3
  for (let i = 0; i < g.keys.length; i++) {
    const k = g.keys[i]
    const at = k.indexOf(nq)
    if (at < 0) continue
    // el mejor encaje entre todos los nombres del sitio
    let m = 0
    for (const name of k.split('|')) {
      if (name === nq) {
        m = 3
        break
      }
      const j = name.indexOf(nq)
      if (j === 0) m = Math.max(m, 2)
      else if (j > 0 && name[j - 1] === ' ') m = Math.max(m, 1)
    }
    if (m === 0 && !contains) continue
    const p = g.places[i]
    if (where && !placeIn(p, where, countryName)) continue
    // (ya están de más a menos importantes: cada grupo se llena en ese orden)
    if (tiers[3 - m].length < limit) tiers[3 - m].push({ place: p, match: m })
    if (tiers[0].length >= limit) break
  }
  return tiers.flat().slice(0, limit)
}

function placeIn(p: Place, where: string, countryName?: (cc: string) => string): boolean {
  const texts = [p.cc, countryName?.(p.cc) ?? '', p.region?.name ?? '', ...(p.region?.names ?? [])]
  return texts.some((s) => s && foldName(s).includes(where))
}

const DEG = Math.PI / 180

/** Distancia aproximada (m) entre dos puntos (equirrectangular: de sobra para decenas de km). */
function dist(lat1: number, lon1: number, lat2: number, lon2: number): number {
  let dl = Math.abs(lon2 - lon1)
  if (dl > 180) dl = 360 - dl
  const x = dl * Math.cos(((lat1 + lat2) / 2) * DEG)
  return Math.hypot(lat2 - lat1, x) * 111195
}

/**
 * Pueblo o ciudad más cercano a un punto (sin barrios), hasta `maxM` metros. Como el «nivel ciudad» de
 * Nominatim: una ciudad grande gana a una aldea que esté un poco más cerca (la distancia cuenta menos
 * cuanto más habitantes tiene el sitio).
 */
export function nearestPlace(g: Gazetteer, lat: number, lon: number, maxM = 30000): { place: Place; d: number } | null {
  let best: { place: Place; d: number; s: number } | null = null
  const r = Math.ceil(maxM / 111195 / Math.max(0.05, Math.cos(Math.min(89, Math.abs(lat)) * DEG))) + 1
  const la0 = Math.floor(lat)
  const lo0 = Math.floor(lon)
  const rLat = Math.ceil(maxM / 111195) + 1
  for (let a = la0 - rLat; a <= la0 + rLat; a++) {
    if (a < -90 || a > 89) continue
    for (let b = lo0 - r; b <= lo0 + r; b++) {
      const bw = ((((b + 180) % 360) + 360) % 360) - 180
      const list = g.grid.get(cell(a, bw))
      if (!list) continue
      for (const i of list) {
        const p = g.places[i]
        if (p.kind === 'X') continue
        const d = dist(lat, lon, p.lat, p.lon)
        if (d > maxM) continue
        // (×1 con 500 habitantes, ×0,6 con 100 000, ×0,45 con 5 millones)
        const s = d / (1 + 0.2 * Math.max(0, Math.log10(Math.max(1, p.pop) / 500)))
        if (!best || s < best.s) best = { place: p, d, s }
      }
    }
  }
  return best ? { place: best.place, d: best.d } : null
}
