// Dinámica de vuelo de un planeador (velero) de ala fija: cuerpo rígido de 6 grados de libertad, ala
// por franjas (cada una con su viento, su ángulo de ataque, su alerón y su aerofreno), cola en T,
// fuselaje, tren de una rueda con patines y el cable del torno o la cuerda de remolque.
//
// Del núcleo toma el aire y el viento (`Environment`), el suelo y los apoyos (sim/contacts.ts), el agua
// (sim/hydro.ts), las superficies planas de la cola (sim/aero.ts) y el parte de accidente. Cumple el
// contrato común (`FlightModel`, src/core/sim/flight.ts): el juego lo lleva igual que a un autogiro.
//
// Por qué por franjas: con 17 m de envergadura, las dos alas no vuelan en el mismo aire. Al alabear,
// la que baja ve más ángulo de ataque (amortiguamiento de alabeo); al guiñar, la de fuera va más
// deprisa; el alerón que baja frena más que el que sube (guiñada adversa); en el borde de una térmica
// un ala sube más que la otra, y en la pérdida cada tramo se descuelga cuando le toca.
//
// Marco del mundo: X este, Y arriba, Z sur. Marco del cuerpo: x adelante, y arriba, z derecha; origen en el CG.

import { Matrix3, Matrix4, Quaternion, Vector3 } from 'three'
import { liftSlope, plate, smooth01 } from '../../../core/sim/aero.ts'
import { PASSENGER_MASS, PILOT_MASS } from '../../../core/sim/airframe.ts'
import { makeContact, stepContacts, type Contact, type ContactRules } from '../../../core/sim/contacts.ts'
import type { Controls } from '../../../core/sim/controls.ts'
import type { CrashInfo, Environment, FlightModel, FlightNotice } from '../../../core/sim/flight.ts'
import { Hydro, waterCrashInfo } from '../../../core/sim/hydro.ts'
import { Powerplant } from '../../../core/sim/powerplant.ts'
import { partLabel, t } from '../../../core/i18n.ts'
import { ASK21, chordAt, semispan, wingArea, type GliderAirframe } from './airframes.ts'
import type { Launch } from './launch.ts'
import './text.ts'

const DEG = Math.PI / 180
const G = 9.80665
/** franjas por semiala */
const STRIPS = 12
/** la palanca del compensador mueve el punto neutro de la de profundidad esta fracción de su recorrido */
const TRIM_AUTHORITY = 0.45
/** resistencia mínima del perfil de la cola (simétrico, laminar) */
const TAIL_CD0 = 0.008

const _v = new Vector3()
const _v2 = new Vector3()
const _v3 = new Vector3()
const _v4 = new Vector3()
const _f = new Vector3()
const _m = new Vector3()
const _r = new Vector3()
const _u = new Vector3()
const _F = new Vector3()
const _t = new Vector3()
const _n = new Vector3()
const _gB = new Vector3()
const _q = new Quaternion()
const _mat = new Matrix3()
const _matT = new Matrix3()
const _m4 = new Matrix4()
const X = new Vector3(1, 0, 0)
const Y = new Vector3(0, 1, 0)
const Z = new Vector3(0, 0, 1)
const _sec = { cl: 0, cd: 0 }
const _pf = { x: 0, n: 0 }
const _ch = { chord: 0, sweep: 0 }

export class Glider implements FlightModel {
  // --- estado ---
  readonly pos = new Vector3()
  readonly vel = new Vector3()
  readonly quat = new Quaternion()
  readonly omega = new Vector3()
  mass = 445
  readonly inertia = new Vector3(2700, 3500, 1150)

  af: GliderAirframe = ASK21

  // --- lo que el contrato común pide del motor: un planeador puro no lo tiene ---
  engineOn = false
  enginePower = 0
  engineRpm = 0
  maxPower = 0
  readonly pp = new Powerplant()
  readonly hydro = new Hydro()

  // --- mandos tal como han quedado (para la vista) ---
  /** timón de dirección (rad, + a la derecha), de profundidad (rad, + borde de salida abajo) y alerones (−1..1) */
  rudder = 0
  elevator = 0
  aileron = 0
  /** aerofrenos: 0 dentro … 1 fuera del todo */
  airbrake = 0
  noseSteer = 0
  gearPos = 1
  gearDown = true

