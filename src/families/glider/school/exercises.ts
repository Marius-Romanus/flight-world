// Ejercicios de la escuela de planeadores: los de un curso de piloto de velero, en su orden.
//
// De dónde salen: el programa de la licencia de piloto de planeador (SPL) de la EASA, Part-SFCL,
// AMC2 SFCL.130, el que siguen las escuelas españolas y el manual del instructor de la BGA británica,
// que lo desarrolla ejercicio a ejercicio: 5 efectos de los mandos, 6 alabeos coordinados, 7 vuelo
// recto, 8 virajes, 9a vuelo lento, 9b pérdida, 11a lanzamiento con torno (con sus fallos de
// lanzamiento), 11b remolque, 12 circuito, aproximación y toma, 15a vuelo en térmica. Cada ejercicio
// dice a cuál corresponde (`syllabus`). Las cifras de velocidad son las del manual del ASK 21 (la ficha
// del aparato: aproximación, máxima en torno y en remolque) y las de pérdida, las del propio modelo con
// el peso de ese momento.
//
// Igual que los del autogiro (families/gyro/school/exercises.ts): cada uno es una pequeña máquina de
// estados (`Runner`) que mira al planeador en cada paso y al final da criterios cumplidos o no y una
// nota de 0 a 10. No toca la física ni los mandos, salvo la rotura de cable, que la provoca el
// instructor (`Winch.breakCable`).

import { Vector3 } from 'three'
import type { Settings } from '../../../core/config.ts'
import { Runner, type Criterion, type Ctx, type ExerciseDef, type StartPose } from '../../../core/school/exercise.ts'
import type { LandingGrade, LandingSample } from '../../../core/school/landingScore.ts'
import type { Gate, RwyFrame, Site } from '../../../core/school/site.ts'
import { Aerotow } from '../sim/aerotow.ts'
import type { Glider } from '../sim/glider.ts'
import { Winch } from '../sim/winch.ts'

const KMH = 3.6
const DEG = Math.PI / 180
const kmh = (ms: number) => Math.round(ms * KMH)
const clamp = (v: number, a: number, b: number) => Math.max(a, Math.min(b, v))
const half = (v: number) => Math.round(clamp(v, 0, 10) * 2) / 2
/** diferencia de rumbos (grados, −180…180) */
const dHdg = (a: number, b: number) => ((a - b + 540) % 360) - 180
/** en la pista, 15 m dentro del extremo (donde se alinean los planeadores para salir) */
const lineUp = (f: RwyFrame): StartPose => ({ s: -f.before + 15, d: 0, agl: null, speed: 0, hdg: 0 })
/** en vuelo sobre el campo, en el sentido de la pista, a 90 km/h */
const overField = (agl: number) => (): StartPose => ({ s: 0, d: 0, agl, speed: 25, hdg: 0 })

const _f = new Vector3()
const _r = new Vector3()
const _v = new Vector3()
const _u = new Vector3()

/** Cabeceo del morro sobre el horizonte y alabeo (+ ala derecha abajo), en grados. */
function attitude(ac: Glider): { pitch: number; bank: number } {
  _f.set(1, 0, 0).applyQuaternion(ac.quat)
  _r.set(0, 0, 1).applyQuaternion(ac.quat)
  return { pitch: Math.asin(clamp(_f.y, -1, 1)) / DEG, bank: Math.asin(clamp(-_r.y, -1, 1)) / DEG }
}

/** el hilo de guiñada: derrape en grados */
const slipDeg = (ac: Glider) => Math.abs(ac.beta) / DEG

function landingOk(g: LandingGrade | null, min: number): Criterion {
  return { key: g?.crash ? 'school.k.crash' : 'school.k.landing', vars: { score: (g?.score ?? 0).toFixed(1), min }, ok: Boolean(g) && !g!.crash && g!.score >= min }
}
function onRunway(s: LandingSample | null): Criterion {
  const rw = s?.runway
  const ok = Boolean(rw) && Math.abs(rw!.d) <= rw!.hw && rw!.s >= -rw!.before && rw!.s <= rw!.len
  return { key: 'school.k.onRunway', ok }
}

// ---------------------------------------------------------------------------
// 1. Vuelo recto: velocidad con la palanca, el hilo centrado
// ---------------------------------------------------------------------------
const STRAIGHT = { v: 90, band: 5, slip: 5, hold: 30, hdg: 10, settle: 3, timeout: 180 }

