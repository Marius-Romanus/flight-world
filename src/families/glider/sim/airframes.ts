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
  /**
   * Ala sucia. Un perfil laminar vive de que la capa límite siga laminar media cuerda: las gotas de
   * lluvia o los mosquitos pegados al borde de ataque la hacen turbulenta desde delante. Con el ala
   * mojada del todo (`wet`) o con unos 20 mosquitos por metro de envergadura (`bugs`): fracción que
   * sube la resistencia mínima del perfil (`cd0`), fracción que baja la sustentación máxima (`clMax`)
   * y grados de ángulo de ataque que se pierden a igual sustentación (`alpha0`).
   */
  wet: { cd0: number; clMax: number; alpha0: number }
  bugs: { cd0: number; clMax: number; alpha0: number }
}

/**
 * Flaps de curvatura: todo el borde de salida se mueve con una palanca de posiciones fijas. Los flaps
 * van de la raíz al alerón y los alerones bajan o suben con ellos (flaperones); con la palanca de alabeo,
 * los flaps acompañan un poco a los alerones.
 *
 * Lo que hace al perfil cada grado de borde de salida (+ abajo): desplaza la recta de sustentación
 * (`tau`, ∂α/∂δ), sube o baja su máximo (`clMax`), corre el cubo laminar hacia la sustentación a la que
 * se vuela con esa posición (`bucket`: por eso con flap negativo se planea mejor deprisa y con positivo,
 * despacio) y cambia el momento de cabeceo (`cm`). Pasada la rodilla (`knee`, °) el aire se desprende
 * del flap: cada grado da menos (`tauHigh`, `clMaxHigh`) y la resistencia crece con `cd`·(δ − rodilla)²:
 * es la posición de aterrizaje.
 */
export interface FlapSpec {
  /** tramo de la semienvergadura que ocupan los flaps (los alerones, el suyo: `WingSpec.aileron`) */
  from: number
  to: number
  /** posiciones de la palanca, de delante (negativa, para ir deprisa) atrás (aterrizaje): lo que pone en la palanca y grados del flap y de los alerones */
  notches: { name: string; flap: number; aileron: number }[]
  /** posición con la que se sale (índice de `notches`): la neutra */
  start: number
  /** grados que se mueven los flaps con la palanca de alabeo a fondo (el del ala que sube, abajo) */
  roll: number
  tau: number
  tauHigh: number
  knee: number
  clMax: number
  clMaxHigh: number
  bucket: number
  cm: number
  cd: number
  /** segundos que tarda la mano en pasar la palanca de una posición a la siguiente */
  time: number
}

/**
 * Lastre de agua en las alas: más carga alar para planear deprisa sin perder fineza (la polar entera se
 * va a más velocidad con la raíz del peso), a cambio de subir peor y entrar en pérdida antes. Se carga en
 * tierra y en vuelo solo se puede soltar.
 */
