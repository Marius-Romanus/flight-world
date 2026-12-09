// Contrato de vuelo común: lo que el núcleo da a cualquier aparato para volar (el aire y el suelo)
// y lo que lee de él (dónde está, cómo va, su motor, si se ha accidentado).
//
// Cada familia tiene su modelo de vuelo (el del autogiro: src/families/gyro/sim/autogyro.ts) y este
// lo cumple. El núcleo recibe un `FlightModel`, nunca el de una familia concreta.
//
// Marco del mundo: X este, Y arriba, Z sur (plano tangente local).
// Marco del cuerpo: x adelante, y arriba, z derecha; origen en el CG.

import type { Matrix4, Quaternion, Vector3 } from 'three'
import type { AirframeBase } from './airframe.ts'
import type { AssistInput, Controls } from './controls.ts'
import type { GlideData } from './glide.ts'
import type { Hydro } from './hydro.ts'
import type { Powerplant } from './powerplant.ts'
import type { WreckSpec } from './wreck/parts.ts'

export interface GroundProvider {
  /** altura del terreno (Y del mundo) bajo (x, z) y su normal */
  heightAt(x: number, z: number, outNormal: Vector3): number
  /**
   * Profundidad del agua bajo (x, z) (m); 0 o falta: tierra. Donde hay agua, `heightAt` es su
   * superficie y el fondo queda esa profundidad más abajo (sim/hydro.ts).
   */
  waterDepth?(x: number, z: number): number
}

export interface Environment {
  /** densidad del aire a la altura del aparato (kg/m³): la que sale de la temperatura y el QNH del día */
  rho: number
  /**
   * Temperatura del aire (°C), punto de rocío (°C) y presión estática (Pa) a la altura del aparato
   * (`AirModel.fill` en sim/airMass.ts, desde main.ts). Las pruebas sin navegador no los ponen:
   * si faltan, ISA a la altitud que toque.
   */
  oatC?: number
  dewPointC?: number
  pressure?: number
  /** fracción de aire seco (p − e)/p que respira el motor; si falta, aire seco */
  dryAir?: number
  /**
   * Agarre de las ruedas respecto al asfalto seco: multiplica el μ de frenada y el lateral
   * (`SURFACE_GRIP` en sim/weather.ts: mojado ≈ 0,66, nieve ≈ 0,38). Si falta, seco.
   */
  grip?: number
  /**
   * Lluvia que cae sobre el aparato (mm/h de agua líquida; ni nieve ni dentro de la nube). Moja las
   * alas de los aparatos a los que eso les cambia el vuelo (un planeador de perfil laminar). Si falta, seco.
   */
  rain?: number
  /** viento en la posición del aparato (mundo) */
  wind: Vector3
  /**
   * Cómo cambia el viento a lo ancho del aparato: diferencia (m/s, mundo) por cada metro hacia su ala
   * derecha. Solo se rellena para los aparatos de mucha envergadura (`AirframeBase.span`): en el borde
   * de una térmica un ala sube más que la otra. Si falta, viento uniforme.
   */
  windSpan?: Vector3
  ground: GroundProvider
}

export type CrashCause = 'gear' | 'nose' | 'tail' | 'structure' | 'rotor' | 'prop' | 'flapping' | 'rpm' | 'obstacle' | 'water'

export interface CrashInfo {
  title: string
  detail: string
  /** qué falló (para empezar la simulación del accidente con esa pieza rota) */
  cause?: CrashCause
  /** nombre del punto de contacto que falló */
  part?: string
  /**
   * Piezas del despiece (sim/wreck/parts.ts) que ya llegan rotas a la física de los restos: lo que cedió
   * primero según el modelo de vuelo (p. ej. la raíz del ala más cargada en un tirón). Lo demás se rompe
   * solo, por las cargas.
   */
  breaks?: string[]
}

/** Lo que el núcleo lee del rotor de un aparato que lo tiene (el del autogiro: families/gyro/sim/rotor.ts). */
export interface RotorState {
  /** velocidad de giro (rad/s) y vueltas por minuto */
  omega: number
  rpm: number
  /** empuje (N) */
  thrust: number
  /** golpe contra los topes del balancín en el último paso (0: ninguno) */
  teeterHit: number
  /** relación de avance */
  mu: number
  /** eje del plano de puntas (mundo) y su velocidad de cambio */
  readonly normal: Vector3
  readonly normalRate: Vector3
  p: { radius: number; blades: number; precone: number }
}

/** Aviso al piloto que sale del propio aparato (clave de i18n y sus variables): lo enseña el juego. */
export interface FlightNotice {
  key: string
  vars?: Record<string, string | number>
  /** segundos en pantalla (si falta, lo normal) */
  secs?: number
}

