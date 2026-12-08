// Tiempo real de la versión de tienda (store.ts, STORE_BUILD): Locationforecast 2.0 del Instituto
// Meteorológico de Noruega (MET Norway, https://api.met.no). Datos con licencia CC BY 4.0 / NLOD 2.0,
// citando la fuente («Datos de MET Norway»).
//
// Condiciones (https://api.met.no/doc/TermsOfService, leídas el 2026-12-07): cada petición se
// identifica con un User-Agent propio (la página no puede ponerlo), cada respuesta se guarda hasta su
// `Expires` y se revalida con If-Modified-Since, coordenadas con 4 decimales como mucho, menos de 20
// peticiones por segundo sumando todas las instalaciones, y los navegadores y las apps deberían ir
// por un intermediario propio. Por eso la página no llama a api.met.no: pide `/meteo/locationforecast`
// al servidor local de la app (src-tauri/src/meteo.rs; en desarrollo, server/meteo.ts), que pone el
// User-Agent del juego y guarda las respuestas.
//
// Es un pronóstico (fuera de los países nórdicos, el modelo del ECMWF de 0,1°, que se pone al día
// cada 6 h), no una observación: «ahora» se interpola entre las dos horas del pronóstico que lo rodean.
// Lo que no da (y se deduce aquí, ver más abajo): presión en superficie, visibilidad, rachas fuera de
// los países nórdicos, código de tiempo WMO (sale del símbolo) y huso horario.
//
// Sin nada del DOM: las pruebas (tools/weather-test.ts) lo importan en Node.

import type { RealWeather } from './openMeteo.ts'
import { localUtcOffset } from './sun.ts'

/** Ruta del intermediario del servidor del juego (mismo origen que la página). */
export const MET_PROXY_PATH = '/meteo/locationforecast'
/** Fuente para los créditos. */
export const MET_SOURCE_URL = 'https://api.met.no/'

const KT = 0.514444
const G = 9.80665
const RD = 287.053

export function metNorwayUrl(lat: number, lon: number, elevation?: number | null): string {
  // (4 decimales como mucho, según sus condiciones; la altitud del suelo, en metros enteros)
  const q = new URLSearchParams({ lat: lat.toFixed(4), lon: lon.toFixed(4) })
  if (elevation !== undefined && elevation !== null && Number.isFinite(elevation)) q.set('altitude', String(Math.round(elevation)))
  return `${MET_PROXY_PATH}?${q}`
}

/** Pide el pronóstico al servidor del juego y lo pasa a condiciones actuales. */
export async function fetchMetNorway(lat: number, lon: number, signal?: AbortSignal, elevation?: number | null, nowMs = Date.now()): Promise<RealWeather> {
  const r = await fetch(metNorwayUrl(lat, lon, elevation), { signal })
  let j: any = null
  try {
    j = await r.json()
  } catch {
    /* sin JSON (p. ej. el texto de un 502 del intermediario) */
  }
  if (!r.ok || !j) throw new Error(r.status === 429 ? 'MET Norway: demasiadas peticiones, prueba en unos minutos' : `HTTP ${r.status}`)
  return parseMetNorway(j, lat, lon, nowMs)
}

/** Paso de la serie con lo que hace falta de él. */
interface Step {
  t: number
  d: Record<string, number>
  symbol: string
  precip: number
}

const num = (v: unknown) => (typeof v === 'number' && Number.isFinite(v) ? v : NaN)

function steps(j: any): Step[] {
  const list = j?.properties?.timeseries
  if (!Array.isArray(list)) return []
  const out: Step[] = []
  for (const s of list) {
    const t = Date.parse(String(s?.time ?? ''))
    const det = s?.data?.instant?.details
    if (!Number.isFinite(t) || !det || typeof det !== 'object') continue
    const d: Record<string, number> = {}
    for (const [k, v] of Object.entries(det)) d[k] = num(v)
    const n1 = s.data.next_1_hours
    out.push({ t, d, symbol: String(n1?.summary?.symbol_code ?? s.data.next_6_hours?.summary?.symbol_code ?? ''), precip: num(n1?.details?.precipitation_amount) })
  }
  return out
}

/**
 * Condiciones de «ahora» a partir de la serie del pronóstico. La estructura de salida es la misma
 * que la de Open-Meteo (openMeteo.ts), así que el resto del simulador no nota la diferencia.
 */
