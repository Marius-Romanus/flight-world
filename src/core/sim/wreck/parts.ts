// Despiece estructural para la simulación de accidentes: el del autogiro y, por datos, el de un
// aparato de ala fija (`WingWreck`: alas en dos tramos, botalón, deriva, estabilizador, cúpula y tren).
//
// Cada pieza es un sólido rígido que puede ir unido a su "padre" (unión rígida
// que se rompe por fuerza o por momento flector) o, en el caso de rotor, hélice
// y ruedas, a un eje que gira libre (unión de revolución que se rompe por fuerza).
// Las cifras son las de un biplaza tipo MTOsport / ELA: palas de aluminio
// extruido de 8,4 m, hélice tripala de material compuesto de 1,72 m, tren de
// ballesta y botalón de aluminio.
//
// Coordenadas del modelo (igual que el GLB): x adelante, y arriba, z derecha,
// origen en el origen del modelo (el CG está en `MODEL_CG`, de sim/airframe.ts).

import { Vector3 } from 'three'
import { MODEL_CG as CG } from '../airframe.ts'

/**
 * Geometría de respaldo del despiece, para lo que el modelo 3D o la ficha no digan: buje, hélice y
 * rueda de morro del tándem abierto genérico (las de su ficha, families/gyro/sim/airframes.ts).
 */
export const WRECK_GEOM = {
  hub: new Vector3(-0.25, 1.7, 0),
  prop: new Vector3(-1.5, 0.25, 0),
  propRadius: 0.86,
  noseWheel: new Vector3(1.6, -1.05, 0),
}
const GEOM = WRECK_GEOM

/** Grupo rígido del modelo 3D del que sale la geometría de la pieza. */
export type PartGroup = 'airframe' | 'rotor' | 'prop' | 'wheelL' | 'wheelR' | 'wheelN'

export interface PartDef {
  id: string
  /** nombre para mensajes (con artículo) */
  name: string
  group: PartGroup
  /** padre en la unión rígida (null = raíz de su cuerpo) */
  parent: string | null
  mass: number
  /** resistencia de la unión con el padre: fuerza (N) y momento flector (N·m) */
  fMax: number
  mMax: number
  /** tiempo de respuesta estructural (s): filtra los picos de impulso de un contacto rígido */
  tau: number
  /** punto de unión con el padre (coordenadas del modelo) */
  attach: Vector3
  /** área de resistencia aerodinámica (m²) */
  cdA: number
  friction: number
  restitution: number
  /** se abolla / dobla con los golpes (rigidez de abollado, N·s por metro de hundimiento) */
  dent?: { k: number; radius: number; max: number }
  /** material, para chispas y sonido */
  material: 'composite' | 'metal' | 'rubber'
  /** superficie que sustenta (alas, estabilizador, deriva): la física de los restos le calcula su fuerza */
  aero?: PanelAero
  /**
   * Flexión de un ala: resistencia distinta hacia arriba (`mMax`) y hacia abajo (`mMax`·`down`) alrededor
   * de `axis` (modelo: momento de la unión sobre la pieza · axis > 0 ⇔ el ala se dobla hacia arriba), y
   * `chord` veces `mMax` en el plano del ala y a torsión (mucho más rígida que en flexión).
   */
  bend?: { axis: Vector3; down: number; chord: number }
}

/**
 * Sustentación de una pieza en los restos: placa con perfil (recta de sustentación hasta la pérdida y
 * placa plana más allá, a cualquier ángulo), con la normal en Y (alas, estabilizador) o en Z (deriva) del
 * modelo y la cuerda en X. `zc`: distancia del centro aerodinámico al plano de simetría (con signo); si
 * falta, la fuerza va al centro de masas de la pieza.
 */
export interface PanelAero {
  normal: 'y' | 'z'
  area: number
  /** pendiente de sustentación del ala finita (1/rad) */
  a: number
  /** sustentación con el eje del fuselaje sin ángulo (calado y curvatura incluidos) y sus topes */
  cl0: number
  clMax: number
  clMin: number
  cd0: number
  aspect: number
  zc?: number
  /** x del centro aerodinámico (cuarto de la cuerda); si falta, el del centro de masas */
  xc?: number
  /**
   * cuerda ahí (m): con ella el centro de presión se va hacia atrás con el ángulo, del cuarto de la
   * cuerda con el aire de frente a la mitad de lado y a tres cuartos con el aire al revés
   */
  chord?: number
}

