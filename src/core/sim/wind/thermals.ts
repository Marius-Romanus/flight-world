// Térmicas: columnas de aire ascendente de la capa convectiva de día, con descendencia alrededor.
//
// Modelo de Allen (2006, «Updraft Model for Development of Autonomous Soaring Uninhabited Air
// Vehicles», AIAA 2006-1510, NASA Dryden), hecho con las medidas de Lenschow y Stephens (1980):
//   velocidad media de la ascendencia   w̄ = w*·(z/zi)^(1/3)·(1 − 1,1·z/zi)
//   radio                               r2 = 0,102·(z/zi)^(1/3)·(1 − 0,25·z/zi)·zi   (≥ 10 m)
//   núcleo                              w_pico = 3·w̄·(r2³ − r2²·r1)/(r2³ − r1³),  r1/r2 = 0,0011·r2 + 0,14
//   perfil radial en campana con anillo de descendencia entre r1 y 2·r2 en la mitad alta de la capa,
//   y una descendencia general del entorno que compensa la masa que sube.
//   densidad: N = 0,6·área/(zi·r2).
// w* = (g/T · H/(ρ·cp) · zi)^(1/3) es la escala convectiva de Deardorff: sale del calor que da el
// suelo (sol, nubes, tipo de suelo) y de la altura de la capa (la base de los cúmulos).
//
// El campo es determinista: las térmicas viven en una rejilla fija de celdas de 500 m que deriva con
// el viento de la capa de mezcla; dónde está cada una, cuánto dura (10–25 min), su tamaño y su fuerza
// salen de un hash de la celda, la época y la semilla. Con las mismas condiciones y el mismo reloj (los
// de la sala en multijugador), dos pilotos ven las mismas térmicas en el mismo sitio. El suelo que
// tiene debajo cada térmica la alimenta o la apaga (agua: ninguna).
//
// Lo que se añade a Allen para que sirvan a un velero (repaso del 6-12-2026; fuentes en DESARROLLO.md):
//   · Tamaños: Lenschow y Stephens cuentan todas las ascendencias, y la media de Allen es estrecha y
//     floja para virar dentro. Aquí casi todas son algo menores que esa media y una de cada quince es el
//     doble de ancha y más fuerte, con el mismo aire subiendo en total (`sizeOf`).
//   · Techo: bajo cúmulos la ascendencia no se anula en su base (`ThermalField.ztop`).
//   · Vida: nacen desde el suelo y mueren desde el suelo (`lifeAt`).
//   · Viento: se alinean en calles (`street`) y se tumban con la cizalladura (`thermalLean`).

import { refSpeed, turnAt, type BoundaryLayer } from './boundaryLayer.ts'

/** lado de la celda (m) */
export const THERMAL_CELL = 500

export interface ThermalField {
  zi: number
  wstar: number
  /** deriva (m/s, este y norte) */
  vE: number
  vN: number
  seed: number
  /** 0..1: cuánta convección organizada hay (con mucho viento y poco sol las térmicas se deshacen) */
  gate: number
  /** probabilidad de que una celda tenga térmica */
  fill: number
  /**
   * Altura (m) hasta la que se estira el perfil de Allen: zi en una capa seca; con cúmulos, por encima
   * de su base (la térmica que alimenta una nube no se para en ella). Si falta, zi.
   */
  ztop?: number
  /**
   * Inclinación con la cizalladura: desplazamiento del eje (m este y norte, intercalados) en LEAN_N + 1
   * alturas repartidas entre el suelo y `ztop`, respecto a su sitio a 0,4·zi. Si falta, vertical.
   */
  lean?: Float32Array | null
  /** hacia dónde va el viento de la capa (vector unitario este, norte) */
  dirE?: number
  dirN?: number
  /** calles de térmicas: cuánto se alinean (0..1) y separación entre calles (m) */
  street?: number
  streetLen?: number
}

/** alturas de la tabla de inclinación (entre 0 y `ztop`) */
export const LEAN_N = 16
/** inclinación máxima del eje (metros de desplazamiento por metro de subida: 1 = 45°) */
const LEAN_MAX = 1

const smooth = (a: number, b: number, x: number): number => {
  const t = Math.min(1, Math.max(0, (x - a) / (b - a)))
  return t * t * (3 - 2 * t)
}

