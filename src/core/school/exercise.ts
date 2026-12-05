// Ejercicios de la escuela: lo que es común a todas las familias de aparatos. Cada familia trae su escuela
// (`Family.school`: sus ejercicios, su campo y su nota de la toma; la del autogiro en families/gyro/school,
// la del planeador en families/glider/school) y School.ts los prepara, los corre y pone la nota sin saber
// de qué aparato son.

import type { Settings } from '../config.ts'
import type { FlightModel } from '../sim/flight.ts'
import type { WindSample } from '../sim/wind/LocalWind.ts'
import { aircraftById } from '../aircraft/catalog.ts'
import { familyById } from '../family.ts'
import type { LandingGrade, LandingSample } from './landingScore.ts'
import type { Gate, HomeField, Local, RwyFrame, Site } from './site.ts'

export interface StartPose {
  s: number
  d: number
  /** null: en el suelo */
  agl: number | null
  /** m/s */
  speed: number
  /** rumbo respecto al de la pista (grados) */
  hdg: number
}

/** Lo que ve el ejercicio en cada paso. */
export interface Ctx {
  dt: number
  ac: FlightModel
  loc: Local
  f: RwyFrame
  side: 1 | -1
  /** altura del circuito sobre la pista (m) */
  H: number
  throttle: number
  prerot: boolean
  brake: number
  /** rumbo del aparato respecto al de la pista (grados, −180…180) */
  hdgRel: number
  /** rumbo absoluto en el mundo (grados) */
  hdg: number
  /** lectura del altímetro (ft) a una altura h sobre la pista */
  altFt(h: number): number
  /** el aire en el aparato (viento del relieve y térmicas), si se calcula (ajuste «viento del relieve») */
  air: Readonly<WindSample> | null
  /** nueva puerta a resaltar */
  nextGate(i: number): void
}

export interface Criterion {
  key: string
  vars?: Record<string, string | number>
  ok: boolean
}

export interface Line {
  key: string
  vars?: Record<string, string | number>
}

export abstract class Runner {
  /** indicación en curso (clave de i18n) y lecturas en vivo para el HUD */
  step = ''
  stepVars: Record<string, string | number> = {}
  lines: Line[] = []
  done = false
  landing: LandingGrade | null = null
  landingSample: LandingSample | null = null
  abstract update(c: Ctx): void
  abstract criteria(): Criterion[]
  /** 0…10 */
  abstract score(): number
  /** la toma que cierra el ejercicio (si lo cierra una toma) */
  onLanding(s: LandingSample, g: LandingGrade): void {
    this.landingSample = s
    this.landing = g
    this.done = true
  }
  protected say(key: string, vars: Record<string, string | number> = {}): void {
    this.step = key
    this.stepVars = vars
  }
}

export interface ExerciseDef {
  /** único dentro de la familia: con él se guardan las notas y se nombran sus textos (`school.ex.<id>.name`…) */
  id: string
  /** ejercicio del programa oficial al que corresponde */
  syllabus: string
  /** viento del ejercicio: de dónde viene respecto al rumbo de la pista (grados, + por la derecha) y nudos */
  wind: { rel: number; kt: number }
  /** acaba con una toma en la pista (su nota entra en la del ejercicio) */
  landing: boolean
  /** el ejercicio pide tomar en la pista: salirse cuenta */
  wantRunway: boolean
  /** punto de toma marcado (m desde el principio de la zona de toma) */
  aim?: number
  /** solo triciclos (rueda de morro) */
  noseWheelOnly?: boolean
  /** hora local con las condiciones del ejercicio (si falta, las 11:00) */
  exHour?: number
  /** su viento manda también con las condiciones del menú (el ejercicio ES el viento: toma con viento cruzado) */
  forceWind?: boolean
  /**
   * Ajustes propios del ejercicio, tras los generales (`ex`: con las condiciones del ejercicio). Solo puede
   * tocar los que School.ts devuelve al terminar (`KEPT`).
   */
  prepare?(s: Settings, ex: boolean): void
  // (`site`: la pista en uso, con su circuito: lado, altura y, si la carta la da, su separación)
  start(f: RwyFrame, side: 1 | -1, H: number, site: Site): StartPose
  gates?(f: RwyFrame, side: 1 | -1, H: number, site: Site): Gate[]
  /** recuadros pintados en la pista: [s0, s1, raya] */
  boxes?(f: RwyFrame): Array<[number, number, number | null]>
  make(f: RwyFrame, side: 1 | -1, H: number, site: Site): Runner
}

/** La escuela de una familia: sus ejercicios, su campo, sus textos y su nota de la toma. */
export interface SchoolSpec {
  /** en el orden del curso */
  exercises: ExerciseDef[]
  /** campo de la escuela (la otra opción es «Tu salida») */
  home: HomeField
  /**
   * Textos propios (claves de i18n); si faltan, los generales, que son los del autogiro: `intro`
   * (presentación), `siteNote` (nota del campo), `hereNote` (nota de «Tu salida»), `condNote`
   * (condiciones del ejercicio) y `condLine` (línea de condiciones de cada ejercicio: {rwy}, {wind},
   * {hour}, {fuel}).
   */
  text?: { intro?: string; siteNote?: string; hereNote?: string; condNote?: string; condLine?: string }
  /** circuito en otra pista («Tu salida»): altura sobre el campo (m; si falta, 500 ft) */
  circuitAgl?: number
  /**
   * Nota de una toma con un aparato de la familia. Si falta, la general (landingScore.ts), que es la de
   * un autogiro y solo vale para aparatos con rotor: sin rotor y sin nota propia, las tomas no se puntúan.
   */
  gradeLanding?(s: LandingSample, ac: FlightModel): LandingGrade
}

/** Escuela de la familia de un aparato del catálogo (null si su familia aún no tiene). */
export function schoolOf(aircraftId: string): SchoolSpec | null {
  return familyById(aircraftById(aircraftId).family)?.school ?? null
}

/** Ejercicios de la familia de un aparato del catálogo (ninguno si su familia aún no tiene). */
export function exercisesOf(aircraftId: string): ExerciseDef[] {
  return schoolOf(aircraftId)?.exercises ?? []
}
