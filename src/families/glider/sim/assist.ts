// Ayuda al pilotaje de un planeador con teclado (opción «Ayuda al pilotaje» del menú).
//
// Con teclas no hay pies ni tacto: la ayuda hace lo que un piloto hace sin pensar. Lleva el hilo de
// lana centrado con los pedales mientras no se pisan (un planeador de 17 m tiene mucha guiñada
// adversa y sin pies vuela siempre derrapando) y amortigua el cabeceo, que con una palanca que va a
// saltos se convierte en un sube y baja. No lleva el aparato: la velocidad, el alabeo y los aerofrenos
// son del piloto.

import type { AssistInput, Controls } from '../../../core/sim/controls.ts'
import type { PilotAid } from '../../../core/sim/flight.ts'
import type { Glider } from './glider.ts'

export class GliderAssist implements PilotAid {
  /** (un planeador se posa con los aerofrenos: no hay recogida automática) */
  readonly flaring = false
  private yaw = 0

  reset(): void {
    this.yaw = 0
  }

  apply(dt: number, ac: Glider, ctl: Controls, inp: AssistInput): void {
    if (ac.crash) return
    const flying = !ac.onGround && ac.tas > 12
    // pies: hilo al centro (derrape a la derecha → pie derecho), con algo de amortiguación de guiñada
    if (!inp.yawActive && flying) {
      const want = Math.max(-1, Math.min(1, 3.2 * ac.beta + 0.5 * ac.omega.y + 0.35 * ctl.roll))
      this.yaw += (want - this.yaw) * Math.min(1, dt / 0.15)
      ctl.yaw = this.yaw
    } else this.yaw = ctl.yaw
    // cabeceo: amortiguación (menos con un mando analógico, que ya es suave)
    if (flying) {
      const k = inp.analog ? 0.12 : inp.pitchActive ? 0.2 : 0.4
      ctl.pitch = Math.max(-1, Math.min(1, ctl.pitch - k * ac.omega.z))
    }
  }
}
