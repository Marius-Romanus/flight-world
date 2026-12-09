// Portada «elige tu juego» de los juegos descargados de GitHub (Autogiro, Planeador…).
//
// Cada juego de GitHub es una app aparte (src-tauri/src/games.rs). Al abrir el menú se pregunta a la
// app qué otros juegos hay instalados en el ordenador, y la portada (gamePicker.ts, la misma del juego
// de Steam) los ofrece:
// - este juego: «Jugar» cierra la portada y se queda aquí;
// - otro instalado: «Jugar» lo abre y cierra este, llevándose el idioma, los mandos y los ajustes
//   generales (src/core/handoff.ts);
// - otro publicado (con `download` en src/editions.ts) que no está instalado: «Descargar» abre su página.
// Con otro juego instalado, la portada sale al arrancar, como en Steam (no si lo ha abierto otro juego
// desde la suya). Con alguno que ofrecer, el nombre de la cabecera del menú lleva a ella. Si no hay
// ninguno, nada de esto se ve.
//
// Solo en la app de escritorio libre: ni en el navegador ni en la versión de tienda.

import { AIRCRAFT } from '../aircraft/catalog.ts'
import { edition, editions, type Edition } from '../edition.ts'
import { familyById, type FamilyId } from '../family.ts'
import { t } from '../i18n.ts'
import { collectShared, openedFromGame } from '../handoff.ts'
import { STORE_BUILD } from '../store.ts'
import { closeGamePicker, openGamePicker, setupGamePicker, setupGameSwitch, type GameState } from './gamePicker.ts'

interface Found {
  id: string
  installed: boolean
}

interface Tauri {
  invoke(cmd: string, args: Record<string, unknown>): Promise<unknown>
}

const desktop = (): { version?: string } | undefined => (window as { __AUTOGIRO_APP__?: { version?: string } }).__AUTOGIRO_APP__
const tauri = (): Tauri | undefined => (window as { __TAURI_INTERNALS__?: Tauri }).__TAURI_INTERNALS__

/** Los juegos de GitHub que hay: los de una sola familia que ya tienen aparatos (el de Steam no). */
function games(): Edition[] {
  return editions().filter((e) => e.ready && e.families.length === 1 && familyById(e.families[0]))
}

/** Se llama una vez, con el menú ya montado. `toast`: el aviso del juego. */
export function setupInstalledGames(toast: (msg: string, secs?: number) => void): void {
  const me = edition()
  const app = desktop()
  const bridge = tauri()
  if (STORE_BUILD || !me || !app || !bridge || me.families.length !== 1) return
  const others = games().filter((e) => e.id !== me.id)
  if (!others.length) return
  void bridge
    .invoke('games_list', {
      me: { id: me.id, name: me.name, version: app.version ?? '' },
      known: others.map((e) => ({ id: e.id, name: e.name })),
    })
    .then((res) => {
      const found = new Map((res as Found[]).map((f) => [f.id, f.installed]))
      show(me, others, found, bridge, toast)
    })
    .catch((e: unknown) => console.warn('[juegos] no se sabe qué juegos hay instalados:', e))
}

function show(me: Edition, others: Edition[], found: Map<string, boolean>, bridge: Tauri, toast: (msg: string, secs?: number) => void): void {
  const byFamily = new Map<FamilyId, { ed: Edition; state: GameState }>()
  byFamily.set(me.families[0], { ed: me, state: 'owned' })
  for (const e of others) {
    const fam = e.families[0]
    if (byFamily.has(fam)) continue
    if (found.get(e.id)) byFamily.set(fam, { ed: e, state: 'installed' })
    else if (e.download) byFamily.set(fam, { ed: e, state: 'download' })
  }
  if (byFamily.size < 2) return
  // (en el orden de src/editions.ts)
  const order = games()
    .map((e) => e.families[0])
    .filter((f) => byFamily.has(f))
  let busy = false

  const enter = (id: FamilyId) => {
    const g = byFamily.get(id)
    if (!g) return
    if (g.state === 'owned') {
      closeGamePicker()
    } else if (g.state === 'download') {
      // (la app abre los enlaces de fuera en el navegador del sistema)
      window.open(g.ed.download, '_blank', 'noopener')
    } else if (!busy) {
      busy = true
      toast(t('picker.opening', { game: g.ed.name }), 6)
      bridge.invoke('games_launch', { game: { id: g.ed.id, name: g.ed.name }, shared: collectShared() }).catch((e: unknown) => {
        busy = false
        console.warn('[juegos] no se ha podido abrir', g.ed.id, e)
        toast(t('picker.openFail', { game: g.ed.name }), 6)
      })
    }
  }

  setupGamePicker({
    title: () => 'Flight World',
    games: () => order,
    soon: () => [],
    current: () => me.families[0],
    state: (id) => byFamily.get(id)?.state ?? 'download',
    count: (id) => AIRCRAFT.filter((a) => a.family === id).length,
    enter,
    buy: enter,
    name: (id) => byFamily.get(id)?.ed.name ?? '',
    icon: false,
  })
  setupGameSwitch()
  // con otro juego instalado, lo primero es elegir (salvo si se viene de la portada de otro)
  const menu = document.getElementById('menu')
  if (!openedFromGame && [...byFamily.values()].some((g) => g.state === 'installed') && menu && !menu.classList.contains('hidden')) openGamePicker()
}