class StraightRunner extends Runner {
  private t = 0
  private cur = 0
  private best = 0
  private hdg0 = 0
  private drift = 0
  private bestDrift = 0
  update(c: Ctx): void {
    const ac = c.ac as Glider
    this.t += c.dt
    const v = ac.ias * KMH
    const slip = slipDeg(ac)
    const lo = STRAIGHT.v - STRAIGHT.band
    const hi = STRAIGHT.v + STRAIGHT.band
    const ok = this.t > STRAIGHT.settle && v >= lo && v <= hi && slip <= STRAIGHT.slip
    if (ok) {
      if (this.cur === 0) {
        this.hdg0 = c.hdg
        this.drift = 0
      }
      this.cur += c.dt
      this.drift = Math.max(this.drift, Math.abs(dHdg(c.hdg, this.hdg0)))
      if (this.cur > this.best) {
        this.best = this.cur
        this.bestDrift = this.drift
      }
    } else this.cur = 0
    this.say(v > hi ? 'glider.straight.fast' : v < lo ? 'glider.straight.slow' : slip > STRAIGHT.slip ? 'glider.straight.slip' : 'glider.straight.hold', { kmh: STRAIGHT.v })
    this.lines = [
      { key: 'school.l.speedBand', vars: { kmh: Math.round(v), lo, hi } },
      { key: 'glider.l.slip', vars: { deg: slip.toFixed(0), max: STRAIGHT.slip } },
      { key: 'school.l.hold', vars: { s: this.cur.toFixed(0), goal: STRAIGHT.hold } },
    ]
    if (this.best >= STRAIGHT.hold || this.t > STRAIGHT.timeout) this.done = true
  }
  criteria(): Criterion[] {
    return [
      { key: 'glider.k.straightHold', vars: { s: Math.round(this.best), min: STRAIGHT.hold }, ok: this.best >= STRAIGHT.hold },
      { key: 'glider.k.straightHdg', vars: { deg: Math.round(this.bestDrift), max: STRAIGHT.hdg }, ok: this.best > 5 && this.bestDrift <= STRAIGHT.hdg },
    ]
  }
  score(): number {
    return half(10 * clamp(this.best / STRAIGHT.hold, 0, 1) - clamp((this.bestDrift - STRAIGHT.hdg / 2) / 5, 0, 3))
  }
}

// ---------------------------------------------------------------------------
// 2. Virajes coordinados de 360°, a 30° de alabeo
// ---------------------------------------------------------------------------
const TURNS = { lo: 20, hi: 40, v: 90, dv: 10, slip: 4, frac: 0.7, settle: 3, timeout: 300 }

class TurnsRunner extends Runner {
  private t = 0
  private turn = 0
  private acc = 0
  private prevHdg = 0
  /** por vuelta: tiempo de viraje sostenido, con el alabeo en la banda, con la velocidad en la banda y derrape acumulado */
  private steady = [0, 0]
  private inBank = [0, 0]
  private inSpeed = [0, 0]
  private slip = [0, 0]
  private full = [false, false]
  update(c: Ctx): void {
    const ac = c.ac as Glider
    this.t += c.dt
    const a = attitude(ac)
    const v = ac.ias * KMH
    if (this.t < TURNS.settle) {
      this.prevHdg = c.hdg
      this.say('glider.turns.s0')
      return
    }
    if (this.turn > 1) return
    const dh = dHdg(c.hdg, this.prevHdg)
    this.prevHdg = c.hdg
    this.acc += dh
    const k = this.turn
    // el primero a la izquierda (el rumbo baja), el segundo a la derecha
    const turned = k === 0 ? -this.acc : this.acc
    // (la entrada y la salida no cuentan: el alabeo se pone y se quita)
    if (turned > 30 && turned < 330) {
      this.steady[k] += c.dt
      if (Math.abs(a.bank) >= TURNS.lo && Math.abs(a.bank) <= TURNS.hi) this.inBank[k] += c.dt
      if (Math.abs(v - TURNS.v) <= TURNS.dv) this.inSpeed[k] += c.dt
      this.slip[k] += slipDeg(ac) * c.dt
    }
    this.say(k === 0 ? 'glider.turns.s1' : 'glider.turns.s2', { kmh: TURNS.v })
    this.lines = [
      { key: 'school.l.turned', vars: { deg: Math.round(clamp(turned, 0, 360)) } },
      { key: 'school.l.bank', vars: { deg: Math.round(Math.abs(a.bank)) } },
      { key: 'school.l.speedDev', vars: { kmh: Math.round(v), ref: TURNS.v } },
      { key: 'glider.l.slip', vars: { deg: slipDeg(ac).toFixed(0), max: TURNS.slip } },
    ]
    if (turned >= 355) {
      this.full[k] = true
      this.turn++
      this.acc = 0
    }
    if (this.turn > 1 || this.t > TURNS.timeout) this.done = true
  }
  private frac(x: number[]): number {
    const st = this.steady[0] + this.steady[1]
    return st > 0 ? (x[0] + x[1]) / st : 0
  }
  criteria(): Criterion[] {
    const st = this.steady[0] + this.steady[1]
    const slip = st > 0 ? (this.slip[0] + this.slip[1]) / st : 99
    return [
      { key: 'school.k.turnsDone', ok: this.full[0] && this.full[1] },
      { key: 'glider.k.turnBank', vars: { pct: Math.round(100 * this.frac(this.inBank)), lo: TURNS.lo, hi: TURNS.hi }, ok: this.frac(this.inBank) >= TURNS.frac },
      { key: 'glider.k.turnSpeed', vars: { pct: Math.round(100 * this.frac(this.inSpeed)), v: TURNS.v, dv: TURNS.dv }, ok: this.frac(this.inSpeed) >= TURNS.frac },
      { key: 'glider.k.turnSlip', vars: { deg: st > 0 ? slip.toFixed(1) : '—', max: TURNS.slip }, ok: slip <= TURNS.slip },
    ]
  }
  score(): number {
    let sc = 0
    for (const k of [0, 1]) {
      if (!this.full[k] || this.steady[k] <= 0) continue
      const bank = this.inBank[k] / this.steady[k]
      const speed = this.inSpeed[k] / this.steady[k]
      const slip = this.slip[k] / this.steady[k]
      sc += 5 - 2.5 * (1 - bank) - 1 * (1 - speed) - clamp((slip - TURNS.slip / 2) / TURNS.slip, 0, 1.5)
    }
    return half(sc)
  }
}

