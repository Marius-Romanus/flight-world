// /meteo/locationforecast?lat=…&lon=…[&altitude=…] → https://api.met.no/weatherapi/locationforecast/2.0/complete
//
// Tiempo real de la versión de tienda (src/core/menu/metNorway.ts). Las condiciones de MET Norway
// (https://api.met.no/doc/TermsOfService) piden que cada petición lleve un User-Agent que identifique
// la aplicación (una página no lo puede poner), guardar cada respuesta hasta su `Expires` y revalidar
// con If-Modified-Since, y coordenadas con 4 decimales como mucho. Este servidor (el de desarrollo de
// Vite y el de `npm run server`) hace de intermediario solo para esa ruta y guarda las respuestas.
// La app de escritorio tiene lo mismo en Rust (src-tauri/src/meteo.rs): mantener iguales.

import type { IncomingMessage, ServerResponse } from 'node:http'
import { readFileSync } from 'node:fs'
import { join } from 'node:path'

const UPSTREAM = 'https://api.met.no/weatherapi/locationforecast/2.0/complete'
const VERSION = (() => {
  try {
    return String(JSON.parse(readFileSync(join(import.meta.dirname, '..', 'package.json'), 'utf8')).version ?? '0')
  } catch {
    return '0'
  }
})()
/** Quién pide (nombre, versión y la página pública del proyecto; sin correos personales). */
export const METEO_USER_AGENT = `FlightWorld/${VERSION} (+https://github.com/Marius-Romanus/flight-world)`

/** Lo que se guarda de cada respuesta (por coordenadas y altitud). */
interface Entry {
  body: string
  /** ms de Date.now() hasta los que vale sin preguntar */
  expires: number
  lastModified: string | null
}
const cache = new Map<string, Entry>()
const MAX_ENTRIES = 200
/** peticiones en curso, para no repetir la misma a la vez */
const pending = new Map<string, Promise<Entry>>()

/** Parámetros válidos ya recortados (o null): lat, lon con 4 decimales y altitud entera. */
export function meteoQuery(search: URLSearchParams): string | null {
  const lat = Number(search.get('lat'))
  const lon = Number(search.get('lon'))
  if (!search.get('lat') || !search.get('lon') || !Number.isFinite(lat) || !Number.isFinite(lon) || Math.abs(lat) > 90 || Math.abs(lon) > 180) return null
  const q = new URLSearchParams({ lat: lat.toFixed(4), lon: lon.toFixed(4) })
  const alt = search.get('altitude')
  if (alt !== null && alt !== '') {
    const a = Number(alt)
    if (!Number.isFinite(a) || a < -500 || a > 9000) return null
    q.set('altitude', String(Math.round(a)))
  }
  return q.toString()
}

/** Validez de una respuesta: su `Expires` (entre 1 min y 6 h); sin él, 30 min. */
function expiresOf(h: Headers): number {
  const now = Date.now()
  const exp = Date.parse(h.get('expires') ?? '')
  const date = Date.parse(h.get('date') ?? '')
  // (con el reloj del servidor de MET: lo que falta hasta Expires según su Date)
  const ttl = Number.isFinite(exp) ? exp - (Number.isFinite(date) ? date : now) : 30 * 60e3
  return now + Math.min(6 * 3600e3, Math.max(60e3, ttl))
}

async function upstream(key: string, old: Entry | undefined): Promise<Entry> {
  const headers: Record<string, string> = { 'User-Agent': METEO_USER_AGENT, Accept: 'application/json' }
  if (old?.lastModified) headers['If-Modified-Since'] = old.lastModified
  const up = await fetch(`${UPSTREAM}?${key}`, { headers, signal: AbortSignal.timeout(15000) })
  if (up.status === 304 && old) {
    const e = { ...old, expires: expiresOf(up.headers), lastModified: up.headers.get('last-modified') ?? old.lastModified }
    cache.set(key, e)
    return e
  }
  if (!up.ok) throw Object.assign(new Error(`MET Norway: HTTP ${up.status}`), { status: up.status })
  const e: Entry = { body: await up.text(), expires: expiresOf(up.headers), lastModified: up.headers.get('last-modified') }
  cache.delete(key)
  cache.set(key, e)
  // (las más viejas fuera)
  while (cache.size > MAX_ENTRIES) cache.delete(cache.keys().next().value!)
  return e
}

/** Atiende la petición si es del tiempo real (devuelve true) o la deja pasar (false). */
export function meteoProxy(req: IncomingMessage, res: ServerResponse): boolean {
  const url = new URL(req.url ?? '/', 'http://localhost')
  if (!url.pathname.startsWith('/meteo/')) return false
  const key = url.pathname === '/meteo/locationforecast' && req.method === 'GET' ? meteoQuery(url.searchParams) : null
  if (!key) {
    res.writeHead(url.pathname === '/meteo/locationforecast' ? 400 : 404).end()
    return true
  }
  const old = cache.get(key)
  const send = (e: Entry) => {
    if (res.writableEnded) return
    res.writeHead(200, { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' })
    res.end(e.body)
  }
  if (old && old.expires > Date.now()) {
    send(old)
    return true
  }
  let p = pending.get(key)
  if (!p) {
    p = upstream(key, old).finally(() => pending.delete(key))
    pending.set(key, p)
  }
  p.then(send).catch((e) => {
    if (res.writableEnded) return
    // sin respuesta nueva (sin red, 429, 5xx): la última guardada, aunque haya caducado
    if (old) return send(old)
    res.writeHead(e?.status === 429 ? 429 : 502, { 'Content-Type': 'text/plain; charset=utf-8' })
    res.end(String(e?.message ?? e))
  })
  return true
}
