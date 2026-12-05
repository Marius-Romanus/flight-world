// Nota de una toma con un planeador: lo que miraría un instructor de vuelo a vela, con cifras.
//
// La general (src/core/school/landingScore.ts) es la de un autogiro: posarse casi parado, sobre las
// principales y con el rotor cargado. Un velero toca a la velocidad de pérdida, con el ala volando
// todavía, y lo que se le pide es otra cosa:
//  · Actitud. Manual de vuelo del ASK 21 y manual del instructor de la BGA (ejercicio 12): redondear a
//    un par de metros y aguantar el planeador a un palmo del suelo, palanca atrás poco a poco, hasta que
//    se pose sobre la rueda principal y la de cola a la vez («two-point», «fully held off»). Tocar
//    con la rueda de morro primero es tocar deprisa y rebotar. El ángulo de las dos ruedas sale de la
//    ficha del aparato (en el ASK 21, 7,6° sobre la actitud de reposo).
//  · Velocidad. Tocar cerca de la de pérdida: lo que sobra se va flotando sobre la pista y se toma
//    largo. Se mide la indicada respecto a la de pérdida con el peso de ese momento.
//  · Alas niveladas. Con 17 m de envergadura un ala baja toca el suelo y hace girar al planeador
//    («ground loop»); en el ASK 21 la punta toca a unos 7° de alabeo.
//  · Velocidad vertical: un velero bien aguantado toca con menos de medio metro por segundo. Los
//    umbrales son de criterio de instructor; en el simulador la rueda principal cede a 3,4 m/s.
//  · Deriva, eje, punto de toma y rebotes, como en la general (sus mismos umbrales). La zona de toma
//    (el primer tercio de la pista) solo cuenta en los ejercicios que piden tomar en la pista.

import type { FlightModel } from '../../../core/sim/flight.ts'
import { LIMITS, type GradeItem, type ItemId, type LandingGrade, type LandingSample } from '../../../core/school/landingScore.ts'
import type { Glider } from '../sim/glider.ts'
import type { GliderAirframe } from '../sim/airframes.ts'

export const GLIDER_LIMITS = {
  /** m/s: bien, pasable, firme; por encima de `hard`, la nota no pasa de 4 */
  vs: { good: 0.6, ok: 1.0, firm: 1.6, hard: 2.5 },
  /** indicada al tocar respecto a la de pérdida */
  speed: { good: 1.1, ok: 1.2, fast: 1.35 },
  /** alabeo al tocar (grados) */
  wings: { good: 2, ok: 4, poor: 7 },
  /** fracción del ángulo de dos puntos (rueda principal y de cola) que ya cuenta como tal */
  twoPoint: 0.72,
  rollout: { good: 150, ok: 250 },
}

const band = (v: number, steps: number[]): 0 | 1 | 2 | 3 => (v <= steps[0] ? 0 : v <= steps[1] ? 1 : v <= steps[2] ? 2 : 3)

/** Cabeceo sobre el reposo (grados) con el que tocan a la vez la rueda principal y la de cola. */
export function twoPointDeg(af: GliderAirframe): number {
  const m = af.mainWheel
  const nw = af.noseWheel ?? af.tailWheel ?? af.tail
  const tw = af.tailWheel ?? af.tail
  const rest = Math.atan((nw.y - m.y) / (m.x - nw.x))
  const tail = Math.atan((tw.y - m.y) / (m.x - tw.x))
  return ((tail - rest) * 180) / Math.PI
}

