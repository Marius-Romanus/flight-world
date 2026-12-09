// Remolque con avioneta: una remolcadora (Robin DR400/180R) tira del planeador con una cuerda de 50 m
// enganchada en el morro, despega delante de él y lo sube a la altura pedida dando vueltas amplias
// alrededor del campo. A esa altura el piloto del velero suelta y cada uno se va por su lado (la
// remolcadora, a la izquierda y hacia abajo; el planeador, a la derecha).
//
// Como todavía no hay familia de aviones, la remolcadora es un aparato simulado sencillo: una masa
// puntual con su empuje, su polar y sus límites, llevada por un piloto automático (velocidad con el
// asiento, rumbo con el alabeo). La cuerda sí es de verdad: un muelle que tira de los dos, con su
// fusible, y que se afloja si el planeador se adelanta.
//
// Cifras: DR400/180R, 180 CV, ~800 kg con piloto; sube a ~5 m/s sola y a ~2,7 m/s con un biplaza
// detrás a 115 km/h (lo habitual en un club). ASK 21: remolque a 90-140 km/h, fusible de 600 daN.
//
// Quién suelta y cómo se hablan (lo que se enseña en cualquier club; FAA Glider Flying Handbook, cap. 7,
// y el manual de remolque de la BGA):
//  · Suelta el piloto del velero, a la altura acordada: lo ve en su altímetro. Aquí la remolcadora
//    además lo canta por radio al llegar. No hace falta ninguna señal.
//  · La remolcadora BALANCEA LAS ALAS: «suelta ya». Es una orden. Aquí la da si pasan 15 s de la altura
//    acordada sin soltar; 15 s después suelta ella su extremo.
//  · La remolcadora MUEVE EL TIMÓN (colea): «algo va mal en tu velero», casi siempre los aerofrenos
//    abiertos, con los que ella no sube.
//
// Lo que pasa si se vuela mal (modo normal; en modo fácil vuela el piloto automático, `pilot`):
//  · Muy por encima de la remolcadora: la cuerda le levanta la cola. Su timón de profundidad aguanta
//    un tirón hacia arriba de unos 140 daN a la velocidad de remolque (`TUG.tailAuthority`); pasado
//    eso el morro se le va abajo sin remedio (el «tug upset», que cerca del suelo mata al remolcador).
//    El piloto de la remolcadora no espera a eso: suelta la cuerda en cuanto pierde de vista al velero
//    por arriba o nota que no puede sujetar el morro.
//  · Muy de lado: le arrastra la cola; avisa y, si sigue, suelta.
//  · Por debajo, en su estela: el aire revuelto y la descendencia entre sus dos torbellinos
//    (`wake`): por eso se remolca justo por encima.
//  · Cuerda floja y tirón: el muelle de la cuerda da el tirón de verdad; si pasa de 600 daN, el fusible.

import { Matrix4, Quaternion, Vector3 } from 'three'
import type { Controls } from '../../../core/sim/controls.ts'
import type { Environment } from '../../../core/sim/flight.ts'
import type { Glider } from './glider.ts'
import { handoverLabel, launchSpeeds, ReleaseKey, type Launch, type LaunchMode, type LaunchPhase } from './launch.ts'
import { attitudeOf, LaunchPilot } from './launchPilot.ts'

const G = 9.80665
const DEG = Math.PI / 180

/** Remolcadora: lo que hace falta para que vuele como una DR400/180R y para dibujarla. */
export const TUG = {
  mass: 800,
  wingArea: 13.6,
  /** envergadura (m): con el peso y la velocidad da la fuerza de los torbellinos de su estela */
  span: 8.72,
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
  /**
   * Tirón hacia arriba en el gancho de cola que el timón de profundidad puede compensar a la velocidad
   * de remolque (N): estabilizador de 2,9 m² a ~4,2 m del centro de gravedad con ΔCL ≈ 0,8 de reserva,
   * unos 5900 N·m, entre los 4,5 m del gancho. Va con la presión dinámica.
   */
  tailAuthority: 1400,
  /** ángulo de ataque del ala en remolque (rad): lo que el eje del avión va por encima de su senda */
  alphaTow: 5 * DEG,
}

/** cuerda: longitud (m), rigidez (N/m) y amortiguación (N·s/m) */
const ROPE_K = 2600
const ROPE_C = 750