/** Lo que el núcleo lee (y, en lo del motor, gobierna) de un aparato en vuelo, sea de la familia que sea. */
export interface FlightModel {
  /** CG en el mundo */
  readonly pos: Vector3
  /** velocidad (mundo, m/s) */
  readonly vel: Vector3
  /** cuerpo → mundo */
  readonly quat: Quaternion
  /** velocidad angular (cuerpo, rad/s) */
  readonly omega: Vector3
  /** su ficha */
  af: AirframeBase
  /** masa total ahora (kg) */
  mass: number
  /** desplazamiento del CG por la carga (ejes cuerpo, m) */
  readonly cgOff: Vector3

  /** altura sobre el suelo (m) y si apoya en él o flota en el agua */
  agl: number
  onGround: boolean
  onWater: boolean
  /** velocidades (m/s): indicada, verdadera, vertical y respecto al suelo; factor de carga (g) */
  ias: number
  tas: number
  vs: number
  groundSpeed: number
  gLoad: number
  /** velocidad de rodadura en suelo (m/s), para el sonido */
  wheelRolling: number
  /** fuerza máxima de impacto en el último paso */
  hardness: number

  /** motor: en marcha, potencia que da ahora (W), vueltas y potencia máxima (W) */
  engineOn: boolean
  enginePower: number
  engineRpm: number
  maxPower: number
  /** combustible, temperaturas y fallos del motor */
  readonly pp: Powerplant
  /** flotación en el agua */
  readonly hydro: Hydro

  /** timón y rueda de morro (rad) y tren (1 abajo … 0 recogido) */
  rudder: number
  noseSteer: number
  gearPos: number

  /** accidente (null mientras vuela) y avisos al piloto */
  crash: CrashInfo | null
  warnings: string[]

  /** ángulo de ataque y de derrape (rad) y fuerza específica en ejes del cuerpo (g): lo que siente el piloto */
  aoa: number
  beta: number
  readonly specificForceBody: Vector3
  /** tren que se recoge: lo que pide el piloto (abajo/arriba) */
  gearDown: boolean

  /** rotor, en los aparatos que lo tienen, con su buje (respecto al CG, ejes cuerpo) y la inclinación de la cabeza (rad) */
  readonly rotor?: RotorState
  readonly hubBody?: Vector3
  headPitch?: number
  headRoll?: number
  /** vueltas de rotor de referencia respecto a las de un autogiro actual, y la escala de sus avisos */
  readonly rpmScale?: number
  readonly rpmWarnScale?: number
  /** arcos propios del cuentavueltas del rotor (rotor lento de un compuesto): verde y principio del rojo, en rpm */
  readonly rotorArcs?: { green: [number, number]; red: number }
  /** aerofrenos: lo que están fuera (0 dentro … 1 del todo), en los aparatos que los tienen */
  airbrake?: number
  /** flaps: grados del flap y de los alerones que bajan con él (+ abajo) y palanca (0 adelante … 1 atrás) */
  flapDeg?: number
  flaperonDeg?: number
  flapLever?: number
  /** lo que marca el anemómetro (m/s) cuando no es la indicada (errores de la toma de presión en derrape) */
  asi?: number

  /** actitud y altura del CG con el aparato parado sobre su tren */
  restAttitude(): { pitch: number; height: number }
  /** fija el combustible a bordo (kg) */
  setFuel(kg: number): void
  /** cambia de aparato (dentro de la familia): hay que recolocarlo después */
  setAirframe(af: AirframeBase): void
  /** carga: piloto solo o con acompañante */
  setLoad(passenger: boolean): void
  /** tren que se recoge: lo pide abajo o arriba (`instant`: ya está ahí) */
  setGear(down: boolean, instant?: boolean): void
  /** lo coloca parado en el suelo con rumbo `headingDeg` (verdadero), o en vuelo nivelado a `speed` m/s */
  placeOnGround(x: number, z: number, groundY: number, headingDeg: number): void
  placeInAir(x: number, y: number, z: number, headingDeg: number, speed: number): void
  /** un paso de la física */
  step(dt: number, ctl: Controls, env: Environment): void
  /** el origen del mundo se ha movido (`m`, con giro `q`): lo que el aparato guarde en coordenadas del mundo, aparte de su posición, velocidad y actitud */
  rebase?(m: Matrix4, q: Quaternion): void
  /** planeo sin motor del aparato (guía de emergencias, nota de la toma); si falta, el de un biplaza corriente */
  readonly glide?: GlideData
  /** avisos que han salido desde la última lectura (los vacía quien los enseña) */
  takeNotices?(): FlightNotice[]
  /**
   * Despiece del aparato para la física de accidentes (src/core/sim/wreck): rotor y hélice. Los
   * aparatos que no lo dan (aún) se quedan como están al accidentarse, con el parte en pantalla.
   */
  wreckSpec?(): WreckSpec
}

/**
 * Ayuda al pilotaje con teclado de una familia (la del autogiro: families/gyro/sim/assist.ts): retoca los
 * mandos del piloto en cada fotograma. `flaring`: está recogiendo para la toma (el juego no da entonces
 * la indicación de recoger).
 */
export interface PilotAid {
  readonly flaring: boolean
  reset(): void
  apply(dt: number, ac: FlightModel, ctl: Controls, inp: AssistInput): void
}