/**
 * Zonas del modelo 3D de un aparato de ala fija (coordenadas del modelo, medidas en el GLB): qué
 * triángulo es ala, cola, deriva, estabilizador o fuselaje. Lo que no sea nada de eso es el fuselaje.
 */
export interface WingZones {
  /** más afuera que esto (|z|), entre x0 y x1 y por encima de yMin, es ala */
  rootZ: number
  x0: number
  x1: number
  yMin: number
  /** corte entre el tramo interior y el exterior del ala (|z|): donde empieza el alerón */
  cutZ: number
  /** todo lo que queda por detrás es el botalón de cola (y lo que lleva) */
  tailCutX: number
  /** deriva: por detrás de x y por encima de yMin */
  fin: { x: number; yMin: number }
  /** estabilizador: por detrás de x, por encima de yMin y más afuera que zMin */
  stab: { x: number; yMin: number; zMin: number }
  /** tramos (x) para descomponer el fuselaje en cascos convexos */
  podSlabs: number[]
}

/**
 * Despiece de un aparato de ala fija (lo da su modelo de vuelo en `wreckSpec()`, con las cifras del
 * momento: el agua de las alas cambia su masa).
 */
export interface WingWreck {
  zones: WingZones
  /** semienvergadura (m) y cuerda a una distancia del plano de simetría */
  semispan: number
  chord: (y: number) => number
  /** x del borde de ataque a una distancia del plano de simetría */
  le: (y: number) => number
  /** masa de cada semiala en seco (kg), agua que lleva ahora cada una y entre qué distancias va */
  wingMass: number
  water: number
  waterSpan: [number, number]
  /** botalón de cola (sin deriva ni estabilizador), deriva con su timón, estabilizador con el de profundidad, cúpula */
  boomMass: number
  finMass: number
  stabMass: number
  canopyMass: number
  /** masa máxima y factores de carga límite: con ellos y el 1,5 de la norma se dimensiona el larguero */
  mtow: number
  /** masa máxima de las partes que no sustentan (kg): la del cálculo del larguero */
  mnlp: number
  gPos: number
  gNeg: number
  /** perfil del ala en ejes del fuselaje (ver `PanelAero`) */
  wing: { a: number; cl0: number; clMax: number; clMin: number; cd0: number; aspect: number }
  stab: { area: number; a: number; aspect: number }
  fin: { area: number; a: number; aspect: number }
  /** asiento del piloto (modelo): donde se mide la deceleración */
  seat: Vector3
  /** punto de apoyo de la rueda principal (modelo): ahí va el tren */
  wheel: Vector3
}

export interface JointDef {
  id: string
  name: string
  /** pieza del cuerpo "fijo" (fuselaje) */
  a: string
  /** pieza que gira (raíz de su propio cuerpo) */
  b: string
  /** ancla y eje en coordenadas del modelo (se rellenan al empezar el accidente) */
  anchor: Vector3
  axis: Vector3
  fMax: number
  tau: number
}

const R = 4.2 // radio del rotor
export const BLADE_ROOT = 0.35
/** límites radiales de los tramos de pala (rotura a lo largo de la envergadura) */
export const BLADE_CUTS = [BLADE_ROOT, 1.6, 2.9, R]
export const PROP_HUB_R = 0.13
export const PROP_BLADES = 3

/**
 * Lo que cambia del despiece entre aparatos: rotor (radio, palas, masa de cada pala,
 * inercia y vueltas de crucero) y hélice (palas y radio). Todo lo demás (fuselaje,
 * tren, cola) es el del genérico.
 */
