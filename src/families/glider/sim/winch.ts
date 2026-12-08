// Lanzamiento con torno: un tambor con motor en la otra cabecera recoge ~1000 m de cable enganchado
// bajo el fuselaje (gancho del centro de gravedad). El planeador acelera a ~100 km/h en tres o cuatro
// segundos, rota poco a poco hasta ~40° de asiento y sube como una cometa hasta que el cable queda
// casi vertical: entonces el torno corta y el gancho se suelta (o lo suelta el piloto).
//
// Torno regulado por tensión, con la ley de la tesis de C. Santel (RWTH Aachen, 2008, «Numerische
// Simulation des Windenstarts», ASK 21 de 510 kg): 4000 N al arrancar, +500 N/s hasta 8000 N, con
// 108 km/h de velocidad buscada (0,8 · peso, 0,1 · peso por segundo y 1,6 · peso: así vale para
// cualquier masa). Con 1000 m de cable da unos 440 m de altura de suelta, lo que sale en la tesis.
//
// El cable es un muelle recto entre el tambor y el gancho (sintético, de poco peso: no se cuenta su
// comba). Fusible del ASK 21 en torno: 1000 daN (negro).
//
// Quién lo vuela (`mode`, launch.ts). En el torno nadie le dice al piloto cuándo soltar: arriba el
// tornero corta gases, el cable deja de tirar y el morro baja; entonces se tira del tirador (y si no, el
// gancho de seguridad suelta solo). En modo fácil lo hace todo el piloto automático (`pilot`), con la
// subida que enseña el manual: poco asiento los primeros metros, rotación progresiva hasta ~40° y morro
// abajo antes de soltar. En modo normal, lo que sale mal sale de la física: tirar pronto y fuerte es una
// pérdida con el cable tirando, pasarse de velocidad rompe el fusible, y un ala que toca el suelo en la
// carrera para el lanzamiento (el jefe de pista da el alto y el tornero corta).

import { Matrix4, Quaternion, Vector3 } from 'three'
import type { Controls } from '../../../core/sim/controls.ts'
import type { Environment } from '../../../core/sim/flight.ts'
import type { Glider } from './glider.ts'
import { handoverLabel, launchSpeeds, ReleaseKey, type Launch, type LaunchMode, type LaunchPhase } from './launch.ts'
import { LaunchPilot } from './launchPilot.ts'

const G = 9.80665
const DEG = Math.PI / 180
/** rigidez del cable por metro (N): Dyneema de 5 mm */
const CABLE_EA = 9e5
/** masa equivalente del tambor y la transmisión vista desde el cable (kg) */
const DRUM_MASS = 160
/** potencia del motor del torno en el cable (W): ~300 CV */
const WINCH_POWER = 220e3
/** elevación del cable vista desde el torno a la que el tornero corta (°) */
const CUT_ANGLE = 70
/** ángulo del cable respecto al eje del planeador al que el gancho de seguridad suelta solo (°) */
const BACK_RELEASE = 84
/**
 * Arriba del todo el cable ya tira más hacia abajo que hacia delante y el planeador deja de subir: el
 * tornero lo ve aplanar y corta. Ángulo del cable con el eje del planeador al que lo hace (°).
 */
const TOP_ANGLE = 80
/** el piloto automático afloja la palanca un poco antes (°) */
const AUTO_TOP = 78

const _hook = new Vector3()
const _d = new Vector3()
const _hv = new Vector3()
const _n = new Vector3()
const _q = new Quaternion()

export class Winch implements Launch {
  readonly kind = 'winch' as const
  phase: LaunchPhase = 'idle'
  attached = false
  tension = 0
  mode: LaunchMode = 'normal'
  auto = false
  used = false
  serial = 0
  /** longitud de cable tendida en la salida (m) */
  cableLength = 1000
  /** tambor del torno (mundo) y si hay torno en este vuelo */
  readonly pos = new Vector3()
  placed = false
  /** velocidad de recogida del tambor (m/s) y cable sin estirar entre tambor y gancho (m) */
  drum = 0
  paid = 0
  /** tensión que pide el tornero (N) */
  command = 0
  /** altura sobre el suelo al soltar (m), para el aviso y los bancos */
  releaseAgl = 0
  /** segundos tirando */
  pullT = 0
  /** el tornero ha cortado gases */
  cut = false
  /** ángulo del cable respecto al eje del planeador (°) en el último paso */
  hookAngle = 0
  private readonly key = new ReleaseKey()
  private timer = 0
  private heading = 0
  /** el planeador ha llegado a despegar en este lanzamiento */
  private flew = false
  private tipT = 0
  /** lo que acelera el velero visto desde el torno (m/s²) */
  private accel = 0
  private iasPrev = 0
  // --- piloto automático (modo fácil) ---
  private readonly ap = new LaunchPilot()
  private theta = 0
  private topT = 0
  private freeT = 0

