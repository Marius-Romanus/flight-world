// Lo que se ve en el menú de las familias de aparatos que tiene el jugador (src/core/ownership.ts) y
// lo propio de una versión de tienda (src/core/store.ts).
//
// - Edición con varias familias (el juego de Steam): cada familia es dentro un juego con lo suyo. Se
//   elige al arrancar en la portada (gamePicker.ts) y el menú queda de ese juego: su silueta y su
//   nombre en la cabecera, solo sus aparatos en el hangar, su escuela. Pulsando el nombre se vuelve
//   a la portada. El juego en el que se está es siempre el del aparato elegido.
// - Juego sin comprar: sus aparatos se ven (y se pueden mirar en la escena), con un candado; el
//   botón de volar pasa a «Conseguir» y abre la tienda en ese juego. No se sale a volar con ellos,
//   salvo con los de la lista `free` (src/core/ownership.ts).
// - Versión de tienda: el crédito del menú va sin su enlace a Ko-fi (lo quita vite.config.ts al compilar).
//
// Los textos van aquí, en los seis idiomas, y no en i18n.ts ni en src/core/locales.

import './ownership.css'
import { aircraftById, hangar } from '../aircraft/catalog.ts'
import { edition } from '../edition.ts'
import { familiesTagline, familyById, familyName, type Family, type FamilyId } from '../family.ts'
import { addStrings, applyI18n, getLang, LANGS, onLangChange, setLang, t, type Lang } from '../i18n.ts'
import { onSteamEvent, steam, steamStore } from '../net/steamRooms.ts'
import { canFly, onOwnedChange, ownedOf, owns, setOwned } from '../ownership.ts'
import { STORE_BUILD } from '../store.ts'
import { closeGamePicker, drawGamePicker, openGamePicker, setupGamePicker, type GameState } from './gamePicker.ts'

// (`{family}` es el nombre del juego dentro de Flight World: «Autogiros», «Planeadores»)
addStrings('es', {
  'store.get': 'Conseguir',
  'store.note': '«{family}» se compra aparte en Steam. Puedes verlo aquí y volar junto a quien lo tenga.',
  'store.noSteam': 'Steam no está abierto: ábrelo y vuelve a entrar en el juego.',
  'store.openSteam': 'Abre Steam',
  'store.pick': 'Para volar, elige un aparato que tengas o cambia de juego.',
  'store.bought': '¡Ya tienes «{family}»!',
  'store.locked': 'Se compra aparte',
})
addStrings('en', {
  'store.get': 'Get it',
  'store.note': '“{family}” is sold separately on Steam. You can look at it here and fly alongside those who own it.',
  'store.noSteam': 'Steam is not running: open it and start the game again.',
  'store.openSteam': 'Open Steam',
  'store.pick': 'To fly, pick an aircraft you own or change game.',
  'store.bought': 'You now own “{family}”!',
  'store.locked': 'Sold separately',
})
addStrings('pt', {
  'store.get': 'Obter',
  'store.note': '«{family}» compra-se à parte no Steam. Podes vê-lo aqui e voar ao lado de quem o tem.',
  'store.noSteam': 'O Steam não está aberto: abre-o e volta a entrar no jogo.',
  'store.openSteam': 'Abre o Steam',
  'store.pick': 'Para voar, escolhe uma aeronave que tenhas ou muda de jogo.',
  'store.bought': 'Já tens «{family}»!',
  'store.locked': 'Compra-se à parte',
})
addStrings('it', {
  'store.get': 'Ottieni',
  'store.note': '«{family}» si acquista a parte su Steam. Puoi guardarlo qui e volare accanto a chi ce l’ha.',
  'store.noSteam': 'Steam non è aperto: aprilo e riavvia il gioco.',
  'store.openSteam': 'Apri Steam',
  'store.pick': 'Per volare, scegli un velivolo che possiedi o cambia gioco.',
  'store.bought': 'Ora hai «{family}»!',
  'store.locked': 'Si acquista a parte',
})
addStrings('fr', {
  'store.get': 'Obtenir',
  'store.note': '« {family} » s’achète séparément sur Steam. Vous pouvez le regarder ici et voler aux côtés de ceux qui l’ont.',
  'store.noSteam': 'Steam n’est pas ouvert : ouvrez-le et relancez le jeu.',
  'store.openSteam': 'Ouvrez Steam',
  'store.pick': 'Pour voler, choisissez un appareil que vous possédez ou changez de jeu.',
  'store.bought': 'Vous avez maintenant « {family} » !',
  'store.locked': 'Vendu séparément',
})
addStrings('de', {
  'store.get': 'Holen',
  'store.note': '„{family}“ wird auf Steam separat verkauft. Du kannst es hier ansehen und mit allen fliegen, die es haben.',
  'store.noSteam': 'Steam läuft nicht: Starte Steam und dann das Spiel neu.',
  'store.openSteam': 'Steam öffnen',
  'store.pick': 'Wähle zum Fliegen ein Fluggerät, das du besitzt, oder wechsle das Spiel.',
  'store.bought': 'Du hast jetzt „{family}“!',
  'store.locked': 'Separat erhältlich',
})