// ---------------------------------------------------------------------------
// 3. Pérdida: reconocerla y salir de ella perdiendo poca altura
// ---------------------------------------------------------------------------
const STALL = { enter: 0.3, loss: 60, bank: 45, vMax: 160, recover: 20, timeout: 150 }

class StallRunner extends Runner {
  private t = 0
  private phase: 'slow' | 'stalled' | 'recovered' = 'slow'
  private hStall = 0
  private tStall = 0
  private loss = 0
  private maxBank = 0
  private maxIas = 0
  private after = 0
  update(c: Ctx): void {
    const ac = c.ac as Glider
    this.t += c.dt
    const a = attitude(ac)
    const v = ac.ias * KMH
    const vs = ac.stallKmh
    if (this.phase === 'slow') {
      this.say('glider.stall.s1', { stall: Math.round(vs) })
      if (!ac.onGround && ac.stallFraction >= STALL.enter && this.t > 2) {
        this.phase = 'stalled'
        this.hStall = c.loc.h
        this.tStall = 0
      }
      if (this.t > STALL.timeout) this.done = true
    } else if (this.phase === 'stalled') {
      this.tStall += c.dt
      this.maxBank = Math.max(this.maxBank, Math.abs(a.bank))
      this.maxIas = Math.max(this.maxIas, v)
      this.say('glider.stall.s2', { kmh: Math.round(1.25 * vs) })
      // fuera de la pérdida: el ala vuela entera, con velocidad y el morro ya de vuelta hacia el horizonte
      if (ac.stallFraction < 0.05 && v >= 1.2 * vs && a.pitch > -8) {
        this.phase = 'recovered'
        this.loss = Math.max(0, this.hStall - c.loc.h)
      }
      if (this.tStall > STALL.recover) {
        this.loss = Math.max(0, this.hStall - c.loc.h)
        this.done = true
      }
    } else {
      this.after += c.dt
      this.maxIas = Math.max(this.maxIas, v)
      this.say('glider.stall.s3', { m: Math.round(this.loss) })
      if (this.after > 3) this.done = true
    }
    this.lines = [
      { key: 'school.l.speedOnly', vars: { kmh: Math.round(v) } },
      { key: 'glider.l.stall', vars: { pct: Math.round(100 * ac.stallFraction) } },
      { key: 'school.l.bank', vars: { deg: Math.round(Math.abs(a.bank)) } },
    ]
    if (this.phase !== 'slow') this.lines.push({ key: 'glider.l.lost', vars: { m: Math.round(Math.max(0, this.hStall - c.loc.h)) } })
  }
  criteria(): Criterion[] {
    const stalled = this.phase !== 'slow'
    const rec = this.phase === 'recovered'
    return [
      { key: 'glider.k.stalled', ok: stalled },
      { key: 'glider.k.recovered', vars: { s: STALL.recover }, ok: rec },
      { key: 'glider.k.stallLoss', vars: { m: stalled ? Math.round(this.loss) : '—', max: STALL.loss }, ok: rec && this.loss <= STALL.loss },
      { key: 'glider.k.stallBank', vars: { deg: stalled ? Math.round(this.maxBank) : '—', max: STALL.bank }, ok: stalled && this.maxBank <= STALL.bank },
      { key: 'glider.k.stallDive', vars: { kmh: stalled ? Math.round(this.maxIas) : '—', max: STALL.vMax }, ok: stalled && this.maxIas <= STALL.vMax },
    ]
  }
  score(): number {
    if (this.phase === 'slow') return 0
    if (this.phase === 'stalled') return 2
    return half(10 - clamp(((this.loss - 30) / 30) * 3, 0, 5) - (this.maxBank > STALL.bank ? 2 : 0) - (this.maxIas > STALL.vMax ? 2 : 0))
  }
}

// ---------------------------------------------------------------------------
// 4 y 6. Lanzamiento con torno · rotura del cable
// ---------------------------------------------------------------------------
/**
 * Lo que se mira de un lanzamiento con torno: alas niveladas en la carrera, rotación suave cerca del
 * suelo (el peligro del torno: subir el morro de golpe a poca altura, y que el cable se rompa ahí),
 * velocidad entre la mínima y la máxima de torno en el ascenso y suelta arriba.
 */
const WINCH = { release: 300, lowAgl: 15, lowPitch: 25, climbAgl: 30, vMin: 80, wings: 10 }