/** tras llegar a la altura acordada: segundos hasta que balancea las alas y hasta que suelta ella */
const ROCK_AFTER = 15
const DROP_AFTER = 30
/** metros por encima de la senda de la remolcadora a los que avisa y a los que deja de ver al velero y suelta */
const HIGH_WARN = 12
const HIGH_DROP = 20
/** metros de lado a los que avisa y a los que suelta */
const SIDE_WARN = 14
const SIDE_DROP = 28

const _hookG = new Vector3()
const _hookT = new Vector3()
const _d = new Vector3()
const _v = new Vector3()
const _f = new Vector3()
const _n = new Vector3()
const _fw = new Vector3()
const _up = new Vector3()
const _rt = new Vector3()
const _pv = new Vector3()
const _pr = new Vector3()
const _pu = new Vector3()
const _o = new Vector3()
const _q = new Quaternion()
const Xb = new Vector3(1, 0, 0)
const Yb = new Vector3(0, 1, 0)
const Zb = new Vector3(0, 0, 1)

export class Aerotow implements Launch {
  readonly kind = 'aerotow' as const
  phase: LaunchPhase = 'idle'
  attached = false
  tension = 0
  mode: LaunchMode = 'normal'
  auto = false
  used = false
  serial = 0
  /** longitud de la cuerda (m) y altura sobre el campo a la que se suelta (m) */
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
  /**
   * Lo que la remolcadora le dice al velero ahora: 'height' (ha llegado a la altura: se puede soltar),
   * 'rock' (balancea las alas: suelta ya) o nada.
   */
  signal: 'none' | 'height' | 'rock' = 'none'
  /** dónde va el velero respecto a la senda de la remolcadora (m): de lado (+ a su derecha) y por encima */
  lat = 0
  vert = 0
  /** cuánto está el velero metido en la estela de la remolcadora (0..1) */
  wake = 0
  /** cuánto se le ha ido el morro abajo a la remolcadora por el tirón en la cola (rad) */
  upset = 0
  /** por qué soltó la remolcadora su extremo de la cuerda, si lo hizo */
  dropped: '' | 'time' | 'high' | 'side' = ''
  /** balanceo de alas (suelta ya) y coleo con el timón (aerofrenos) que se ven */
  private rock = 0
  private fish = 0
  private gammaInt = 0
  private readonly key = new ReleaseKey()
  private timer = 0
  private awayT = 0
  private fieldY = 0
  private signalled = false
  private taut = false
  private braking = false
  private runHeading = 0
  /** el planeador ha llegado a despegar en este lanzamiento */
  private flew = false
  private clock = 0
  private highT = 0
  private sideT = 0
  /** segundos seguidos fuera de sitio (alto, de lado): la remolcadora no avisa por un instante */
  private highWarnT = 0
  private sideWarnT = 0
  private upsetT = 0
  private wakeT = 0
  private brakeT = 0
  private fishT = -1
  private tipT = 0
  private tipSaid = false
  private lastWarn = -100
  // --- piloto automático (modo fácil) ---
  private readonly ap = new LaunchPilot()
  private freeT = 0

  reset(_ac: Glider, headingDeg: number, onGround: boolean): void {
    this.phase = 'idle'
    this.attached = false
    this.tension = 0
    this.present = false
    this.runHeading = headingDeg * DEG
    this.auto = false
    this.flew = false
    this.signal = 'none'
    this.dropped = ''
    this.wake = 0
    this.upset = 0
    this.used = !onGround
    this.serial++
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
    this.fish = 0
    this.onGround = true
    this.throttle = 0
    this.present = true
    this.signalled = false
    this.signal = 'none'
    this.dropped = ''
    this.taut = false
    this.braking = false
    this.awayT = 0
    this.flew = false
    this.clock = 0
    this.highT = this.sideT = this.upsetT = this.wakeT = this.brakeT = this.tipT = this.highWarnT = this.sideWarnT = 0
    this.fishT = -1
    this.tipSaid = false
    this.lastWarn = -100
    this.upset = 0
    this.wake = 0
    this.lat = this.vert = 0
    this.updateQuat(0)
  }

  private updateQuat(alpha: number): void {
    // rumbo → cabeceo (senda + ángulo de ataque) → alabeo, en el marco del cuerpo (x adelante, y arriba, z derecha)
    this.quat.setFromAxisAngle(Yb, -this.heading - this.fish + Math.PI / 2)
    this.quat.multiply(_q.setFromAxisAngle(Zb, this.gamma + alpha - this.upset))
    this.quat.multiply(_q.setFromAxisAngle(Xb, this.bank + this.rock))
  }