// (el crédito del menú va sin su enlace a Ko-fi en la versión de tienda: lo quita vite.config.ts
// al compilar, de la página y de los textos de los seis idiomas)

// Steam: el juego sale en el idioma que el jugador le ha puesto en Steam (Propiedades › Idioma; por
// defecto, el de su Steam). Se aplica una vez por cada cambio hecho allí: si después elige otro en el
// menú del juego, ese se respeta hasta que vuelva a cambiarlo en Steam.
const STEAM_LANGS: Record<string, Lang> = {
  spanish: 'es',
  latam: 'es',
  english: 'en',
  portuguese: 'pt',
  brazilian: 'pt',
  italian: 'it',
  french: 'fr',
  german: 'de',
}
const STEAM_LANG_KEY = 'autogiro.lang.steam'
{
  const raw = steam()?.lang
  const lang = raw ? STEAM_LANGS[raw] : undefined
  try {
    if (raw && lang && localStorage.getItem(STEAM_LANG_KEY) !== raw) {
      localStorage.setItem(STEAM_LANG_KEY, raw)
      setLang(lang)
    }
  } catch {
    /* sin almacenamiento: se queda con el idioma del ordenador */
  }
}

export interface OwnershipHooks {
  /** aparato elegido ahora mismo en el menú */
  aircraft(): string
  /** ha cambiado lo que se tiene: hay que volver a pintar el menú (el botón de volar incluido) */
  refresh(): void
  toast(msg: string, secs?: number): void
}

let hooks: OwnershipHooks | null = null
/** el juego en el que está el menú (edición con varios): la familia del aparato elegido */
let shown: FamilyId | null = null
let note: HTMLElement | null = null

/** el último aparato elegido en cada juego, para volver a él al cambiar de juego (más la familia) */
const AIRCRAFT_KEY = 'autogiro.hangar.'

const $ = <T extends HTMLElement = HTMLElement>(id: string) => document.getElementById(id) as T | null

/** La familia del aparato, si el jugador no puede salir a volar con él (no la tiene y el aparato no está en la lista `free`). */
export function lockedFamily(aircraftId: string): Family | null {
  const id = aircraftById(aircraftId).family
  return canFly(aircraftId, id) ? null : (familyById(id) ?? null)
}

/**
 * Pinta lo de la tienda para el aparato elegido en el menú y devuelve el texto del botón de volar si
 * no se puede salir con él («Conseguir»); si se puede, null y el botón dice lo de siempre.
 */
export function storeFlyLabel(aircraftId: string): string | null {
  syncGame()
  const fam = lockedFamily(aircraftId)
  // (sin Steam abierto no se sabe qué tiene: no es que le falte esa familia)
  const closed = noStore()
  if (note) {
    note.hidden = !fam
    note.textContent = !fam ? '' : closed ? t('store.noSteam') : t('store.note', { family: familyName(fam) })
  }
  $('btn-fly')?.classList.toggle('locked', !!fam)
  return !fam ? null : closed ? t('store.openSteam') : t('store.get')
}

