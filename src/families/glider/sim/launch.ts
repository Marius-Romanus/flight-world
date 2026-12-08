// Lanzamiento de un planeador: lo común al torno (winch.ts) y al remolque con avioneta (aerotow.ts).
//
// El planeador (`Glider`) lleva uno de los dos, o ninguno si sale ya en vuelo. En cada paso de la
// física el lanzamiento calcula la tensión del cable y se la deja al planeador (`towForce` y
// `towPoint`). La tecla del tirador (`Controls.release`) hace las dos cosas que hace el piloto con el
// cable: parado en la salida y sin cable, pide el lanzamiento (el ayudante engancha, levanta el ala y el
// torno o la remolcadora tensan); con el cable enganchado, lo suelta.
//
// Un lanzamiento por vuelo: tras la suelta (o si se salió ya en el aire) no se puede pedir otro. Un
// velero que ha aterrizado se queda donde ha parado hasta que lo llevan de vuelta a la cabecera (en el
// juego, una salida nueva: fx/FlightEnd.ts).
//
// Dos modos (`mode`, ajuste `launchMode`):
//  · 'easy'    un piloto automático (launchPilot.ts) lleva los mandos desde que se pide el lanzamiento
//              hasta que, ya suelto y en planeo estable, se los devuelve al jugador.
//  · 'normal'  lo vuela el jugador y suelta él. Lo que pasa si lo hace mal está en cada lanzamiento.

import type { Matrix4, Quaternion } from 'three'
import type { Controls } from '../../../core/sim/controls.ts'
import type { Environment } from '../../../core/sim/flight.ts'
import type { Glider } from './glider.ts'

export type LaunchKind = 'winch' | 'aerotow'
export type LaunchMode = 'easy' | 'normal'

/**
 * idle: sin cable (se puede pedir el lanzamiento) · takeup: enganchado, quitando la holgura ·
 * ready: cable tenso, a punto de salir · pull: tirando · released: suelto · broken: saltó el fusible
 */
export type LaunchPhase = 'idle' | 'takeup' | 'ready' | 'pull' | 'released' | 'broken'

export interface Launch {
  readonly kind: LaunchKind
  phase: LaunchPhase
  /** el cable está enganchado al planeador */
  attached: boolean
  /** tensión en el gancho (N) */
  tension: number
  /** altura sobre el suelo a la que el cable dejó el planeador (m) */
  releaseAgl: number
  /** quién vuela el lanzamiento */
  mode: LaunchMode
  /** el piloto automático lleva los mandos ahora mismo (modo fácil, del enganche a la entrega) */
  auto: boolean
  /** el lanzamiento de este vuelo ya se ha hecho (o se salió en el aire): no se puede pedir otro */
  used: boolean
  /** salidas: sube cada vez que el planeador se recoloca (`reset`); con ella el juego sabe que el vuelo es otro */
  serial: number
  /** el planeador se ha recolocado (en la salida, parado, o ya en vuelo: entonces no hay lanzamiento) */
  reset(ac: Glider, headingDeg: number, onGround: boolean): void
  /**
   * Antes de que el planeador lea los mandos: en modo fácil, el piloto automático pone los suyos en
   * `ctl` (y suelta él cuando toca).
   */
  pilot(dt: number, ac: Glider, ctl: Controls, env: Environment): void
  step(dt: number, ac: Glider, ctl: Controls, env: Environment): void
  /** el origen del mundo se ha movido */
  rebase(m: Matrix4, q: Quaternion): void
}

/** Flanco de subida de la tecla del tirador. */
export class ReleaseKey {
  private held = false
  pressed(ctl: Controls): boolean {
    const p = ctl.release && !this.held
    this.held = ctl.release
    return p
  }
}

/**
 * Velocidades del lanzamiento (km/h) para este velero con lo que pesa ahora: salen de su pérdida
 * (`Glider.stallKmh`: cambia con el peso, el agua, el flap y el ala mojada) y de su máxima en torno
 * (`vWinch` de la ficha). Con el ASK 21 dan las de siempre (108, 85, 92 y 95).
 */
export interface LaunchSpeeds {
  /** la que busca el tornero */
  target: number
  /** por debajo de esta el piloto afloja la rotación; por encima de `rotate` la sigue */
  hold: number
  rotate: number
  /** máxima con torno (ficha) */
  max: number
  /** en la carrera, desde esta se levanta el morro para despegar */
  unstick: number
  /** con la que el piloto automático deja el velero al devolver los mandos */
  handover: number
}

const _speeds: LaunchSpeeds = { target: 108, hold: 85, rotate: 92, max: 150, unstick: 75, handover: 95 }

export function launchSpeeds(ac: Glider, out: LaunchSpeeds = _speeds): LaunchSpeeds {
  const vs = ac.stallKmh
  out.max = ac.af.vWinch
  // 108 km/h, menos si el velero no los aguanta (el 88 % de su máxima) y nunca por debajo de 1,45 veces su
  // pérdida mientras quepa
  out.target = Math.min(108, Math.max(0.75 * out.max, Math.min(1.45 * vs, 0.88 * out.max)))
  out.hold = Math.max(85, 1.2 * vs)
  out.rotate = Math.max(92, 1.3 * vs)
  out.unstick = 1.15 * vs
  out.handover = Math.max(95, 1.3 * vs)
  return out
}

/** La velocidad de entrega, redondeada a 5 km/h, para los textos. */
export const handoverLabel = (ac: Glider): number => Math.round(launchSpeeds(ac).handover / 5) * 5