/** Hash entero → [0, 1). */
function hash(a: number, b: number, c: number, d: number): number {
  let h = Math.imul(a | 0, 0x9e3779b1) ^ Math.imul(b | 0, 0x85ebca6b) ^ Math.imul(c | 0, 0xc2b2ae35) ^ Math.imul(d | 0, 0x27d4eb2f)
  h ^= h >>> 15
  h = Math.imul(h, 0x2c1b3c6d)
  h ^= h >>> 12
  h = Math.imul(h, 0x297a2d39)
  h ^= h >>> 15
  return (h >>> 0) / 4294967296
}

/**
 * Campo de térmicas del día, o null si no hay convección (noche, cielo cubierto, sol bajo).
 * La deriva solo depende del viento del menú (1,35 × el de 10 m, girado 7° a la derecha en el
 * hemisferio norte: el de la capa de mezcla), para que sea idéntica en todos los ordenadores.
 */
export function thermalField(bl: BoundaryLayer, seed: number): ThermalField | null {
  if (bl.wstar < 0.25 || bl.zi < 150) return null
  const gate = smooth(0.25, 0.8, bl.wstar) * smooth(1.5, 8, -bl.zi * bl.invL)
  if (gate <= 0) return null
  const to = ((bl.fromDeg + 180 + 7 * bl.veer) * Math.PI) / 180
  const v = 1.35 * bl.speed10
  const c = THERMAL_CELL
  const vE = Math.sin(to) * v
  const vN = Math.cos(to) * v
  const ztop = Math.max(bl.zi, bl.ztop)
  // calles: con viento en la capa y convección no demasiado fuerte para ese viento
  const um = refSpeed(bl, 0.5 * bl.zi)
  const street = smooth(STREET_WIND[0], STREET_WIND[1], um) * (1 - smooth(STREET_ZIL[0], STREET_ZIL[1], -bl.zi * bl.invL))
  return {
    zi: bl.zi,
    wstar: bl.wstar,
    vE,
    vN,
    seed,
    gate,
    fill: Math.min(1, (0.6 * c * c) / (0.0708 * bl.zi * bl.zi)),
    ztop,
    lean: leanTable(bl, vE, vN, ztop),
    dirE: Math.sin(to),
    dirN: Math.cos(to),
    street,
    streetLen: STREET_ASPECT * bl.zi,
  }
}

/**
 * calles: viento medio de la capa (m/s) entre el que empiezan y con el que están hechas; −zi/L entre los
 * que se deshacen; separación / zi. Weckwerth et al. (1999): rollos bien hechos solo con −zi/L < ~25, y
 * con menos de 3 m/s de viento medio en la capa pasan a células. Kuettner (1971): anchura / altura 2-4.
 */
const STREET_WIND: [number, number] = [3, 6]
const STREET_ZIL: [number, number] = [25, 60]
const STREET_ASPECT = 3
/**
 * Cuánta convección queda con precipitación (mm/h de agua): con el suelo mojado el sol gasta su calor
 * en evaporar y el aire que cae con la lluvia llega frío (Bradbury, «Meteorology and Flight», cap. 3).
 * Con llovizna queda un resto; con lluvia o nieve, nada. Multiplica a `ThermalField.gate`.
 */
export function rainGate(mmh: number): number {
  return mmh > 0 ? 1 - smooth(0, 0.6, mmh) : 1
}

/** calles: cuánto más probable es una térmica en la línea (y menos en el hueco) y cuánto más fuerte */
const STREET_FILL = 0.9
const STREET_GAIN = 0.25

/**
 * Tabla de inclinación (ver ThermalField.lean), o null sin viento. La columna es aire que sube: en el
 * marco que deriva con ella, su eje es la trayectoria de ese aire, dx/dz = (U(z) − deriva) / w(z)
 * (Bencatel, de Sousa y Girard 2013, Prog. Aerosp. Sci. 61: la columna solo se inclina si su fuente va
 * a otra velocidad que el viento de esa altura; es lo que cuenta Reichmann: la térmica se tumba a
 * sotavento y el velero, que sube menos que el aire, se sale por ese lado). U(z) es
 * el perfil del día sobre campo abierto (el mismo que mueve al aparato) y w, el núcleo medio de Allen,
 * sin bajar de 0,4·w* (arriba la térmica se deshace antes de tumbarse del todo). Por debajo de 0,1·zi
 * (la capa superficial, donde el viento cae hacia el suelo) el eje va vertical.
 */
