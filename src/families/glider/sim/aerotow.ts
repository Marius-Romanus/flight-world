// Remolque con avioneta: una remolcadora (Robin DR400/180R) tira del planeador con una cuerda de 50 m
// enganchada en el morro, despega delante de él y lo sube a la altura pedida dando vueltas amplias
// alrededor del campo. A esa altura mueve las alas: el piloto suelta y cada uno se va por su lado
// (la remolcadora, a la izquierda y hacia abajo; el planeador, a la derecha).
//
// Como todavía no hay familia de aviones, la remolcadora es un aparato simulado sencillo: una masa
// puntual con su empuje, su polar y sus límites, llevada por un piloto automático (velocidad con el
// asiento, rumbo con el alabeo). La cuerda sí es de verdad: un muelle que tira de los dos, con su
// fusible, y que se afloja si el planeador se adelanta.
//
// Cifras: DR400/180R, 180 CV, ~800 kg con piloto; sube a ~5 m/s sola y a ~2,7 m/s con un biplaza
// detrás a 115 km/h (lo habitual en un club). ASK 21: remolque a 90-140 km/h, fusible de 600 daN.

import { Matrix4, Quaternion, Vector3 } from 'three'
import type { Controls } from '../../../core/sim/controls.ts'
import type { Environment } from '../../../core/sim/flight.ts'
import type { Glider } from './glider.ts'
import { ReleaseKey, type Launch, type LaunchPhase } from './launch.ts'

const G = 9.80665
const DEG = Math.PI / 180

/** Remolcadora: lo que hace falta para que vuele como una DR400/180R y para dibujarla. */
export const TUG = {
  mass: 800,
  wingArea: 13.6,
  cd0: 0.036,
  /** resistencia inducida: 1/(π·A·e), A = 5,6 */
  k: 0.076,
  clMax: 1.45,
  /** empuje: estático y potencia útil en subida (hélice de paso fijo de remolque) */
  thrustStatic: 2900,
  thrustPower: 68e3,
  /** gancho de cola y altura del CG sobre el suelo con las ruedas apoyadas (origen = CG) */
  hook: new Vector3(-4.532, -0.302, 0),
  restHeight: 0.954,
  /** velocidades (m/s): rotación y remolque (115 km/h) */
  vRotate: 26,
  vTow: 32,
  /** vueltas del motor al ralentí y a fondo, para la hélice y el sonido */
  idleRpm: 800,
  maxRpm: 2600,
}

/** cuerda: longitud (m), rigidez (N/m) y amortiguación (N·s/m) */
const ROPE_K = 2600
const ROPE_C = 750

const _hookG = new Vector3()
const _hookT = new Vector3()
const _d = new Vector3()
const _v = new Vector3()
const _f = new Vector3()
const _n = new Vector3()
const _fw = new Vector3()
const _up = new Vector3()
const _rt = new Vector3()
const _q = new Quaternion()
const Xb = new Vector3(1, 0, 0)
const Yb = new Vector3(0, 1, 0)
const Zb = new Vector3(0, 0, 1)

export class Aerotow implements Launch {
  readonly kind = 'aerotow' as const
  phase: LaunchPhase = 'idle'
  attached = false
  tension = 0
  /** longitud de la cuerda (m) y altura sobre el campo a la que la remolcadora da la señal de suelta (m) */
  ropeLength = 50
  releaseHeight = 600
  /** altura sobre el suelo al soltar (m) */
  releaseAgl = 0

  // --- la remolcadora ---
  /** está en el mundo (si no, no se dibuja) */
  present = false
  readonly pos = new Vector3()
  readonly vel = new Vector3()
  readonly quat = new Quaternion()
  /** rumbo (rad, 0 = norte, a derechas), senda (rad) y alabeo (rad, + a la derecha) */
  heading = 0
  gamma = 0
  bank = 0
  onGround = true
  throttle = 0
  engineRpm = TUG.idleRpm
  /** velocidad respecto al aire (m/s) */
  tas = 0
  /** balanceo de alas de la señal de suelta */
  private rock = 0
  private gammaInt = 0
  private readonly key = new ReleaseKey()
  private timer = 0
  private awayT = 0
  private fieldY = 0
  private signalled = false
  private taut = false
  private braking = false
  private runHeading = 0