export function parseMetNorway(j: any, lat: number, lon: number, nowMs = Date.now()): RealWeather {
  const ss = steps(j)
  if (!ss.length) throw new Error('sin datos actuales')
  // las dos horas que rodean a «ahora» (antes de la primera o tras la última, la más cercana)
  let i = 0
  while (i + 1 < ss.length && ss[i + 1].t <= nowMs) i++
  const a = ss[i]
  const b = ss[i + 1] && ss[i + 1].t - a.t <= 3 * 3600e3 ? ss[i + 1] : a
  const f = b === a ? 0 : Math.min(1, Math.max(0, (nowMs - a.t) / (b.t - a.t)))
  const lerp = (k: string) => {
    const va = a.d[k]
    const vb = b.d[k]
    if (!Number.isFinite(va)) return vb
    if (!Number.isFinite(vb)) return va
    return va + (vb - va) * f
  }
  // el viento, como vector (si no, de 350° a 10° pasaría por el sur)
  const wind = (k: number) => {
    const s = k === 0 ? a : b
    const sp = s.d.wind_speed
    const dir = (s.d.wind_from_direction * Math.PI) / 180
    return Number.isFinite(sp) && Number.isFinite(dir) ? [sp * Math.sin(dir), sp * Math.cos(dir)] : [NaN, NaN]
  }
  const [ua, va] = wind(0)
  const [ub, vb] = wind(1)
  const u = ua + (ub - ua) * f
  const v = va + (vb - va) * f
  const speedMs = Math.hypot(u, v)
  // (la velocidad, interpolada aparte: dos vientos opuestos no dan calma)
  const windMs = lerp('wind_speed')
  const windFrom = speedMs > 1e-6 ? ((Math.atan2(u, v) * 180) / Math.PI + 360) % 360 : num(a.d.wind_from_direction)

  const coords = j?.geometry?.coordinates
  const elevation = Array.isArray(coords) ? num(coords[2]) : NaN
  const tempC = lerp('air_temperature')
  const pMsl = lerp('air_pressure_at_sea_level')
  const dew = lerp('dew_point_temperature')
  const rh = lerp('relative_humidity')
  const dewC = Number.isFinite(dew) ? dew : Number.isFinite(rh) ? dewFromRh(tempC, rh) : NaN
  // rachas: solo en los países nórdicos; fuera, estimadas
  const gustMs = Number.isFinite(lerp('wind_speed_of_gust')) ? lerp('wind_speed_of_gust') : estimateGust(windMs)
  const symbol = (f < 0.5 ? a : b).symbol || a.symbol
  const code = wmoFromSymbol(symbol)
  // la lluvia de la hora en curso (la del paso de antes de «ahora»)
  const precip = Number.isFinite(a.precip) ? a.precip : 0

  const { offsetH, localIso } = localTime(lat, lon, nowMs)
  const w: RealWeather = {
    time: localIso,
    utcOffset: offsetH * 3600,
    timezone: '',
    elevation,
    tempC,
    dewC,
    pMsl,
    pSurface: surfacePressure(pMsl, tempC, elevation),
    windKt: windMs / KT,
    windFrom,
    gustKt: gustMs / KT,
    cover: lerp('cloud_area_fraction'),
    low: lerp('cloud_area_fraction_low'),
    mid: lerp('cloud_area_fraction_medium'),
    high: lerp('cloud_area_fraction_high'),
    visibility: estimateVisibility(tempC, dewC, lerp('fog_area_fraction')),
    precip,
    interval: 3600,
    code,
  }
  if (!Number.isFinite(w.tempC) || !Number.isFinite(w.pMsl) || !Number.isFinite(w.windKt)) throw new Error('datos incompletos')
  return w
}

/** Punto de rocío (°C) con la humedad relativa (%), Magnus. */
export function dewFromRh(tC: number, rh: number): number {
  const a = 17.62
  const b = 243.12
  const g = Math.log(Math.max(1, Math.min(100, rh)) / 100) + (a * tC) / (b + tC)
  return (b * g) / (a - g)
}

/**
 * Presión en el suelo (hPa) desde la del nivel del mar: la reducción al nivel del mar al revés, con la
 * temperatura media de una columna que va del suelo al mar con el gradiente estándar (como la reducción
 * de los modelos). Con ella sale el QNH de verdad (openMeteo.realQnh), que en campos altos con frío o
 * calor se separa de la presión al nivel del mar varios hPa.
 */
