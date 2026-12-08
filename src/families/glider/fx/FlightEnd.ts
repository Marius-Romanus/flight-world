// Fin del vuelo de un planeador: la tarjeta que sale cuando el velero se ha parado tras la toma.
//
// Un autogiro que aterriza puede volver a despegar; un velero no. Se queda donde ha parado, apoyado en
// un ala, hasta que alguien lo lleva de vuelta a la cabecera (o, si ha tomado fuera del campo, hasta que
// llega el remolque de carretera). En el juego eso es una salida nueva: el botón de esta tarjeta, o la
// tecla de reinicio de siempre. La tarjeta enseña además cómo ha ido el vuelo.
//
// Cuándo sale lo decide game.ts; aquí solo se pinta.

import { addStrings, locale, t } from '../../../core/i18n.ts'
import './flightEnd.css'

addStrings('es', {
  'glider.end.eyebrow': 'Vuelo terminado',
  'glider.end.min': '{min} min de vuelo',
  'glider.end.hm': '{h} h {min} min de vuelo',
  'glider.end.sec': '{s} s de vuelo',
  'glider.end.release': 'Suelta a <b>{m} m</b> sobre el campo',
  'glider.end.airStart': 'Salida en vuelo',
  'glider.end.max': 'Altura máxima: <b>{m} m</b> sobre la salida',
  'glider.end.gain': 'Ganados en ascendencias: <b>{m} m</b>',
  'glider.end.track': '<b>{km} km</b> recorridos',
  'glider.end.home': 'Has tomado en el campo, a {m} m de la salida.',
  'glider.end.away': 'Has tomado fuera del campo, a {km} km de la salida: toca que vengan a buscarte con el remolque.',
  'glider.end.note': 'Un velero no despega solo: se queda donde ha parado, apoyado en un ala, hasta que lo llevan de vuelta a la cabecera.',
  'glider.end.again': 'Nueva salida',
  'glider.end.menu': 'Menú',
  'glider.end.key': '<kbd>{key:reset}</kbd> también te lleva a la cabecera',
})
addStrings('en', {
  'glider.end.eyebrow': 'Flight over',
  'glider.end.min': '{min} min flight',
  'glider.end.hm': '{h} h {min} min flight',
  'glider.end.sec': '{s} s flight',
  'glider.end.release': 'Released at <b>{m} m</b> above the field',
  'glider.end.airStart': 'Started in the air',
  'glider.end.max': 'Highest: <b>{m} m</b> above the start',
  'glider.end.gain': 'Gained in lift: <b>{m} m</b>',
  'glider.end.track': '<b>{km} km</b> flown',
  'glider.end.home': 'You landed on the field, {m} m from the launch point.',
  'glider.end.away': 'You landed out, {km} km from the launch point: time for the crew to come and fetch you with the trailer.',
  'glider.end.note': 'A glider cannot take off on its own: it stays where it stopped, resting on a wingtip, until someone takes it back to the launch point.',
  'glider.end.again': 'New launch',
  'glider.end.menu': 'Menu',
  'glider.end.key': '<kbd>{key:reset}</kbd> also takes you back to the launch point',
})

/** Cómo ha ido el vuelo que acaba. */
export interface FlightSummary {
  /** segundos en el aire */
  airS: number
  /** altura de la suelta sobre el campo (m), o null si se salió ya en vuelo */
  releaseM: number | null
  /** lo más alto que se ha estado sobre el punto de salida (m) y lo ganado después de la suelta (m) */
  maxM: number
  gainM: number
  /** kilómetros recorridos por el aire */
  trackKm: number
  /** metros desde la salida hasta donde ha parado (null si se salió ya en vuelo) */
  awayM: number | null
}

/** más lejos que esto de la salida ya no es el campo (m) */
const FIELD_RADIUS = 2000

export class FlightEnd {
  private readonly el: HTMLElement
  private readonly title: HTMLElement
  private readonly list: HTMLElement
  private readonly where: HTMLElement
  shown = false

  constructor(deps: { restart(): void; openMenu(): void }) {
    const el = document.createElement('div')
    el.id = 'glider-end'
    el.className = 'card hidden'
    el.setAttribute('role', 'dialog')
    el.innerHTML = `
      <div class="eyebrow"></div>
      <h2></h2>
      <ul></ul>
      <p class="ge-where"></p>
      <p class="ge-note"></p>
      <div class="row">
        <button class="primary" data-act="again"></button>
        <button data-act="menu"></button>
        <small class="ge-key"></small>
      </div>`
    document.body.appendChild(el)
    this.el = el
    this.title = el.querySelector('h2')!
    this.list = el.querySelector('ul')!
    this.where = el.querySelector('.ge-where')!
    el.querySelector('[data-act=again]')!.addEventListener('click', () => {
      this.hide()
      deps.restart()
    })
    el.querySelector('[data-act=menu]')!.addEventListener('click', () => {
      // (el menú enseña ya el velero en la cabecera, como tras un accidente)
      this.hide()
      deps.restart()
      deps.openMenu()
    })
  }

  show(s: FlightSummary): void {
    const el = this.el
    // (los textos, cada vez: el idioma puede haber cambiado)
    el.querySelector('.eyebrow')!.textContent = t('glider.end.eyebrow')
    el.querySelector('.ge-note')!.textContent = t('glider.end.note')
    el.querySelector('[data-act=again]')!.textContent = t('glider.end.again')
    el.querySelector('[data-act=menu]')!.textContent = t('glider.end.menu')
    el.querySelector('.ge-key')!.innerHTML = t('glider.end.key')
    const min = Math.floor(s.airS / 60)
    this.title.textContent = min >= 60 ? t('glider.end.hm', { h: Math.floor(min / 60), min: min % 60 }) : min >= 1 ? t('glider.end.min', { min }) : t('glider.end.sec', { s: Math.round(s.airS) })
    const lines = [s.releaseM === null ? t('glider.end.airStart') : t('glider.end.release', { m: Math.round(s.releaseM) })]
    lines.push(t('glider.end.max', { m: Math.round(s.maxM) }))
    if (s.gainM >= 20) lines.push(t('glider.end.gain', { m: Math.round(s.gainM) }))
    // (decimales con la coma o el punto del idioma)
    const km = (v: number) => (v < 10 ? v.toLocaleString(locale(), { minimumFractionDigits: 1, maximumFractionDigits: 1 }) : String(Math.round(v)))
    lines.push(t('glider.end.track', { km: km(s.trackKm) }))
    this.list.innerHTML = lines.map((l) => `<li>${l}</li>`).join('')
    this.where.textContent = s.awayM === null ? '' : s.awayM > FIELD_RADIUS ? t('glider.end.away', { km: km(s.awayM / 1000) }) : t('glider.end.home', { m: Math.round(s.awayM / 10) * 10 })
    this.where.classList.toggle('hidden', s.awayM === null)
    el.classList.remove('hidden')
    this.shown = true
    // (con el ratón haciendo de palanca el puntero está capturado: se suelta para poder pulsar)
    if (document.pointerLockElement) document.exitPointerLock()
  }

  hide(): void {
    if (!this.shown) return
    this.el.classList.add('hidden')
    this.shown = false
  }
}