  // --- salidas ---
  ias = 0
  tas = 0
  aoa = 0
  beta = 0
  gLoad = 1
  vs = 0
  agl = 0
  onGround = false
  onWater = false
  groundSpeed = 0
  wheelRolling = 0
  hardness = 0
  crash: CrashInfo | null = null
  warnings: string[] = []
  readonly specificForceBody = new Vector3()
  /** variómetro de energía total (m/s): lo que sube o baja el aparato descontado lo que cambia de velocidad */
  vario = 0
  /** coeficiente de sustentación del ala y fracción de su superficie en pérdida (0..1) */
  wingCL = 0
  stallFraction = 0
  /** resistencia y sustentación totales del último paso (N), para los bancos de pruebas */
  lift = 0
  drag = 0

  /** torno o remolque enganchable en este vuelo (null: sin lanzamiento, salida en el aire) */
  launch: Launch | null = null
  /** fuerza del cable (mundo, N) y dónde tira (origen del modelo): las pone `launch` en cada paso */
  readonly towForce = new Vector3()
  readonly towPoint = new Vector3()
  /** un ayudante sujeta la punta del ala (aparato parado en la salida, hasta que los alerones mandan) */
  wingHeld = false

  /** ajustes finos para los bancos de pruebas (lo demás, en la ficha) */
  readonly tune = { cd0: 0, cdK: 0, oswald: 0, bodyCdA: 0, clMax: 0, tailIncidence: 0, brakeCd: 0, brakeDcl: 0 }

  private contacts: Contact[] = []
  private contactPts: Vector3[] = []
  private readonly contactRules: ContactRules = {
    tailWheelSteer: 1,
    tailSkid: false,
    brakeMu: 0.45,
    brake: 0,
    impact: (c, impact, pv) => this.checkImpact(c, impact, pv),
  }
  private passenger = false
  /** centro de gravedad con la carga actual (origen del modelo) y su desplazamiento respecto al de la ficha */
  readonly cg = new Vector3(0.08, 0.1, 0)
  readonly cgOff = new Vector3()
  private restHeight = 1
  private readonly notices: FlightNotice[] = []
  private overG = 0
  private teEnergy = 0
  private teInit = false

  // --- ala por franjas (una semiala; la otra, simétrica) ---
  private stripY: number[] = []
  private stripX: number[] = []
  private stripArea: number[] = []
  private stripChord: number[] = []
  private stripTwist: number[] = []
  private stripAil: number[] = []
  private stripBrake: number[] = []
  private span = 17
  private area = 17.95
  private aspect = 16.1
  private slope = 5.5
  private tailSlope = 4.2
  private finSlope = 2.7

  constructor(airframe: GliderAirframe = ASK21) {
    this.setAirframe(airframe)
  }

