// Fichas de vuelo de los planeadores: geometría, pesos y aerodinámica de cada aparato.
//
// Amplían la ficha común (src/core/sim/airframe.ts) con lo suyo: el ala (planta, perfil, alerones y
// aerofrenos), la cola con sus timones, el fuselaje, las inercias y los ganchos de remolque.
//
// Coordenadas respecto al origen del modelo 3D (x adelante, y arriba, z derecha), las del GLB. Como en
// todos los modelos del simulador, el centro de gravedad de referencia cae en (0.08, 0.10, 0).
//
// De dónde sale cada cifra del ASK 21 y con qué se contrasta: DESARROLLO.md, «Planeadores», y los
// bancos de pruebas tools/glider-validate.ts y tools/glider-launch.ts.

import { Vector3 } from 'three'
import { MODEL_CG, type AirframeBase } from '../../../core/sim/airframe.ts'

const v = (x: number, y: number, z = 0) => new Vector3(x, y, z)

export interface WingSpec {
  /** borde de ataque en la raíz, en el plano de simetría (origen del modelo) */
  rootLE: Vector3
  /**
   * Planta de una semiala, de la raíz a la punta: [distancia al plano de simetría (m), cuerda (m),
   * retraso del borde de ataque respecto al de la raíz (m, + hacia atrás)]. Entre estaciones, lineal.
   */
  stations: [number, number, number][]
  /** diedro (°), incidencia de la cuerda en la raíz respecto al eje del fuselaje (°) y torsión en la punta (°, negativa: menos ángulo) */
  dihedral: number
  incidence: number
  twist: number
  /** perfil: sustentación con ángulo nulo, máxima y mínima; momento de cabeceo */
  cl0: number
  clMax: number
  clMin: number
  cm0: number
  /**
   * Resistencia del perfil: mínima `cd0` en el cubo laminar (a `clBucket`), que sube con
   * `cdK`·(cl − clBucket)². La inducida sale de la envergadura y de `oswald`.
   */
  cd0: number
  cdK: number
  clBucket: number
  oswald: number
  /** alerones: de qué fracción a qué fracción de la semienvergadura van, recorrido arriba y abajo (°) y eficacia (∂α/∂δ) */
  aileron: { from: number; to: number; up: number; down: number; tau: number }
  /**
   * Aerofrenos (Schempp-Hirth, en el extradós): tramo de la semienvergadura, resistencia que añaden a
   * ese tramo con las paletas fuera del todo (Δcd referido a su superficie de ala) y sustentación que le quitan (Δcl).
   */
  airbrake: { from: number; to: number; cd: number; dcl: number }
}

export interface TailSpec {
  /** envergadura (m): con la superficie da el alargamiento y la pendiente de sustentación */
  span: number
  /** calado respecto al eje del fuselaje (°) */
  incidence: number
  /** recorrido del timón de profundidad: arriba (palanca atrás) y abajo (°), y su eficacia (∂α/∂δ) */
  up: number
  down: number
  tau: number
  /** fracción de la estela del ala que le llega (cola en T: poca) */
  downwash: number
}

export interface FinSpec {
  /** altura (m) y alargamiento efectivo (la cola en T hace de placa de extremo) */
  height: number
  aspect: number
  /** recorrido del timón de dirección (°) y eficacia */
  travel: number
  tau: number
}

export interface GliderAirframe extends AirframeBase {
  wing: WingSpec
  tailplane: TailSpec
  finSpec: FinSpec
  /** fuselaje: resistencia de frente, de lado y por abajo (m²) y dónde actúa la lateral */
  body: { cdA: number; sideCdA: number; vertCdA: number; sideCP: Vector3 }
  /** inercias con la masa de referencia (kg·m²): alabeo, guiñada y cabeceo */
  inertia: [number, number, number]
  /** asientos: posición del piloto y del acompañante (origen del modelo): su peso mueve el centro de gravedad */
  seatFront: Vector3
  seatRear: Vector3
  /** rueda principal (única, en el plano de simetría), con freno; `mainL` y `mainR` de la ficha común son este mismo punto */
  mainWheel: Vector3
  /** patines o ruedecillas de las puntas de ala */
  tipL: Vector3
  tipR: Vector3
  /** ganchos: el de morro (remolque) y el de torno (bajo el fuselaje, delante de la rueda) */
  hookNose: Vector3
  hookCg: Vector3
  /** velocidades del manual (km/h): nunca exceder, maniobra, máxima en torno y en remolque, aproximación */
  vne: number
  va: number
  vWinch: number
  vTow: number
  vApproach: number
  /** factores de carga límite a la velocidad de maniobra */
  gPos: number
  gNeg: number
  /** fusible del cable (N): torno y remolque */
  weakLinkWinch: number
  weakLinkTow: number
  /** rozamiento que añade el freno de la rueda a fondo (se acciona al final del recorrido de los aerofrenos) */
  brakeMu: number
}