  /**
   * La cuerda deja el planeador. Si no ha llegado a despegar (se suelta al tensar, o se aborta la
   * carrera), el lanzamiento no cuenta: parado, se puede pedir otra vez.
   */
  private release(ac: Glider, phase: LaunchPhase, key: string): void {
    this.attached = false
    this.tension = 0
    this.releaseAgl = Math.max(0, ac.agl)
    this.awayT = 0
    this.freeT = 0
    this.signal = 'none'
    this.rock = 0
    this.fish = 0
    this.wake = 0
    if (this.flew) {
      this.phase = phase
      this.used = true
    } else {
      this.phase = 'idle'
      this.auto = false
      ac.wingHeld = false
    }
    // (soltar con el tirador antes de despegar es desenganchar)
    const say = !this.flew && key === 'glider.tow.released' ? 'glider.tow.unhooked' : key
    ac.notify(say, { m: Math.round(this.releaseAgl), ft: Math.round((this.releaseAgl * 3.28084) / 10) * 10 }, 5)
  }

  /** Gancho de cola de la remolcadora (mundo). */
  hookWorld(out: Vector3): Vector3 {
    return out.copy(TUG.hook).applyQuaternion(this.quat).add(this.pos)
  }

  /** Aviso de la remolcadora por radio, sin repetirse cada segundo. */
  private warn(ac: Glider, key: string, every = 6): void {
    if (this.clock - this.lastWarn < every) return
    this.lastWarn = this.clock
    ac.notify(key, undefined, 4)
  }

