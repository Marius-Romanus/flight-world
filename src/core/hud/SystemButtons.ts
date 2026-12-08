// Botones de la barra superior para lo especial de cada aparato, justo detrás del de «Luces» y con su
// mismo aspecto: nombre, tecla y una luz amarilla si está activo o gris si está apagado. Solo salen los
// que lleva el aparato que se vuela:
//
//  - Tren (tecla del mando «gear»): los flotadores anfibios del Cavalon y del MT-03 (floatKit.ts) y el
//    tren retráctil de la ficha (`af.retractGear`, el del ASW 20). Amarillo abajo, gris recogido, y la
//    luz parpadea mientras se mueve. El resto lo lleva fijo, también el Carter PAV: en las fotos vuela
//    con las ruedas fuera (AOPA, 2015) y ninguna fuente dice que se recoja.
//  - Fumigar (Gyro Tractor, src/families/gyro/fx/SprayFx.ts): amarillo con el paso abierto, y los
//    litros que quedan en la tolva.
//  - Lo propio de cada familia (`FamilyGame.buttons`): en los veleros, los flaps y el lastre de agua
//    (src/families/glider/systems.ts).
//
// El de «Luces» es el del HTML (otros módulos se colocan respecto a él); aquí solo se esconde con un
// aparato sin luces (`af.noLights`, los planeadores).

import type { PressId } from '../input/bindings.ts'
import { keyHint } from '../input/bindings.ts'
import { addStrings } from '../i18n.ts'
import './systemButtons.css'

addStrings('es', {
  'gearBtn.label': 'Tren',
  'gearBtn.amphib': 'Tren anfibio ({key:gear}): arriba para el agua, abajo para tomar en tierra',
  'gearBtn.retract': 'Tren retráctil ({key:gear}): se sube en vuelo para ir más rápido y se baja para tomar',
  'gearBtn.down': 'Ahora abajo',
  'gearBtn.up': 'Ahora arriba',
  'gearBtn.moving': 'Moviéndose',
})
addStrings('en', {
  'gearBtn.label': 'Gear',
  'gearBtn.amphib': 'Amphibious gear ({key:gear}): up for water, down to land on the ground',
  'gearBtn.retract': 'Retractable gear ({key:gear}): raise it in flight to go faster, lower it to land',
  'gearBtn.down': 'Now down',
  'gearBtn.up': 'Now up',
  'gearBtn.moving': 'In transit',
})

export interface SysButton {
  /** fijo para cada sistema: 'gear', 'spray', 'flaps', 'ballast'… */
  id: string
  label: string
  /** mandos cuya tecla sale en el botón: uno, o dos para una palanca de posiciones (flaps: subir / bajar) */
  keys: PressId[]
  /** activo (luz amarilla) o apagado (gris) */
  on: boolean
  /** se está moviendo (el tren): la luz parpadea */
  moving?: boolean
  /** dato junto al nombre: litros que quedan, posición de la palanca */
  value?: string
  /** texto al pasar el ratón */
  title: string
  /** lo que hace el clic (el primero de `keys` si no se da) */
  press?: PressId
}

interface Shown {
  el: HTMLButtonElement
  sig: string
  press: PressId
}

export class SystemButtons {
  private readonly lights: HTMLElement | null
  /** contenedor sin caja propia (`display: contents`): los botones siguen el hueco de la barra */
  private readonly box: HTMLElement
  private readonly shown = new Map<string, Shown>()
  private lightsHidden: boolean | null = null
  private readonly click: (id: PressId) => void

  /** `click`: lo que hace pulsar un botón (main.ts lo pasa a Input como si fuera su tecla). */
  constructor(click: (id: PressId) => void) {
    this.click = click
    this.lights = document.getElementById('btn-lights')
    this.box = document.createElement('span')
    this.box.id = 'sys-btns'
    if (this.lights) this.lights.after(this.box)
    else document.getElementById('topbar')?.appendChild(this.box)
  }

  /**
   * Cada fotograma: si el aparato lleva luces y qué sistemas especiales tiene, en el orden en que salen.
   * Solo toca el DOM cuando algo cambia.
   */
  update(hasLights: boolean, list: SysButton[]): void {
    // siempre justo a la derecha de «Luces»: los botones que se crean después (VR, repetición, etiquetas
    // del multijugador) también se meten detrás de él y lo empujaban al final
    if (this.lights && this.box.previousElementSibling !== this.lights) this.lights.after(this.box)
    if (this.lights && this.lightsHidden !== !hasLights) {
      this.lightsHidden = !hasLights
      this.lights.classList.toggle('hidden', !hasLights)
    }
    const ids = new Set(list.map((b) => b.id))
    for (const [id, s] of this.shown) {
      if (ids.has(id)) continue
      s.el.remove()
      this.shown.delete(id)
    }
    let prev: HTMLElement | null = null
    for (const b of list) {
      const keys = b.keys.map((k) => keyHint(k)).filter(Boolean).join('/')
      const sig = `${b.label}|${keys}|${b.on ? 1 : 0}${b.moving ? 1 : 0}|${b.value ?? ''}|${b.title}`
      let s = this.shown.get(b.id)
      if (!s) {
        const el = document.createElement('button')
        el.type = 'button'
        el.className = 'sys-btn'
        el.dataset.sys = b.id
        el.innerHTML = '<span class="lamp" aria-hidden="true"></span><span class="label"></span><span class="value"></span><kbd></kbd>'
        // sin foco tras el clic: si no, Espacio (frenos) volvería a pulsar el botón
        el.addEventListener('mousedown', (e) => e.preventDefault())
        const shown: Shown = { el, sig: '', press: b.press ?? b.keys[0] }
        el.addEventListener('click', () => this.click(shown.press))
        s = shown
        this.shown.set(b.id, s)
      }
      s.press = b.press ?? b.keys[0]
      // en su sitio (en el orden de la lista)
      const want: Element | null = prev ? prev.nextElementSibling : this.box.firstElementChild
      if (want !== s.el) {
        if (prev) prev.after(s.el)
        else this.box.prepend(s.el)
      }
      prev = s.el
      if (s.sig === sig) continue
      s.sig = sig
      const el = s.el
      el.classList.toggle('on', b.on)
      el.classList.toggle('moving', b.moving === true)
      el.setAttribute('aria-pressed', String(b.on))
      el.title = b.title
      ;(el.querySelector('.label') as HTMLElement).textContent = b.label
      const v = el.querySelector('.value') as HTMLElement
      v.textContent = b.value ?? ''
      v.hidden = !b.value
      const kb = el.querySelector('kbd') as HTMLElement
      kb.textContent = keys
      kb.hidden = !keys
    }
  }
}