function leanTable(bl: BoundaryLayer, ve: number, vn: number, ztop: number): Float32Array | null {
  if (Math.hypot(ve, vn) < 0.5) return null
  const tb = new Float32Array(2 * (LEAN_N + 1))
  const SUB = 8
  const dz = ztop / (LEAN_N * SUB)
  // lo que se desplaza el eje por metro de subida a la altura z
  const slope = (z: number, o: { e: number; n: number }): void => {
    // (pegado al suelo no: ahí el aire entra a la térmica por todos lados; el pie queda bajo la columna)
    if (z < 0.1 * bl.zi) {
      o.e = o.n = 0
      return
    }
    const to = ((bl.fromDeg + 180) * Math.PI) / 180 + turnAt(bl, z)
    const u = refSpeed(bl, z)
    const w = Math.max(0.4 * bl.wstar, allenProfile(bl.zi, bl.wstar, z, ztop).wPeak)
    o.e = (Math.sin(to) * u - ve) / w
    o.n = (Math.cos(to) * u - vn) / w
    // (más tumbada que LEAN_MAX no aguanta entera)
    const m = Math.hypot(o.e, o.n)
    if (m > LEAN_MAX) {
      o.e *= LEAN_MAX / m
      o.n *= LEAN_MAX / m
    }
  }
  const s = { e: 0, n: 0 }
  let e = 0
  let n = 0
  for (let k = 0; k <= LEAN_N * SUB; k++) {
    if (k % SUB === 0) {
      tb[(2 * k) / SUB] = e
      tb[(2 * k) / SUB + 1] = n
    }
    slope((k + 0.5) * dz, s)
    e += s.e * dz
    n += s.n * dz
  }
  // referido a 0,4·zi
  const f = ((0.4 * bl.zi) / ztop) * LEAN_N
  const k0 = Math.min(LEAN_N - 1, Math.floor(f))
  const e0 = tb[2 * k0] + (tb[2 * k0 + 2] - tb[2 * k0]) * (f - k0)
  const n0 = tb[2 * k0 + 1] + (tb[2 * k0 + 3] - tb[2 * k0 + 1]) * (f - k0)
  for (let k = 0; k <= LEAN_N; k++) {
    tb[2 * k] -= e0
    tb[2 * k + 1] -= n0
  }
  return tb
}

/**
 * Cuánto se desplaza (m este y norte) el eje de las térmicas a la altura z respecto a su sitio a media
 * capa (`ThermalInfo.x, y`): la inclinación con la cizalladura. El eje a esa altura está en
 * (x + e, y + n). Es el mismo para todas las térmicas del campo.
 */
export function thermalLean(tf: ThermalField, z: number, out: { e: number; n: number }): { e: number; n: number } {
  const tb = tf.lean
  if (!tb) {
    out.e = out.n = 0
    return out
  }
  const f = Math.min(LEAN_N, Math.max(0, (z / (tf.ztop ?? tf.zi)) * LEAN_N))
  const k = Math.min(LEAN_N - 1, Math.floor(f))
  const a = f - k
  out.e = tb[2 * k] + (tb[2 * k + 2] - tb[2 * k]) * a
  out.n = tb[2 * k + 1] + (tb[2 * k + 3] - tb[2 * k + 1]) * a
  return out
}
const _lean = { e: 0, n: 0 }

// constantes de forma de Allen (2006), tabla 1, según r1/r2
const SHAPE: Array<[number, number, number, number, number]> = [
  [0.14, 1.5352, 2.5826, -0.0113, 0.0008],
  [0.25, 1.5265, 3.6054, -0.0176, 0.0005],
  [0.36, 1.4866, 4.8354, -0.032, 0.0001],
  [0.47, 1.2042, 7.7904, 0.0848, 0.0001],
  [0.58, 0.8816, 13.972, 0.3404, 0.0001],
  [0.69, 0.7067, 23.994, 0.5689, 0.0002],
  [0.8, 0.6189, 42.797, 0.7157, 0.0001],
]

/**
 * Perfil de una térmica de Allen a la altura z: velocidad media, radio y pico (sin variaciones).
 * `ztop`: altura hasta la que se estira la ascendencia (por defecto zi; con cúmulos, `ThermalField.ztop`).
 */