  reset(_ac: Glider, headingDeg: number, _onGround: boolean): void {
    this.phase = 'idle'
    this.attached = false
    this.tension = 0
    this.present = false
    this.runHeading = headingDeg * DEG
  }

  rebase(m: Matrix4, q: Quaternion): void {
    this.pos.applyMatrix4(m)
    this.vel.applyQuaternion(q)
    this.quat.premultiply(q)
    // (el rumbo se guarda respecto al norte del marco: el giro del marco al recentrar es de décimas de grado)
  }

  /** Coloca la remolcadora parada delante del planeador, con la cuerda tendida y algo floja. */
  private place(ac: Glider, env: Environment): void {
    const fwd = _fw.set(1, 0, 0).applyQuaternion(ac.quat)
    fwd.y = 0
    fwd.normalize()
    // rumbo del planeador (0 = norte = −Z, este = +X)
    this.heading = Math.atan2(fwd.x, -fwd.z)
    this.runHeading = this.heading
    ac.pointToWorld(ac.af.hookNose, _hookG)
    // el gancho de cola queda a (cuerda − 1 m) del de morro
    const gap = this.ropeLength - 1 - TUG.hook.x
    this.pos.copy(_hookG).addScaledVector(fwd, gap)
    this.fieldY = env.ground.heightAt(this.pos.x, this.pos.z, _n)
    this.pos.y = this.fieldY + TUG.restHeight
    this.vel.set(0, 0, 0)
    this.gamma = 0
    this.bank = 0
    this.gammaInt = 0
    this.rock = 0
    this.onGround = true
    this.throttle = 0
    this.present = true
    this.signalled = false
    this.taut = false
    this.braking = false
    this.awayT = 0
    this.updateQuat(0)
  }

  private updateQuat(alpha: number): void {
    // rumbo → cabeceo (senda + ángulo de ataque) → alabeo, en el marco del cuerpo (x adelante, y arriba, z derecha)
    this.quat.setFromAxisAngle(Yb, -this.heading + Math.PI / 2)
    this.quat.multiply(_q.setFromAxisAngle(Zb, this.gamma + alpha))
    this.quat.multiply(_q.setFromAxisAngle(Xb, this.bank + this.rock))
  }

  private release(ac: Glider, phase: LaunchPhase, key: string): void {
    this.attached = false
    this.phase = phase
    this.tension = 0
    this.releaseAgl = Math.max(0, ac.agl)
    this.awayT = 0
    ac.notify(key, { m: Math.round(this.releaseAgl), ft: Math.round((this.releaseAgl * 3.28084) / 10) * 10 }, 4)
  }

  /** Gancho de cola de la remolcadora (mundo). */
  hookWorld(out: Vector3): Vector3 {
    return out.copy(TUG.hook).applyQuaternion(this.quat).add(this.pos)
  }