export interface WreckSpec {
  rotorR: number
  blades: number
  bladeMass: number
  rotorInertia: number
  /** vueltas de crucero del rotor (rad/s) */
  rotorOmega0: number
  propBlades: number
  propR: number
  /** coeficiente de potencia de la hélice a punto fijo (P/ρn³D⁵) */
  propCp0: number
  zones?: WreckZones
  /** ala fija: sin rotor ni hélice ni ruedas que giren (sus cifras de rotor y hélice no cuentan) */
  wing?: WingWreck
}
export const GENERIC_WRECK: WreckSpec = {
  rotorR: R,
  blades: 2,
  bladeMass: 12.7,
  rotorInertia: 165,
  rotorOmega0: (352 * 2 * Math.PI) / 60,
  propBlades: PROP_BLADES,
  propR: 0.86,
  propCp0: 0.0823,
}
/** nombres de las palas del rotor (blade{A,B,C}{tramo}) */
export const BLADE_SIDES = ['A', 'B', 'C', 'D'] as const
/** palas del rotor de un despiece */
export const bladeSides = (spec: WreckSpec) => BLADE_SIDES.slice(0, spec.blades)
/** cortes de pala para un rotor de radio `r` (los del genérico, en proporción) */
export function bladeCuts(r: number): number[] {
  return r === R ? BLADE_CUTS : [BLADE_ROOT, (1.6 * r) / R, (2.9 * r) / R, r]
}

/** Plano de rotura del botalón (todo lo que queda por detrás es "cola"). */
export const TAIL_CUT_X = -2.75

/**
 * Zonas del fuselaje para trocear el GLB en piezas (coordenadas del modelo) y dónde se
 * unen a la góndola. Las del genérico valen para los ELA; el Cierva tiene las suyas
 * ('wreck' en su ficha de airframes.ts).
 */
export interface WreckZones {
  /** todo lo que queda por detrás es la cola */
  tailCutX: number
  /** patas del tren principal: x entre x0 y x1, por debajo de yMax y más afuera que zMin; raíz de la izquierda */
  gear: { x0: number; x1: number; yMax: number; zMin: number; attach: Vector3 }
  /** mástil o pilón: x entre x0 y x1, por encima de yMin y más adentro que zMax; su pie */
  mast: { x0: number; x1: number; yMin: number; zMax: number; attach: Vector3 }
  /** tramos (x) para descomponer la góndola en cascos convexos */
  podSlabs: number[]
  /** rueda de cola en vez de rueda de morro (nombres de las piezas y su unión) */
  tailWheel?: Vector3
}
export const GENERIC_ZONES: WreckZones = {
  tailCutX: TAIL_CUT_X,
  gear: { x0: -1.0, x1: 0.3, yMax: -0.4, zMin: 0.45, attach: new Vector3(-0.4, -0.74, -0.45) },
  mast: { x0: -0.62, x1: -0.02, yMin: 0.4, zMax: 0.2, attach: new Vector3(-0.38, 0.4, 0) },
  podSlabs: [TAIL_CUT_X, -1.75, -1.36, -0.62, 0.15, 0.85, 1.5, 9],
}

function v(x: number, y: number, z: number): Vector3 {
  return new Vector3(x, y, z)
}

/**
 * Lista de piezas. Masas para 395 kg (solo); la góndola absorbe la diferencia
 * con pasajero. Resistencias aproximadas:
 *  - palas: momento flector de rotura ~3 kN·m en la raíz (la pala de aluminio se
 *    dobla y se parte en cuanto muerde el suelo girando),
 *  - mástil: tubo de acero inoxidable 100×80, ~9 kN·m en el pie,
 *  - tren: ballesta de composite, ~17 kN por rueda (aguanta tomas firmes de 3 m/s),
 *  - cola: ~6 kN / 4 kN·m en el botalón.
 */
