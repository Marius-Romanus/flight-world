// Personas de la tripulación: public/models/crew/<id>.glb, un cuerpo humano con esqueleto (dedos
// incluidos), vestido y con todos los tocados, hecho por blender/build_crew.py. Aquí se cargan (una vez
// cada una) y se decide cómo va vestido cada tripulante según el aparato.

import { Object3D } from 'three'
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js'

// (alternados: la semilla elige uno y, si coincide con el del otro asiento, alguno de los siguientes)
export const CREW_IDS = ['m1', 'f1', 'm2', 'f2', 'm3', 'f3', 'm4'] as const
export type CrewId = (typeof CREW_IDS)[number]
/** media anchura de hombros de cada persona, de articulación a articulación (m; la imprime build_crew.py) */
export const CREW_SHOULDER: Record<CrewId, number> = { m1: 0.192, m2: 0.184, m3: 0.197, m4: 0.186, f1: 0.164, f2: 0.165, f3: 0.163 }
/** lo que ocupa el brazo por fuera de la articulación del hombro (m) */
const ARM_OUT = 0.075

type V3 = [number, number, number]
/** medidas que trae el GLB (`extras.crew` de `crew_rig`), en ejes de three: +X morro, +Y arriba, +Z derecha */
export interface CrewMeasures {
  id: string
  woman: boolean
  /** inclinación del respaldo en la postura del GLB, grados */
  back: number
  /** punto medio entre los ojos */
  eye: V3
  /** hacia dónde mira la palma de cada mano */
  palm: { l: V3; r: V3 }
  /** cuánto sobresale el muslo (con su ropa) por encima de la línea de la cadera a la rodilla, a medio muslo */
  thigh?: { l: number; r: number }
  /** suela de cada bota: apoyo del metatarso y del tacón, dirección de la suela y su normal hacia arriba */
  sole: Record<'l' | 'r', { ball: V3; heel: V3; dir: V3; up: V3 }>
}
export interface CrewAsset {
  id: CrewId
  scene: Object3D
  measures: CrewMeasures
}

const cache = new Map<CrewId, Promise<CrewAsset>>()

export function loadCrew(id: CrewId): Promise<CrewAsset> {
  let p = cache.get(id)
  if (!p) {
    p = new GLTFLoader().loadAsync(`${import.meta.env.BASE_URL}models/crew/${id}.glb`).then((g) => {
      const raw = g.scene.getObjectByName('crew_rig')?.userData?.crew
      if (typeof raw !== 'string') throw new Error(`Tripulante ${id}: el GLB no trae sus medidas`)
      return { id, scene: g.scene, measures: JSON.parse(raw) as CrewMeasures }
    })
    p.catch(() => cache.delete(id))
    cache.set(id, p)
  }
  return p
}

// ---------------------------------------------------------------------------
// Vestuario
// ---------------------------------------------------------------------------

/**
 * Cómo va la tripulación de un aparato: cabina abierta (casco con visera y micrófono, mono y guantes),
 * cerrada (auriculares, ropa de calle), planeador (gorro de sol y gafas), época (casco de cuero y
 * antiparras) o futurista (casco integral con visera). Las gafas de sol son de aviador (`glasses`) o de pasta
 * (`shades`).
 */
export type CrewStyle = 'open' | 'enclosed' | 'glider' | 'vintage' | 'future'

export interface Outfit {
  person: CrewId
  /** tocados que lleva puestos: nodos `gear_<nombre>` del GLB */
  gear: string[]
  gloves: boolean
  /** color (sRGB) de cada material `Crew_<nombre>` que cambia */
  colors: Record<string, number>
}