/** Lo que va pasando en un lanzamiento con torno (común al lanzamiento y a la rotura). */
class WinchWatch {
  started = false
  maxBankGround = 0
  maxPitchLow = 0
  minIas = 999
  maxIas = 0
  released = false
  broken = false
  releaseAgl = 0
  step(c: Ctx, w: Winch): void {
    const ac = c.ac as Glider
    const a = attitude(ac)
    if (w.attached && w.phase === 'pull') this.started = true
    if (!this.started) return
    if (w.attached) {
      if (ac.onGround) this.maxBankGround = Math.max(this.maxBankGround, Math.abs(a.bank))
      else if (ac.agl < WINCH.lowAgl) this.maxPitchLow = Math.max(this.maxPitchLow, a.pitch)
      if (!ac.onGround && ac.agl > WINCH.climbAgl) {
        this.minIas = Math.min(this.minIas, ac.ias * KMH)
        this.maxIas = Math.max(this.maxIas, ac.ias * KMH)
      }
    } else if (!this.released && !this.broken) {
      this.broken = w.phase === 'broken'
      this.released = w.phase === 'released'
      this.releaseAgl = w.releaseAgl
    }
  }
}

/** Indicación del lanzamiento según su fase. */
function winchStep(ac: Glider, w: Winch): string {
  if (!w.attached) return w.phase === 'idle' ? 'glider.winch.s0' : 'glider.winch.s5'
  if (w.phase === 'takeup' || w.phase === 'ready') return 'glider.winch.s1'
  if (ac.onGround) return 'glider.winch.s2'
  if (ac.agl < WINCH.climbAgl) return 'glider.winch.s3'
  return 'glider.winch.s4'
}

class WinchRunner extends Runner {
  private readonly watch = new WinchWatch()
  private after = 0
  update(c: Ctx): void {
    const ac = c.ac as Glider
    const w = ac.launch
    if (!(w instanceof Winch)) {
      this.say('glider.winch.none')
      return
    }
    this.watch.step(c, w)
    const a = attitude(ac)
    this.say(winchStep(ac, w), { lo: WINCH.vMin + 10, hi: ac.af.vWinch - 30, max: ac.af.vWinch })
    this.lines = [
      { key: 'school.l.agl', vars: { m: Math.max(0, ac.agl).toFixed(0), max: 0 } },
      { key: 'school.l.speedOnly', vars: { kmh: kmh(ac.ias) } },
      { key: 'school.l.nose', vars: { deg: a.pitch.toFixed(0) } },
    ]
    if (this.watch.released || this.watch.broken) {
      this.after += c.dt
      if (this.after > 4) this.done = true
    }
  }
  criteria(): Criterion[] {
    const w = this.watch
    return [
      { key: 'glider.k.released', ok: w.released },
      { key: 'glider.k.releaseAgl', vars: { m: w.released || w.broken ? Math.round(w.releaseAgl) : '—', min: WINCH.release }, ok: w.released && w.releaseAgl >= WINCH.release },
      { key: 'glider.k.rotation', vars: { deg: Math.round(w.maxPitchLow), max: WINCH.lowPitch, agl: WINCH.lowAgl }, ok: w.started && w.maxPitchLow <= WINCH.lowPitch },
      { key: 'glider.k.climbSpeed', vars: { lo: w.minIas > 900 ? '—' : Math.round(w.minIas), hi: Math.round(w.maxIas), min: WINCH.vMin, max: 150 }, ok: w.minIas >= WINCH.vMin && w.maxIas <= 150 },
      { key: 'glider.k.wingsGround', vars: { deg: Math.round(w.maxBankGround), max: WINCH.wings }, ok: w.started && w.maxBankGround <= WINCH.wings },
    ]
  }
  score(): number {
    const k = this.criteria()
    const short = this.watch.released ? clamp((WINCH.release - this.watch.releaseAgl) / 50, 0, 3) : 0
    return half(10 - 2 * k.slice(2).filter((x) => !x.ok).length - (this.watch.released ? 0 : 4) - short)
  }
}

const BREAK = { lower: 3, pitch: 5, vMin: 80 }

class CableBreakRunner extends Runner {
  private readonly watch = new WinchWatch()
  private readonly breakAgl: number
  private broke = false
  private tBreak = 0
  private lowered: number | null = null
  private minIas = 999
  private stalled = false
  constructor() {
    super()
    // el instructor rompe el cable entre 50 y 120 m: no se sabe cuándo
    this.breakAgl = 50 + Math.random() * 70
  }
  update(c: Ctx): void {
    const ac = c.ac as Glider
    const w = ac.launch
    if (!(w instanceof Winch)) {
      this.say('glider.winch.none')
      return
    }
    this.watch.step(c, w)
    const a = attitude(ac)
    if (!this.broke) {
      if (w.attached && w.phase === 'pull' && !ac.onGround && ac.agl >= this.breakAgl) w.breakCable(ac)
      // (si suelta él antes de la rotura, el ejercicio sigue desde ahí: es el mismo fallo)
      if (this.watch.started && !w.attached) this.broke = true
      this.say(winchStep(ac, w), { lo: WINCH.vMin + 10, hi: ac.af.vWinch - 30, max: ac.af.vWinch })
    } else {
      this.tBreak += c.dt
      if (this.lowered === null && a.pitch <= BREAK.pitch) this.lowered = this.tBreak
      // (por debajo de 8 m ya es la recogida: ahí la velocidad tiene que caer)
      if (this.lowered !== null && !ac.onGround && ac.agl > 8) this.minIas = Math.min(this.minIas, ac.ias * KMH)
      if (!ac.onGround && ac.stallFraction > 0.35) this.stalled = true
      this.say(this.lowered === null ? 'glider.break.s1' : 'glider.break.s2', { kmh: ac.af.vApproach })
    }
    this.lines = [
      { key: 'school.l.agl', vars: { m: Math.max(0, ac.agl).toFixed(0), max: 0 } },
      { key: 'school.l.speedOnly', vars: { kmh: kmh(ac.ias) } },
      { key: 'school.l.nose', vars: { deg: a.pitch.toFixed(0) } },
    ]
  }
  criteria(): Criterion[] {
    const lowered = this.lowered !== null && this.lowered <= BREAK.lower
    return [
      { key: 'glider.k.lowerNose', vars: { s: this.lowered === null ? '—' : this.lowered.toFixed(1), max: BREAK.lower }, ok: this.broke && lowered },
      { key: 'glider.k.breakSpeed', vars: { kmh: this.minIas > 900 ? '—' : Math.round(this.minIas), min: BREAK.vMin }, ok: this.broke && this.minIas >= BREAK.vMin && this.minIas < 900 },
      { key: 'glider.k.noStall', ok: this.broke && !this.stalled },
      landingOk(this.landing, 4),
    ]
  }
  score(): number {
    const k = this.criteria()
    const task = 10 - 3.5 * k.slice(0, -1).filter((x) => !x.ok).length
    return half(0.6 * (this.landing?.score ?? 0) + 0.4 * clamp(task, 0, 10))
  }
}