export function surfacePressure(pMsl: number, tempC: number, elev: number): number {
  if (!Number.isFinite(pMsl) || !Number.isFinite(tempC) || !Number.isFinite(elev)) return NaN
  const z = Math.max(0, elev)
  const tMean = tempC + 273.15 + (0.0065 * z) / 2
  return pMsl * Math.exp((-G * z) / (RD * tMean))
}

/**
 * Racha máxima a 10 m (m/s) cuando la fuente no la da: factor de racha de terreno abierto, 1 + 3·Iu con
 * una intensidad de turbulencia Iu ≈ 0,17 (≈ 1,5 veces el viento medio), más ~1,5 m/s de rachas
 * térmicas con viento flojo. Sobre el mar sale algo alta (allí el factor es ~1,25).
 */
export function estimateGust(windMs: number): number {
  if (!Number.isFinite(windMs)) return NaN
  return windMs * 1.5 + 1.5 * Math.exp(-windMs / 6)
}

/**
 * Visibilidad (m) cuando la fuente no la da. Solo la bruma y la niebla: la lluvia y la nieve ya restan
 * visibilidad por su cuenta en el simulador (sim/weather.ts). Aire seco, 30 km; la bruma húmeda baja
 * hacia 8 km cuando el punto de rocío se acerca a la temperatura, y la niebla del modelo (fracción del
 * área con niebla) hasta 300 m.
 */
export function estimateVisibility(tempC: number, dewC: number, fogPct: number): number {
  const spread = Number.isFinite(dewC) ? Math.max(0, tempC - dewC) : 10
  // 30 km con 2,5 °C de diferencia o más; 8 km con el aire saturado (interpolación logarítmica). (El
  // 7-12-2026 de noche, Cuatro Vientos con 2,5 °C de diferencia y Oslo con 2,2 °C daban CAVOK)
  const k = Math.min(1, spread / 2.5)
  let vis = Math.exp(Math.log(8000) + (Math.log(30000) - Math.log(8000)) * k)
  const fog = Number.isFinite(fogPct) ? fogPct / 100 : 0
  if (fog > 0.05) {
    const kf = Math.min(1, (fog - 0.05) / 0.45)
    vis = Math.min(vis, Math.exp(Math.log(5000) + (Math.log(300) - Math.log(5000)) * kf))
  }
  return Math.round(vis / 10) * 10
}

/**
 * Código de tiempo WMO (el de Open-Meteo, que usan el menú y sim/weather.ts) desde el símbolo de
 * MET Norway (https://api.met.no/weatherapi/weathericon/2.0/documentation): «lightrainshowers_day»…
 */
export function wmoFromSymbol(symbol: string): number {
  const s = symbol.replace(/_(day|night|polartwilight)$/, '')
  if (!s) return -1
  const heavy = s.startsWith('heavy')
  const light = s.startsWith('light')
  const lvl = (l: number, m: number, h: number) => (heavy ? h : light ? l : m)
  if (s.includes('thunder')) return heavy ? 96 : 95
  if (s.includes('sleetshowers') || s.includes('rainshowers')) return lvl(80, 81, 82)
  if (s.includes('snowshowers')) return heavy ? 86 : 85
  if (s.includes('sleet') || s.includes('rain')) return lvl(61, 63, 65)
  if (s.includes('snow')) return lvl(71, 73, 75)
  if (s === 'fog') return 45
  if (s === 'clearsky') return 0
  if (s === 'fair') return 1
  if (s === 'partlycloudy') return 2
  if (s === 'cloudy') return 3
  return -1
}

/** Hora local del sitio como la usa el simulador (sun.ts): «2026-12-07T20:15». */
function localTime(lat: number, lon: number, nowMs: number): { offsetH: number; localIso: string } {
  const d0 = new Date(nowMs)
  const doy = Math.floor((Date.UTC(d0.getUTCFullYear(), d0.getUTCMonth(), d0.getUTCDate()) - Date.UTC(d0.getUTCFullYear(), 0, 1)) / 86400e3) + 1
  const offsetH = localUtcOffset(lat, lon, Math.min(365, doy))
  const local = new Date(nowMs + offsetH * 3600e3)
  return { offsetH, localIso: local.toISOString().slice(0, 16) }
}
