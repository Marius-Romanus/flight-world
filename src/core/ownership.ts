// Familias de aparatos que tiene el jugador.
//
// En la versión libre (GitHub, navegador) cada juego trae su familia y no hay nada que comprar: se
// tiene todo lo que la edición deja volar. En la de una tienda (src/core/store.ts; hoy, Steam) hay un
// solo juego con todas las familias dentro y cada una se compra aparte: el hangar las enseña todas,
// pero solo se sale a volar con las compradas. En las salas multijugador se ve a todo el mundo, tenga
// cada uno la familia que tenga: por eso es un solo juego y no uno por familia.
//
// Quién lo sabe es la app (src-tauri/src/steam.rs): se lo dice a la página al arrancar
// (`window.__AUTOGIRO_APP__.steam.owned`) y cada vez que cambia (src/core/menu/ownershipUi.ts → setOwned).
//
// Solo datos: nada de esto toca la página (lo pueden importar los bancos de pruebas, que lo tienen todo).

import type { FamilyId } from './family.ts'
import { STORE_BUILD } from './store.ts'

/** null: todas (versión libre, bancos de pruebas); sin mirar todavía: undefined */
let owned: Set<string> | null | undefined
const listeners = new Set<() => void>()

interface AppInfo {
  steam?: { owned?: string[]; free?: string[] } | null
}

/** Aparatos que se vuelan sin tener su familia: los de la lista `free` de src-tauri/steam-ids.json. */
let free: Set<string> | undefined

function freeAircraft(): Set<string> {
  if (free) return free
  const app = typeof window === 'undefined' ? undefined : (window as { __AUTOGIRO_APP__?: AppInfo }).__AUTOGIRO_APP__
  let list = app?.steam?.free ?? []
  // (al desarrollar en el navegador: `?free=generic`)
  const dev = (import.meta as { env?: { DEV?: boolean } }).env?.DEV === true
  if (dev && !app && typeof location !== 'undefined') list = (new URLSearchParams(location.search).get('free') ?? '').split(',').filter(Boolean)
  return (free = new Set(list))
}

function initial(): Set<string> | null {
  if (!STORE_BUILD) return null
  const app = typeof window === 'undefined' ? undefined : (window as { __AUTOGIRO_APP__?: AppInfo }).__AUTOGIRO_APP__
  if (app?.steam?.owned) return new Set(app.steam.owned)
  // Al desarrollar en el navegador no hay app que lo diga: todas, o las de `?owned=gyro,glider`
  // (`?owned=` a secas: ninguna), para ver el hangar con familias sin comprar.
  const dev = (import.meta as { env?: { DEV?: boolean } }).env?.DEV === true
  if (dev && !app && typeof location !== 'undefined') {
    const q = new URLSearchParams(location.search).get('owned')
    return q === null ? null : new Set(q.split(',').filter(Boolean))
  }
  // la app sin Steam abierto, o la página fuera de la app: no se sabe qué tiene → nada
  return new Set()
}

function state(): Set<string> | null {
  if (owned === undefined) owned = initial()
  return owned
}

/** ¿Tiene el jugador esa familia de aparatos (puede salir a volar con ella)? */
export function owns(family: FamilyId): boolean {
  const s = state()
  return s === null || s.has(family)
}

/** ¿Puede salir a volar con ese aparato? Si tiene su familia o el aparato está en la lista `free`. */
export function canFly(aircraftId: string, family: FamilyId): boolean {
  return owns(family) || freeAircraft().has(aircraftId)
}

/** De esas familias, las que tiene. */
export function ownedOf(all: readonly FamilyId[]): FamilyId[] {
  return all.filter(owns)
}

/** Lo que dice la tienda que tiene (al comprar una familia con el juego abierto). */
export function setOwned(list: readonly string[]): void {
  const now = new Set(list)
  const was = state()
  if (was && was.size === now.size && [...now].every((f) => was.has(f))) return
  owned = now
  for (const cb of listeners) cb()
}

/** Avisa cuando cambia lo que tiene. Devuelve cómo dejar de escuchar. */
export function onOwnedChange(cb: () => void): () => void {
  listeners.add(cb)
  return () => listeners.delete(cb)
}