  reset(_ac: Glider, headingDeg: number, onGround: boolean): void {
    this.phase = 'idle'
    this.attached = false
    this.tension = 0
    this.drum = 0
    this.command = 0
    this.pullT = 0
    this.cut = false
    this.placed = false
    this.heading = headingDeg
    this.auto = false
    this.flew = false
    this.tipT = 0
    // (en vuelo no hay torno; en el suelo se coloca al pedir el lanzamiento, con el rumbo que tenga entonces)
    this.used = !onGround
    this.serial++
  }

  rebase(m: Matrix4, _q: Quaternion): void {
    this.pos.applyMatrix4(m)
  }

  /** Coloca el torno `cableLength` m por delante del planeador, en el suelo. */
  private place(ac: Glider, env: Environment): void {
    const fwd = _d.set(1, 0, 0).applyQuaternion(ac.quat)
    fwd.y = 0
    fwd.normalize()
    this.heading = Math.atan2(fwd.x, -fwd.z) / DEG
    ac.pointToWorld(ac.af.hookCg, _hook)
    this.pos.copy(_hook).addScaledVector(fwd, this.cableLength)
    this.pos.y = env.ground.heightAt(this.pos.x, this.pos.z, _n) + 1
    this.placed = true
    this.paid = this.pos.distanceTo(_hook) + 1.5
  }

  /**
   * El cable deja el planeador. Si no ha llegado a despegar (se suelta al tensar, o se aborta la
   * carrera), el lanzamiento no cuenta: parado, se puede pedir otra vez.
   */
  private release(ac: Glider, phase: LaunchPhase, key: string): void {
    this.attached = false
    this.tension = 0
    this.releaseAgl = Math.max(0, ac.agl)
    this.freeT = 0
    if (this.flew) {
      this.phase = phase
      this.used = true
    } else {
      this.phase = 'idle'
      this.auto = false
      ac.wingHeld = false
    }
    // (soltar con el tirador antes de despegar es desenganchar)
    const say = !this.flew && key === 'glider.released' ? 'glider.unhooked' : key
    ac.notify(say, { m: Math.round(this.releaseAgl), ft: Math.round((this.releaseAgl * 3.28084) / 10) * 10 }, 4)
  }

  /**
   * Rotura del cable en pleno lanzamiento (el ejercicio de la escuela: el instructor la provoca sin
   * avisar). El planeador queda suelto, sin el tirón, con el morro muy arriba.
   */
  breakCable(ac: Glider): void {
    if (!this.attached) return
    this.release(ac, 'broken', 'glider.cableBreak')
    this.cut = true
  }