export function makePartDefs(spec: WreckSpec = GENERIC_WRECK): PartDef[] {
  if (spec.wing) return makeWingPartDefs(spec.wing)
  const defs: PartDef[] = []
  const add = (d: Partial<PartDef> & Pick<PartDef, 'id' | 'name' | 'group' | 'mass'>) =>
    defs.push({
      parent: null,
      fMax: Infinity,
      mMax: Infinity,
      tau: 0.02,
      attach: v(0, 0, 0),
      cdA: 0.05,
      friction: 0.55,
      restitution: 0.08,
      material: 'metal',
      ...d,
    })

  // --- fuselaje ---
  const zn = spec.zones ?? GENERIC_ZONES
  const ga = zn.gear.attach
  const tw = zn.tailWheel
  // el Cierva (zonas propias): fuselaje de tubo de acero entelado, pilón de cuatro patas y tren de amortiguadores largos
  const big = spec.zones !== undefined
  add({ id: 'pod', name: big ? 'el fuselaje' : 'la góndola', group: 'airframe', mass: 0, cdA: big ? 1.6 : 1.1, friction: 0.5, material: big ? 'metal' : 'composite', dent: { k: 5200, radius: 0.45, max: 0.32 } })
  add({ id: 'mast', name: big ? 'el pilón del rotor' : 'el mástil', group: 'airframe', parent: 'pod', mass: 14, fMax: 42000 * (big ? 1.3 : 1), mMax: 10000 * (big ? 1.3 : 1), tau: 0.06, attach: zn.mast.attach.clone(), cdA: 0.12, dent: { k: 9000, radius: 0.3, max: 0.12 } })
  add({ id: 'tail', name: 'la cola', group: 'airframe', parent: 'pod', mass: big ? 22 : 9, fMax: 6500 * (big ? 1.5 : 1), mMax: 4200 * (big ? 1.5 : 1), tau: 0.03, attach: v(zn.tailCutX, big ? 0 : -0.6, 0), cdA: big ? 1.0 : 0.6, friction: 0.5, material: big ? 'metal' : 'composite', dent: { k: 2500, radius: 0.35, max: 0.2 } })
  add({ id: 'gearL', name: 'la pata izquierda del tren', group: 'airframe', parent: 'pod', mass: big ? 14 : 6, fMax: 17000 * (big ? 1.6 : 1), mMax: 7000 * (big ? 1.6 : 1), tau: 0.05, attach: ga.clone(), cdA: 0.12, material: big ? 'metal' : 'composite', dent: { k: 4000, radius: 0.3, max: 0.15 } })
  add({ id: 'gearR', name: 'la pata derecha del tren', group: 'airframe', parent: 'pod', mass: big ? 14 : 6, fMax: 17000 * (big ? 1.6 : 1), mMax: 7000 * (big ? 1.6 : 1), tau: 0.05, attach: v(ga.x, ga.y, -ga.z), cdA: 0.12, material: big ? 'metal' : 'composite', dent: { k: 4000, radius: 0.3, max: 0.15 } })
  add({ id: 'noseFork', name: tw ? 'la horquilla de la rueda de cola' : 'la horquilla de morro', group: 'wheelN', parent: 'pod', mass: 2, fMax: 8500, mMax: 2200, tau: 0.04, attach: tw ? v(tw.x, tw.y + 0.25, 0) : v(GEOM.noseWheel.x, -0.6, 0), cdA: 0.04 })

  // --- ruedas (cada una es un cuerpo que gira sobre su eje) ---
  add({ id: 'wheelL', name: 'la rueda izquierda', group: 'wheelL', mass: 4.5, cdA: 0.05, friction: 0.95, restitution: 0.25, material: 'rubber' })
  add({ id: 'wheelR', name: 'la rueda derecha', group: 'wheelR', mass: 4.5, cdA: 0.05, friction: 0.95, restitution: 0.25, material: 'rubber' })
  add({ id: 'wheelN', name: tw ? 'la rueda de cola' : 'la rueda de morro', group: 'wheelN', mass: 2.5, cdA: 0.04, friction: 0.95, restitution: 0.25, material: 'rubber' })

  // --- rotor: buje + 2 (o 3) palas de 3 tramos ---
  // inercia polar resultante ≈ 165 kg·m² (la del modelo de vuelo)
  add({ id: 'rotorHub', name: 'el buje del rotor', group: 'rotor', mass: spec.blades > 2 ? 18 : 6, cdA: 0.05 })
  const bladeMass = spec.bladeMass
  const cuts = bladeCuts(spec.rotorR)
  const span = spec.rotorR - BLADE_ROOT
  // las palas de madera y tela del Cierva aguantan algo menos que las de aluminio extruido
  const mScale = spec.blades > 2 ? 0.8 : 1
  for (const side of bladeSides(spec)) {
    for (let k = 0; k < 3; k++) {
      const r0 = cuts[k]
      const r1 = cuts[k + 1]
      add({
        id: `blade${side}${k}`,
        name: k === 0 ? 'una pala del rotor' : 'un trozo de pala',
        group: 'rotor',
        parent: k === 0 ? 'rotorHub' : `blade${side}${k - 1}`,
        mass: (bladeMass * (r1 - r0)) / span,
        // raíz más fuerte; la punta, perfil fino de pared delgada
        fMax: Infinity,
        mMax: [3000, 1800, 1100][k] * mScale,
        // la pala es flexible: el primer modo de flexión filtra los golpes cortos
        tau: 0.05,
        // el punto de unión real se coloca al crear el accidente (dirección de la pala)
        attach: v(side === 'A' ? r0 : -r0, 0, 0),
        cdA: 0.2 * (r1 - r0) * 0.9,
        friction: 1.1, // la pala "ara" la tierra: mucho más que fricción de deslizamiento
        restitution: 0.05,
        dent: { k: 900, radius: 0.7, max: 0.35 },
      })
    }
  }

  // --- hélice tripala (bipala de madera en el Cierva) ---
  add({ id: 'propHub', name: 'el buje de la hélice', group: 'prop', mass: 1.6, cdA: 0.03 })
  const wood = spec.propR > 1
  for (let k = 0; k < spec.propBlades; k++) {
    add({ id: `prop${k}`, name: 'una pala de la hélice', group: 'prop', parent: 'propHub', mass: wood ? 3.5 : 0.7, mMax: wood ? 900 : 320, tau: 0.015, cdA: wood ? 0.09 : 0.04, friction: 0.8, restitution: 0.05, material: 'composite' })
  }
  return defs
}