export function allenProfile(zi: number, wstar: number, z: number, ztop = zi): { wMean: number; r2: number; r1: number; wPeak: number } {
  const zr = z / zi
  if (zr <= 0 || z >= 0.9 * ztop) return { wMean: 0, r2: 10, r1: 2, wPeak: 0 }
  const c = Math.cbrt(zr)
  // (con cúmulos solo cambia la mitad alta de la capa: abajo, el perfil de la capa seca)
  const stretch = 1 + (ztop / zi - 1) * smooth(0.4, 1, zr)
  const wMean = wstar * c * Math.max(0, 1 - (1.1 * zr) / stretch)
  const r2 = Math.max(10, 0.102 * c * (1 - 0.25 * Math.min(1, zr)) * zi)
  const ratio = r2 < 600 ? 0.0011 * r2 + 0.14 : 0.8
  const r1 = ratio * r2
  const wPeak = (3 * wMean * (r2 ** 3 - r2 * r2 * r1)) / (r2 ** 3 - r1 ** 3)
  return { wMean, r2, r1, wPeak }
}

/** Una térmica de la rejilla en un instante (marco que deriva con el viento). */
export interface ThermalCell {
  /** celda y vida (cuántas veces ha nacido una térmica en ella) */
  i: number
  j: number
  k: number
  /** centro en el marco que deriva (m) */
  tx: number
  ty: number
  /** fuerza relativa y factor del radio (los de esta vida) */
  s: number
  rk: number
  /** nacimiento y muerte suaves (0..1) y si existe (0..1) */
  env: number
  exist: number
  /** fase de la vida (0 nace, 1 muere) y duración (s) */
  frac: number
  period: number
}

const _cell: ThermalCell = { i: 0, j: 0, k: 0, tx: 0, ty: 0, s: 0, rk: 1, env: 0, exist: 0, frac: 0, period: 1 }

/** radio máximo de una térmica (m): con él basta mirar las celdas a dos de distancia */
export const THERMAL_RMAX = 480
/** celdas que se miran alrededor del punto (a cada lado): las que puede alcanzar una térmica de 2·THERMAL_RMAX */
const REACH = 2

/**
 * Tamaño de una térmica (factor sobre el radio de Allen) según su sorteo u ∈ [0, 1): casi todas son
 * algo menores que la media y una de cada quince, el doble de ancha. La fuerza va con el tamaño
 * (`sizeStrength`). El reparto conserva el aire que sube en total: E[g²·s] ≈ 1,1, lo mismo que con
 * el sorteo uniforme de antes (0,8-1,25 de radio y 0,6-1,4 de fuerza).
 */
const sizeOf = (u: number): number => SIZE_A + SIZE_B * u + SIZE_C * u ** SIZE_P
const sizeStrength = (g: number): number => Math.pow(g, SIZE_S)
const SIZE_A = 0.58
const SIZE_B = 0.25
const SIZE_C = 1.55
const SIZE_P = 7
const SIZE_S = 0.6

/** cuánto tarda el frente de una térmica en subir de abajo arriba (y el corte, al morir), en fracción de su vida */
const RISE = 0.3
/** espesor del frente y del corte (en zi): a una altura dada la térmica llega o se va en medio minuto largo */
const FRONT = 0.3

/**
 * Cuánta térmica hay a la altura zr (= z/zi) en la fase `frac` de su vida (0 nace, 1 muere), además del
 * arranque y el final suaves de `ThermalCell.env`: nace desde el suelo (el frente sube y llega arriba al
 * 30 % de su vida) y muere desde el suelo (la fuente se agota al 70 % y el corte sube: queda una burbuja
 * que sigue subiendo sin nada debajo).
 */
export function lifeAt(frac: number, zr: number): number {
  const top = (frac / RISE) * (1 + FRONT)
  const bot = ((frac - (1 - RISE)) / RISE) * (1 + FRONT) - FRONT
  return (1 - smooth(-FRONT, 0, zr - top)) * smooth(0, FRONT, zr - bot)
}