  setAirframe(af: GliderAirframe): void {
    this.af = af
    const w = af.wing
    const b2 = semispan(w)
    this.span = 2 * b2
    this.area = wingArea(w)
    this.aspect = (this.span * this.span) / this.area
    this.slope = liftSlope(this.aspect)
    this.tailSlope = liftSlope((af.tailplane.span * af.tailplane.span) / af.stabArea)
    this.finSlope = liftSlope(af.finSpec.aspect)
    this.tune.cd0 = w.cd0
    this.tune.cdK = w.cdK
    this.tune.oswald = w.oswald
    this.tune.bodyCdA = af.body.cdA
    this.tune.clMax = w.clMax
    this.tune.tailIncidence = af.tailplane.incidence
    this.tune.brakeCd = w.airbrake.cd
    this.tune.brakeDcl = w.airbrake.dcl
    this.contactRules.brakeMu = af.brakeMu
    this.contactRules.tailWheelSteer = af.tailWheelSteer ?? 1
    // franjas
    this.stripY = []
    this.stripX = []
    this.stripArea = []
    this.stripChord = []
    this.stripTwist = []
    this.stripAil = []
    this.stripBrake = []
    const overlap = (y0: number, y1: number, a: number, b: number) => Math.max(0, Math.min(y1, b) - Math.max(y0, a)) / (y1 - y0)
    for (let i = 0; i < STRIPS; i++) {
      const y0 = (b2 * i) / STRIPS
      const y1 = (b2 * (i + 1)) / STRIPS
      const yc = (y0 + y1) / 2
      chordAt(w, y0, _ch)
      const c0 = _ch.chord
      chordAt(w, y1, _ch)
      const c1 = _ch.chord
      chordAt(w, yc, _ch)
      this.stripY.push(yc)
      this.stripChord.push(_ch.chord)
      this.stripArea.push(((c0 + c1) / 2) * (y1 - y0))
      // centro aerodinámico de la franja: al 25 % de su cuerda
      this.stripX.push(w.rootLE.x - _ch.sweep - 0.25 * _ch.chord)
      this.stripTwist.push(w.twist * DEG * (yc / b2))
      this.stripAil.push(overlap(y0, y1, w.aileron.from * b2, w.aileron.to * b2))
      this.stripBrake.push(overlap(y0, y1, w.airbrake.from * b2, w.airbrake.to * b2))
    }
    this.pp.setAirframe(af)
    this.hydro.setAirframe(af)
    this.contactPts = [af.mainWheel, ...(af.noseWheel ? [af.noseWheel] : []), ...(af.tailWheel ? [af.tailWheel] : []), af.tail, af.tipL, af.tipR, ...af.crashPoints.map((c) => c.p)]
    const c = (name: string, kind: Contact['kind'], p: Vector3, k: number, cDamp: number): Contact => makeContact(name, kind, p.clone(), k, cDamp)
    this.contacts = [
      // rueda principal con amortiguador de goma; las de morro y cola, sin freno
      c('rueda principal', 'wheel', af.mainWheel, 120000, 7000),
      ...(af.noseWheel ? [c('rueda de morro', 'nose', af.noseWheel, 60000, 3500)] : []),
      ...(af.tailWheel ? [c('rueda de cola', 'tailwheel', af.tailWheel, 40000, 2500)] : []),
      c('patín de cola', 'skid', af.tail, 45000, 3000),
      // el ala flexa: la punta apoya blanda
      c('punta de ala izquierda', 'skid', af.tipL, 6000, 700),
      c('punta de ala derecha', 'skid', af.tipR, 6000, 700),
      ...af.crashPoints.map((cp) => c(cp.name, 'crash', cp.p, 80000, 5000)),
    ]
    this.setLoad(this.passenger)
    this.restHeight = this.restAttitude().height
  }

  /** Masa en orden de vuelo: vacío + piloto (+ acompañante). El peso de cada uno mueve el centro de gravedad. */
  setLoad(passenger: boolean): void {
    this.passenger = passenger
    const af = this.af
    const pax = passenger && (af.seats ?? 2) > 1 ? PASSENGER_MASS : 0
    this.mass = af.emptyMass + PILOT_MASS + pax
    // el CG de la ficha vale con la carga de referencia: el piloto solo; el acompañante lo adelanta
    this.cgOff.set(0, 0, 0)
    if (pax) {
      this.cgOff.x = (pax * (af.seatRear.x - af.cg.x)) / this.mass
      this.cgOff.y = (pax * (af.seatRear.y - af.cg.y)) / this.mass
    }
    this.cg.copy(af.cg).add(this.cgOff)
    for (let i = 0; i < this.contacts.length; i++) this.contacts[i].r.copy(this.contactPts[i]).sub(this.cg)
    // inercias: la célula (la de la ficha, con el piloto solo) más el acompañante como masa puntual
    const [ix, iy, iz] = af.inertia
    const dx = af.seatRear.x - this.cg.x
    const dy = af.seatRear.y - this.cg.y
    this.inertia.set(ix + pax * dy * dy, iy + pax * dx * dx, iz + pax * (dx * dx + dy * dy))
    this.restHeight = this.restAttitude().height
  }

  /** (no gasta combustible) */
  setFuel(_kg: number): void {}

  /** tren fijo */
  setGear(down: boolean, _instant = false): void {
    this.gearDown = down
    this.gearPos = 1
  }