/** Semienvergadura (m). */
export function semispan(w: WingSpec): number {
  return w.stations[w.stations.length - 1][0]
}

/** Superficie alar en planta (m², las dos semialas). */
export function wingArea(w: WingSpec): number {
  let s = 0
  for (let i = 1; i < w.stations.length; i++) s += ((w.stations[i][1] + w.stations[i - 1][1]) / 2) * (w.stations[i][0] - w.stations[i - 1][0])
  return 2 * s
}

/** Cuerda y retraso del borde de ataque a una distancia `y` del plano de simetría. */
export function chordAt(w: WingSpec, y: number, out: { chord: number; sweep: number }): void {
  const st = w.stations
  let i = 1
  while (i < st.length - 1 && y > st[i][0]) i++
  const a = st[i - 1]
  const b = st[i]
  const t = Math.max(0, Math.min(1, (y - a[0]) / (b[0] - a[0])))
  out.chord = a[1] + (b[1] - a[1]) * t
  out.sweep = a[2] + (b[2] - a[2]) * t
}

// ---------------------------------------------------------------------------------------------
// Schleicher ASK 21 (1979): biplaza de escuela en tándem, ala media de 17 m, cola en T.
//
// Manual de vuelo (Schleicher, ed. 1980 con revisiones) y hoja de datos del certificado de tipo:
// envergadura 17,00 m, superficie 17,95 m², alargamiento 16,1, longitud 8,35 m; masa en vacío ≈ 360 kg,
// máxima 600 kg; VNE 280 km/h, maniobra 180, torno 150, remolque 180; +6,5 / −4 g a la de maniobra.
// Perfiles Wortmann FX S 02-196 (raíz) y FX 60-126 (punta). Aerofrenos Schempp-Hirth en el extradós.
// El freno de la rueda se acciona al final del recorrido de la palanca de aerofrenos.
// ---------------------------------------------------------------------------------------------
export const ASK21: GliderAirframe = {
  id: 'ask21',
  cg: MODEL_CG.clone(),
  span: 17,
  noLights: true,
  noParkBrake: true,
  // --- apoyos: medidos en el modelo 3D (public/models/glider/ask21.glb) ---
  // rueda principal fija, por detrás del centro de gravedad con tripulación: en el suelo descansa
  // sobre ella y la de morro
  mainWheel: v(-0.229, -0.472),
  mainL: v(-0.229, -0.472),
  mainR: v(-0.229, -0.472),
  noseWheel: v(2.074, -0.408),
  tailWheel: v(-4.907, 0.02),
  // (rueda de cola fija: no gira con los pedales, pero sujeta de lado)
  tailWheelSteer: 1,
  tail: v(-5.05, 0.1),
  wheelRadius: 0.195,
  tipL: v(0.124, 0.718, -8.501),
  tipR: v(0.124, 0.718, 8.501),
  hookNose: v(2.75, -0.167),
  hookCg: v(0.12, -0.308),
  wing: {
    rootLE: v(0.43, 0.267),
    // doble trapecio: 1,50 m en la raíz y 0,50 m en la punta (manual), con el quiebro donde empieza
    // el alerón, a 5,16 m (tres vistas); la cuerda del quiebro es la que da los 17,95 m² del manual.
    // Borde de ataque casi recto.
    stations: [
      [0, 1.5, 0],
      [5.16, 1.0047, 0.013],
      [8.5, 0.5, 0.02],
    ],
    dihedral: 4,
    // calado +2° (manual de mantenimiento); torsión no publicada: 2° de lavado, lo habitual
    incidence: 2,
    twist: -2,
    // Wortmann FX S 02-196 / FX 60-126: sustentación nula a −4°; el máximo es el que da las pérdidas
    // del manual (65 km/h con 470 kg, 74 con 600)
    cl0: 0.38,
    clMax: 1.24,
    clMin: -0.8,
    cm0: -0.1,
    // resistencia: ajustada a la polar publicada (fineza 34 a 90 km/h, caída mínima 0,65-0,67 m/s)
    cd0: 0.0062,
    cdK: 0.004,
    clBucket: 0.55,
    oswald: 0.95,
    // alerones: 1,12 m² entre los dos, del quiebro a la punta; 110 mm arriba y 45 abajo a 240 mm de
    // la bisagra (manual de mantenimiento): unos 27° y 11°
    aileron: { from: 0.607, to: 0.98, up: 27, down: 11, tau: 0.42 },
    // aerofrenos Schempp-Hirth en el extradós: 1,35 m de largo cada uno (tres vistas: del 32 al 49 %
    // de la semienvergadura). Con ellos fuera la senda queda en torno a 1:5,5 a la velocidad de
    // aproximación (CS 22.75 pide que no pase de 1:7) y la pérdida sube 3 km/h (manual).
    airbrake: { from: 0.322, to: 0.487, cd: 0.62, dcl: 0.5 },
  },
  // estabilizador horizontal en lo alto de la deriva: 3,10 m y 1,92 m² (manual), con el timón de
  // profundidad de 0,576 m² (30 % de la cuerda); 90 mm arriba y 65 abajo a 230 mm: unos 23° y 16°
  stab: v(-4.762, 1.535),
  stabArea: 1.92,
  tailplane: { span: 3.1, incidence: -3.0, up: 23, down: 16, tau: 0.52, downwash: 0.45 },
  // deriva de 1,357 m² y 1,37 m de alto, con el timón de dirección de 0,45 m² (un tercio): ±29°
  fin: v(-4.68, 0.952),
  finArea: 1.357,
  finSpec: { height: 1.37, aspect: 2.1, travel: 29, tau: 0.55 },
  body: { cdA: 0.032, sideCdA: 1.0, vertCdA: 1.5, sideCP: v(0.9, 0.1) },
  // inercias (kg·m²: alabeo, guiñada, cabeceo) con un piloto. No hay cifras publicadas: salen de
  // repartir la masa (alas de ~95 kg cada una con el peso hacia la raíz, fuselaje, cola y piloto) y
  // dan la inversión de alabeo que pide la norma con margen (tools/glider-validate.ts)
  inertia: [2700, 3500, 1150],
  seatFront: v(1.38, -0.05),
  seatRear: v(0.36, 0.0),
  emptyMass: 360,
  fuelMass: 0,
  mtow: 600,
  vne: 280,
  va: 180,
  vWinch: 150,
  vTow: 180,
  vApproach: 90,
  gPos: 6.5,
  gNeg: -4,
  weakLinkWinch: 10000,
  weakLinkTow: 6000,
  brakeMu: 0.45,
  asi: { max: 300, step: 50, minor: 10, green: [80, 180], yellow: [180, 280], red: 280 },
  crashPoints: [
    { name: 'morro', p: v(2.95, -0.05) },
    { name: 'panza', p: v(1.0, -0.3) },
    { name: 'cúpula', p: v(0.6, 0.72) },
    { name: 'ala izquierda', p: v(0.3, 0.6, -4.6) },
    { name: 'ala derecha', p: v(0.3, 0.6, 4.6) },
    { name: 'estabilizador', p: v(-5.0, 1.535, -1.5) },
    { name: 'estabilizador', p: v(-5.0, 1.535, 1.5) },
    { name: 'deriva', p: v(-4.75, 1.58) },
  ],
  seats: 2,
}

/** Fichas de planeadores, por `id` del catálogo. */
export const GLIDER_AIRFRAMES: Record<string, GliderAirframe> = { ask21: ASK21 }

export function gliderAirframe(id: string): GliderAirframe {
  return GLIDER_AIRFRAMES[id] ?? ASK21
}