export interface WaterSpec {
  /** capacidad de los depósitos (kg = litros); lo que se carga queda limitado por la masa máxima */
  capacity: number
  /** centro de gravedad del agua (origen del modelo) y tramo de la semienvergadura que ocupan los depósitos (m): inercia */
  pos: Vector3
  span: [number, number]
  /** segundos que tardan en vaciarse llenos */
  dumpTime: number
  /** salida del agua bajo cada ala (origen del modelo, ala derecha; la izquierda, simétrica): la estela que se ve */
  outlet: Vector3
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
  /** flaps de curvatura y lastre de agua, en los veleros que los llevan */
  flaps?: FlapSpec
  water?: WaterSpec
  tailplane: TailSpec
  finSpec: FinSpec
  /**
   * Fuselaje: resistencia de frente, de lado y por abajo (m²) y dónde actúa la lateral. Con derrape
   * grande se suma la del aire que lo cruza y se desprende (`crossCdA`: superficie lateral por su
   * coeficiente, m², aplicada en `crossCP`), y con ángulo de ataque, su momento de cuerpo esbelto
   * (`munk`, m³ por radián: momento = presión dinámica × munk × ángulo).
   */
  body: { cdA: number; sideCdA: number; vertCdA: number; sideCP: Vector3; crossCdA: number; crossCP: Vector3; munk: number }
  /**
   * Inercias del aparato vacío respecto a su propio centro de gravedad (kg·m²): alabeo, guiñada y
   * cabeceo. La tripulación se suma como masas puntuales en sus asientos (`Glider.setCrew`).
   */
  inertia: [number, number, number]
  /** centro de gravedad del aparato vacío (origen del modelo) */
  emptyCg: Vector3
  /**
   * Asientos: dónde cae el centro de gravedad del piloto y del acompañante (origen del modelo). Su peso
   * mueve el centro de gravedad del conjunto: es lo que cambia el compensador, el margen de estabilidad
   * y que entre o no en barrena.
   */
  seatFront: Vector3
  seatRear: Vector3
  /**
   * Carga admitida en cada asiento (kg, con paracaídas): mínima y máxima delante, máxima detrás. Por
   * debajo de la mínima se pone lastre de compensación en el morro hasta igualarla (manual de vuelo).
   */
  seatLoad: { frontMin: number; frontMax: number; rearMax: number }
  /** límites del centrado en vuelo: metros por detrás del borde de ataque del ala en la raíz */
  cgRange: [number, number]
  /**
   * Rueda principal (única, en el plano de simetría), con freno; `mainL` y `mainR` de la ficha común son
   * este mismo punto. Si se recoge (`retractGear` de la ficha común), este es su apoyo bajada; recogida
   * se toma sobre la panza (`retractGear.lift` más arriba), sin amortiguador ni freno.
   */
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
  /**
   * Velocidad de nunca exceder verdadera (km/h). El bataneo va con la velocidad verdadera, no con la
   * indicada: en altura, donde la indicada del manual (`vne`) ya la supera, manda esta y la VNE que
   * se lee en el anemómetro baja (tabla «VNE a distintas altitudes» del manual).
   */
  vneTas: number
  /**
   * Derrape (°) con el que el anemómetro se queda sin presión: la toma estática de un costado recibe
   * el viento de frente y la aguja cae (0 o falta: marca siempre la indicada).
   */
  asiSlipZero?: number
  /** factores de carga límite a la velocidad de maniobra */
  gPos: number
  gNeg: number
  /** fusible del cable (N): torno y remolque */
  weakLinkWinch: number
  weakLinkTow: number
  /** rozamiento que añade el freno de la rueda a fondo (se acciona al final del recorrido de los aerofrenos) */
  brakeMu: number
  /**
   * Masas de las piezas que se sueltan en un accidente (kg): cada semiala en seco, botalón de cola (sin
   * lo que lleva), deriva con su timón, estabilizador con el de profundidad y cúpula. El fuselaje es lo
   * que queda. Las zonas del modelo para trocearlo, en `wingWreck` (ficha común).
   */
  partMass: { wing: number; boom: number; fin: number; stab: number; canopy: number }
  /**
   * masa máxima de las partes que no sustentan (fuselaje, cola, tripulación y lastre fijo, kg): con ella
   * se dimensiona el larguero; el agua de las alas no carga la raíz, la descarga
   */
  mnlp: number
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
    cd0: 0.0065,
    cdK: 0.004,
    clBucket: 0.55,
    oswald: 0.95,
    // alerones: 1,12 m² entre los dos, del quiebro a la punta; 110 mm arriba y 45 abajo a 240 mm de
    // la bisagra (manual de mantenimiento): unos 27° y 11°
    aileron: { from: 0.607, to: 0.98, up: 27, down: 11, tau: 0.42 },
    // aerofrenos Schempp-Hirth en el extradós: 1,35 m de largo cada uno (tres vistas: del 32 al 49 %
    // de la semienvergadura). Su resistencia es la que da el picado del manual: a 45° con ellos fuera
    // y 600 kg se queda en 232 km/h. Despacio y con el ala cargada frenan más (el aire corre más por
    // el extradós): a 1,3·Vs0 la senda sale 1:5,6 (CS 22.75 pide que no sea más tendida que 1:7; el
    // manual de instructores de la BGA da «unos 6:1» para el K 13) y la pérdida sube 3 km/h (manual).
    airbrake: { from: 0.322, to: 0.487, cd: 0.415, dcl: 0.5 },
    // ala mojada: el manual del ASK 21 Mi (misma ala) manda subir unos 10 km/h las velocidades mínimas
    // y prohíbe despegar con ella mojada; el Astir, de la misma época, da +5 km/h de pérdida. Aquí la
    // pérdida sube 5 km/h (queda otro tanto de margen) y la resistencia del perfil pasa a la de una
    // capa límite turbulenta desde el borde de ataque (Craig y Hansman, NASA CR-181119), con el grado
    // largo de ángulo de ataque que se pierde (Hansman, Technical Soaring 9-3).
    wet: { cd0: 0.8, clMax: 0.135, alpha0: 1 },
    // mosquitos: medidas en vuelo de Johnson (Technical Soaring IV-4) con 20 por metro: del 4 al 19 %
    // menos de fineza según el perfil (los Wortmann gruesos de los años 70, hacia el 10 %) y 2 o 3
    // nudos más de pérdida
    bugs: { cd0: 0.3, clMax: 0.1, alpha0: 0.3 },
  },
  // estabilizador horizontal en lo alto de la deriva: 3,10 m y 1,92 m² (manual), con el timón de
  // profundidad de 0,576 m² (30 % de la cuerda); 90 mm arriba y 65 abajo a 230 mm: unos 23° y 16°
  stab: v(-4.762, 1.535),
  stabArea: 1.92,
  // La eficacia del timón (0,535: la de una superficie del 30 % de la cuerda con su pérdida viscosa)
  // es la que deja el umbral de la barrena donde lo midieron los ensayos de la Nota Técnica 4b: con
  // el centrado por detrás de unos 380-400 mm la palanca atrás del todo mantiene el ala en pérdida,
  // y por delante no. El calado deja la palanca centrada hacia los 95-100 km/h.
  tailplane: { span: 3.1, incidence: -2.1, up: 23, down: 16, tau: 0.535, downwash: 0.45 },
  // deriva de 1,357 m² y 1,37 m de alto, con el timón de dirección de 0,45 m² (un tercio): ±29°
  fin: v(-4.68, 0.952),
  finArea: 1.357,
  finSpec: { height: 1.37, aspect: 2.1, travel: 29, tau: 0.55 },
  // de lado: unos 5,2 m² de superficie lateral (medida en el modelo) con el coeficiente de un cuerpo
  // redondeado en flujo cruzado (≈ 1,2); no hay medidas publicadas del resbale del ASK 21. Momento de
  // cuerpo esbelto por Gilruth y White (Perkins y Hage): 0,43 · ancho² · largo para un ala al 36 % del
  // fuselaje, con 0,68 m de ancho y 8,35 m de largo
  body: { cdA: 0.032, sideCdA: 1.0, vertCdA: 1.5, sideCP: v(0.9, 0.1), crossCdA: 6.2, crossCP: v(-0.4, 0.15), munk: 1.66 },
  // inercias del aparato vacío (kg·m²: alabeo, guiñada, cabeceo). No hay cifras publicadas: salen de
  // repartir la masa (alas de ~95 kg cada una con el peso hacia la raíz, fuselaje y cola) y dan la
  // inversión de alabeo que pide la norma con margen (tools/glider-validate.ts)
  inertia: [2700, 3550, 878],
  // Pesos y centrado (manual de vuelo, hoja «Weight and Balance»): referencia en el borde de ataque
  // del ala; en vacío (360 kg) el centro de gravedad cae de 784 a 792 mm por detrás; el del piloto
  // delantero, de 1185 mm (altos) a 1250 mm (bajos) por delante, y el del trasero, 80 mm por delante.
  // Delante, de 70 a 110 kg; detrás, hasta 90. Centrado en vuelo admitido: de 234 a 469 mm.
  emptyCg: v(0.43 - 0.788, 0.12),
  seatFront: v(0.43 + 1.2, -0.05),
  seatRear: v(0.43 + 0.08, 0.0),
  seatLoad: { frontMin: 70, frontMax: 110, rearMax: 90 },
  cgRange: [0.234, 0.469],
  emptyMass: 360,
  fuelMass: 0,
  mtow: 600,
  vne: 280,
  va: 180,
  vWinch: 150,
  vTow: 180,
  vApproach: 90,
  // tabla del manual: 151 kt hasta 5000 ft, 144 a 10 000, 132 a 15 000 y 121 a 20 000, que son unos
  // 166 kt verdaderos en todas
  vneTas: 308,
  // «en el resbale a fondo el anemómetro se va a cero» (manual, IV.8)
  asiSlipZero: 17,
  gPos: 6.5,
  gNeg: -4,
  weakLinkWinch: 10000,
  weakLinkTow: 6000,
  brakeMu: 0.45,
  asi: { max: 300, step: 50, minor: 10, green: [80, 180], yellow: [180, 280], red: 280 },
  // despiece de los accidentes (src/core/sim/wreck/parts.ts): zonas medidas en el GLB (ala media con la
  // raíz a 0,42 m del plano de simetría, alerón desde 5,18 m, cola en T con el estabilizador a 1,5 m);
  // masas: alas de ~95 kg (las de las inercias), el resto estimado (cola de fibra, cúpulas de metacrilato)
  wingWreck: {
    rootZ: 0.43,
    x0: -1.15,
    x1: 0.5,
    yMin: 0.15,
    cutZ: 5.16,
    tailCutX: -1.9,
    fin: { x: -4.3, yMin: 0.42 },
    stab: { x: -4.55, yMin: 1.42, zMin: 0.12 },
    podSlabs: [-1.9, -1.0, -0.2, 0.6, 1.4, 2.2, 9],
  },
  partMass: { wing: 95, boom: 22, fin: 10, stab: 11, canopy: 16 },
  // (sin agua: el peso máximo menos las alas, como en su hoja de datos)
  mnlp: 410,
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

