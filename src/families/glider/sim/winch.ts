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

import { Matrix4, Quaternion, Vector3 } from 'three'
import type { Controls } from '../../../core/sim/controls.ts'
import type { Environment } from '../../../core/sim/flight.ts'
import type { Glider } from './glider.ts'
import { ReleaseKey, type Launch, type LaunchPhase } from './launch.ts'

const G = 9.80665
/** rigidez del cable por metro (N): Dyneema de 5 mm */
const CABLE_EA = 9e5
/** masa equivalente del tambor y la transmisión vista desde el cable (kg) */
const DRUM_MASS = 160
/** potencia del motor del torno en el cable (W): ~300 CV */
const WINCH_POWER = 220e3
/** velocidad indicada que busca el tornero (m/s): 108 km/h */
const V_TARGET = 30
/** elevación del cable vista desde el torno a la que el tornero corta (°) */
const CUT_ANGLE = 70
/** ángulo del cable respecto al eje del planeador al que el gancho de seguridad suelta solo (°) */
const BACK_RELEASE = 84

const _hook = new Vector3()
const _d = new Vector3()
const _hv = new Vector3()
const _n = new Vector3()

export class Winch implements Launch {
  readonly kind = 'winch' as const
  phase: LaunchPhase = 'idle'
  attached = false
  tension = 0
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
  private readonly key = new ReleaseKey()
  private timer = 0
  private cut = false
  private heading = 0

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
    // (en vuelo no hay torno; en el suelo se coloca al pedir el lanzamiento, con el rumbo que tenga entonces)
    void onGround
  }

  rebase(m: Matrix4, _q: Quaternion): void {
    this.pos.applyMatrix4(m)
  }

  /** Coloca el torno `cableLength` m por delante del planeador, en el suelo. */
  private place(ac: Glider, env: Environment): void {
    const fwd = _d.set(1, 0, 0).applyQuaternion(ac.quat)
    fwd.y = 0
    fwd.normalize()
    ac.pointToWorld(ac.af.hookCg, _hook)
    this.pos.copy(_hook).addScaledVector(fwd, this.cableLength)
    this.pos.y = env.ground.heightAt(this.pos.x, this.pos.z, _n) + 1
    this.placed = true
    this.paid = this.pos.distanceTo(_hook) + 1.5
  }

  private release(ac: Glider, phase: LaunchPhase, key: string): void {
    this.attached = false
    this.phase = phase
    this.tension = 0
    this.releaseAgl = Math.max(0, ac.agl)
    ac.notify(key, { m: Math.round(this.releaseAgl), ft: Math.round((this.releaseAgl * 3.28084) / 10) * 10 }, 4)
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

  step(dt: number, ac: Glider, ctl: Controls, env: Environment): void {
    const pressed = this.key.pressed(ctl)
    if (!this.attached) {
      this.tension = 0
      this.drum = 0
      if (!pressed) return
      // pedir el lanzamiento: parado en el suelo
      if (!ac.onGround) return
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
      ac.wingHeld = true
      ac.notify('glider.winch.hooked', { m: Math.round(this.cableLength) }, 4)
      return
    }
    if (pressed) {
      this.release(ac, 'released', this.phase === 'pull' ? 'glider.released' : 'glider.unhooked')
      return
    }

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
      // el tornero mira al planeador: si va deprisa afloja, si va lento aprieta
      cmd *= Math.max(0.2, Math.min(1.1, 1 - 0.11 * (ac.ias - V_TARGET)))
      // corta cuando el cable sube más de 70° visto desde el torno, o si el planeador le pasa por encima
      const horiz = Math.hypot(this.pos.x - _hook.x, this.pos.z - _hook.z)
      const elev = Math.atan2(_hook.y - this.pos.y, horiz) * (180 / Math.PI)
      if (elev > CUT_ANGLE || horiz < 0.08 * this.cableLength) this.cut = true
      if (this.cut) cmd = 0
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
    if (this.phase === 'pull' && ang > BACK_RELEASE && !ac.onGround) {
      this.release(ac, 'released', 'glider.backRelease')
      return
    }
    ac.towPoint.copy(ac.af.hookCg)
    ac.towForce.copy(d).multiplyScalar(T)
  }
}

const _q = new Quaternion()
