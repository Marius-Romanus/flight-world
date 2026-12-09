// Portada «elige tu juego» de una edición con varios juegos dentro (el Flight World de Steam).
//
// Cada familia de aparatos es dentro un juego con lo suyo: su cartel, su hangar, su escuela y su
// guía. En vez de mezclarlas en un mismo hangar, al arrancar se elige una aquí y el menú queda de ese
// juego; se vuelve con el rótulo de la cabecera («Cambiar de juego»). El multijugador es común: en
// las salas vuelan juntos todos.
//
// Aquí solo se pinta. Qué tiene el jugador, qué puede probar y qué hace cada botón lo dice
// src/core/menu/ownershipUi.ts, que es quien la monta.
//
// Los textos van aquí, en los seis idiomas, y no en i18n.ts ni en src/core/locales.

import './gamePicker.css'
import { familiesTagline, familyById, familyName, type FamilyId } from '../family.ts'
import { addStrings, getLang, t } from '../i18n.ts'

addStrings('es', {
  'picker.title': 'Elige tu juego',
  'picker.play': 'Jugar',
  'picker.try': 'Probar',
  'picker.look': 'Ver',
  'picker.soon': 'Próximamente',
  'picker.count': '{n} aparatos',
  'picker.count1': '1 aparato',
  'picker.school': 'Escuela de vuelo',
  'picker.gift': 'Trae un aparato para probarlo',
  'picker.mp': 'En multijugador vuelan juntos todos los juegos, tenga cada uno el que tenga.',
  'picker.change': 'Cambiar de juego',
  'picker.download': 'Descargar',
  'picker.notInstalled': 'Sin instalar',
  'picker.opening': 'Abriendo {game}…',
  'picker.openFail': 'No se ha podido abrir {game}.',
})
addStrings('en', {
  'picker.title': 'Choose your game',
  'picker.play': 'Play',
  'picker.try': 'Try it',
  'picker.look': 'Take a look',
  'picker.soon': 'Coming soon',
  'picker.count': '{n} aircraft',
  'picker.count1': '1 aircraft',
  'picker.school': 'Flight school',
  'picker.gift': 'Comes with one aircraft to try',
  'picker.mp': 'In multiplayer all the games fly together, whichever one each player owns.',
  'picker.change': 'Change game',
  'picker.download': 'Download',
  'picker.notInstalled': 'Not installed',
  'picker.opening': 'Opening {game}…',
  'picker.openFail': 'Could not open {game}.',
})
addStrings('pt', {
  'picker.title': 'Escolhe o teu jogo',
  'picker.play': 'Jogar',
  'picker.try': 'Experimentar',
  'picker.look': 'Ver',
  'picker.soon': 'Em breve',
  'picker.count': '{n} aeronaves',
  'picker.count1': '1 aeronave',
  'picker.school': 'Escola de voo',
  'picker.gift': 'Traz uma aeronave para experimentar',
  'picker.mp': 'No multijogador todos os jogos voam juntos, tenha cada um o que tiver.',
  'picker.change': 'Mudar de jogo',
  'picker.download': 'Descarregar',
  'picker.notInstalled': 'Não instalado',
  'picker.opening': 'A abrir {game}…',
  'picker.openFail': 'Não foi possível abrir {game}.',
})
addStrings('it', {
  'picker.title': 'Scegli il tuo gioco',
  'picker.play': 'Gioca',
  'picker.try': 'Prova',
  'picker.look': 'Guarda',
  'picker.soon': 'Prossimamente',
  'picker.count': '{n} velivoli',
  'picker.count1': '1 velivolo',
  'picker.school': 'Scuola di volo',
  'picker.gift': 'Include un velivolo da provare',
  'picker.mp': 'In multigiocatore tutti i giochi volano insieme, qualunque sia quello di ciascuno.',
  'picker.change': 'Cambia gioco',
  'picker.download': 'Scarica',
  'picker.notInstalled': 'Non installato',
  'picker.opening': 'Apertura di {game}…',
  'picker.openFail': 'Impossibile aprire {game}.',
})
addStrings('fr', {
  'picker.title': 'Choisissez votre jeu',
  'picker.play': 'Jouer',
  'picker.try': 'Essayer',
  'picker.look': 'Voir',
  'picker.soon': 'Prochainement',
  'picker.count': '{n} appareils',
  'picker.count1': '1 appareil',
  'picker.school': 'École de pilotage',
  'picker.gift': 'Avec un appareil à essayer',
  'picker.mp': 'En multijoueur, tous les jeux volent ensemble, quel que soit celui que chacun possède.',
  'picker.change': 'Changer de jeu',
  'picker.download': 'Télécharger',
  'picker.notInstalled': 'Non installé',
  'picker.opening': 'Ouverture de {game}…',
  'picker.openFail': 'Impossible d’ouvrir {game}.',
})
addStrings('de', {
  'picker.title': 'Wähle dein Spiel',
  'picker.play': 'Spielen',
  'picker.try': 'Ausprobieren',
  'picker.look': 'Ansehen',
  'picker.soon': 'Demnächst',
  'picker.count': '{n} Fluggeräte',
  'picker.count1': '1 Fluggerät',
  'picker.school': 'Flugschule',
  'picker.gift': 'Mit einem Fluggerät zum Ausprobieren',
  'picker.mp': 'Im Mehrspielermodus fliegen alle Spiele zusammen, egal, welches jemand besitzt.',
  'picker.change': 'Spiel wechseln',
  'picker.download': 'Herunterladen',
  'picker.notInstalled': 'Nicht installiert',
  'picker.opening': '{game} wird geöffnet …',
  'picker.openFail': '{game} konnte nicht geöffnet werden.',
})