/** Ejes con giro libre. Anclas/ejes se rellenan al empezar (dependen de la posición del rotor). */
export function makeJointDefs(zones?: WreckZones, wing?: WingWreck): JointDef[] {
  // (el ala fija no lleva nada que gire libre: la rueda va con su pata)
  if (wing) return []
  return [
    { id: 'rotor', name: 'la cabeza del rotor', a: 'mast', b: 'rotorHub', anchor: GEOM.hub.clone(), axis: v(0, 1, 0), fMax: 45000, tau: 0.01 },
    { id: 'prop', name: 'el eje de la hélice', a: 'pod', b: 'propHub', anchor: GEOM.prop.clone(), axis: v(1, 0, 0), fMax: 14000, tau: 0.01 },
    { id: 'axleL', name: 'el eje de la rueda izquierda', a: 'gearL', b: 'wheelL', anchor: v(-0.4, -0.86, -0.95), axis: v(0, 0, 1), fMax: 16000, tau: 0.04 },
    { id: 'axleR', name: 'el eje de la rueda derecha', a: 'gearR', b: 'wheelR', anchor: v(-0.4, -0.86, 0.95), axis: v(0, 0, 1), fMax: 16000, tau: 0.04 },
    { id: 'axleN', name: zones?.tailWheel ? 'el eje de la rueda de cola' : 'el eje de la rueda de morro', a: 'noseFork', b: 'wheelN', anchor: v(1.6, -0.89, 0), axis: v(0, 0, 1), fMax: 9000, tau: 0.04 },
  ]
}

/**
 * Pieza de fuselaje a la que pertenece un triángulo (centroide en coordenadas del
 * modelo). `node` = nombre del nodo del GLB del que viene.
 */
export function classifyAirframe(x: number, y: number, z: number, node: string, zn: WreckZones = GENERIC_ZONES): string {
  if (/^pilot|^stick|^windscreen|^eye/.test(node)) return 'pod'
  if (node === 'rudder') return 'tail'
  if (node === 'rotor_head') return 'mast'
  if (x < zn.tailCutX) return 'tail'
  const m = zn.mast
  if (x > m.x0 && x < m.x1 && y > m.yMin && Math.abs(z) < m.zMax) return 'mast'
  const g = zn.gear
  if (y < g.yMax && x > g.x0 && x < g.x1 && Math.abs(z) > g.zMin) return z < 0 ? 'gearL' : 'gearR'
  return 'pod'
}