// ---------------------------------------------------------------------------
// 5. Remolque: en posición detrás de la remolcadora
// ---------------------------------------------------------------------------
/**
 * Posición de remolque «alta»: el planeador justo por encima de la estela de la remolcadora, en su eje.
 * Se mide respecto a la trayectoria de la remolcadora (no a la horizontal: sube a 2-3 m/s): de lado y
 * por encima o por debajo de su senda, en metros. Fuera de [-4, +8] m arriba-abajo o a más de 10 m de
 * lado ya no se está en posición; a más de 25 m de lado o 15 m por encima, la remolcadora está en
 * peligro (un planeador alto le levanta la cola).
 */
const TOW = { height: 400, lat: 10, lo: -4, hi: 8, frac: 0.7, latBad: 25, hiBad: 15 }

class AerotowRunner extends Runner {
  private airT = 0
  private inT = 0
  private unsafe = false
  private broken = false
  private released = false
  private releaseAgl = 0
  private after = 0
  private lat = 0
  private vert = 0
  update(c: Ctx): void {
    const ac = c.ac as Glider
    const tow = ac.launch
    if (!(tow instanceof Aerotow)) {
      this.say('glider.tow.none')
      return
    }
    // posición respecto a la senda de la remolcadora
    const v = _v.copy(tow.vel)
    const sp = v.length()
    if (sp > 5) {
      v.multiplyScalar(1 / sp)
      _r.set(-v.z, 0, v.x).normalize() // derecha, horizontal
      _u.set(0, 1, 0).addScaledVector(v, -v.y).normalize() // arriba, perpendicular a la senda
      _f.copy(ac.pos).sub(tow.pos)
      this.lat = _f.dot(_r)
      this.vert = _f.dot(_u)
    }
    const flying = tow.attached && tow.phase === 'pull' && !ac.onGround && !tow.onGround
    if (flying) {
      this.airT += c.dt
      const inPos = Math.abs(this.lat) <= TOW.lat && this.vert >= TOW.lo && this.vert <= TOW.hi
      if (inPos) this.inT += c.dt
      if (Math.abs(this.lat) > TOW.latBad || this.vert > TOW.hiBad) this.unsafe = true
    }
    if (!tow.attached && tow.phase !== 'idle' && !this.released && !this.broken) {
      this.broken = tow.phase === 'broken'
      this.released = tow.phase === 'released'
      this.releaseAgl = tow.releaseAgl
    }
    if (!tow.attached) this.say(tow.phase === 'idle' ? 'glider.tow.s0' : 'glider.tow.s4')
    else if (ac.onGround || tow.onGround) this.say('glider.tow.s1')
    else if (c.loc.h > tow.releaseHeight - 5) this.say('glider.tow.s3')
    else if (Math.abs(this.lat) > TOW.lat) this.say(this.lat > 0 ? 'glider.tow.right' : 'glider.tow.left')
    else if (this.vert > TOW.hi) this.say('glider.tow.high')
    else if (this.vert < TOW.lo) this.say('glider.tow.low')
    else this.say('glider.tow.s2')
    this.lines = [
      { key: 'glider.l.towPos', vars: { lat: Math.abs(this.lat).toFixed(0), side: this.lat > 0 ? 'school.right' : 'school.left', vert: this.vert.toFixed(0) } },
      { key: 'glider.l.towIn', vars: { pct: this.airT > 0 ? Math.round((100 * this.inT) / this.airT) : 0 } },
      { key: 'school.l.speedOnly', vars: { kmh: kmh(ac.ias) } },
      { key: 'school.l.agl', vars: { m: Math.max(0, c.loc.h).toFixed(0), max: 0 } },
    ]
    if (this.released || this.broken) {
      this.after += c.dt
      if (this.after > 5) this.done = true
    }
  }
  private frac(): number {
    return this.airT > 0 ? this.inT / this.airT : 0
  }
  criteria(): Criterion[] {
    return [
      { key: 'glider.k.towPos', vars: { pct: Math.round(100 * this.frac()), min: Math.round(100 * TOW.frac) }, ok: this.frac() >= TOW.frac },
      { key: 'glider.k.towSafe', ok: this.airT > 0 && !this.unsafe },
      { key: 'glider.k.towRelease', vars: { m: this.released ? Math.round(this.releaseAgl) : '—', min: TOW.height - 50 }, ok: this.released && this.releaseAgl >= TOW.height - 50 },
    ]
  }
  score(): number {
    return half(10 * clamp((this.frac() - 0.3) / 0.6, 0, 1) - (this.unsafe ? 3 : 0) - (this.released ? 0 : 3))
  }
}