export function gradeGliderLanding(s: LandingSample, ac: FlightModel): LandingGrade {
  const gl = ac as Glider
  const L = GLIDER_LIMITS
  const items: GradeItem[] = []
  const comments: LandingGrade['comments'] = []
  let cap = 10
  const add = (id: ItemId, level: 0 | 1 | 2 | 3, penalty: number, text: string, vars: Record<string, string | number> = {}) => items.push({ id, level, penalty, text, vars })
  const r1 = (v: number) => Math.round(v * 10) / 10
  const kmh = (v: number) => Math.round(v * 3.6)

  // --- velocidad vertical ---
  const vsLevel = band(s.vs, [L.vs.good, L.vs.ok, L.vs.firm])
  const hard = s.vs > L.vs.hard
  add('vs', vsLevel, hard ? 5 : [0, 0.5, 1.5, 3][vsLevel], 'school.v.vs', { ms: r1(s.vs), fpm: Math.round((s.vs * 196.85) / 10) * 10 })
  if (hard) cap = Math.min(cap, 4)

  // --- velocidad respecto a la de pérdida ---
  const vStall = Math.max(10, (gl.stallKmh ?? 70) / 3.6)
  const ratio = s.ias / vStall
  const spLevel = band(ratio, [L.speed.good, L.speed.ok, L.speed.fast])
  add('speed', spLevel, [0, 0.5, 1.5, 2.5][spLevel], 'glider.v.speed', { ias: kmh(s.ias), stall: kmh(vStall), gs: kmh(s.gs) })

  // --- actitud: rueda principal y de cola a la vez ---
  const two = gl.af?.mainWheel ? twoPointDeg(gl.af) : 7
  let first: 'two' | 'main' | 'flat' | 'nose' = 'main'
  if (!s.water) {
    if (s.pitchDeg < -0.5) {
      first = 'nose'
      add('attitude', 3, 3, 'glider.v.nose', { deg: r1(s.pitchDeg) })
      cap = Math.min(cap, 5)
    } else if (s.pitchDeg < 1.5) {
      first = 'flat'
      add('attitude', 2, 1.5, 'glider.v.flat', { deg: r1(s.pitchDeg) })
    } else if (s.pitchDeg < L.twoPoint * two) {
      first = 'main'
      add('attitude', 1, 0.5, 'glider.v.main', { deg: r1(s.pitchDeg), two: r1(two) })
    } else {
      first = 'two'
      add('attitude', 0, 0, 'glider.v.two', { deg: r1(s.pitchDeg) })
    }
  }

  // --- alas niveladas ---
  const bank = Math.abs(s.bankDeg)
  const wLevel = band(bank, [L.wings.good, L.wings.ok, L.wings.poor])
  add('wings', wLevel, [0, 0.5, 1.5, 3][wLevel], 'glider.v.wings', { deg: r1(bank), side: s.bankDeg > 0 ? 'school.right' : 'school.left' })
  if (wLevel === 3) cap = Math.min(cap, 5)

  // --- deriva lateral ---
  const dr = Math.abs(s.drift)
  const drLevel = band(dr, [LIMITS.drift.good, LIMITS.drift.ok, LIMITS.drift.poor])
  add('drift', drLevel, [0, 0.5, 1.5, 3][drLevel], 'school.v.drift', { ms: r1(dr), deg: Math.round(Math.abs(s.crabDeg)) })

  // --- pista: alineación, eje, punto ---
  const rw = s.runway
  const outside = rw ? Math.abs(rw.d) > rw.hw || rw.s < -rw.before || rw.s > rw.len : true
  const off = outside && s.wantRunway
  if (rw && !outside) {
    const ax = Math.abs(rw.axisDeg)
    const axLevel = band(ax, [LIMITS.axis.good, LIMITS.axis.ok, LIMITS.axis.poor])
    add('axis', axLevel, [0, 0.5, 1, 2][axLevel], 'school.v.axis', { deg: Math.round(ax) })
    const c = Math.abs(rw.d)
    const cLevel = c <= LIMITS.centre ? 0 : c <= rw.hw * 0.6 ? 1 : 2
    add('centre', cLevel, [0, 0.5, 1][cLevel], 'school.v.centre', { m: r1(c), side: rw.d > 0 ? 'school.right' : 'school.left' })
    if (rw.aim !== null) {
      const e = rw.s - rw.aim
      const pLevel = band(Math.abs(e), [LIMITS.aim.good, LIMITS.aim.ok, LIMITS.aim.poor])
      add('point', pLevel, [0, 0.5, 1.5, 3][pLevel], e >= 0 ? 'school.v.pointLong' : 'school.v.pointShort', { m: Math.round(Math.abs(e)) })
    } else if (!s.wantRunway) {
      // (sin toma pedida, como tras una rotura de cable: se toma recto delante, donde quede pista)
    } else if (rw.s < 0) add('point', 3, 2, 'school.v.zoneShort', { m: Math.round(-rw.s) })
    else if (rw.s <= rw.len / 3) add('point', 0, 0, 'school.v.zoneIn', { m: Math.round(rw.s) })
    else add('point', rw.s > rw.len / 2 ? 2 : 1, rw.s > rw.len / 2 ? 1.5 : 1, 'school.v.zoneLong', { m: Math.round(rw.s) })
  } else if (off) {
    add('centre', 3, 3, 'school.v.offRunway')
    cap = Math.min(cap, 5)
  }

  // --- carrera ---
  if (s.rollout !== null && !s.water) {
    const roLevel = s.rollout <= L.rollout.good ? 0 : s.rollout <= L.rollout.ok ? 1 : 2
    add('rollout', roLevel, [0, 0.5, 1][roLevel], 'school.v.rollout', { m: Math.round(s.rollout) })
  }

  // --- rebotes ---
  if (s.bounces > 0) add('bounce', s.bounces > 1 ? 2 : 1, Math.min(2, s.bounces), 'school.v.bounce', { n: s.bounces })

  let score = Math.max(0, Math.min(cap, 10 - items.reduce((a, i) => a + i.penalty, 0)))
  score = Math.round(score * 2) / 2
  if (s.crash) score = 0

  // --- el instructor: lo peor primero, con qué hacer la próxima vez ---
  const say = (key: string, vars: Record<string, string | number> = {}) => comments.push({ key, vars })
  if (s.crash) say('school.c.crash', { what: s.crash, ms: r1(s.vs) })
  const worst = [...items].filter((i) => i.penalty > 0).sort((a, b) => b.penalty - a.penalty)
  for (const it of worst.slice(0, s.crash ? 1 : 2)) {
    switch (it.id) {
      case 'vs':
        say(it.level < 2 ? 'glider.c.vsSoft' : s.flareAgl === null ? 'glider.c.vsNoFlare' : ratio < 1.05 ? 'glider.c.vsHigh' : 'glider.c.vsHold', { ms: r1(s.vs), agl: s.flareAgl === null ? 0 : r1(s.flareAgl) })
        break
      case 'speed':
        say('glider.c.fast', { ias: kmh(s.ias), stall: kmh(vStall) })
        break
      case 'attitude':
        say(first === 'nose' ? 'glider.c.nose' : first === 'flat' ? 'glider.c.flat' : 'glider.c.main', { ias: kmh(s.ias) })
        break
      case 'wings':
        say('glider.c.wings', { deg: r1(bank), side: s.bankDeg > 0 ? 'school.right' : 'school.left', into: s.bankDeg > 0 ? 'school.left' : 'school.right' })
        break
      case 'drift':
        say('glider.c.drift', { ms: r1(dr), side: s.drift > 0 ? 'school.right' : 'school.left', into: s.drift > 0 ? 'school.left' : 'school.right' })
        break
      case 'axis':
        say('school.c.axis', { deg: Math.round(Math.abs(rw!.axisDeg)), pedal: rw!.axisDeg > 0 ? 'school.left' : 'school.right' })
        break
      case 'centre':
        if (off) say('glider.c.offRunway')
        else say('school.c.centre', { m: r1(Math.abs(rw!.d)), side: rw!.d > 0 ? 'school.right' : 'school.left' })
        break
      case 'point':
        if (rw!.aim !== null) say(rw!.s > rw!.aim ? 'glider.c.pointLong' : 'glider.c.pointShort', { m: Math.round(Math.abs(rw!.s - rw!.aim)) })
        else say(rw!.s < 0 ? 'glider.c.zoneShort' : 'glider.c.zoneLong', { m: Math.round(Math.abs(rw!.s)) })
        break
      case 'rollout':
        say('glider.c.rollout', { m: Math.round(s.rollout ?? 0) })
        break
      case 'bounce':
        say('glider.c.bounce', { n: s.bounces })
        break
    }
  }
  if (!comments.length) say(score >= 9.5 ? 'glider.c.perfect' : 'school.c.good')
  return { score, items, comments, crash: Boolean(s.crash) }
}