  /** Modo fácil: el piloto automático pone los mandos (y suelta arriba). */
  pilot(dt: number, ac: Glider, ctl: Controls, _env: Environment): void {
    if (!this.auto) return
    const ap = this.ap
    if (!this.attached) {
      // suelto: baja el morro enseguida (al horizonte nada más soltar, y por debajo mientras le falte
      // velocidad: sale del cable con el morro alto y subiendo), coge su velocidad y entrega los mandos
      this.freeT += dt
      const hand = launchSpeeds(ac).handover
      const slow = ac.ias * 3.6 < hand - 2
      ap.fly(dt, ac, ctl, { kmh: hand, thetaMax: slow ? -5 * DEG : this.freeT < 2 ? 0 : undefined })
      if ((this.freeT > 3 && ap.settled(ac, hand)) || this.freeT > 12 || ac.onGround) {
        this.auto = false
        ac.notify('glider.auto.yours', { kmh: handoverLabel(ac) }, 6)
      }
      return
    }
    if (this.phase !== 'pull') {
      ap.fly(dt, ac, ctl, { stick: 0, yaw: 0 })
      this.theta = 0
      this.topT = 0
      return
    }
    if (ac.onGround) {
      // carrera: palanca casi neutra (con velocidad para volar, morro algo arriba: un velero de flaps rueda
      // con muy poca incidencia y no despega solo), alas niveladas y recto hacia el torno con los pedales
      const to = Math.atan2(this.pos.x - ac.pos.x, -(this.pos.z - ac.pos.z))
      let err = to - ap.att.heading
      err = Math.atan2(Math.sin(err), Math.cos(err))
      const yaw = Math.max(-1, Math.min(1, 2.5 * err + 0.6 * ac.omega.y))
      if (ac.ias * 3.6 > launchSpeeds(ac).unstick) ap.fly(dt, ac, ctl, { theta: 7 * DEG, yaw, rollGain: 8 })
      else ap.fly(dt, ac, ctl, { stick: 0.05, yaw, rollGain: 8 })
      this.theta = ap.att.pitch
      return
    }
    if (this.cut || this.hookAngle > AUTO_TOP || this.topT > 0) {
      // arriba: afloja, baja el morro y suelta
      if (this.topT === 0) ap.ease()
      this.topT += dt
      this.theta += Math.max(-25 * DEG * dt, Math.min(25 * DEG * dt, 5 * DEG - this.theta))
      ap.fly(dt, ac, ctl, { theta: this.theta, yaw: 0 })
      if (ap.att.pitch < 20 * DEG || this.topT > 1.2) this.release(ac, 'released', 'glider.released')
      return
    }
    // subida: rotación progresiva (no más de 12°/s), más asiento mientras sobre velocidad y menos si falta
    const kmh = ac.ias * 3.6
    const sp = launchSpeeds(ac)
    const goal = kmh > sp.rotate ? 42 * DEG : kmh > sp.hold ? this.theta : 10 * DEG
    this.theta += Math.max(-12 * DEG * dt, Math.min(12 * DEG * dt, goal - this.theta))
    // muy abajo, poco asiento (si el cable se rompe hay que poder bajar el morro)
    if (ac.agl < 15) this.theta = Math.min(this.theta, (8 + 1.5 * Math.max(0, ac.agl)) * DEG)
    ap.fly(dt, ac, ctl, { theta: this.theta, yaw: 0 })
  }