/** generador determinista: el mismo tripulante para la misma semilla (tráfico, otros pilotos) */
function rng(seed: number): () => number {
  let a = (seed | 0) ^ 0x9e3779b9
  return () => {
    a = (a + 0x6d2b79f5) | 0
    let t = Math.imul(a ^ (a >>> 15), 1 | a)
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}
const pick = <T>(r: () => number, list: readonly T[]): T => list[Math.min(list.length - 1, Math.floor(r() * list.length))]

// monos de vuelo (cabina abierta): [mono, ribetes]
const SUITS: [number, number][] = [
  [0x2c3542, 0x1d232c],
  [0x4a5240, 0x343a2d],
  [0x1f2124, 0x131416],
  [0x5a5f66, 0x3c4046],
  [0x27406b, 0x1a2b49],
  [0x7d2a22, 0x541b16],
  [0xc0612a, 0x3a3a3c],
]
// cascos: [casco, franja]; con los dos iguales va liso, como la mayoría de los de verdad
const HELMETS: [number, number][] = [
  [0xf3f3f1, 0xf3f3f1],
  [0xf3f3f1, 0xc8102e],
  [0x1b1c1e, 0x1b1c1e],
  [0xf3f3f1, 0x1f4fa3],
  [0x1b1c1e, 0xd0d2d4],
  [0x8a8e94, 0x8a8e94],
  [0xb3141f, 0xf3f3f1],
  [0xe8b923, 0x1b1c1e],
]
// ropa de calle: parte de arriba y pantalón
const TOPS = [0x2f4a6e, 0x8c2f2a, 0x3d5a3c, 0xd9d6cf, 0x1f2227, 0x6a7078, 0xc9a23c, 0x4a6f8f]
const TROUSERS = [0x2c3a52, 0x3b3f45, 0x7d7058, 0x1e2024, 0x5a4a3a]
// (ninguno de color carne: de lejos parecería que va sin camisa)
const GLIDER_TOPS = [0xf1efe8, 0xa9c7e6, 0xe9cf5a, 0xbfd8b4, 0x2f4a6e, 0x9aa3ab, 0xd9614a]
const HATS = [0xf2efe6, 0xf2efe6, 0xd8ccb0, 0xb9c7d4, 0xe9e2c8, 0x24304a]
const SIDCOTS: [number, number][] = [
  [0x6b5237, 0x4a3826],
  [0x7a6a4a, 0x574b34],
  [0x4d4032, 0x352c22],
]
const HARNESS = [0xb3141f, 0x24262a, 0x1f3f7a, 0x55595e, 0x24262a]
// (el primero, el verde claro de los David Clark)
const HEADSETS = [0x8fa38a, 0x8fa38a, 0x1d1f22, 0x1d1f22, 0x3b4a40, 0x7a2520, 0x25364f]
/** Gafas de sol con probabilidad `chance`: de aviador o de pasta. */
const sunglasses = (r: () => number, chance: number): string[] => {
  const k = r()
  return k < chance ? [k < chance * 0.6 ? 'glasses' : 'shades'] : []
}

/**
 * Vestuario de un tripulante. `avoid`: persona que ya ocupa el otro asiento. `room`: media anchura libre de la
 * cabina a la altura de los brazos (m); en una estrecha solo entra quien cabe de hombros.
 */
export function makeOutfit(style: CrewStyle, seed: number, avoid?: CrewId, room = Infinity): Outfit {
  const r = rng(seed)
  const others = CREW_IDS.filter((id) => id !== avoid)
  const fit = others.filter((id) => CREW_SHOULDER[id] + ARM_OUT <= room)
  const person = pick(r, fit.length ? fit : [others.reduce((a, b) => (CREW_SHOULDER[b] < CREW_SHOULDER[a] ? b : a))])
  const colors: Record<string, number> = { Harness: pick(r, HARNESS) }
  const gear: string[] = []
  let gloves = false
  switch (style) {
    case 'open': {
      const [suit, trim] = pick(r, SUITS)
      const [shell, stripe] = pick(r, HELMETS)
      Object.assign(colors, { Suit: suit, Suit2: suit, Trim: trim, Belt: trim, Helmet: shell, Stripe: stripe })
      gear.push('helmet', ...sunglasses(r, 0.8))
      gloves = true
      break
    }
    case 'enclosed': {
      const top = pick(r, TOPS)
      Object.assign(colors, { Suit: top, Trim: shade(top, 0.72), Suit2: pick(r, TROUSERS), Belt: r() < 0.5 ? 0x231a12 : 0x15161a })
      Object.assign(colors, { Headset: pick(r, HEADSETS), Cap: pick(r, TOPS), Boot: r() < 0.5 ? 0x2a2018 : 0x1a1b1e })
      gear.push('headset')
      if (r() < 0.45) gear.push('cap')
      gear.push(...sunglasses(r, 0.6))
      gloves = r() < 0.2
      break
    }
    case 'glider': {
      const top = pick(r, GLIDER_TOPS)
      Object.assign(colors, { Suit: top, Trim: shade(top, 0.82), Suit2: pick(r, [0x8a7a5c, 0x3a4658, 0x55595e, 0x9a8f78]), Belt: 0x3a2a1c })
      Object.assign(colors, { Cap: pick(r, HATS), Boot: pick(r, [0x8a8478, 0x3a3026, 0x1f2023]), Sole: 0xd8d4cc, Harness: pick(r, [0x55595e, 0x1f3f7a, 0x24262a]) })
      // (el gorro de tela de los veleros; alguno, con gorra)
      gear.push(r() < 0.78 ? 'sunhat' : 'cap', ...sunglasses(r, 0.9))
      break
    }
    case 'vintage': {
      const [suit, trim] = pick(r, SIDCOTS)
      Object.assign(colors, { Suit: suit, Suit2: suit, Trim: trim, Belt: trim, Glove: 0x3a2618, GlovePalm: 0x4a3222, Boot: 0x35241a })
      Object.assign(colors, { Harness: pick(r, [0x8c7b5a, 0x6a5a40]), Shirt: 0xe6dfcf })
      gear.push('leather')
      gloves = true
      break
    }
    case 'future': {
      const dark = r() < 0.6
      const suit = dark ? 0x1b1d22 : 0xe6e6e2
      const accent = pick(r, [0xe8b923, 0x19b5c8, 0xd2331f, 0x8a3fd0])
      // (el casco, como los de fibra de carbono de verdad: negro brillante; con el mono claro, plata o blanco)
      const helmet = dark ? 0x15171a : accent === 0x19b5c8 ? 0xf2f2f0 : 0xb4b8be
      Object.assign(colors, { Suit: suit, Suit2: suit, Trim: accent, Belt: accent, Zip: accent, Helmet: helmet, Harness: 0x24262a })
      gear.push('full')
      gloves = true
      break
    }
  }
  return { person, gear, gloves, colors }
}

function shade(c: number, k: number): number {
  return (Math.round(((c >> 16) & 255) * k) << 16) | (Math.round(((c >> 8) & 255) * k) << 8) | Math.round((c & 255) * k)
}