  step(dt: number, ac: Glider, ctl: Controls, env: Environment): void {
    const pressed = this.key.pressed(ctl)
    if (!this.attached) {
      this.tension = 0
      if (pressed && ac.onGround && this.phase !== 'takeup') {
        if (ac.groundSpeed > 1) ac.notify('glider.launch.moving')
        else {
          this.place(ac, env)
          this.attached = true
          this.phase = 'takeup'
          this.timer = 0
          ac.wingHeld = true
          ac.notify('glider.tow.hooked', { m: Math.round(this.ropeLength) }, 4)
        }
      }
      // suelta: la remolcadora se va a la izquierda y hacia abajo, y desaparece
      if (this.present && (this.phase === 'released' || this.phase === 'broken')) {
        this.awayT += dt
        this.fly(dt, env, 0, 0, 0, true)
        if (this.awayT > 50) this.present = false
      }
      return
    }
    if (pressed) {
      this.release(ac, 'released', this.phase === 'pull' ? 'glider.released' : 'glider.unhooked')
      return
    }

    // ---- cuerda ----
    ac.pointToWorld(ac.af.hookNose, _hookG)
    this.hookWorld(_hookT)
    const d = _d.copy(_hookT).sub(_hookG)
    const dist = d.length()
    d.multiplyScalar(1 / Math.max(dist, 1e-3))
    // velocidad con que se separan los dos ganchos
    _v.copy(ac.af.hookNose).sub(ac.cg)
    _v.copy(ac.omega).cross(_v).applyQuaternion(ac.quat).add(ac.vel)
    const sep = this.vel.dot(d) - _v.dot(d)
    const stretch = dist - this.ropeLength
    let T = stretch > 0 ? ROPE_K * stretch + ROPE_C * sep : 0
    if (T < 0) T = 0
    this.tension = T
    if (T > ac.af.weakLinkTow) {
      this.release(ac, 'broken', 'glider.weakLink')
      return
    }

    // ---- el piloto de la remolcadora ----
    this.braking = false
    if (this.phase === 'takeup') {
      // rueda despacio hasta tensar la cuerda; tensa, frena, espera parada y mete gases
      if (T > 120) this.taut = true
      this.throttle = this.taut ? 0 : 0.16
      this.braking = this.taut
      if (this.taut && this.vel.length() < 0.15) {
        this.timer += dt
        if (this.timer > 1) {
          this.phase = 'ready'
          this.timer = 0
          ac.notify('glider.tow.taut', undefined, 2.5)
        }
      }
    } else if (this.phase === 'ready') {
      this.throttle = 0
      this.braking = true
      this.timer += dt
      if (this.timer > 2) {
        this.phase = 'pull'
        ac.notify('glider.tow.allOut', undefined, 2)
      }
    } else this.throttle = Math.min(1, this.throttle + dt / 1.5)

    // señal de suelta: a la altura pedida mueve las alas; si el piloto no suelta, suelta ella
    const h = this.pos.y - this.fieldY
    if (this.phase === 'pull' && !this.signalled && h > this.releaseHeight) {
      this.signalled = true
      this.timer = 0
      ac.notify('glider.tow.signal', { m: Math.round(h) }, 6)
    }
    if (this.signalled) {
      this.timer += dt
      this.rock = this.timer < 4 ? 0.3 * Math.sin((this.timer * Math.PI * 2) / 1.6) * Math.min(1, this.timer) : 0
      if (this.timer > 25) {
        this.release(ac, 'released', 'glider.tow.dropped')
        return
      }
    }

    // la cuerda tira de la remolcadora hacia atrás (y de su cola, si el planeador se sale de sitio)
    this.fly(dt, env, -d.x * T, -d.y * T, -d.z * T, false)

    ac.towPoint.copy(ac.af.hookNose)
    ac.towForce.copy(d).multiplyScalar(T)
  }