  /**
   * Postura en tierra con tripulación: descansa sobre la rueda principal y la de morro (el centro de
   * gravedad queda por delante de la principal). Cabeceo (rad, morro arriba) y altura del CG.
   */
  restAttitude(): { pitch: number; height: number } {
    const af = this.af
    const m = af.mainWheel
    const nw = af.noseWheel ?? af.tailWheel ?? af.tail
    // (ángulo de la línea que une los dos apoyos respecto a la horizontal del modelo)
    const p = Math.atan((nw.y - m.y) / (m.x - nw.x))
    const rx = m.x - this.cg.x
    const ry = m.y - this.cg.y
    return { pitch: p, height: -(rx * Math.sin(p) + ry * Math.cos(p)) }
  }

  /** Cuerpo → mundo para un vector local. */
  toWorld(v: Vector3, out: Vector3): Vector3 {
    return out.copy(v).applyQuaternion(this.quat)
  }

  /** Punto del modelo (origen del modelo) → mundo. */
  pointToWorld(p: Vector3, out: Vector3): Vector3 {
    return out.copy(p).sub(this.cg).applyQuaternion(this.quat).add(this.pos)
  }

  private resetState(): void {
    this.crash = null
    this.hydro.reset()
    this.omega.set(0, 0, 0)
    this.towForce.set(0, 0, 0)
    this.airbrake = 0
    this.overG = 0
    this.teInit = false
    this.vario = 0
    this.notices.length = 0
    this.warnings.length = 0
    for (const c of this.contacts) {
      c.wasInContact = false
      c.sf = c.sl = 0
    }
  }

  /** Coloca el planeador parado en el suelo con rumbo `headingDeg` (verdadero), alas niveladas por un ayudante. */
  placeOnGround(x: number, z: number, groundY: number, headingDeg: number): void {
    this.resetState()
    this.hydro.settleWet()
    const h = headingDeg * DEG
    this.quat.setFromAxisAngle(Y, -h + Math.PI / 2)
    const rest = this.restAttitude()
    if (rest.pitch) this.quat.multiply(_q.setFromAxisAngle(Z, rest.pitch))
    this.pos.set(x, groundY + rest.height - 0.03, z)
    this.vel.set(0, 0, 0)
    for (const c of this.contacts) c.wasInContact = true
    this.wingHeld = true
    this.onGround = true
    this.launch?.reset(this, headingDeg, true)
  }

  /** Coloca el planeador en vuelo nivelado (suelto: sin cable). */
  placeInAir(x: number, y: number, z: number, headingDeg: number, speed: number): void {
    this.resetState()
    const h = headingDeg * DEG
    this.quat.setFromAxisAngle(Y, -h + Math.PI / 2)
    this.pos.set(x, y, z)
    this.vel.copy(_v.set(1, 0, 0).applyQuaternion(this.quat)).multiplyScalar(speed)
    this.wingHeld = false
    this.onGround = false
    this.launch?.reset(this, headingDeg, false)
  }

  /** El origen del mundo se ha movido: el torno o la remolcadora van con él. */
  rebase(m: Matrix4, q: Quaternion): void {
    this.towForce.applyQuaternion(q)
    this.launch?.rebase(m, q)
  }

  /** Aviso para el piloto (lo enseña el juego). */
  notify(key: string, vars?: Record<string, string | number>, secs?: number): void {
    this.notices.push({ key, vars, secs })
  }

  takeNotices(): FlightNotice[] {
    return this.notices.splice(0)
  }

  /** velocidad de pérdida con la masa actual, en km/h indicados (sin aerofrenos) */
  get stallKmh(): number {
    return Math.sqrt((2 * this.mass * G) / (1.225 * this.area * this.clMaxAircraft)) * 3.6
  }

  /** sustentación máxima del aparato entero (algo menos que la del ala: la cola empuja hacia abajo al tirar) */
  get clMaxAircraft(): number {
    return this.tune.clMax * 0.975
  }