// ---------------------------------------------------------------------------------------------
// Schleicher ASW 20 (1977): monoplaza de la clase de 15 m con flaps de curvatura, lastre de agua y
// tren retráctil. Es el ASW 20 original (el de las polares medidas); el B y el C, de 1983, llevan
// más agua y más masa máxima.
//
// De dónde sale cada cifra (enlaces y detalle en DESARROLLO.md, «Planeadores»):
//  · Hoja de datos del certificado de tipo, LBA Kennblatt 314 (ASW 20): 15,00 m, masa máxima 454 kg,
//    VNE 265 km/h, maniobra 175, torno 120, remolque 175; centrado de 240 a 360 mm por detrás del
//    borde de ataque de la costilla de raíz; fusible de 600 daN; recorridos de los mandos.
//  · R. H. Johnson, «A Flight Test Evaluation of the ASW-20», Soaring, mayo de 1978: 256 kg en vacío
//    (264 equipado), cada ala 69 kg, 10,46 m² medidos, polares con cada posición de flap, pérdida a
//    33 nudos con el flap de aterrizaje, ailerones que suben a −8° al pasar los flaps de +15°.
//  · Manual de vuelo y de mantenimiento del ASW 20 B (misma célula): 10,50 m², alargamiento 21,43,
//    longitud 6,80 m, tabla de recorridos de flaps y alerones con cada posición de la palanca, calado
//    del ala +2° respecto al eje del fuselaje, hoja de pesos (vacío a 619 mm por detrás de la
//    referencia, piloto a 592 mm por delante, agua a 240 mm por detrás) y plano de tres vistas, del
//    que están medidas la planta del ala, la cola y el tren.
// ---------------------------------------------------------------------------------------------
export const ASW20: GliderAirframe = {
  id: 'asw20',
  cg: MODEL_CG.clone(),
  span: 15,
  noLights: true,
  noParkBrake: true,
  seats: 1,
  // --- apoyos (medidos en el modelo 3D, blender/build_asw20.py; hay que volver a medirlos si se redibuja) ---
  // rueda principal retráctil, por delante del centro de gravedad: en el suelo descansa sobre ella y
  // la ruedecilla de cola
  mainWheel: v(0.227, -0.565),
  mainL: v(0.227, -0.565),
  mainR: v(0.227, -0.565),
  tailWheel: v(-3.875, -0.22),
  tailWheelSteer: 1,
  tail: v(-4.05, -0.12),
  wheelRadius: 0.18,
  // la palanca del tren, a mano: un par de segundos. Recogida, la rueda queda dentro (0,25 m más
  // arriba) y el fuselaje pierde la resistencia de la rueda y su hueco (≈ 0,016 m²: de fineza 38 a 42)
  retractGear: {
    time: 2,
    lift: 0.246,
    dragSave: 0.016,
    // la pata gira hacia atrás dentro del pozo y las dos compuertas cierran al final (blender/build_asw20.py)
    parts: [
      { node: 'gear', axis: [0, 0, -1], angle: 75 },
      { node: 'gear_door_L', axis: [0.9904, -0.1386, 0], angle: -90, late: true },
      { node: 'gear_door_R', axis: [0.9904, -0.1386, 0], angle: 90, late: true },
    ],
  },
  tipL: v(0.134, 0.525, -7.5),
  tipR: v(0.134, 0.525, 7.5),
  // un solo gancho, en la pata del tren (Johnson: «no se puede recoger hasta soltar»): sirve para el
  // torno y para el remolque
  hookNose: v(0.42, -0.34),
  hookCg: v(0.42, -0.34),
  wing: {
    rootLE: v(0.39, 0.254),
    // doble trapecio con el quiebro donde acaba el flap y empieza el alerón (4,72 m), medido en el
    // tres vistas y llevado a los 10,50 m² del manual
    stations: [
      [0, 0.95, 0],
      [4.72, 0.69, 0.05],
      [7.5, 0.31, 0.125],
    ],
    // diedro medido en el tres vistas; calado +2° (manual de mantenimiento); torsión no publicada
    dihedral: 2.5,
    incidence: 2,
    twist: -1.5,
    // Wortmann FX 62-K-131 (con flap) y FX 60-126 en la punta. Con el flap a 0°: sustentación nula a
    // −4° y un máximo que deja la pérdida donde corta la polar medida de Johnson
    cl0: 0.4,
    clMax: 1.38,
    clMin: -0.8,
    cm0: -0.09,
    // resistencia: ajustada a la polar medida por Johnson con el flap a 0° (fineza 41,7 a 57 nudos con
    // 344 kg). El cubo laminar de un perfil con flap es estrecho: fuera de él la resistencia sube deprisa
    // (por eso hay que mover la palanca)
    cd0: 0.0053,
    cdK: 0.017,
    clBucket: 0.6,
    oswald: 0.95,
    // alerones del quiebro a la punta; con el flap a 0°, 16° arriba y 14° abajo (tabla del manual)
    aileron: { from: 0.63, to: 0.985, up: 16, down: 14, tau: 0.45 },
    // aerofrenos Schempp-Hirth solo en el extradós, del 25 al 42,5 % de la semienvergadura (tres
    // vistas). Con ellos y el flap de aterrizaje, Johnson midió una senda de 4:1
    airbrake: { from: 0.25, to: 0.425, cd: 0.36, dcl: 0.45 },
    // el mismo ala laminar de la época: lo que se sabe de la lluvia y los mosquitos en estos perfiles.
    // Johnson midió este mismo ASW 20 con mosquitos pegados: 22 % menos de fineza
    wet: { cd0: 0.8, clMax: 0.135, alpha0: 1 },
    bugs: { cd0: 0.62, clMax: 0.1, alpha0: 0.3 },
  },
  // Flaps de todo el borde de salida, el 16 % de la cuerda. Posiciones del ASW 20 original (Johnson):
  // −9, −6, 0, +8 y aterrizaje a +55° con los alerones a −8°; cuánto acompañan los alerones a cada una
  // y los ±4,5° de los flaps con la palanca de alabeo, de la tabla del manual del B. La eficacia es la
  // de un flap simple del 16 % (0,495 en teoría de perfiles delgados, menos la pérdida viscosa) y el
  // corrimiento del cubo sale de las polares de Johnson: con 0° la resistencia mínima cae a CL ≈ 0,6 y
  // con −9°, a 0,2.
  flaps: {
    from: 0.04,
    to: 0.63,
    notches: [
      { name: '1', flap: -9, aileron: -9 },
      { name: '2', flap: -6, aileron: -6 },
      { name: '3', flap: 0, aileron: 0 },
      { name: '4', flap: 8, aileron: 6.7 },
      { name: 'L', flap: 55, aileron: -8 },
    ],
    start: 2,
    roll: 4.5,
    tau: 0.4,
    tauHigh: 0.2,
    knee: 12,
    clMax: 0.027,
    clMaxHigh: 0.012,
    bucket: 0.042,
    cm: -0.0086,
    cd: 0.000045,
    time: 1,
  },
  // Lastre de agua: dos sacos en las alas, junto al larguero. Del original no hay cifra a mano de la
  // capacidad (el B lleva unos 150 l): aquí 120 l, que con un piloto de 85 kg ya pasan de la masa
  // máxima (se cargan los que caben). El agua va 240 mm por detrás de la referencia (hoja de pesos del
  // B). Tiempo de vaciado sin dato publicado: 4 minutos, lo corriente en los veleros de esa época.
  water: { capacity: 120, pos: v(0.15, 0.33), span: [0.5, 3.5], dumpTime: 240, outlet: v(-0.119, 0.254, 1.1) },
  // estabilizador en lo alto de la deriva: 2,20 m y 0,95 m² (tres vistas), con el timón de profundidad
  // del 27 % de la cuerda; 24° arriba y 20° abajo (hoja de datos)
  stab: v(-3.88, 1.14),
  stabArea: 0.95,
  tailplane: { span: 2.2, incidence: -1.6, up: 24, down: 20, tau: 0.5, downwash: 0.45 },
  // deriva de 0,98 m² y 1,22 m de alto (tres vistas), con el timón del 30 %: ±30°
  fin: v(-3.78, 0.51),
  finArea: 0.98,
  finSpec: { height: 1.22, aspect: 2.0, travel: 30, tau: 0.55 },
  // fuselaje de 0,60 m de ancho y 0,78 de alto, con la rueda fuera (recogida: `retractGear.dragSave`
  // menos); de lado, unos 3,2 m² de superficie lateral; momento de cuerpo esbelto como en el ASK 21
  body: { cdA: 0.034, sideCdA: 0.8, vertCdA: 1.2, sideCP: v(0.7, 0.1), crossCdA: 3.8, crossCP: v(-0.4, 0.1), munk: 1.05 },
  // inercias del aparato vacío: dos alas de 69 kg (Johnson) con la masa hacia la raíz (radio de giro
  // 3,2 m) y un fuselaje con cola de 125 kg
  inertia: [1470, 1850, 390],
  // Pesos y centrado: referencia en el borde de ataque de la raíz. Vacío y equipado, 264 kg (Johnson)
  // a 619 mm por detrás; piloto a 592 mm por delante (hoja de pesos del B). Centrado en vuelo de 240 a
  // 360 mm (hoja de datos): con menos de 72 kg en el asiento se sale por detrás, y de ahí el lastre.
  emptyCg: v(0.39 - 0.619, 0.15),
  seatFront: v(0.39 + 0.592, -0.05),
  seatRear: v(0.39, 0),
  seatLoad: { frontMin: 72, frontMax: 115, rearMax: 0 },
  cgRange: [0.24, 0.36],
  emptyMass: 264,
  fuelMass: 0,
  mtow: 454,
  vne: 265,
  va: 175,
  vWinch: 120,
  vTow: 175,
  vApproach: 90,
  // (sin tabla de VNE con la altitud a mano: la indicada vale hasta 3000 m, como en los veleros de su época)
  vneTas: 308,
  // categoría utilitaria de la norma (JAR 22): +5,3 y −2,65 g a la velocidad de maniobra
  gPos: 5.3,
  gNeg: -2.65,
  weakLinkWinch: 6000,
  weakLinkTow: 6000,
  // freno de tambor, flojo: con la rueda por delante del centro de gravedad, uno fuerte lo pondría de morro
  brakeMu: 0.22,
  asi: { max: 300, step: 50, minor: 10, green: [75, 175], yellow: [175, 265], red: 265 },
  // despiece de los accidentes: zonas medidas en el GLB (ala de hombro con la raíz a 0,32 m, flaps hasta
  // 4,71 m y alerón desde ahí, estabilizador en T a 1,17 m); alas de 69 kg (Johnson), el resto estimado
  // dentro de los 125 kg de fuselaje con cola
  wingWreck: {
    rootZ: 0.33,
    x0: -0.62,
    x1: 0.45,
    yMin: 0.18,
    cutZ: 4.72,
    tailCutX: -1.2,
    fin: { x: -3.6, yMin: 0.12 },
    stab: { x: -3.8, yMin: 1.08, zMin: 0.12 },
    podSlabs: [-1.2, -0.6, 0.0, 0.6, 1.2, 1.8, 9],
  },
  partMass: { wing: 69, boom: 14, fin: 6, stab: 6, canopy: 8 },
  // estimada: la de los quince metros de su época (fuselaje de ~110 kg y hasta ~140 kg de piloto y lastre)
  mnlp: 250,
  crashPoints: [
    { name: 'morro', p: v(2.36, -0.07) },
    { name: 'cúpula', p: v(1.15, 0.47) },
    { name: 'ala izquierda', p: v(0.2, 0.43, -4) },
    { name: 'ala derecha', p: v(0.2, 0.43, 4) },
    { name: 'estabilizador', p: v(-4.1, 1.14, -1.05) },
    { name: 'estabilizador', p: v(-4.1, 1.14, 1.05) },
    { name: 'deriva', p: v(-4.2, 1.2) },
  ],
}

/** Fichas de planeadores, por `id` del catálogo. */
export const GLIDER_AIRFRAMES: Record<string, GliderAirframe> = { ask21: ASK21, asw20: ASW20 }

export function gliderAirframe(id: string): GliderAirframe {
  return GLIDER_AIRFRAMES[id] ?? ASK21
}