// ---------------------------------------------------------------------------
// 7. Circuito de velero: viento en cola, base y final, sin motor que lo arregle
// ---------------------------------------------------------------------------
/**
 * El circuito de un velero baja todo el rato: no hay altitud que mantener, sino alturas que tener en
 * cada punto. Se entra en el tramo de viento en cola por debajo de la altura máxima del circuito (en
 * Ocaña, 330 m), se llega al través del umbral con altura para decidir, se vira a base con margen y el
 * viraje a final queda hecho por encima de 90 m (300 ft, lo que pide la BGA): un viraje a final bajo
 * es el accidente clásico del vuelo a vela. Separación: la de la carta (Ocaña: la autopista R-4, a
 * 1450 m) o 600 m en otra pista. La base, 800 m antes del umbral, y la puerta de final, a 600 m y
 * 110 m de altura: desde ahí queda una senda de 1:6 a 1:8 hasta el primer tercio de la pista, la de
 * una aproximación con medios aerofrenos (más cerca y más alto pediría los aerofrenos a fondo).
 */
const CIRCUIT = { width: 600, finalTurn: 90, base: 800, final: 600 }

function gliderCircuitGates(f: RwyFrame, side: 1 | -1, _H: number, site: Site): Gate[] {
  const W = (site.circuitWidth ?? CIRCUIT.width) * side
  const L = Math.min(f.len, 1200)
  return [
    { id: 'downwind', s: L, d: W, h: 265, hh: 65, ts: -1, td: 0, level: false },
    { id: 'abeam', s: 0, d: W, h: 220, hh: 70, ts: -1, td: 0, level: false },
    { id: 'base', s: -CIRCUIT.base, d: W * 0.5, h: 170, hh: 60, ts: 0, td: -side, level: false },
    { id: 'final', s: -CIRCUIT.final, d: 0, h: 110, hh: 50, ts: 1, td: 0, level: false },
  ]
}

class CircuitRunner extends Runner {
  private readonly gates: Gate[]
  private i = 0
  private hit: boolean[] = []
  private prevSide = 0
  private told = false
  private finalTurn: number | null = null
  private pastBase = false
  constructor(f: RwyFrame, side: 1 | -1, H: number, site: Site) {
    super()
    this.gates = gliderCircuitGates(f, side, H, site)
  }
  update(c: Ctx): void {
    if (!this.told) {
      this.told = true
      c.nextGate(0)
    }
    const ac = c.ac as Glider
    const g = this.gates[this.i]
    if (g) {
      const along = (c.loc.s - g.s) * g.ts + (c.loc.d - g.d) * g.td
      const across = Math.abs(-(c.loc.s - g.s) * g.td + (c.loc.d - g.d) * g.ts)
      const dh = c.loc.h - g.h
      if (this.prevSide < 0 && along >= 0 && across < 900) {
        this.hit[this.i] = across <= 60 + 30 && Math.abs(dh) <= (g.hh ?? 35) + 10
        if (g.id === 'base') this.pastBase = true
        this.i++
        this.prevSide = 0
        c.nextGate(this.i)
      } else this.prevSide = along < 0 ? -1 : this.prevSide
      const dist = Math.hypot(c.loc.s - g.s, c.loc.d - g.d)
      this.say(`glider.circuit.${g.id}`, { kmh: ac.af.vApproach, lo: Math.round(g.h - (g.hh ?? 35)), hi: Math.round(g.h + (g.hh ?? 35)) })
      this.lines = [
        { key: 'school.l.gate', vars: { n: this.i + 1, of: this.gates.length, m: Math.round(dist / 10) * 10 } },
        { key: 'glider.l.gateH', vars: { m: Math.round(c.loc.h), lo: Math.round(g.h - (g.hh ?? 35)), hi: Math.round(g.h + (g.hh ?? 35)) } },
        { key: 'school.l.speedOnly', vars: { kmh: kmh(ac.ias) } },
      ]
    } else {
      this.say('glider.circuit.land', { kmh: ac.af.vApproach })
      this.lines = [
        { key: 'school.l.agl', vars: { m: Math.max(0, ac.agl).toFixed(0), max: 0 } },
        { key: 'school.l.speedOnly', vars: { kmh: kmh(ac.ias) } },
      ]
    }
    // viraje a final: la primera vez que, pasada la base, el rumbo queda a menos de 20° del de la pista
    if (this.pastBase && this.finalTurn === null && !ac.onGround && Math.abs(c.hdgRel) < 20) this.finalTurn = c.loc.h
  }
  criteria(): Criterion[] {
    const n = this.hit.filter(Boolean).length
    return [
      { key: 'school.k.gates', vars: { n, of: this.gates.length }, ok: n === this.gates.length },
      { key: 'glider.k.finalTurn', vars: { m: this.finalTurn === null ? '—' : Math.round(this.finalTurn), min: CIRCUIT.finalTurn }, ok: this.finalTurn !== null && this.finalTurn >= CIRCUIT.finalTurn },
      onRunway(this.landingSample),
      landingOk(this.landing, 5),
    ]
  }
  score(): number {
    const n = this.hit.filter(Boolean).length
    const low = this.finalTurn === null || this.finalTurn < CIRCUIT.finalTurn ? 3 : 0
    const task = (10 * n) / this.gates.length - low
    return half(0.5 * (this.landing?.score ?? 0) + 0.5 * clamp(task, 0, 10))
  }
}