  step(dt: number, ctl: Controls, env: Environment): void {
    if (this.crash) return
    const af = this.af
    const w = af.wing
    const rho = env.rho
    const q = this.quat
    _mat.setFromMatrix4(_m4.makeRotationFromQuaternion(q))
    _matT.copy(_mat).transpose()

    // ---------------- Mandos ----------------
    const pitchCmd = Math.max(-1, Math.min(1, ctl.pitch + ctl.trim * TRIM_AUTHORITY))
    const rollCmd = Math.max(-1, Math.min(1, ctl.roll))
    // profundidad: palanca atrás → borde de salida arriba (ángulo negativo)
    const tp = af.tailplane
    this.elevator = (pitchCmd >= 0 ? -tp.up * pitchCmd : -tp.down * pitchCmd) * DEG
    this.aileron = rollCmd
    this.rudder = Math.max(-1, Math.min(1, ctl.yaw)) * af.finSpec.travel * DEG
    // aerofrenos: varillaje rígido, siguen a la palanca casi al instante
    const brakeCmd = Math.max(0, Math.min(1, ctl.airbrake))
    this.airbrake += (brakeCmd - this.airbrake) * Math.min(1, dt / 0.12)
    if (Math.abs(this.airbrake - brakeCmd) < 1e-4) this.airbrake = brakeCmd
    const brake = this.airbrake

    // ---------------- Cable del torno o cuerda de remolque ----------------
    this.towForce.set(0, 0, 0)
    this.launch?.step(dt, this, ctl, env)

    _f.set(0, 0, 0) // fuerza total (mundo)
    _m.set(0, 0, 0) // momento total (cuerpo)

    // velocidad respecto al aire en el CG (cuerpo)
    const vRel = _v.copy(this.vel).sub(env.wind).applyMatrix3(_matT)
    const vx = vRel.x
    const vy = vRel.y
    const vz = vRel.z
    const V = vRel.length()
    this.tas = V
    this.aoa = Math.atan2(-vy, Math.max(Math.abs(vx), 0.1))
    this.beta = Math.atan2(vz, Math.max(Math.abs(vx), 0.1))

    // ---------------- Ala ----------------
    const cg = this.cg
    const gam = w.dihedral * DEG
    const cG = Math.cos(gam)
    const sG = Math.sin(gam)
    const tG = Math.tan(gam)
    // efecto suelo: cerca del suelo la estela no puede bajar y la resistencia inducida cae (McCormick)
    const hw = Math.max(0.3, this.agl + this.restHeight + (w.rootLE.y - cg.y))
    const ge = (16 * hw) / this.span
    const kInd = (1 / (Math.PI * this.aspect * this.tune.oswald)) * ((ge * ge) / (1 + ge * ge))
    // el viento cambia a lo ancho del aparato (térmicas): diferencia por metro hacia el ala derecha, en ejes del cuerpo
    const grad = env.windSpan ? _gB.copy(env.windSpan).applyMatrix3(_matT) : null
    const inc = w.incidence * DEG
    const ail = w.aileron
    const brakeDcl = this.tune.brakeDcl
    const brakeCd = this.tune.brakeCd
    let lift = 0
    let drag = 0
    let qS = 0
    let stalled = 0
    for (let side = -1; side <= 1; side += 2) {
      for (let i = 0; i < STRIPS; i++) {
        const yc = this.stripY[i]
        _r.set(this.stripX[i] - cg.x, w.rootLE.y + tG * yc - cg.y, side * yc - cg.z)
        _u.copy(this.omega).cross(_r).add(vRel)
        if (grad) _u.addScaledVector(grad, -side * yc)
        // normal de la franja: (0, cosΓ, −lado·sinΓ)
        const nz = -side * sG
        const ux = _u.x
        const un = _u.y * cG + _u.z * nz
        // alerón: palanca a la derecha → el derecho sube (menos ángulo) y el izquierdo baja; sube más de lo que baja
        let dAil = 0
        if (this.stripAil[i] > 0) {
          const down = -side * rollCmd // > 0: este alerón baja
          dAil = ail.tau * (down > 0 ? ail.down : ail.up) * down * DEG * this.stripAil[i]
        }
        const alpha = Math.atan2(-un, ux) + inc + this.stripTwist[i] + dAil
        const st = wingSection(alpha, w, this.slope, this.tune.clMax, this.tune.cd0, this.tune.cdK, _sec)
        let cl = _sec.cl
        let cd = _sec.cd
        const area = this.stripArea[i]
        stalled += st * area
        // aerofreno: quita sustentación en su tramo y frena
        const bk = brake * this.stripBrake[i]
        if (bk > 0) {
          cl *= 1 - brakeDcl * bk
          cd += brakeCd * bk
        }
        cd += kInd * cl * cl
        const v = Math.sqrt(ux * ux + un * un)
        const k = 0.5 * rho * area
        const fx = k * v * (-un * cl - ux * cd)
        const fn = k * v * (ux * cl - un * cd)
        _F.set(fx, fn * cG, fn * nz)
        _m.add(_t.crossVectors(_r, _F))
        // momento de cabeceo del perfil (con el flujo de frente y sin pérdida)
        if (ux > 0) _m.z += k * ux * ux * this.stripChord[i] * w.cm0 * (1 - st)
        _f.add(_t.copy(_F).applyQuaternion(q))
        lift += _F.y
        drag -= _F.x
        qS += k * ux * Math.abs(ux)
      }
    }
    this.wingCL = qS > 1 ? lift / qS : 0
    this.stallFraction = stalled / this.area

    // ---------------- Estabilizador horizontal y timón de profundidad ----------------
    {
      _r.copy(af.stab).sub(cg)
      const u = _u.copy(this.omega).cross(_r).add(vRel)
      // estela del ala: en lo alto de la deriva llega poca
      const eps = tp.downwash * ((2 * this.wingCL) / (Math.PI * this.aspect)) * smooth01(vx / 8)
      plate(u.x, u.y, (this.tune.tailIncidence + tp.tau * (this.elevator / DEG)) * DEG - eps, this.tailSlope, 1.2, _pf, TAIL_CD0)
      const k = 0.5 * rho * af.stabArea
      _F.set(k * _pf.x, k * _pf.n, 0)
      _f.add(_t.copy(_F).applyQuaternion(q))
      _m.add(_t.crossVectors(_r, _F))
      lift += _F.y
      drag -= _F.x
    }

    // ---------------- Deriva y timón de dirección ----------------
    {
      _r.copy(af.fin).sub(cg)
      const u = _u.copy(this.omega).cross(_r).add(vRel)
      // eje normal = −z (fuerza positiva hacia la izquierda); timón a la derecha = más «incidencia»
      plate(u.x, -u.z, af.finSpec.tau * this.rudder, this.finSlope, 1.2, _pf, TAIL_CD0)
      const k = 0.5 * rho * af.finArea
      _F.set(k * _pf.x, 0, -k * _pf.n)
      _f.add(_t.copy(_F).applyQuaternion(q))
      _m.add(_t.crossVectors(_r, _F))
      drag -= _F.x
    }

    // ---------------- Fuselaje ----------------
    {
      const qd = 0.5 * rho * V
      const b = af.body
      _F.set(-qd * this.tune.bodyCdA * vx, -qd * b.vertCdA * vy, 0)
      _f.add(_t.copy(_F).applyQuaternion(q))
      drag -= _F.x
      // de lado: el morro largo por delante del CG tira de él hacia el viento (desestabiliza algo)
      _F.set(0, 0, -qd * b.sideCdA * vz)
      _f.add(_t.copy(_F).applyQuaternion(q))
      _r.copy(b.sideCP).sub(cg)
      _m.add(_t.crossVectors(_r, _F))
    }
    this.lift = lift
    this.drag = drag

    // ---------------- Cable ----------------
    if (this.towForce.lengthSq() > 0) {
      _f.add(this.towForce)
      _r.copy(this.towPoint).sub(cg)
      _m.add(_t.crossVectors(_r, _v2.copy(this.towForce).applyMatrix3(_matT)))
    }

    // ---------------- Gravedad ----------------
    _f.y -= this.mass * G

    // ---------------- Ayudante de ala ----------------
    // Parado en la salida alguien sujeta la punta; corre con ella los primeros metros y la suelta
    // cuando los alerones ya mandan. Tras una toma no hay nadie: el ala cae cuando se acaba la velocidad.
    if (this.wingHeld) {
      if (this.groundSpeed > 7 || !this.onGround) this.wingHeld = false
      else {
        const right = _v2.copy(Z).applyQuaternion(q)
        _m.x += Math.max(-900, Math.min(900, 9000 * right.y - 2500 * this.omega.x))
      }
    }

    // ---------------- Tren y contactos ----------------
    this.onGround = false
    this.hardness = 0
    this.wheelRolling = 0
    // el freno de la rueda va al final del recorrido de la palanca de aerofrenos (y con el de parking del juego)
    this.contactRules.brake = Math.max(ctl.wheelBrake, smooth01((brakeCmd - 0.85) / 0.15))
    if (stepContacts(this, this.contacts, env, this.contactRules, _matT, dt, _f, _m)) return

    // ---------------- Agua ----------------
    if (env.ground.waterDepth) {
      this.hydro.step(this, env.ground, dt, _f, _m)
      this.onWater = this.hydro.wet
      if (this.hydro.buoyancy > 0.25 * this.mass * G) this.onGround = true
      if (this.hydro.failure) {
        this.crash = waterCrashInfo(this.hydro.failure)
        return
      }
    } else this.onWater = false

    // ---------------- Integración ----------------
    this.specificForceBody.set(_f.x, _f.y + this.mass * G, _f.z).multiplyScalar(1 / (this.mass * G)).applyMatrix3(_matT)
    this.gLoad = this.specificForceBody.y
    this.vel.addScaledVector(_f, dt / this.mass)
    this.pos.addScaledVector(this.vel, dt)
    // Euler: I ω̇ = M − ω × Iω
    const I = this.inertia
    const om = this.omega
    const Iw = _v2.set(I.x * om.x, I.y * om.y, I.z * om.z)
    const gyro = _v3.crossVectors(om, Iw)
    om.x += ((_m.x - gyro.x) / I.x) * dt
    om.y += ((_m.y - gyro.y) / I.y) * dt
    om.z += ((_m.z - gyro.z) / I.z) * dt
    const ang = om.length() * dt
    if (ang > 1e-12) {
      _q.setFromAxisAngle(_v4.copy(om).normalize(), ang)
      q.multiply(_q).normalize()
    }

    // ---------------- Salidas ----------------
    this.ias = Math.max(0, vx) * Math.sqrt(rho / 1.225)
    this.vs = this.vel.y
    this.groundSpeed = Math.hypot(this.vel.x, this.vel.z)
    this.agl = this.pos.y - env.ground.heightAt(this.pos.x, this.pos.z, _n) - this.restHeight
    // variómetro de energía total: d/dt (h + V²/2g), con el retardo de la cápsula (~1 s)
    const e = this.pos.y + (V * V) / (2 * G)
    if (!this.teInit) {
      this.teInit = true
      this.teEnergy = e
    }
    const rate = (e - this.teEnergy) / dt
    this.teEnergy = e
    this.vario += (rate - this.vario) * Math.min(1, dt / 0.9)

    this.updateWarnings(dt)
  }

