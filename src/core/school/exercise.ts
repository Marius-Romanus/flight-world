// Ejercicios de la escuela: lo que es común a todas las familias de aparatos. Cada familia trae los suyos
// (los del autogiro: families/gyro/school/exercises.ts) y los entrega por el registro (`Family.exercises`);
// School.ts los prepara, los corre y pone la nota sin saber de qué aparato son.

import type { FlightModel } from '../sim/flight.ts'
import { aircraftById } from '../aircraft/catalog.ts'
import { familyById } from '../family.ts'
import type { LandingGrade, LandingSample } from './landingScore.ts'
import type { Gate, Local, RwyFrame } from './site.ts'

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
  start(f: RwyFrame, side: 1 | -1, H: number): StartPose
  gates?(f: RwyFrame, side: 1 | -1, H: number): Gate[]
  /** recuadros pintados en la pista: [s0, s1, raya] */
  boxes?(f: RwyFrame): Array<[number, number, number | null]>
  make(f: RwyFrame, side: 1 | -1, H: number): Runner
}

/** Ejercicios de la familia de un aparato del catálogo (ninguno si su familia aún no tiene). */
export function exercisesOf(aircraftId: string): ExerciseDef[] {
  return familyById(aircraftById(aircraftId).family)?.exercises ?? []
}