// ---------------------------------------------------------------------------
// 8. Toma de precisión con aerofrenos
// ---------------------------------------------------------------------------
/** punto de toma (m desde el umbral) y tolerancia; banda de velocidad de aproximación (km/h sobre la de aproximación) */
const PRECISION = { aim: 120, pass: 25, vLo: -5, vHi: 20 }

class PrecisionRunner extends Runner {
  private minV = 999
  private maxV = 0
  private vApp = 90
  update(c: Ctx): void {
    const ac = c.ac as Glider
    const v = ac.ias * KMH
    const vApp = (this.vApp = ac.af.vApproach)
    // (la velocidad se mira ya asentado en la senda, no al sacar los aerofrenos ni en la recogida)
    if (!ac.onGround && ac.agl < 80 && ac.agl > 15) {
      this.minV = Math.min(this.minV, v)
      this.maxV = Math.max(this.maxV, v)
    }
    this.say(ac.agl > 15 ? 'glider.precision.s1' : 'glider.precision.s2', { m: PRECISION.aim, kmh: vApp })
    this.lines = [
      { key: 'school.l.toPoint', vars: { m: Math.round(PRECISION.aim - c.loc.s) } },
      { key: 'school.l.speedOnly', vars: { kmh: Math.round(v) } },
      { key: 'glider.l.brakes', vars: { pct: Math.round(100 * ac.airbrake) } },
      { key: 'school.l.centre', vars: { m: Math.abs(c.loc.d).toFixed(0) } },
    ]
  }
  criteria(): Criterion[] {
    const rw = this.landingSample?.runway
    const e = rw ? Math.abs(rw.s - PRECISION.aim) : 999
    const lo = this.vApp + PRECISION.vLo
    const hi = this.vApp + PRECISION.vHi
    return [
      { key: 'school.k.point', vars: { m: rw ? Math.round(e) : '—', max: PRECISION.pass }, ok: e <= PRECISION.pass },
      { key: 'glider.k.approachSpeed', vars: { lo: this.minV > 900 ? '—' : Math.round(this.minV), hi: Math.round(this.maxV), min: lo, max: hi }, ok: this.minV >= lo && this.maxV <= hi },
      onRunway(this.landingSample),
      landingOk(this.landing, 5),
    ]
  }
  score(): number {
    const speed = this.minV >= this.vApp + PRECISION.vLo && this.maxV <= this.vApp + PRECISION.vHi ? 0 : 1
    return half((this.landing?.score ?? 0) - speed)
  }
}

// ---------------------------------------------------------------------------
// 9. Térmica: encontrarla, centrarla y subir
// ---------------------------------------------------------------------------
/** altura que hay que ganar (m), tiempo (s) y subida media mínima en viraje (m/s) */
const THERMAL = { gain: 200, timeout: 720, slow: 480, rate: 0.5 }

class ThermalRunner extends Runner {
  private t = 0
  private h0: number | null = null
  private gained = 0
  private circling = 0
  private found = false
  update(c: Ctx): void {
    const ac = c.ac as Glider
    this.t += c.dt
    if (this.h0 === null) this.h0 = c.loc.h
    this.gained = Math.max(this.gained, c.loc.h - this.h0)
    const a = attitude(ac)
    if (Math.abs(a.bank) > 15 && this.found) this.circling += c.dt
    const air = c.air
    if (!air) this.say('glider.thermal.noAir')
    else {
      const dist = Math.hypot(air.thE, air.thN)
      if (air.thPeak <= 0.2 && ac.vario < 0.3) this.say('glider.thermal.none')
      else if (dist > Math.max(80, air.thRadius) && ac.vario < 0.5) {
        // dónde la ve el instructor, como la hora de un reloj con las 12 en el morro
        const rel = dHdg((Math.atan2(air.thE, air.thN) / DEG + 360) % 360, c.hdg)
        const clock = ((Math.round(rel / 30) + 12 - 1) % 12) + 1
        this.say('glider.thermal.find', { m: Math.round(dist / 50) * 50, clock })
      } else {
        this.found = true
        this.say(ac.vario > 0.3 ? 'glider.thermal.in' : 'glider.thermal.edge')
      }
    }
    this.lines = [
      { key: 'glider.l.gained', vars: { m: Math.round(this.gained), goal: THERMAL.gain } },
      { key: 'glider.l.vario', vars: { sign: ac.vario >= 0 ? '+' : '−', ms: Math.abs(ac.vario).toFixed(1) } },
      { key: 'school.l.speedOnly', vars: { kmh: kmh(ac.ias) } },
      { key: 'glider.l.time', vars: { min: Math.floor(this.t / 60), s: String(Math.floor(this.t % 60)).padStart(2, '0') } },
    ]
    if (this.gained >= THERMAL.gain || this.t > THERMAL.timeout) this.done = true
  }
  private rate(): number {
    return this.circling > 20 ? this.gained / this.circling : 0
  }
  criteria(): Criterion[] {
    return [
      { key: 'glider.k.gain', vars: { m: Math.round(this.gained), min: THERMAL.gain, min2: Math.round(THERMAL.timeout / 60) }, ok: this.gained >= THERMAL.gain },
      { key: 'glider.k.climbRate', vars: { ms: this.rate().toFixed(1), min: THERMAL.rate }, ok: this.rate() >= THERMAL.rate },
    ]
  }
  score(): number {
    const late = this.gained >= THERMAL.gain ? clamp((this.t - THERMAL.slow) / 120, 0, 2) : 0
    return half(10 * clamp(this.gained / THERMAL.gain, 0, 1) - (this.rate() < THERMAL.rate ? 2 : 0) - late)
  }
}

