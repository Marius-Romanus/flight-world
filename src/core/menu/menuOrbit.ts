// Cámara del menú (modo exhibición): da vueltas despacio alrededor del aparato y, arrastrando con
// el ratón (o el dedo) en el centro libre del menú (.m-stage), se mira desde donde se quiera:
// de lado a lado alrededor y de abajo arriba; la rueda acerca y aleja. Al soltar se queda quieta
// donde se dejó y, al rato sin tocarla, vuelve a girar sola poco a poco desde ahí.
// main.ts llama a update() en cada fotograma mientras el menú está abierto.

import type { PerspectiveCamera, Vector3 } from 'three'

const DEG = Math.PI / 180
/** vuelta sola: radianes por segundo */
const SPIN = 0.08
/** distancia y altura de siempre: 11 m en horizontal, 1 m por encima del punto que se mira */
const DIST0 = Math.hypot(11, 1)
const PITCH0 = Math.atan2(1, 11)
const PITCH_MIN = -12 * DEG
const PITCH_MAX = 80 * DEG
const DIST_MIN = 4
const DIST_MAX = 40
/** radianes por píxel arrastrado */
const DRAG = 0.006
/** segundos quieta tras soltar antes de volver a girar, y lo que tarda en coger su velocidad */
const RESUME_AFTER = 6
const RESUME_RAMP = 2.5
/** el punto que se mira, sobre el origen del aparato */
const LOOK_UP = 0.6

export class MenuOrbit {
  private yaw = 0
  private pitch = PITCH0
  private dist = DIST0
  /** segundos desde que se tocó por última vez (∞ = nunca: gira sola) */
  private idle = Infinity
  private drag: { id: number; x: number; y: number } | null = null

  /** el centro libre del menú; si no está (otra página), la cámara solo gira sola */
  constructor(stage: HTMLElement | null) {
    if (!stage) return
    stage.style.cursor = 'grab'
    stage.style.touchAction = 'none'
    stage.addEventListener('pointerdown', (e) => {
      if (e.button !== 0 || this.drag) return
      this.drag = { id: e.pointerId, x: e.clientX, y: e.clientY }
      this.idle = 0
      stage.setPointerCapture(e.pointerId)
      stage.style.cursor = 'grabbing'
      // (que no se seleccione el texto de la ficha al arrastrar por encima)
      e.preventDefault()
    })
    stage.addEventListener('pointermove', (e) => {
      const d = this.drag
      if (!d || e.pointerId !== d.id) return
      // como si se cogiera el aparato con la mano: a la derecha gira hacia la derecha, hacia abajo
      // se le ve desde más arriba
      this.yaw += (e.clientX - d.x) * DRAG
      this.pitch = Math.min(PITCH_MAX, Math.max(PITCH_MIN, this.pitch + (e.clientY - d.y) * DRAG))
      d.x = e.clientX
      d.y = e.clientY
      this.idle = 0
    })
    const end = (e: PointerEvent) => {
      if (!this.drag || e.pointerId !== this.drag.id) return
      this.drag = null
      stage.style.cursor = 'grab'
    }
    stage.addEventListener('pointerup', end)
    stage.addEventListener('pointercancel', end)
    stage.addEventListener(
      'wheel',
      (e) => {
        e.preventDefault()
        this.dist = Math.min(DIST_MAX, Math.max(DIST_MIN, this.dist * Math.exp(e.deltaY * 0.0012)))
        this.idle = 0
      },
      { passive: false },
    )
  }

  /** coloca la cámara mirando al aparato; groundY: suelo bajo la cámara (no se mete bajo tierra) */
  update(dt: number, cam: PerspectiveCamera, target: Vector3, groundY: number): void {
    if (this.drag) this.idle = 0
    else this.idle += dt
    // gira sola, y tras tocarla vuelve a hacerlo arrancando suave
    const k = Math.min(1, Math.max(0, (this.idle - RESUME_AFTER) / RESUME_RAMP))
    this.yaw += dt * SPIN * k * k * (3 - 2 * k)
    const h = Math.cos(this.pitch) * this.dist
    const ty = target.y + LOOK_UP
    cam.position.set(target.x + Math.cos(this.yaw) * h, ty + Math.sin(this.pitch) * this.dist, target.z + Math.sin(this.yaw) * h)
    cam.position.y = Math.max(cam.position.y, groundY + 0.8)
    cam.lookAt(target.x, ty, target.z)
  }
}