/**
 * Cómo está un juego para el jugador: lo tiene (o no hay nada que comprar) · no lo tiene, pero trae un
 * aparato que se puede volar sin tenerlo · no lo tiene · la tienda no está abierta y no se sabe qué tiene.
 * En los juegos de GitHub (src/core/menu/gamesUi.ts), además: es otro juego instalado en el ordenador
 * (entrar es abrirlo) · es otro juego que no está instalado (entrar es ir a su página de descarga).
 */
export type GameState = 'owned' | 'try' | 'locked' | 'closed' | 'installed' | 'download'

export interface PickerHooks {
  /** nombre del juego entero (el de la edición) */
  title(): string
  /** los juegos que trae, en su orden */
  games(): FamilyId[]
  /** los anunciados, que aún no se pueden jugar */
  soon(): FamilyId[]
  /** el juego en el que está el menú */
  current(): FamilyId | null
  state(id: FamilyId): GameState
  /** aparatos de ese juego en el hangar */
  count(id: FamilyId): number
  /** entra en ese juego (sin tenerlo, a mirarlo o a probarlo) */
  enter(id: FamilyId): void
  /** abre la tienda en ese juego */
  buy(id: FamilyId): void
  /** nombre de ese juego en su tarjeta (si no, el de la familia: «Autogiros») */
  name?(id: FamilyId): string
  /** false: sin el icono del juego entero en la cabecera (los de GitHub no tienen uno común) */
  icon?: boolean
}

let hooks: PickerHooks | null = null
let root: HTMLElement | null = null
let cards: HTMLElement | null = null
let open = false

const el = <K extends keyof HTMLElementTagNameMap>(tag: K, cls: string, text?: string): HTMLElementTagNameMap[K] => {
  const e = document.createElement(tag)
  e.className = cls
  if (text !== undefined) e.textContent = text
  return e
}

/** El nombre de un juego en su tarjeta; uno largo se encoge para que quepa en ella. */
function nameOf(text: string): HTMLElement {
  const h = el('h3', 'gp-name', text)
  if (text.length > FIT) h.style.setProperty('--gp-fit', (FIT / text.length).toFixed(3))
  return h
}
/** letras que caben en el ancho de la tarjeta al tamaño normal */
const FIT = 13

/** La silueta del cartel de ese juego: copia de la que la compilación deja en la cabecera del menú. */
function logo(id: FamilyId): SVGElement | null {
  const src = document.querySelector<SVGElement>(`#menu .m-logo[data-family="${id}"]`)
  if (!src) return null
  const svg = src.cloneNode(true) as SVGElement
  svg.setAttribute('class', 'gp-logo')
  svg.removeAttribute('data-family')
  // (los id de la copia, con otro prefijo: va en la misma página que el original)
  svg.innerHTML = svg.innerHTML.replaceAll('m-logo-', 'gp-logo-')
  return svg
}