/** La térmica de la celda (i, j) en el instante t; false si no hay (o está a cero). */
export function thermalCell(tf: ThermalField, i: number, j: number, t: number, out: ThermalCell): boolean {
  const c = THERMAL_CELL
  const h0 = hash(i, j, tf.seed, 1)
  const period = 600 + 900 * h0
  const ph = t / period + hash(i, j, tf.seed, 2)
  const k = Math.floor(ph)
  const frac = ph - k
  const tx = (i + 0.12 + 0.76 * hash(i, j, tf.seed, 4 + 7 * k)) * c
  const ty = (j + 0.12 + 0.76 * hash(i, j, tf.seed, 5 + 7 * k)) * c
  // calles: a lo largo del viento, líneas donde hay más térmicas y más fuertes, y huecos entre ellas
  let row = 0
  if (tf.street && tf.streetLen) row = tf.street * Math.cos((2 * Math.PI * (ty * (tf.dirE ?? 0) - tx * (tf.dirN ?? 1))) / tf.streetLen)
  const exist = Math.min(1, Math.max(0, (tf.fill * (1 + STREET_FILL * row) - hash(i, j, tf.seed, 3 + 7 * k)) / 0.1 + 0.5))
  if (exist <= 0) return false
  const env = smooth(0, 0.2, frac) * (1 - smooth(0.8, 1, frac))
  if (env <= 0) return false
  out.i = i
  out.j = j
  out.k = k
  out.frac = frac
  out.period = period
  out.exist = exist
  out.env = env
  out.tx = tx
  out.ty = ty
  const g = sizeOf(hash(i, j, tf.seed, 6 + 7 * k))
  out.rk = g
  out.s = sizeStrength(g) * (0.85 + 0.3 * hash(i, j, tf.seed, 7 + 7 * k)) * (1 + STREET_GAIN * row)
  return true
}

/** Una térmica para quien la dibuja o la busca (aves, ayuda de aprendiz, cúmulos). */
export interface ThermalInfo {
  /** eje en el marco fijo a la Tierra del muestreo (m este y norte) en el instante pedido */
  x: number
  y: number
  /** fuerza: multiplica al pico de Allen de cada altura (sin el suelo de debajo) */
  strength: number
  /** factor del radio de Allen */
  rk: number
  /** fase de la vida (0 nace, 1 muere), duración (s) e identificador estable de esta vida */
  frac: number
  period: number
  id: number
}

/**
 * Las térmicas vivas a menos de `radius` (m) del punto (x, y) del marco fijo a la Tierra, en el
 * instante t: las mismas que suma `sampleThermals` (mismas celdas, mismo reloj). Devuelve cuántas ha
 * escrito en `out`, de la más cercana a la más lejana (reutiliza sus objetos; como mucho `max`).
 */
export function listThermals(tf: ThermalField, x: number, y: number, radius: number, t: number, out: ThermalInfo[], max = 256): number {
  const c = THERMAL_CELL
  const mx = x - tf.vE * t
  const my = y - tf.vN * t
  const i0 = Math.floor((mx - radius) / c)
  const i1 = Math.floor((mx + radius) / c)
  const j0 = Math.floor((my - radius) / c)
  const j1 = Math.floor((my + radius) / c)
  let n = 0
  for (let j = j0; j <= j1; j++) {
    for (let i = i0; i <= i1; i++) {
      if (!thermalCell(tf, i, j, t, _cell)) continue
      const dx = _cell.tx - mx
      const dy = _cell.ty - my
      const d2 = dx * dx + dy * dy
      if (d2 > radius * radius) continue
      const o = _all[n] ?? (_all[n] = { x: 0, y: 0, strength: 0, rk: 1, frac: 0, period: 1, id: 0, d2: 0 })
      o.x = _cell.tx + tf.vE * t
      o.y = _cell.ty + tf.vN * t
      o.strength = _cell.s * _cell.env * _cell.exist * tf.gate
      o.rk = _cell.rk
      o.frac = _cell.frac
      o.period = _cell.period
      o.id = (Math.imul(i, 73856093) ^ Math.imul(j, 19349663) ^ Math.imul(_cell.k, 83492791)) >>> 0
      o.d2 = d2
      n++
    }
  }
  // las más cercanas primero
  const list = _all.slice(0, n).sort((a, b) => a.d2 - b.d2)
  const m = Math.min(n, max)
  for (let k = 0; k < m; k++) {
    const a = list[k]
    const o = out[k] ?? (out[k] = { x: 0, y: 0, strength: 0, rk: 1, frac: 0, period: 1, id: 0 })
    o.x = a.x
    o.y = a.y
    o.strength = a.strength
    o.rk = a.rk
    o.frac = a.frac
    o.period = a.period
    o.id = a.id
  }
  return m
}
const _all: Array<ThermalInfo & { d2: number }> = []