  step(dt: number, ac: Glider, ctl: Controls, env: Environment): void {
    const pressed = this.key.pressed(ctl)
    if (!this.attached) {
      this.tension = 0
      this.drum = 0
      if (!pressed) return
      // pedir el lanzamiento: parado en el suelo, y una vez por vuelo
      if (!ac.onGround) return
      if (this.used) {
        ac.notify('glider.launch.used', undefined, 5)
        return
      }
      if (ac.groundSpeed > 1) {
        ac.notify('glider.launch.moving')
        return
      }
      this.place(ac, env)
      this.attached = true
      this.phase = 'takeup'
      this.timer = 0
      this.pullT = 0
      this.cut = false
      this.command = 0
      this.flew = false
      this.tipT = 0
      this.topT = 0
      this.accel = 0
      this.iasPrev = ac.ias
      this.hookAngle = 0
      this.auto = this.mode === 'easy'
      this.ap.reset()
      ac.wingHeld = true
      ac.notify(this.auto ? 'glider.winch.hookedAuto' : 'glider.winch.hooked', { m: Math.round(this.cableLength) }, this.auto ? 6 : 4)
      return
    }
    if (pressed) {
      this.release(ac, 'released', 'glider.released')
      return
    }
    if (!ac.onGround) this.flew = true

    // ---- geometría del cable ----
    ac.pointToWorld(ac.af.hookCg, _hook)
    const d = _d.copy(this.pos).sub(_hook)
    const dist = d.length()
    d.multiplyScalar(1 / Math.max(dist, 1e-3))
    // velocidad del gancho (mundo)
    _hv.copy(ac.af.hookCg).sub(ac.cg)
    _hv.copy(ac.omega).cross(_hv).applyQuaternion(ac.quat).add(ac.vel)
    const closing = _hv.dot(d) // lo que el gancho se acerca al torno
    const stretch = dist - this.paid
    const k = CABLE_EA / Math.max(60, this.paid)
    const mRed = (DRUM_MASS * ac.mass) / (DRUM_MASS + ac.mass)
    const c = 2 * 0.45 * Math.sqrt(k * mRed)
    let T = stretch > 0 ? k * stretch + c * (this.drum - closing) : 0
    if (T < 0) T = 0

    // ---- el tornero ----
    const W = ac.mass * G
    let drive = 0
    if (this.phase === 'takeup') {
      // quita la holgura despacio; con el cable tenso espera un momento y sale
      drive = T < 0.06 * W ? 0.08 * W : 0.05 * W
      if (this.drum > 2) drive = 0
      if (T > 0.03 * W) {
        this.timer += dt
        if (this.timer > 1.2) {
          this.phase = 'ready'
          this.timer = 0
          ac.notify('glider.winch.taut', undefined, 2.5)
        }
      }
    } else if (this.phase === 'ready') {
      drive = 0.05 * W
      if (this.drum > 0.5) drive = 0
      this.timer += dt
      if (this.timer > 2) {
        this.phase = 'pull'
        this.pullT = 0
        ac.notify('glider.winch.allOut', undefined, 2)
      }
    } else if (this.phase === 'pull') {
      this.pullT += dt
      // ley de tensión: 0,8·W al arrancar, +0,1·W/s hasta 1,6·W (y nunca más del 85 % del fusible)
      const top = Math.min(1.6 * W, 0.85 * ac.af.weakLinkWinch)
      let cmd = Math.min(top, 0.8 * W + 0.1 * W * this.pullT)
      // el tornero mira al planeador: si va deprisa afloja, si va lento aprieta (su velocidad, la del velero:
      // 108 km/h con un biplaza de escuela, menos con uno que aguanta menos en torno)
      const sp = launchSpeeds(ac)
      cmd *= Math.max(0.2, Math.min(1.1, 1 - 0.11 * (ac.ias - sp.target / 3.6)))
      // y cerca de la máxima con torno del velero, afloja del todo (la ve venir: con lo que acelera un velero
      // ligero, si espera a verla ya se ha pasado)
      this.accel += ((ac.ias - this.iasPrev) / dt - this.accel) * Math.min(1, dt / 0.25)
      const over = ac.ias + 0.5 * Math.max(0, this.accel) - (0.92 * sp.max) / 3.6
      if (over > 0) cmd *= Math.max(0.15, 1 - 0.3 * over)
      // corta cuando el cable sube más de 70° visto desde el torno, si el planeador le pasa por encima o
      // cuando llega arriba y aplana (`TOP_ANGLE`)
      const horiz = Math.hypot(this.pos.x - _hook.x, this.pos.z - _hook.z)
      const elev = Math.atan2(_hook.y - this.pos.y, horiz) * (180 / Math.PI)
      if (!this.cut && (elev > CUT_ANGLE || horiz < 0.08 * this.cableLength || (this.hookAngle > TOP_ANGLE && !ac.onGround))) {
        this.cut = true
        // (nadie avisa de verdad: se nota en el asiento. En modo normal se dice, que para eso es un juego)
        if (!this.auto) ac.notify('glider.winch.cut', undefined, 5)
      }
      // un ala en el suelo en plena carrera: el jefe de pista da el alto, el tornero corta y se suelta
      if (ac.onGround && ac.tipOnGround !== 0 && ac.groundSpeed > 3) {
        this.tipT += dt
        if (this.tipT > 0.4) {
          this.cut = true
          this.release(ac, 'released', 'glider.winch.wingDown')
          return
        }
      } else this.tipT = 0
      if (this.cut) cmd = 0
      this.iasPrev = ac.ias
      this.command += (cmd - this.command) * Math.min(1, dt / 0.35)
      // potencia: a más velocidad de tambor, menos tirón
      drive = Math.min(this.command, WINCH_POWER / Math.max(this.drum, 4))
    }
    // tambor: su motor contra la tensión del cable (parado no gira al revés: lleva freno)
    this.drum += ((drive - T) / DRUM_MASS) * dt
    if (this.drum < 0) this.drum = 0
    if (this.cut) this.drum *= Math.exp(-dt / 0.6)
    this.paid = Math.max(5, this.paid - this.drum * dt)
    this.tension = T

    // ---- fusible y gancho de seguridad ----
    if (T > ac.af.weakLinkWinch) {
      this.release(ac, 'broken', 'glider.weakLink')
      return
    }
    // el gancho del centro de gravedad suelta solo cuando el cable tira hacia atrás
    const dBody = _hv.copy(d).applyQuaternion(_q.copy(ac.quat).invert())
    const ang = Math.acos(Math.max(-1, Math.min(1, dBody.x))) * (180 / Math.PI)
    this.hookAngle = ang
    if (this.phase === 'pull' && ang > BACK_RELEASE && !ac.onGround) {
      this.release(ac, 'released', 'glider.backRelease')
      return
    }
    ac.towPoint.copy(ac.af.hookCg)
    ac.towForce.copy(d).multiplyScalar(T)
  }
}