function button(cls: string, label: string, act: string, onClick: () => void): HTMLButtonElement {
  const b = el('button', cls, label)
  b.type = 'button'
  b.dataset.act = act
  b.addEventListener('click', (e) => {
    // (la tarjeta entera también entra en el juego: que no cuente dos veces)
    e.stopPropagation()
    onClick()
  })
  return b
}

function card(h: PickerHooks, id: FamilyId): HTMLElement | null {
  const fam = familyById(id)
  if (!fam) return null
  const state = h.state(id)
  const c = el('article', `gp-card ${state}`)
  c.dataset.family = id
  if (id === h.current()) c.classList.add('on')

  const sign = el('div', 'gp-sign')
  const svg = logo(id)
  if (svg) sign.appendChild(svg)
  c.appendChild(sign)

  c.appendChild(nameOf(h.name?.(id) ?? familyName(fam)))
  c.appendChild(el('p', 'gp-line', familiesTagline([id])[getLang()]))
  const n = h.count(id)
  const meta = [n === 1 ? t('picker.count1') : t('picker.count', { n })]
  if (fam.school) meta.push(t('picker.school'))
  c.appendChild(el('p', 'gp-meta', meta.join(' · ')))

  // (sin tienda abierta no se sabe qué tiene: lo dice el aviso de arriba, no un candado)
  if (state === 'try' || state === 'locked') {
    c.appendChild(el('p', 'gp-state', t('store.locked')))
    if (state === 'try') c.appendChild(el('p', 'gp-gift', t('picker.gift')))
  }
  if (state === 'download') c.appendChild(el('p', 'gp-state', t('picker.notInstalled')))

  const acts = el('div', 'gp-acts')
  const enter = () => h.enter(id)
  if (state === 'owned' || state === 'installed') acts.appendChild(button('gp-go', t('picker.play'), 'go', enter))
  else if (state === 'download') acts.appendChild(button('gp-go', t('picker.download'), 'go', enter))
  else if (state === 'try') acts.append(button('gp-go', t('picker.try'), 'go', enter), button('gp-alt', t('store.get'), 'buy', () => h.buy(id)))
  else if (state === 'locked') acts.append(button('gp-go', t('store.get'), 'buy', () => h.buy(id)), button('gp-alt', t('picker.look'), 'go', enter))
  else acts.appendChild(button('gp-go', t('picker.look'), 'go', enter))
  c.appendChild(acts)

  // con el ratón vale toda la tarjeta (los botones son para el teclado y para comprar)
  c.addEventListener('click', enter)
  return c
}

function soonCard(id: FamilyId): HTMLElement | null {
  const fam = familyById(id)
  if (!fam) return null
  const c = el('article', 'gp-card soon')
  const sign = el('div', 'gp-sign')
  sign.appendChild(el('span', 'gp-soon', t('picker.soon')))
  c.appendChild(sign)
  c.appendChild(nameOf(familyName(fam)))
  c.appendChild(el('p', 'gp-line', familiesTagline([id])[getLang()]))
  return c
}

/** El botón principal de la tarjeta de un juego. */
function mainButton(id: FamilyId | null): HTMLButtonElement | null {
  if (!id || !cards) return null
  return cards.querySelector<HTMLButtonElement>(`.gp-card[data-family="${id}"] .gp-acts button`)
}

/** Vuelve a pintarla si está abierta (ha cambiado lo que se tiene, o el idioma). */
export function drawGamePicker(): void {
  const h = hooks
  if (!h || !root || !cards || !open) return
  // (el foco, en el mismo botón de antes)
  const active = document.activeElement instanceof HTMLElement && cards.contains(document.activeElement) ? document.activeElement : null
  const focus = active ? { family: active.closest<HTMLElement>('.gp-card')?.dataset.family, act: active.dataset.act } : null

  root.querySelector('.gp-brand')!.textContent = h.title()
  root.querySelector('.gp-title')!.textContent = t('picker.title')
  root.querySelector('.gp-foot')!.textContent = t('picker.mp')
  const warn = root.querySelector<HTMLElement>('.gp-warn')!
  const closed = h.games().some((id) => h.state(id) === 'closed')
  warn.hidden = !closed
  warn.textContent = closed ? t('store.noSteam') : ''

  cards.textContent = ''
  for (const id of h.games()) {
    const c = card(h, id)
    if (c) cards.appendChild(c)
  }
  for (const id of h.soon()) {
    const c = soonCard(id)
    if (c) cards.appendChild(c)
  }
  if (focus?.family) {
    const again = cards.querySelector<HTMLElement>(`.gp-card[data-family="${focus.family}"] button[data-act="${focus.act}"]`)
    ;(again ?? mainButton(focus.family as FamilyId))?.focus()
  }
}