/**
 * Velocidad vertical (m/s) en el eje y a `r` metros de una térmica de `listThermals` a la altura z, con el
 * mismo perfil de Allen que `sampleThermals` (`q`: lo que calienta su suelo, 1 = campo abierto). Sin la
 * descendencia del entorno: solo la de la propia térmica (núcleo y anillo).
 */
export function thermalW(tf: ThermalField, th: ThermalInfo, r: number, z: number, q = 1): number {
  const zr = z / tf.zi
  const ztop = tf.ztop ?? tf.zi
  if (zr <= 0 || z >= 0.9 * ztop) return 0
  const life = lifeAt(th.frac, zr)
  if (life <= 0) return 0
  const p = allenProfile(tf.zi, tf.wstar, z, ztop)
  const r2 = Math.min(THERMAL_RMAX, p.r2 * th.rk)
  if (r >= 2 * r2) return 0
  return thermalAt(p, r2, r, zr, th.strength, life, 1, q, 1, _shape) * smooth(0, 15, z)
}

/** Lo que devuelve `thermalAt` además de w: el pico (m/s) y la campana del núcleo (0..1). */
interface ThermalShape {
  peak: number
  bell: number
}
const _shape: ThermalShape = { peak: 0, bell: 0 }

/**
 * Una térmica según Allen (2006): velocidad vertical (m/s) a `r` metros de su eje, con el perfil `p` de
 * esa altura, radio exterior `r2` y altura relativa `zr` (z/zi); el pico se multiplica por la fuerza `s`,
 * su nacimiento y muerte `env`, si existe `exist`, el suelo `q` y la puerta del campo `gate`. Sin la
 * descendencia del entorno. La única fórmula del perfil: la usan el aire (`sampleThermals`) y quien
 * dibuja o busca térmicas (`thermalW`). Solo para r < 2·r2.
 */
function thermalAt(p: { wMean: number }, r2: number, r: number, zr: number, s: number, env: number, exist: number, q: number, gate: number, out: ThermalShape): number {
  const ratio = r2 < 600 ? 0.0011 * r2 + 0.14 : 0.8
  const r1 = ratio * r2
  const wPeak = ((3 * p.wMean * (r2 ** 3 - r2 * r2 * r1)) / (r2 ** 3 - r1 ** 3)) * s * env * exist * q * gate
  let sh = SHAPE[0]
  for (const row of SHAPE) if (Math.abs(row[0] - ratio) < Math.abs(sh[0] - ratio)) sh = row
  const rr = r / r2
  const bell = 1 / (1 + Math.pow(Math.abs(sh[1] * rr + sh[3]), sh[2]))
  const wl = r > r1 ? (Math.PI / 6) * Math.sin(Math.PI * rr) : 0
  const wd = zr > 0.5 ? 2.5 * wl * (zr - 0.5) : 0
  const edge = 1 - smooth(1.6, 2, rr)
  out.peak = wPeak
  out.bell = bell
  return wPeak * (bell + sh[4] * rr + wd) * edge
}

/**
 * Lo que calienta el suelo bajo una térmica (1 = campo abierto, 0 = agua): su centro y cuatro puntos a
 * un radio `r2`, con `heat(dx, dy)` (desplazamientos desde el punto de muestreo, en m). La misma para el
 * aire y para quien dibuja.
 */
export function thermalHeat(heat: (dx: number, dy: number) => number, dx: number, dy: number, r2: number): number {
  return 0.4 * heat(dx, dy) + 0.15 * (heat(dx + r2, dy) + heat(dx - r2, dy) + heat(dx, dy + r2) + heat(dx, dy - r2))
}

export interface ThermalSample {
  /** velocidad vertical del aire (m/s) */
  w: number
  /** turbulencia añadida dentro de la térmica (m/s) */
  sigma: number
  /**
   * cuánto se está dentro de una térmica (0..1: 1 hasta su radio, 0 a dos radios). Ahí no hay racha
   * lenta: esa racha son los remolinos del tamaño de la capa, es decir, el aire que va hacia las
   * térmicas por abajo y sale de ellas por arriba, y en el eje de una térmica es nula; la columna va
   * con su aire (si no, el viento se llevaba al velero y dejaba la térmica atrás).
   */
  calm?: number
  /**
   * la térmica que señalaría un instructor: la mejor a mano (pico entre 1 + distancia/800 m, de las
   * celdas de alrededor; el pico de las lejanas, sin mirar el suelo que tienen debajo). Distancia a su
   * eje (m), su radio (m) y su pico (m/s); −1 si no hay. No cambia el aire: solo lo que se señala.
   */
  dist: number
  radius: number
  peak: number
  /** hacia dónde queda su eje (m, este y norte) */
  de: number
  dn: number
}