  private updateWarnings(dt: number): void {
    const af = this.af
    const kmh = this.ias * 3.6
    const wn = this.warnings
    wn.length = 0
    if (kmh > af.vne) wn.push(t('warn.vne'))
    if (!this.onGround && this.stallFraction > 0.35 && this.tas > 5) wn.push(t('warn.stall'))
    const launching = this.launch?.attached === true
    if (launching && this.airbrake > 0.08) wn.push(t('warn.brakesOpen'))
    if (launching && this.launch!.kind === 'winch' && kmh > af.vWinch) wn.push(t('warn.winchFast'))
    if (launching && this.launch!.kind === 'aerotow' && kmh > af.vTow) wn.push(t('warn.towFast'))
    // rotura en vuelo: bataneo bien pasada la VNE, o más carga de la que aguanta el ala (límite × 1,5,
    // sostenida unas décimas: un pico de un paso de cálculo no rompe un larguero)
    if (!this.onGround && kmh > af.vne * 1.18) {
      this.crash = { cause: 'structure', title: t('crash.flutter.title'), detail: t('crash.flutter.detail', { kmh: Math.round(kmh), vne: af.vne }) }
      return
    }
    const g = this.gLoad
    if (!this.onGround && (g > af.gPos * 1.5 || g < af.gNeg * 1.5)) {
      this.overG += dt
      if (this.overG > 0.15) {
        this.crash = { cause: 'structure', title: t('crash.overload.title'), detail: t('crash.overload.detail', { g: g.toFixed(1), kmh: Math.round(kmh) }) }
      }
    } else this.overG = 0
    if (!this.onGround && (g > af.gPos || g < af.gNeg)) wn.push(t('warn.gLimit'))
  }