  /** Modo fácil: el piloto automático pone los mandos, se queda detrás de la remolcadora y suelta a su altura. */
  pilot(dt: number, ac: Glider, ctl: Controls, env: Environment): void {
    if (!this.auto) return
    const ap = this.ap
    if (!this.attached) {
      // suelto: viraje a la derecha (la remolcadora se va a la izquierda), a su velocidad, y entrega los mandos
      this.freeT += dt
      const hand = launchSpeeds(ac).handover
      // (si al frenar se queda corto de velocidad, morro abajo sin esperar al lazo de velocidad)
      ap.fly(dt, ac, ctl, { kmh: hand, bank: this.freeT < 5 ? 25 * DEG : 0, thetaMax: ac.ias * 3.6 < hand - 3 ? -4 * DEG : undefined })
      if ((this.freeT > 7 && ap.settled(ac, hand)) || this.freeT > 16 || ac.onGround) {
        this.auto = false
        ac.notify('glider.auto.yours', { kmh: handoverLabel(ac) }, 6)
      }
      return
    }
    if (this.phase !== 'pull') {
      ap.fly(dt, ac, ctl, { stick: 0, yaw: 0 })
      return
    }
    // Dónde va el planeador respecto a la senda de la remolcadora: de lado y detrás. La senda es la de
    // su vuelo por el aire (con viento cruzado las dos van de lado sobre el suelo, y el velero la sigue
    // por el aire, no por el suelo); mientras ella rueda, el eje de su carrera. Se mide así, y no por
    // dónde se la ve desde la cabina, para que la guiñada del propio velero no se tome por un desvío.
    let fx = Math.sin(this.runHeading)
    let fz = -Math.cos(this.runHeading)
    if (!this.onGround) {
      const ax = this.vel.x - env.wind.x
      const az = this.vel.z - env.wind.z
      const a = Math.hypot(ax, az)
      if (a > 5) {
        fx = ax / a
        fz = az / a
      }
    }
    const rx = ac.pos.x - this.pos.x
    const rz = ac.pos.z - this.pos.z
    const behind = Math.max(20, -(rx * fx + rz * fz))
    // (a la derecha de la senda: (−fz, fx))
    const y = -rx * fz + rz * fx
    const yDot = -(ac.vel.x - this.vel.x) * fz + (ac.vel.z - this.vel.z) * fx
    if (ac.onGround) {
      // ángulos con que se ve el desvío desde detrás (+ = la remolcadora queda a la derecha) y cómo cambia
      const lat = -y / behind
      const latRate = -yDot / behind
      // rodando: alas niveladas (una punta en el suelo acaba el despegue) y recto detrás de ella con
      // los pedales: el rumbo de la carrera, más lo que haga falta para volver a su eje (con viento
      // cruzado el velero quiere aproarse a él). Con velocidad, el asiento que lo despega solo.
      let herr = this.runHeading + Math.max(-0.2, Math.min(0.2, 2.5 * lat + 2 * latRate)) - attitudeOf(ac, ap.att).heading
      herr = Math.atan2(Math.sin(herr), Math.cos(herr))
      const yaw = Math.max(-1, Math.min(1, 3 * herr + 0.6 * ac.omega.y))
      // (alerones con decisión: a poca velocidad mandan poco y la punta va a un metro del suelo)
      if (ac.ias < 17) ap.fly(dt, ac, ctl, { stick: 0, bank: 0, yaw, rollGain: 8 })
      else ap.fly(dt, ac, ctl, { theta: 5 * DEG, bank: 0, yaw, rollGain: 8 })
    } else {
      // en el aire: detrás y un poco por encima de la remolcadora (ella, 2° bajo el horizonte del
      // planeador). De lado, su mismo alabeo más el que hace falta para volver detrás: el desvío pide
      // una velocidad de vuelta (se corrige en unos 4 s) y lo que falta de esa velocidad, un alabeo
      // (1,5 s). Cerca del suelo, poco alabeo: el ala mide 17 m.
      this.hookWorld(_hookT)
      ac.pointToWorld(ac.af.hookNose, _hookG)
      const d = _d.copy(_hookT).sub(_hookG)
      const elev = Math.atan2(d.y, Math.max(5, Math.hypot(d.x, d.z)))
      const theta = this.gamma + 2.5 * DEG + 1.4 * (elev + 2 * DEG)
      const bankMax = Math.min(35, 4 + 2.5 * Math.max(0, ac.agl)) * DEG
      // (en viraje, ir por el mismo círculo que ella es ir algo por dentro de su tangente y con la
      // velocidad apuntando hacia fuera de ella: eso no es desvío)
      const turn = (G * Math.tan(this.bank)) / Math.max(15, this.tas)
      const off = y - (turn * behind * behind) / (2 * Math.max(15, this.tas))
      const offDot = yDot + turn * behind
      const bank = Math.max(-bankMax, Math.min(bankMax, this.bank + (-off / 4 - offDot) / (G * 1.5)))
      ap.fly(dt, ac, ctl, { theta: Math.max(-0.2, Math.min(0.35, theta)), bank, rollGain: 5 })
    }
    // a la altura acordada, suelta
    if (this.signalled && this.timer > 2) this.release(ac, 'released', 'glider.tow.released')
  }