export function gamePickerOpen(): boolean {
  return open
}

export function openGamePicker(): void {
  const h = hooks
  if (!h || !root || open) return
  open = true
  const menu = root.parentElement!
  // lo de detrás no se toca ni con el ratón ni con el tabulador
  for (const sib of menu.children) if (sib !== root) (sib as HTMLElement).inert = true
  root.hidden = false
  drawGamePicker()
  ;(mainButton(h.current()) ?? cards?.querySelector<HTMLButtonElement>('.gp-acts button'))?.focus()
}

export function closeGamePicker(): void {
  if (!root || !open) return
  open = false
  root.hidden = true
  for (const sib of root.parentElement!.children) if (sib !== root) (sib as HTMLElement).inert = false
}

/** Con la portada abierta, el teclado es suyo: el menú de detrás (Intro = volar, Esc = cerrarlo) no se entera. */
function onKey(e: KeyboardEvent): void {
  if (!open || !cards) return
  e.stopPropagation()
  if (e.key === 'Escape') {
    // se queda en el juego en el que estaba
    e.preventDefault()
    closeGamePicker()
    return
  }
  const step = e.key === 'ArrowRight' || e.key === 'ArrowDown' ? 1 : e.key === 'ArrowLeft' || e.key === 'ArrowUp' ? -1 : 0
  if (!step) return
  e.preventDefault()
  const list = [...cards.querySelectorAll<HTMLElement>('.gp-card[data-family]')]
  if (!list.length) return
  const at = list.findIndex((c) => c.contains(document.activeElement))
  const next = list[(at < 0 ? (step > 0 ? 0 : list.length - 1) : at + step + list.length) % list.length]
  next.querySelector<HTMLButtonElement>('.gp-acts button')?.focus()
}

/**
 * El nombre de la cabecera del menú pasa a ser el botón que lleva a la portada (con su flechita). Una
 * vez, después de `setupGamePicker`.
 */
export function setupGameSwitch(): void {
  const brand = document.querySelector<HTMLElement>('#menu .m-brand')
  if (!brand || brand.classList.contains('gp-switch')) return
  brand.classList.add('gp-switch')
  brand.setAttribute('role', 'button')
  brand.tabIndex = 0
  brand.title = t('picker.change')
  brand.addEventListener('click', () => openGamePicker())
  brand.addEventListener('keydown', (e) => {
    if (e.key !== 'Enter' && e.key !== ' ') return
    // (que Intro no llegue al menú: ahí es «Volar»)
    e.preventDefault()
    e.stopPropagation()
    openGamePicker()
  })
}

/** Monta la portada dentro del menú (cerrada). Una vez, con el menú ya montado. */
export function setupGamePicker(h: PickerHooks): void {
  const menu = document.getElementById('menu')
  if (!menu || root) return
  hooks = h
  root = el('div', 'gp')
  root.id = 'gamePicker'
  root.hidden = true
  root.setAttribute('role', 'dialog')
  root.setAttribute('aria-modal', 'true')
  root.setAttribute('aria-labelledby', 'gpTitle')

  const inner = el('div', 'gp-in')
  const head = el('header', 'gp-head')
  // (el icono del juego entero: el de la pestaña, que pone la compilación)
  const icon = h.icon === false ? null : document.querySelector<HTMLLinkElement>('link[rel="icon"]')?.href
  if (icon) {
    const img = el('img', 'gp-icon')
    img.src = icon
    img.alt = ''
    head.appendChild(img)
  }
  head.appendChild(el('p', 'gp-brand'))
  const title = el('h2', 'gp-title')
  title.id = 'gpTitle'
  head.appendChild(title)
  cards = el('div', 'gp-cards')
  inner.append(head, el('p', 'gp-warn'), cards, el('p', 'gp-foot'))
  root.appendChild(inner)
  menu.appendChild(root)

  window.addEventListener('keydown', onKey, true)
  // el menú se ha cerrado por otro lado (un mando, la escuela): la portada no se queda para la próxima vez
  new MutationObserver(() => {
    if (open && menu.classList.contains('hidden')) closeGamePicker()
  }).observe(menu, { attributes: true, attributeFilter: ['class'] })
}