  private checkImpact(c: Contact, impact: number, pv: Vector3): void {
    const speed = pv.length()
    if (c.kind === 'crash' && (impact > 1.5 || speed > 6)) {
      this.crash = {
        cause: 'structure',
        part: c.name,
        title: t('crash.part.title', { part: partLabel(c.name) }),
        detail: t('crash.part.detail', { part: partLabel(c.name), kmh: (speed * 3.6).toFixed(0) }),
      }
    } else if ((c.kind === 'wheel' && impact > 3.4) || ((c.kind === 'nose' || c.kind === 'tailwheel') && impact > 3.2)) {
      this.crash = {
        cause: c.kind === 'nose' ? 'nose' : c.kind === 'tailwheel' ? 'tail' : 'gear',
        part: c.name,
        title: t('crash.gear.title'),
        detail: t('crash.gear.detail', { fpm: (impact * 196.85).toFixed(0), ms: impact.toFixed(1) }),
      }
    } else if (c.kind === 'skid' && c.name === 'patín de cola' && impact > 3) {
      this.crash = { cause: 'tail', part: c.name, title: t('crash.tail.title'), detail: t('crash.tail.detail') }
    } else if (c.kind === 'skid' && c.name !== 'patín de cola' && (impact > 3.5 || speed > 28)) {
      // punta de ala contra el suelo con fuerza o a mucha velocidad: caballito
      this.crash = { cause: 'structure', part: c.name, title: t('crash.wingtip.title'), detail: t('crash.wingtip.detail', { kmh: (speed * 3.6).toFixed(0) }) }
    }
  }
}