/** Masa y centro de masas objetivo del conjunto (para cuadrar la góndola). */
export function podMassProperties(defs: PartDef[], totalMass: number, partCom: Map<string, Vector3>, minPod = 150): { mass: number; com: Vector3 } {
  let m = 0
  const s = new Vector3()
  for (const d of defs) {
    if (d.id === 'pod') continue
    const c = partCom.get(d.id)
    if (!c) continue
    m += d.mass
    s.addScaledVector(c, d.mass)
  }
  const mPod = Math.max(minPod, totalMass - m)
  // CG del conjunto = CG del modelo de vuelo
  const com = CG.clone().multiplyScalar(totalMass).sub(s).multiplyScalar(1 / mPod)
  return { mass: mPod, com }
}

// ---------------------------------------------------------------------------------------------
// Ala fija
// ---------------------------------------------------------------------------------------------

/** Piezas del ala izquierda (z < 0) y derecha: tramo interior (0) y exterior (1). */
export const WING_PARTS = ['wingL0', 'wingL1', 'wingR0', 'wingR1'] as const

const G0 = 9.80665

/**
 * Reparto de una semiala en sus dos tramos, como lo ve la física de los restos: superficie de cada uno
 * y distancia al plano de simetría de su centro de superficie (donde se aplica su sustentación), y masa
 * seca y su centro (la masa va con la cuerda: el larguero y el revestimiento son más gruesos donde el
 * ala es más ancha). `zc` y `zm` en metros desde el plano de simetría.
 */
export function wingPanels(w: WingWreck): Array<{ area: number; zc: number; mass: number; zm: number }> {
  const z = w.zones
  const out: Array<{ area: number; zc: number; mass: number; zm: number }> = []
  // superficie expuesta (de la raíz a la punta): la del fuselaje no se suelta con el ala
  const total = integrate(w, z.rootZ, w.semispan, (y) => w.chord(y))
  for (const [a, b] of [[z.rootZ, z.cutZ], [z.cutZ, w.semispan]]) {
    const area = integrate(w, a, b, (y) => w.chord(y))
    const zc = integrate(w, a, b, (y) => y * w.chord(y)) / area
    out.push({ area, zc, mass: (w.wingMass * area) / total, zm: zc })
  }
  return out
}

function integrate(w: WingWreck, a: number, b: number, f: (y: number) => number): number {
  const n = 40
  let s = 0
  for (let i = 0; i < n; i++) {
    const y = a + ((i + 0.5) * (b - a)) / n
    s += f(y)
  }
  return (s * (b - a)) / n
}

/**
 * Momento flector de rotura (N·m) en la raíz del ala (`station` 0) y en el corte entre tramos (1), hacia
 * arriba y hacia abajo. Es el que aguanta el larguero dimensionado como pide la norma (CS 22.301/303:
 * cargas límite × 1,5 de seguridad = cargas últimas) a la masa máxima: la sustentación de los tramos de
 * fuera de esa estación, repartida como la reparte la física de los restos (proporcional a la superficie,
 * en el centro de cada tramo), menos el alivio del peso del propio ala, todo por n_último·g. El corte
 * exterior lleva un 20 % más: la norma también pide rigidez a torsión y espesores mínimos, y el larguero
 * de un velero de fibra va sobrado fuera de la raíz (las roturas en vuelo empiezan casi siempre en ella).
 */
export function wingStrength(w: WingWreck): { root: [number, number]; cut: [number, number] } {
  const panels = wingPanels(w)
  const totalArea = panels[0].area + panels[1].area
  // lo que lleva cada semiala en el caso del cálculo: la mitad de lo que no sustenta y ella misma, en seco
  // (el estabilizador lleva poco: se desprecia; el agua, en las alas, descarga la raíz)
  const half = w.mnlp / 2 + w.wingMass
  const moment = (from: number, list: typeof panels) =>
    list.reduce((m, p) => m + (half * (p.area / totalArea) * (p.zc - from) - p.mass * (p.zm - from)) * G0, 0)
  const mRoot = moment(w.zones.rootZ, panels)
  const mCut = moment(w.zones.cutZ, [panels[1]]) * 1.2
  const up = 1.5 * w.gPos
  const down = 1.5 * Math.abs(w.gNeg)
  return { root: [mRoot * up, mRoot * down], cut: [mCut * up, mCut * down] }
}