/**
 * Velocidad vertical de las térmicas en el punto (x este, y norte: metros en un marco fijo a la
 * Tierra) a la altura z sobre el suelo, en el instante t (s). `heat(dx, dy)`: cuánto calienta el
 * suelo a (dx, dy) del punto, relativo al campo abierto (0 = agua).
 */
export function sampleThermals(tf: ThermalField, x: number, y: number, z: number, t: number, heat: ((dx: number, dy: number) => number) | null, out: ThermalSample): ThermalSample {
  out.w = 0
  out.sigma = 0
  out.calm = 0
  out.dist = -1
  out.radius = 0
  out.peak = 0
  out.de = 0
  out.dn = 0
  const zr = z / tf.zi
  const ztop = tf.ztop ?? tf.zi
  if (zr <= 0 || z >= 0.9 * ztop) return out
  const p = allenProfile(tf.zi, tf.wstar, z, ztop)
  const c = THERMAL_CELL
  // marco que deriva con el viento; a esta altura el eje de todas va desplazado lo mismo (cizalladura)
  thermalLean(tf, z, _lean)
  const mx = x - tf.vE * t - _lean.e
  const my = y - tf.vN * t - _lean.n
  const ci = Math.floor(mx / c)
  const cj = Math.floor(my / c)
  const low = smooth(0, 15, z)
  let sum = 0
  let core = 0
  let calm = 0
  let best = Infinity
  let bestScore = -Infinity
  for (let j = cj - REACH; j <= cj + REACH; j++) {
    for (let i = ci - REACH; i <= ci + REACH; i++) {
      if (!thermalCell(tf, i, j, t, _cell)) continue
      const { exist, tx, ty, s } = _cell
      // (nace y muere desde el suelo: a esta altura puede no haber llegado o haberse ido ya)
      const env = _cell.env * lifeAt(_cell.frac, zr)
      if (env <= 0) continue
      const r2 = Math.min(THERMAL_RMAX, p.r2 * _cell.rk)
      const dx = tx - mx
      const dy = ty - my
      const r = Math.hypot(dx, dy)
      const ratio = r2 < 600 ? 0.0011 * r2 + 0.14 : 0.8
      const r1 = ratio * r2
      if (r > 2 * r2) {
        // (la que se señala: su pico sin mirar el suelo)
        const far = ((3 * p.wMean * (r2 ** 3 - r2 * r2 * r1)) / (r2 ** 3 - r1 ** 3)) * s * env * exist * tf.gate
        const score = far / (1 + r / 800)
        if (score > bestScore) {
          bestScore = score
          best = r
          out.radius = r2
          out.peak = far
          out.de = dx
          out.dn = dy
        }
        continue
      }
      const q = heat ? thermalHeat(heat, dx, dy, r2) : 1
      sum += thermalAt(p, r2, r, zr, s, env, exist, q, tf.gate, _shape)
      core = Math.max(core, _shape.bell * env * exist)
      calm = Math.max(calm, (1 - smooth(1, 2, r / r2)) * Math.min(1, 2 * env * exist * q * tf.gate))
      const wPeak = _shape.peak
      const score = wPeak / (1 + r / 800)
      if (score > bestScore) {
        bestScore = score
        best = r
        out.radius = r2
        out.peak = wPeak
        out.de = dx
        out.dn = dy
      }
    }
  }
  // descendencia del entorno: compensa la masa que sube por las térmicas
  const frac = Math.min(0.5, (Math.PI * p.r2 * p.r2 * tf.fill * 0.8) / (c * c))
  const env = ((-p.wMean * frac) / (1 - frac)) * tf.gate
  out.w = (sum + env * (1 - core)) * low
  out.sigma = 0.25 * Math.abs(sum) * low
  out.calm = calm * low
  if (best < Infinity) out.dist = best
  return out
}