  step(dt: number, ac: Glider, ctl: Controls, env: Environment): void {
    const pressed = this.key.pressed(ctl)
    this.clock += dt
    if (!this.attached) {
      this.tension = 0
      if (pressed && ac.onGround) {
        if (this.used) ac.notify('glider.launch.used', undefined, 5)
        else if (ac.groundSpeed > 1) ac.notify('glider.launch.moving')
        else {
          this.place(ac, env)
          this.attached = true
          this.phase = 'takeup'
          this.timer = 0
          this.auto = this.mode === 'easy'
          this.ap.reset()
          ac.wingHeld = true
          ac.notify(this.auto ? 'glider.tow.hookedAuto' : 'glider.tow.hooked', { m: Math.round(this.ropeLength) }, this.auto ? 6 : 4)
          return
        }
      }
      // sin el velero: en el aire se va a la izquierda y hacia abajo, y desaparece; si aún rodaba, frena y para
      if (this.present) {
        this.upset *= Math.exp(-dt / 0.8)
        if (this.onGround) {
          this.throttle = 0
          this.braking = true
          this.fly(dt, env, 0, 0, 0, false)
        } else {
          this.awayT += dt
          this.fly(dt, env, 0, 0, 0, true)
          if (this.awayT > 50) this.present = false
        }
      }
      return
    }
    if (pressed) {
      this.release(ac, 'released', 'glider.tow.released')
      return
    }
    if (!ac.onGround) this.flew = true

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

    // ---- a la altura acordada: lo canta por radio; si el velero no suelta, balancea las alas; al final, suelta ella ----
    const h = this.pos.y - this.fieldY
    if (this.phase === 'pull' && !this.signalled && h > this.releaseHeight) {
      this.signalled = true
      this.signal = 'height'
      this.timer = 0
      if (!this.auto) ac.notify('glider.tow.height', { m: Math.round(h) }, 7)
    }
    if (this.signalled) {
      this.timer += dt
      const tr = this.timer - ROCK_AFTER
      if (tr > 0 && this.signal === 'height') {
        this.signal = 'rock'
        ac.notify('glider.tow.signal', undefined, 7)
      }
      this.rock = tr > 0 && tr < 5 ? 0.3 * Math.sin((tr * Math.PI * 2) / 1.6) * Math.min(1, tr) * Math.min(1, 5 - tr) : 0
      if (this.timer > DROP_AFTER) {
        this.dropped = 'time'
        this.release(ac, 'released', 'glider.tow.dropped')
        return
      }
    }

    // ---- dónde va el velero respecto a la senda de la remolcadora, y lo que eso le hace a ella ----
    const flying = this.phase === 'pull' && !this.onGround && !ac.onGround
    this.wake = 0
    if (flying && this.tas > 10) {
      const air = _pv.copy(this.vel).sub(env.wind)
      const V = air.length()
      const pv = air.multiplyScalar(1 / V)
      const pr = _pr.set(-pv.z, 0, pv.x).normalize() // a la derecha de su senda, horizontal
      const pu = _pu.set(0, 1, 0).addScaledVector(pv, -pv.y).normalize() // arriba, perpendicular a la senda
      const rel = _o.copy(ac.pos).sub(this.pos)
      this.lat = rel.dot(pr)
      this.vert = rel.dot(pu)
      const behind = -rel.dot(pv)

      // tirón de la cuerda en su cola (la cuerda sale hacia el velero: −d), en los ejes del avión, que
      // lleva el morro `alphaTow` por encima de su senda: hacia arriba y de lado
      const gU = -d.dot(pu)
      const gV = -d.dot(pv)
      const tailUp = T * (gU * Math.cos(TUG.alphaTow) - gV * Math.sin(TUG.alphaTow))
      const tailSide = T * -d.dot(pr)
      const qRel = (env.rho * V * V) / (1.225 * TUG.vTow * TUG.vTow)
      const auth = TUG.tailAuthority * qRel
      // más de lo que aguanta el timón de profundidad: el morro se le va abajo
      const excess = Math.max(0, tailUp - auth)
      const goal = Math.min(0.45, (0.35 * excess) / auth)
      this.upset += (goal - this.upset) * Math.min(1, dt / (goal > this.upset ? 0.35 : 0.9))
      this.upsetT = excess > 0 ? this.upsetT + dt : 0
      // muy alto: avisa; si deja de verlo por arriba o no puede sujetar el morro, suelta
      this.highT = this.vert > HIGH_DROP ? this.highT + dt : 0
      if (this.upsetT > 0.5 || this.upset > 7 * DEG || this.highT > 1.5) {
        this.dropped = 'high'
        this.release(ac, 'released', 'glider.tow.dropHigh')
        return
      }
      // (un segundo seguido ahí arriba: una racha mueve la senda de la remolcadora un par de metros, y por
      // eso no se dice nada)
      this.highWarnT = this.vert > HIGH_WARN ? this.highWarnT + dt : 0
      if (this.highWarnT > 1) this.warn(ac, 'glider.tow.warnHigh')
      // muy de lado: lo mismo
      const sideBad = Math.abs(this.lat) > SIDE_DROP || Math.abs(tailSide) > 0.6 * auth
      this.sideT = sideBad ? this.sideT + dt : 0
      if (this.sideT > 2) {
        this.dropped = 'side'
        this.release(ac, 'released', 'glider.tow.dropSide')
        return
      }
      this.sideWarnT = Math.abs(this.lat) > SIDE_WARN ? this.sideWarnT + dt : 0
      if (this.sideWarnT > 1) this.warn(ac, 'glider.tow.warnSide')

      // ---- la estela ----
      // Dos torbellinos de punta de ala (circulación Γ = W/(ρ·V·b'), separados b' = π/4 de la envergadura)
      // que bajan despacio; entre los dos el aire baja (2Γ/(π·b') ≈ 2 m/s detrás de una DR400 a 115 km/h).
      // El velero mide el doble que la estela: lo que nota es esa descendencia repartida en su ala, el
      // alabeo hacia ella cuando la pisa con un ala y el aire revuelto de la hélice.
      const bv = (Math.PI / 4) * TUG.span
      const gammaV = (TUG.mass * G) / (env.rho * V * bv)
      const core = (2 * gammaV) / (Math.PI * bv)
      const tau = Math.max(0, behind) / V
      // (su eje va por la senda y baja con los torbellinos)
      const vw = this.vert + (gammaV / (2 * Math.PI * bv)) * tau
      const lw = this.lat
      const sig = 0.52 * bv
      const along = Math.max(0, Math.min(1, (behind - 6) / 10)) * Math.max(0, Math.min(1, (160 - behind) / 40))
      const ev = Math.exp(-((vw / 2.2) ** 2)) * along
      const b = ac.af.span ?? 17
      // media de la descendencia sobre el ala del velero y gradiente lineal que da el mismo momento de alabeo
      const mean = ((core * sig * Math.sqrt(Math.PI)) / b) * Math.exp(-((lw / (0.42 * b)) ** 2)) * ev
      const grad = ((12 * core * sig * Math.sqrt(Math.PI)) / (b * b * b)) * lw * Math.exp(-((lw / (0.5 * b)) ** 2)) * ev
      const w = Math.exp(-((lw / (0.5 * b)) ** 2)) * ev
      this.wake = w
      // aire revuelto (determinista: sumas de senos, sin azar, para que los bancos den siempre lo mismo)
      const t = this.clock
      const n1 = Math.sin(8.3 * t) + 0.7 * Math.sin(17.9 * t + 1.3) + 0.5 * Math.sin(29.3 * t + 0.4)
      const n2 = Math.sin(6.1 * t + 2.1) + 0.6 * Math.sin(13.7 * t) + 0.4 * Math.sin(23.9 * t + 1.7)
      const n3 = Math.sin(5.3 * t + 0.9) + 0.6 * Math.sin(11.3 * t + 2.6)
      ac.towWash.copy(pu).multiplyScalar(-mean + 0.35 * w * n1).addScaledVector(pr, 0.22 * w * n2)
      // (el gradiente se da por metro hacia el ala derecha del velero: se proyecta el eje lateral de la estela en el suyo)
      const right = _f.set(0, 0, 1).applyQuaternion(ac.quat)
      ac.towWashSpan.copy(pu).multiplyScalar((grad + 0.03 * w * n3) * right.dot(pr))
      this.wakeT = w > 0.45 ? this.wakeT + dt : Math.max(0, this.wakeT - dt)
      if (this.wakeT > 3) {
        this.warn(ac, 'glider.tow.warnWake', 10)
        this.wakeT = 0
      }

      // ---- aerofrenos abiertos: con ellos no sube; colea con el timón para avisar ----
      this.brakeT = ac.airbrake > 0.15 ? this.brakeT + dt : 0
      if (this.brakeT > 2 && this.fishT < 0 && this.clock - this.lastWarn > 8) {
        this.fishT = 0
        this.lastWarn = this.clock
        ac.notify('glider.tow.brakes', undefined, 5)
      }
    } else {
      this.upset *= Math.exp(-dt / 0.8)
      this.highT = this.sideT = this.upsetT = this.brakeT = this.highWarnT = this.sideWarnT = 0
    }
    if (this.fishT >= 0) {
      this.fishT += dt
      this.fish = 0.11 * Math.sin((this.fishT * Math.PI * 2) / 0.7) * Math.min(1, this.fishT * 2) * Math.min(1, (3 - this.fishT) * 2)
      if (this.fishT > 3) {
        this.fishT = -1
        this.fish = 0
      }
    }

    // ---- un ala del velero en el suelo en plena carrera: hay que soltar ----
    if (this.phase === 'pull' && ac.onGround && ac.tipOnGround !== 0 && ac.groundSpeed > 3) {
      this.tipT += dt
      if (this.tipT > 0.4 && !this.tipSaid) {
        this.tipSaid = true
        ac.notify('glider.tow.wingDown', undefined, 5)
      }
    } else this.tipT = 0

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
      if (ias > TUG.vRotate && this.phase === 'pull' && this.attached) {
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
    // con el morro abajo por el tirón en la cola, el ala pierde el ángulo de ataque que el piloto no
    // puede sujetar (4,6 por radián: su pendiente de sustentación)
    L -= q * TUG.wingArea * 4.6 * this.upset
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