/**
 * Piezas de un aparato de ala fija. Resistencias:
 *  - alas: momento de rotura de `wingStrength` (arriba; abajo, en proporción a los factores de carga
 *    negativo y positivo), cortante de sobra (el larguero rompe por flexión), en el plano del ala y a
 *    torsión 3 veces más;
 *  - botalón de cola: ~9 kN·m (un tubo de fibra de vidrio de ~25 cm a 2 m del ala; las cargas de cola
 *    de la norma dan 4-6 kN·m de límite), 20 kN;
 *  - deriva sobre el botalón: ~3 kN·m; estabilizador en T sobre la deriva: ~2 kN·m (sus cargas de
 *    maniobra y de ráfaga de la norma × 1,5, con margen);
 *  - cúpula: bisagras y cierres, ~3 kN o ~0,8 kN·m;
 *  - tren: pata y caja de la rueda, ~28 kN (una toma de unos 3,5 m/s con todo el peso sobre ella).
 * Son estimaciones de orden de magnitud: los fabricantes no publican las de las uniones.
 */
export function makeWingPartDefs(w: WingWreck): PartDef[] {
  const defs: PartDef[] = []
  const z = w.zones
  const add = (d: Partial<PartDef> & Pick<PartDef, 'id' | 'name' | 'group' | 'mass'>) =>
    defs.push({ parent: null, fMax: Infinity, mMax: Infinity, tau: 0.02, attach: v(0, 0, 0), cdA: 0.05, friction: 0.55, restitution: 0.08, material: 'composite', ...d })
  add({ id: 'pod', name: 'el fuselaje', group: 'airframe', mass: 0, cdA: 0.25, friction: 0.45, dent: { k: 4200, radius: 0.4, max: 0.25 } })
  const st = wingStrength(w)
  const panels = wingPanels(w)
  // agua: en el tramo interior lo que caiga dentro de él, el resto en el exterior
  const [w0, w1] = w.waterSpan
  const inner = w0 >= z.cutZ ? 0 : Math.max(0, Math.min(1, (z.cutZ - w0) / Math.max(0.01, w1 - w0)))
  const water = [w.water * inner, w.water * (1 - inner)]
  const yRoot = (z.yMin + 0.1) // (altura del ala en la raíz: el punto de unión, la x la da la cuerda)
  const xMid = (z.x0 + z.x1) / 2
  for (const side of ['L', 'R'] as const) {
    const sg = side === 'L' ? -1 : 1
    for (const k of [0, 1] as const) {
      const p = panels[k]
      const [mu, md] = k === 0 ? st.root : st.cut
      add({
        id: `wing${side}${k}`,
        name: k === 0 ? (side === 'L' ? 'el ala izquierda' : 'el ala derecha') : side === 'L' ? 'la punta del ala izquierda' : 'la punta del ala derecha',
        group: 'airframe',
        parent: k === 0 ? 'pod' : `wing${side}0`,
        mass: p.mass + water[k],
        fMax: 6 * mu / Math.max(1, p.zc - z.rootZ),
        mMax: mu,
        // (el ala es flexible: su primer modo de flexión filtra los golpes cortos)
        tau: 0.06,
        attach: v(xMid, yRoot, sg * (k === 0 ? z.rootZ : z.cutZ)),
        cdA: 0,
        friction: 0.6,
        restitution: 0.05,
        aero: { normal: 'y', area: p.area, a: w.wing.a, cl0: w.wing.cl0, clMax: w.wing.clMax, clMin: w.wing.clMin, cd0: w.wing.cd0, aspect: w.wing.aspect, zc: sg * p.zc, xc: w.le(p.zc) - 0.25 * w.chord(p.zc), chord: w.chord(p.zc) },
        bend: { axis: v(sg, 0, 0), down: md / mu, chord: 3 },
        dent: { k: 1500, radius: 0.5, max: 0.2 },
      })
    }
  }
  add({ id: 'boom', name: 'el botalón de cola', group: 'airframe', parent: 'pod', mass: w.boomMass, fMax: 20000, mMax: 9000, tau: 0.04, attach: v(z.tailCutX, 0.1, 0), cdA: 0.08, dent: { k: 2200, radius: 0.3, max: 0.15 } })
  add({
    id: 'fin',
    name: 'la deriva',
    group: 'airframe',
    parent: 'boom',
    mass: w.finMass,
    fMax: 9000,
    mMax: 3000,
    tau: 0.03,
    attach: v(z.fin.x - 0.3, z.fin.yMin, 0),
    cdA: 0,
    aero: { normal: 'z', area: w.fin.area, a: w.fin.a, cl0: 0, clMax: 1.1, clMin: -1.1, cd0: 0.012, aspect: w.fin.aspect },
  })
  add({
    id: 'hstab',
    name: 'el estabilizador',
    group: 'airframe',
    parent: 'fin',
    mass: w.stabMass,
    fMax: 7000,
    mMax: 2000,
    tau: 0.03,
    attach: v(z.stab.x - 0.2, z.stab.yMin, 0),
    cdA: 0,
    aero: { normal: 'y', area: w.stab.area, a: w.stab.a, cl0: 0, clMax: 1.1, clMin: -1.1, cd0: 0.012, aspect: w.stab.aspect },
  })
  // la cúpula aguanta su propio peso a la carga última con holgura (la norma pide que no se abra en vuelo);
  // el tren, unas 7 veces el peso máximo en el pico de un toque seco (rueda con amortiguador): una toma
  // normal no lo rompe y una de 4–5 m/s, sí
  const canopyF = Math.max(3000, w.canopyMass * 9.80665 * 1.5 * w.gPos * 2.5)
  const gearF = w.mtow * 9.80665 * 7
  add({ id: 'canopy', name: 'la cúpula', group: 'airframe', parent: 'pod', mass: w.canopyMass, fMax: canopyF, mMax: canopyF * 0.5, tau: 0.02, attach: v(1.0, 0.45, 0), cdA: 0.08 })
  add({ id: 'gear', name: 'el tren', group: 'airframe', parent: 'pod', mass: 9, fMax: gearF, mMax: gearF * 0.2, tau: 0.05, attach: v(w.wheel.x, w.wheel.y + 0.3, 0), cdA: 0.03, friction: 0.12, restitution: 0.2, material: 'rubber' })
  return defs
}