  /**
   * Un paso de la remolcadora: masa puntual con empuje, polar, peso y la fuerza de la cuerda (mundo).
   * `away`: tras la suelta, viraje a la izquierda y descenso con poco motor.
   */
  private fly(dt: number, env: Environment, rx: number, ry: number, rz: number, away: boolean): void {
    const rho = env.rho
    const m = TUG.mass
    const air = _v.copy(this.vel).sub(env.wind)
    const V = air.length()
    this.tas = V
    const q = 0.5 * rho * V * V
    const thr = away ? 0.3 : this.throttle
    const thrust = thr * Math.min(TUG.thrustStatic, TUG.thrustPower / Math.max(V, 8)) * (rho / 1.225)
    this.engineRpm += (TUG.idleRpm + (TUG.maxRpm - TUG.idleRpm) * Math.pow(thr, 0.6) - this.engineRpm) * Math.min(1, dt / 0.5)
    const groundY = env.ground.heightAt(this.pos.x, this.pos.z, _n)

    if (this.onGround) {
      // carrera de despegue: por el eje, las ruedas en el suelo
      const fwd = _fw.set(Math.sin(this.runHeading), 0, -Math.cos(this.runHeading))
      const vg = this.vel.dot(fwd)
      const cl = 0.35
      const drag = q * TUG.wingArea * (TUG.cd0 + TUG.k * cl * cl)
      const lift = q * TUG.wingArea * cl
      const normal = Math.max(0, m * G - lift)
      const pull = rx * fwd.x + rz * fwd.z
      // rodadura; parada, hasta que el empuje no la vence no arranca (y la cuerda no la arrastra hacia atrás)
      const mu = this.braking ? 0.45 : 0.035
      let net = thrust - drag + pull
      if (vg > 0.05) net -= mu * normal
      else net = Math.max(0, net - mu * normal)
      const v1 = Math.max(0, vg + (net / m) * dt)
      this.vel.copy(fwd).multiplyScalar(v1)
      this.pos.addScaledVector(this.vel, dt)
      this.pos.y = groundY + TUG.restHeight
      this.heading = this.runHeading
      this.gamma = 0
      this.bank = 0
      const ias = V * Math.sqrt(rho / 1.225)
      if (ias > TUG.vRotate && this.phase === 'pull') {
        this.onGround = false
        this.gammaInt = 0.07
      }
      this.updateQuat(0)
      return
    }

    // ---- en vuelo ----
    const ias = V * Math.sqrt(rho / 1.225)
    const h = this.pos.y - this.fieldY
    // velocidad con el asiento: si va deprisa sube más, si va lenta baja el morro
    let gammaCmd: number
    let bankCmd: number
    if (away) {
      gammaCmd = -5 * DEG
      bankCmd = -28 * DEG
    } else {
      const err = ias - TUG.vTow
      this.gammaInt = Math.max(0, Math.min(0.2, this.gammaInt + 0.003 * err * dt))
      gammaCmd = Math.max(h < 30 ? 0.01 : -0.03, Math.min(0.2, this.gammaInt + 0.035 * err))
      // recto por el eje de la pista hasta 120 m; luego, vueltas amplias a la izquierda alrededor del campo
      if (h < 120) {
        let dh = this.runHeading - this.heading
        dh = Math.atan2(Math.sin(dh), Math.cos(dh))
        bankCmd = Math.max(-0.2, Math.min(0.2, 1.5 * dh))
      } else bankCmd = -6 * DEG
    }
    const bankRate = 9 * DEG
    this.bank += Math.max(-bankRate * dt, Math.min(bankRate * dt, bankCmd - this.bank))

    // ejes de la senda: adelante (a lo largo de la velocidad respecto al aire), arriba (⟂, con el alabeo) y derecha
    const fw = _fw.copy(air).multiplyScalar(1 / Math.max(V, 1))
    const right = _rt.set(Math.cos(this.heading), 0, Math.sin(this.heading))
    const up = _up.crossVectors(right, fw).normalize()
    right.crossVectors(fw, up)
    // sustentación que hace falta para llevar la senda a la pedida (con lo que tira la cuerda de la cola)
    const gammaNow = Math.asin(Math.max(-1, Math.min(1, fw.y)))
    const gammaDot = (gammaCmd - gammaNow) / 1.2
    const ropeUp = rx * up.x + ry * up.y + rz * up.z
    let L = (m * (G * Math.cos(gammaNow) + V * gammaDot) - ropeUp) / Math.max(0.5, Math.cos(this.bank))
    const Lmax = q * TUG.wingArea * TUG.clMax
    L = Math.max(0, Math.min(Lmax, L))
    const cl = q > 1 ? L / (q * TUG.wingArea) : 0
    const D = q * TUG.wingArea * (TUG.cd0 + TUG.k * cl * cl)
    // fuerzas (mundo)
    const cb = Math.cos(this.bank)
    const sb = Math.sin(this.bank)
    _f.set(0, -m * G, 0)
    _f.addScaledVector(fw, thrust - D)
    _f.addScaledVector(up, L * cb)
    _f.addScaledVector(right, L * sb)
    _f.x += rx
    _f.y += ry
    _f.z += rz
    this.vel.addScaledVector(_f, dt / m)
    this.pos.addScaledVector(this.vel, dt)
    // no se hunde en el suelo (ni la deja caer una cuerda que tire hacia abajo al despegar)
    if (this.pos.y < groundY + TUG.restHeight) {
      this.pos.y = groundY + TUG.restHeight
      if (this.vel.y < 0) this.vel.y = 0
    }
    const hv = Math.hypot(this.vel.x, this.vel.z)
    if (hv > 1) this.heading = Math.atan2(this.vel.x, -this.vel.z)
    this.gamma = Math.atan2(this.vel.y, Math.max(hv, 1))
    // actitud dibujada: senda + ángulo de ataque del ala
    this.updateQuat((cl - 0.3) / 4.6)
  }
}
