// Lanzamiento de un planeador: lo común al torno (winch.ts) y al remolque con avioneta (aerotow.ts).
//
// El planeador (`Glider`) lleva uno de los dos, o ninguno si sale ya en vuelo. En cada paso de la
// física el lanzamiento calcula la tensión del cable y se la deja al planeador (`towForce` y
// `towPoint`). La tecla del tirador (`Controls.release`) hace las dos cosas que hace el piloto con el
// cable: parado en el suelo y sin cable, pide el lanzamiento (el ayudante engancha y el torno o la
// remolcadora tensan); con el cable enganchado, lo suelta.

import type { Matrix4, Quaternion } from 'three'
import type { Controls } from '../../../core/sim/controls.ts'
import type { Environment } from '../../../core/sim/flight.ts'
import type { Glider } from './glider.ts'

export type LaunchKind = 'winch' | 'aerotow'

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
  /** el planeador se ha recolocado (en la salida, parado, o ya en vuelo: entonces no hay lanzamiento) */
  reset(ac: Glider, headingDeg: number, onGround: boolean): void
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
