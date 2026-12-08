// Piloto automático del lanzamiento «fácil» (ajuste `launchMode`): lleva el planeador en la subida del
// torno o detrás de la remolcadora, suelta a su altura y, con el planeo ya estable, devuelve los mandos.
//
// Aquí está el lazo interior, el que mueve la palanca y los pedales para tener un asiento, una velocidad
// o un alabeo: es el del piloto de pruebas de los bancos (tools/glider-lib.ts), que ha volado el torno y
// el remolque con estas ganancias desde el primer día. Qué asiento y qué alabeo pedir en cada momento lo
// sabe cada lanzamiento (winch.ts y aerotow.ts, `pilot`).

import { Vector3 } from 'three'
import type { Controls } from '../../../core/sim/controls.ts'
import type { Glider } from './glider.ts'

const DEG = Math.PI / 180
const _e = new Vector3()

export interface Attitude {
  /** asiento (rad, morro arriba), alabeo (rad, + a la derecha) y rumbo (rad, 0 = norte, a derechas) */
  pitch: number
  roll: number
  heading: number
}

export function attitudeOf(ac: Glider, out: Attitude): Attitude {
  const fwd = _e.set(1, 0, 0).applyQuaternion(ac.quat)
  out.pitch = Math.asin(Math.max(-1, Math.min(1, fwd.y)))
  out.heading = Math.atan2(fwd.x, -fwd.z)
  const ry = _e.set(0, 0, 1).applyQuaternion(ac.quat).y
  const uy = _e.set(0, 1, 0).applyQuaternion(ac.quat).y
  out.roll = Math.atan2(-ry, uy)
  return out
}

/** Lo que se le pide al piloto en este paso. */
export interface PilotGoal {
  /** palanca fija (−1..1), o un asiento (rad), o una velocidad indicada (km/h): lo primero que venga */
  stick?: number
  theta?: number
  kmh?: number
  /** con una velocidad pedida, el asiento más alto que se admite (rad): para bajar el morro sin esperar al lazo de velocidad */
  thetaMax?: number
  /** alabeo (rad, + a la derecha); si falta, alas niveladas */
  bank?: number
  /** con cuánta mano se lleva ese alabeo (alerón por radián de error; 2,5 si falta): más para seguir de cerca a la remolcadora */
  rollGain?: number
  /** pedales fijos (−1..1); si faltan, centra el hilo de lana */
  yaw?: number
}

export class LaunchPilot {
  readonly att: Attitude = { pitch: 0, roll: 0, heading: 0 }
  private vInt = 0
  private thInt = 0
  private rInt = 0

  reset(): void {
    this.vInt = this.thInt = this.rInt = 0
  }

  /**
   * Afloja la palanca: olvida la mano que llevaba (en la subida del torno, la que aguanta el tirón del cable
   * hacia abajo; cuando el cable deja de tirar, esa mano levantaría el morro).
   */
  ease(): void {
    this.thInt = 0
  }

  /** Escribe en `ctl` la palanca, los alerones y los pedales que llevan el planeador a `goal`. Aerofrenos, dentro. */
  fly(dt: number, ac: Glider, ctl: Controls, goal: PilotGoal): void {
    const at = attitudeOf(ac, this.att)
    if (goal.stick !== undefined) ctl.pitch = goal.stick
    else {
      let theta = goal.theta
      if (theta === undefined) {
        // lazo exterior: la velocidad pide un asiento (va deprisa → morro arriba)
        const err = ac.ias - (goal.kmh ?? 95) / 3.6
        this.vInt = Math.max(-80, Math.min(80, this.vInt + err * dt))
        theta = Math.max(-0.7, Math.min(goal.thetaMax ?? 0.5, 0.03 * err + 0.006 * this.vInt))
      }
      const te = theta - at.pitch
      // (con la palanca ya en el tope no se acumula más mano: si no, tarda segundos en deshacerla)
      const raw = 4 * te + 1.5 * this.thInt - 1.2 * ac.omega.z
      if (Math.abs(raw) < 1 || raw * te < 0) this.thInt = Math.max(-1.5, Math.min(1.5, this.thInt + te * dt))
      ctl.pitch = Math.max(-1, Math.min(1, 4 * te + 1.5 * this.thInt - 1.2 * ac.omega.z))
    }
    // (con integral: en viraje el ala de fuera vuela más deprisa y hay que sujetar el alabeo con alerón contrario)
    const be = (goal.bank ?? 0) - at.roll
    this.rInt = Math.max(-0.6, Math.min(0.6, this.rInt + 0.8 * be * dt))
    ctl.roll = Math.max(-1, Math.min(1, (goal.rollGain ?? 2.5) * be + this.rInt - 1.2 * ac.omega.x))
    ctl.yaw = goal.yaw !== undefined ? goal.yaw : Math.max(-1, Math.min(1, 3.5 * ac.beta + 0.6 * ac.omega.y))
    // (el compensador del jugador no cuenta: la palanca que se pide es la que se pone; 0,45 es lo que
    // mueve el compensador el neutro de la palanca, `TRIM_AUTHORITY` en glider.ts)
    ctl.pitch = Math.max(-1, Math.min(1, ctl.pitch - ctl.trim * 0.45))
    ctl.airbrake = 0
    ctl.wheelBrake = 0
  }

  /**
   * Planeo estable para devolver los mandos: velocidad cerca de la pedida, sin cabeceo ni alabeo que
   * sorprendan a quien los coja.
   */
  settled(ac: Glider, kmh: number): boolean {
    return Math.abs(ac.ias * 3.6 - kmh) < 5 && Math.abs(ac.omega.z) < 0.05 && Math.abs(this.att.roll) < 6 * DEG && Math.abs(ac.omega.x) < 0.06
  }
}