/** Versión de tienda con la tienda cerrada (Steam sin abrir): no se puede saber qué tiene el jugador. */
function noStore(): boolean {
  return STORE_BUILD && !steam()
}

/**
 * ¿Se queda en el menú porque el aparato elegido es de una familia sin comprar? `buy`: lo ha pedido
 * con el botón (se abre la tienda); si no, solo se avisa.
 */
export function storeBlocks(aircraftId: string, buy: boolean): boolean {
  const fam = lockedFamily(aircraftId)
  if (!fam) return false
  if (noStore()) hooks?.toast(t('store.noSteam'), 5)
  else if (!buy) hooks?.toast(t('store.pick'), 3)
  else void steamStore(fam.id)
  return true
}

/** Familias de la edición en marcha (todas las registradas no: las que trae su hangar). */
function editionFamilies(): FamilyId[] {
  return (edition()?.families ?? []).filter((id) => familyById(id))
}

/** ¿Trae la edición varios juegos? (el Flight World de Steam; Autogiro o Planeador sueltos, no) */
function many(): boolean {
  return editionFamilies().length > 1
}

/** Aparatos de ese juego en el hangar. */
function aircraftOf(id: FamilyId) {
  return hangar().filter((a) => a.family === id)
}

/** Cómo está ese juego para el jugador (lo pinta la portada). */
function gameState(id: FamilyId): GameState {
  if (owns(id)) return 'owned'
  if (noStore()) return 'closed'
  return aircraftOf(id).some((a) => canFly(a.id, id)) ? 'try' : 'locked'
}

/** El aparato con el que se entra en ese juego: el último que se eligió en él, si se puede volar; si no, el primero que se pueda. */
function gameAircraft(id: FamilyId): string | null {
  const list = aircraftOf(id)
  const mine = list.filter((a) => canFly(a.id, id))
  const ok = mine.length ? mine : list
  let last: string | null = null
  try {
    last = localStorage.getItem(AIRCRAFT_KEY + id)
  } catch {
    /* sin almacenamiento: el de empezar */
  }
  return (ok.find((a) => a.id === last) ?? ok.find((a) => a.starter) ?? ok[0])?.id ?? null
}

/**
 * El juego en el que está el menú es el del aparato elegido, lo cambie quien lo cambie (la portada, una
 * tarjeta, la escuela): se apunta aquí y se repinta lo que depende de él.
 */
function syncGame(): void {
  const id = hooks?.aircraft()
  if (!id) return
  const fam = aircraftById(id).family
  try {
    if (localStorage.getItem(AIRCRAFT_KEY + fam) !== id) localStorage.setItem(AIRCRAFT_KEY + fam, id)
  } catch {
    /* sin almacenamiento: no se recuerda */
  }
  if (fam === shown) return
  shown = fam
  draw()
  const box = $('acCards')
  if (box) box.scrollTop = 0
}

/** Entra en ese juego desde la portada: pone en el menú un aparato suyo, y lo demás va detrás. */
function enterGame(id: FamilyId): void {
  closeGamePicker()
  const h = hooks
  if (!h || aircraftById(h.aircraft()).family === id) return
  const target = gameAircraft(id)
  const sel = $<HTMLSelectElement>('aircraft')
  // (lo mismo que elegir su tarjeta: el selector oculto es la fuente de verdad del menú)
  if (!target || !sel || sel.disabled) return
  sel.value = target
  sel.dispatchEvent(new Event('change', { bubbles: true }))
  syncGame()
}

function drawTagline(): void {
  if (!STORE_BUILD || many()) return
  const all = editionFamilies()
  const mine = ownedOf(all)
  const lines = familiesTagline(mine.length ? mine : all)
  for (const l of LANGS) addStrings(l, { 'menu.tagline': lines[l as Lang] })
  const brand = document.querySelector<HTMLElement>('#menu .m-brand')
  if (brand) applyI18n(brand)
}