/** fracción de la sustentación máxima donde la curva empieza a redondearse */
const ROUND = 0.78

/**
 * Coeficientes de una sección del ala a cualquier ángulo: recta, entrada en pérdida redondeada (los
 * Wortmann gruesos se descuelgan con suavidad) y placa plana más allá. `cd` es solo la resistencia del
 * perfil (la inducida la pone quien llama). Devuelve cuánto está en pérdida (0..1).
 */
function wingSection(alpha: number, w: GliderAirframe['wing'], a: number, clMax: number, cd0: number, cdK: number, out: { cl: number; cd: number }): number {
  if (alpha > Math.PI) alpha -= 2 * Math.PI
  else if (alpha < -Math.PI) alpha += 2 * Math.PI
  // la recta llega a (2 − ROUND)·CLmáx donde la curva redondeada alcanza el máximo con pendiente nula
  const aP = ((2 - ROUND) * clMax - w.cl0) / a
  const aN = ((2 - ROUND) * w.clMin - w.cl0) / a
  const s = Math.sin(alpha)
  if (alpha >= aN && alpha <= aP) {
    const lin = w.cl0 + a * alpha
    const lim = lin >= 0 ? clMax : -w.clMin
    const x = Math.abs(lin)
    let cl = x
    let near = 0
    // redondeo desde ROUND·máximo: k + (lim − k)(e − e²/4), e = (x − k)/(lim − k), que llega a 2 en el borde
    if (x > ROUND * lim) {
      const e = (x - ROUND * lim) / ((1 - ROUND) * lim)
      cl = ROUND * lim + (1 - ROUND) * lim * (e - 0.25 * e * e)
      near = Math.min(1, e / 2)
    }
    cl *= Math.sign(lin)
    out.cl = cl
    const d = cl - w.clBucket
    // fuera del cubo laminar la resistencia del perfil sube; cerca de la pérdida, bastante más
    out.cd = cd0 + cdK * d * d + 0.02 * near * near * near
    return 0
  }
  const pos = alpha > aP
  const edge = pos ? aP : aN
  const wgt = Math.min(1, Math.abs(alpha - edge) / 0.25)
  const sm = wgt * wgt * (3 - 2 * wgt)
  const clFlat = 1.05 * Math.sin(2 * alpha)
  const cdFlat = 0.03 + 1.25 * s * s
  const top = pos ? clMax : w.clMin
  const clStall = top * (1 - 0.22 * wgt)
  const d = top - w.clBucket
  const cdStall = cd0 + cdK * d * d + 0.02 + 0.14 * wgt
  out.cl = clStall * (1 - sm) + clFlat * sm
  out.cd = cdStall * (1 - sm) + cdFlat * sm
  return Math.min(1, 0.3 + wgt)
}