/**
 * Pieza de un aparato de ala fija a la que pertenece un triángulo (centroide, coordenadas del modelo).
 * `node`: nombre del nodo de primer nivel del GLB (alerones, aerofrenos y flaps van con su tramo de ala;
 * el timón de profundidad, con el estabilizador; el de dirección, con la deriva).
 */
export function classifyWing(x: number, y: number, z: number, node: string, zn: WingZones): string {
  const side = z < 0 ? 'L' : 'R'
  const seg = Math.abs(z) < zn.cutZ ? 0 : 1
  if (/^pilot|^stick|^eye|^panel|^pedal|lever|knob/.test(node)) return 'pod'
  if (node === 'windscreen') return 'canopy'
  if (node === 'elevator') return 'hstab'
  if (node === 'rudder_fin') return 'fin'
  if (/^(aileron|airbrake|flap)_/.test(node)) return `wing${side}${seg}`
  if (/^wheel_main|^gear$|^gear_door/.test(node)) return 'gear'
  if (/^wheel_tail/.test(node)) return x < zn.tailCutX ? 'boom' : 'pod'
  if (/^wheel/.test(node)) return 'pod'
  if (x < zn.stab.x && y > zn.stab.yMin && Math.abs(z) > zn.stab.zMin) return 'hstab'
  if (x < zn.fin.x && y > zn.fin.yMin) return 'fin'
  if (x < zn.tailCutX) return 'boom'
  if (Math.abs(z) > zn.rootZ && x > zn.x0 && x < zn.x1 && y > zn.yMin) return `wing${side}${seg}`
  return 'pod'
}