// ---------------------------------------------------------------------------
// Catálogo
// ---------------------------------------------------------------------------
const HEAD = { rel: 0, kt: 5 }

/**
 * Condiciones de los ejercicios: con las del ejercicio, aire en calma (sin térmicas ni relieve: las
 * notas se pueden comparar); el de la térmica, una tarde de verano con cúmulos.
 */
const calmAir = (s: Settings, ex: boolean) => {
  if (ex) s.terrainWind = false
}
/** (los lanzamientos de los ejercicios los vuela el alumno: sin el piloto automático del modo fácil) */
const winchLaunch = (s: Settings, ex: boolean) => {
  calmAir(s, ex)
  s.launch = 'winch'
  s.launchMode = 'normal'
  s.winchCable = 1000
}

export const GLIDER_EXERCISES: ExerciseDef[] = [
  {
    id: 'glStraight',
    syllabus: 'SPL Ex 5 · 7',
    wind: HEAD,
    landing: false,
    wantRunway: false,
    prepare: calmAir,
    start: overField(400),
    make: () => new StraightRunner(),
  },
  {
    id: 'glTurns',
    syllabus: 'SPL Ex 6 · 8',
    wind: HEAD,
    landing: false,
    wantRunway: false,
    prepare: calmAir,
    start: overField(500),
    make: () => new TurnsRunner(),
  },
  {
    id: 'glStall',
    syllabus: 'SPL Ex 9a · 9b',
    wind: HEAD,
    landing: false,
    wantRunway: false,
    prepare: calmAir,
    start: overField(600),
    make: () => new StallRunner(),
  },
  {
    id: 'glWinch',
    syllabus: 'SPL Ex 11a',
    wind: HEAD,
    landing: false,
    wantRunway: false,
    prepare: winchLaunch,
    start: lineUp,
    make: () => new WinchRunner(),
  },
  {
    id: 'glAerotow',
    syllabus: 'SPL Ex 11b',
    wind: HEAD,
    landing: false,
    wantRunway: false,
    prepare: (s, ex) => {
      calmAir(s, ex)
      s.launch = 'aerotow'
      s.launchMode = 'normal'
      s.towHeight = TOW.height
    },
    start: lineUp,
    make: () => new AerotowRunner(),
  },
  {
    id: 'glCableBreak',
    syllabus: 'SPL Ex 11a · 2',
    wind: HEAD,
    landing: true,
    wantRunway: false,
    prepare: winchLaunch,
    start: lineUp,
    make: () => new CableBreakRunner(),
  },
  {
    id: 'glCircuit',
    syllabus: 'SPL Ex 12',
    wind: HEAD,
    landing: true,
    wantRunway: true,
    prepare: calmAir,
    // entrando en el tramo de viento en cola, 600 m antes de pasar el final de la pista, a 300 m
    start: (f, side, _H, site) => ({ s: Math.min(f.len, 1200) + 600, d: side * (site.circuitWidth ?? CIRCUIT.width), agl: 300, speed: 25, hdg: 180 }),
    gates: gliderCircuitGates,
    make: (f, side, H, site) => new CircuitRunner(f, side, H, site),
  },
  {
    id: 'glPrecision',
    syllabus: 'SPL Ex 12',
    wind: HEAD,
    landing: true,
    wantRunway: true,
    aim: PRECISION.aim,
    prepare: calmAir,
    // en final a 1 km del umbral y 110 m: más alto que la senda sin aerofrenos (fineza 30), para usarlos
    start: () => ({ s: -1000, d: 0, agl: 110, speed: 25, hdg: 0 }),
    boxes: () => [[PRECISION.aim - PRECISION.pass, PRECISION.aim + PRECISION.pass, PRECISION.aim]],
    make: () => new PrecisionRunner(),
  },
  {
    id: 'glThermal',
    syllabus: 'SPL Ex 15a',
    wind: HEAD,
    landing: false,
    wantRunway: false,
    exHour: 14,
    prepare: (s, ex) => {
      // (las térmicas salen del viento del relieve: sin él no hay ninguna)
      s.terrainWind = true
      if (ex) {
        s.dayOfYear = 172
        s.clouds = 'fair'
      }
    },
    start: overField(600),
    make: () => new ThermalRunner(),
  },
]