/** Cabecera del menú dentro de un juego: su silueta, su nombre y, debajo, cómo cambiar de juego. */
function drawHead(): void {
  if (!many()) return
  const fam = shown ? familyById(shown) : undefined
  const brand = document.querySelector<HTMLElement>('#menu .m-brand')
  if (!fam || !brand) return
  for (const l of brand.querySelectorAll<SVGElement>('.m-logos .m-logo[data-family]')) l.classList.toggle('off', l.dataset.family !== fam.id)
  const word = brand.querySelector<HTMLElement>('.m-word')
  // (el rótulo va en mayúsculas, como el nombre de la edición que pone main.ts)
  if (word) word.textContent = familyName(fam).toLocaleUpperCase(getLang())
  const line = brand.querySelector<HTMLElement>('.m-tagline')
  if (line) {
    // (ya no es el lema de la edición: que no lo vuelva a poner el cambio de idioma)
    line.removeAttribute('data-i18n')
    line.textContent = `${edition()?.name ?? ''} · ${t('picker.change')}`
  }
  brand.title = t('picker.change')
  brand.setAttribute('aria-label', `${familyName(fam)}. ${t('picker.change')}`)
}

function drawCards(): void {
  const box = $('acCards')
  if (!box) return
  const several = many()
  for (const card of box.querySelectorAll<HTMLElement>('.ac-card')) {
    const fam = aircraftById(card.dataset.value!).family
    const locked = !canFly(card.dataset.value!, fam)
    card.classList.toggle('locked', locked)
    if (locked) card.title = t(noStore() ? 'store.noSteam' : 'store.locked')
    else card.removeAttribute('title')
    // (en el hangar, solo los aparatos del juego en el que se está)
    card.hidden = several && shown !== null && fam !== shown
  }
}

function draw(): void {
  drawTagline()
  drawHead()
  drawCards()
  drawGamePicker()
}

/** Edición con varios juegos: la portada, y el rótulo de la cabecera como botón para volver a ella. */
function buildGames(h: OwnershipHooks): void {
  if (!many()) return
  setupGamePicker({
    title: () => edition()?.name ?? '',
    games: editionFamilies,
    soon: () => edition()?.soon ?? [],
    current: () => shown,
    state: gameState,
    count: (id) => aircraftOf(id).length,
    enter: enterGame,
    buy: (id) => {
      if (noStore()) h.toast(t('store.noSteam'), 5)
      else void steamStore(id)
    },
  })
  const brand = document.querySelector<HTMLElement>('#menu .m-brand')
  if (brand) {
    brand.classList.add('gp-switch')
    brand.setAttribute('role', 'button')
    brand.tabIndex = 0
    brand.addEventListener('click', () => openGamePicker())
    brand.addEventListener('keydown', (e) => {
      if (e.key !== 'Enter' && e.key !== ' ') return
      // (que Intro no llegue al menú: ahí es «Volar»)
      e.preventDefault()
      e.stopPropagation()
      openGamePicker()
    })
  }
  // el aparato lo cambia el menú por su cuenta (una tarjeta, la escuela): el juego va detrás
  $('aircraft')?.addEventListener('change', () => queueMicrotask(syncGame))
}

/** Se llama una vez, con el menú ya montado (después de `setupMenuUi`). */
export function setupOwnershipUi(h: OwnershipHooks): void {
  hooks = h
  // aviso sobre el botón de volar: por qué dice «Conseguir»
  const fly = $('btn-fly')
  if (fly) {
    note = document.createElement('p')
    note.id = 'storeNote'
    note.className = 'store-note'
    note.hidden = true
    fly.before(note)
  }
  shown = aircraftById(h.aircraft()).family
  buildGames(h)
  draw()
  // al arrancar, lo primero es elegir juego
  if (many()) openGamePicker()
  onLangChange(() => draw())
  onOwnedChange(() => {
    draw()
    h.refresh()
  })
  // una familia comprada (o devuelta) con el juego abierto: lo dice la app
  onSteamEvent('owned', (ev) => {
    if (!ev.families) return
    const before = new Set(ownedOf(editionFamilies()))
    setOwned(ev.families)
    for (const id of ownedOf(editionFamilies())) {
      const fam = familyById(id)
      if (!before.has(id) && fam) h.toast(t('store.bought', { family: familyName(fam) }), 5)
    }
  })
}
