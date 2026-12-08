// Familias de aparatos: autogiros, planeadores, ultraligeros…
//
// El juego se reparte en tres partes:
//
//  · src/core      lo común a todos los juegos: el mundo, los gráficos, el tiempo y el viento, la red,
//                  el tráfico, los menús, la realidad virtual, la repetición…
//  · src/families  una carpeta por familia de aparatos, con lo que solo es suyo: el modelo de vuelo,
//                  las fichas y los colores de sus aparatos, su piloto simulado (tráfico aéreo), su
//                  escuela y sus efectos propios.
//  · src/editions.ts  cada juego que se publica (Autogiro, Planeador…): su nombre y qué familias trae.
//
// Todas las ediciones llevan el código de todas las familias: así un aparato de otra familia se puede
// ver en el tráfico o en una sala multijugador aunque no esté en el hangar de esta edición.
//
// REGLA: src/core no importa nada de src/families. Lo que el núcleo necesita de una familia lo recibe
// por este registro; lo comprueba `npm run check-core` (tools/check-core.mjs), que lleva la lista de las
// excepciones que quedan por quitar.

import type { Camera, Matrix4, Scene, Texture } from 'three'
import { aircraftById, registerAircraft, type AircraftSpec } from './aircraft/catalog.ts'
import type { Settings } from './config.ts'
import type { HudData } from './hud/Hud.ts'
import type { SysButton } from './hud/SystemButtons.ts'
import { registerLiveries, type Livery } from './aircraft/liveries.ts'
import { keyed, LANGS, type Lang } from './i18n.ts'
import type { AirframeBase } from './sim/airframe.ts'
import type { FlightModel, PilotAid } from './sim/flight.ts'
import type { SchoolSpec } from './school/exercise.ts'

/** Identificador de cada familia: es también el nombre de su carpeta en src/families y en public/models. */
export type FamilyId = 'gyro' | 'glider' | 'ultralight'

/** Lo que el juego le da a una familia para montar lo suyo en la partida. */
export interface GameDeps {
  scene: Scene
  /** raíz de los archivos públicos (modelos…), con la barra final */
  base: string
  /** salida nueva con lo elegido en el menú (lo que hace la tecla de reinicio) */
  restart(): void
  /** abre el menú */
  openMenu(): void
}

/** Lo que una familia ve del fotograma. */
export interface GameFrame {
  camera: Camera
  /** exposición del render y altura del sol (para sus luces) */
  exposure: number
  sunY: number
  /** se está volando (ni menú, ni repetición, ni accidente) */
  flying: boolean
  /** en la cabina */
  cockpit: boolean
  /** hay un ejercicio de la escuela en marcha (sus indicaciones y su nota van por delante) */
  school: boolean
  /** salida de sonido del entorno (null hasta que el jugador pulsa «Volar») */
  audio: { ctx: AudioContext; node: AudioNode } | null
}

/**
 * Lo propio de una familia durante la partida: sus efectos, su manera de despegar, lo que añade al
 * panel… El juego (main.ts) llama a cada cosa en su momento sin saber qué hay detrás. La de los
 * planeadores (families/glider/game.ts) pone el torno, la remolcadora, el cable y el variómetro.
 */
export interface FamilyGame {
  /** salida nueva: el aparato está a punto de colocarse; ajustes del menú */
  spawn?(ac: FlightModel, s: Settings): void
  /** cada fotograma, tras la física y antes de dibujar */
  frame?(dt: number, ac: FlightModel, f: GameFrame): void
  /** lo que añade a los datos del panel de instrumentos */
  hud?(ac: FlightModel, hd: HudData): void
  /**
   * Un mando propio de la familia (`PressId` de input/bindings.ts: flaps, lastre…) pulsado en vuelo.
   * Devuelve el aviso que enseñar, si hay alguno.
   */
  press?(id: string, ac: FlightModel): string | undefined
  /**
   * Los sistemas propios del aparato que salen en la barra superior junto a «Luces» (flaps, lastre…),
   * cada fotograma (src/core/hud/SystemButtons.ts).
   */
  buttons?(ac: FlightModel): SysButton[]
  /**
   * Con qué pasos sale la guía de pilotaje (src/core/hud/Guide.ts): los textos `guide.<esto>.<clave>`
   * sustituyen a los generales. Si falta, los del aparato del catálogo.
   */
  guideId?(ac: FlightModel, s: Settings): string
  /**
   * Cifras del aparato para los pasos de la guía (velocidades que cambian de uno a otro): cada `{nombre}`
   * de sus textos se sustituye por el valor que venga aquí.
   */
  guideVars?(ac: FlightModel, s: Settings): Record<string, string | number> | undefined
  /** el origen del mundo se ha movido */
  rebase?(m: Matrix4): void
  setEnvMap?(tex: Texture | null): void
  /** el jugador ya no vuela un aparato de esta familia: fuera sus cosas de la escena */
  hide?(): void
}

/** Lo que una familia aporta al juego. Crece a medida que el núcleo deja de depender del autogiro. */
export interface Family {
  id: FamilyId
  /** nombre de la familia en el hangar */
  name: { es: string; en: string }
  /**
   * Cómo se nombran sus aparatos en una frase, en cada idioma: uno solo, con su artículo («un
   * autogiro»), y varios («autogiros»). Con ello se escribe el lema del menú (`familiesTagline`).
   */
  noun: { es: { one: string; many: string }; en: { one: string; many: string } }
  /** sus aparatos (fichas del menú); cada `id` es único entre todas las familias */
  aircraft: AircraftSpec[]
  /** colores de catálogo por aparato (los que no tienen lista no llevan selector) */
  liveries?: Record<string, Livery[]>
  /** ficha de uno de sus aparatos (pesos, motor, tren…), con su juego de flotadores si se pide */
  airframe(aircraftId: string, floats: boolean): AirframeBase
  /** un modelo de vuelo nuevo de esta familia (el que lleva el jugador) */
  createFlight(): FlightModel
  /** su ayuda al pilotaje con teclado, si la tiene */
  createAssist?(): PilotAid
  /** su escuela: ejercicios, campo y nota de la toma (school/exercise.ts) */
  school?: SchoolSpec
  /** lo propio de la familia en la partida (efectos, lanzamiento, panel…) */
  createGame?(deps: GameDeps): FamilyGame
  /**
   * Sus opciones del menú para el aparato elegido (pestaña «Aparato»): las pinta en `slot` y llama a
   * `changed` cuando el jugador toca algo.
   */
  menu?(slot: HTMLElement, s: Settings, changed: () => void): void
  /** juego de flotadores que se le puede montar a uno de sus aparatos: lo que pesa y si es anfibio */
  floatKit?(aircraftId: string): { mass: number; amphib?: object | boolean } | undefined
}

const FAMILIES = new Map<FamilyId, Family>()

/** Apunta una familia: sus aparatos pasan al catálogo común y sus colores al selector. */
export function registerFamily(f: Family): void {
  if (FAMILIES.has(f.id)) throw new Error(`Familia repetida: ${f.id}`)
  FAMILIES.set(f.id, f)
  // (sus nombres, en la lista de textos que traducir: ver `keyed` en i18n.ts)
  familyName(f)
  noun(f, 'es', 'one')
  noun(f, 'es', 'many')
  registerAircraft(f.id, f.aircraft)
  if (f.liveries) registerLiveries(f.liveries)
}

/** Las familias registradas, en el orden en que se apuntaron. */
export function families(): Family[] {
  return [...FAMILIES.values()]
}

export function familyById(id: FamilyId): Family | undefined {
  return FAMILIES.get(id)
}

/** Familia de un aparato del catálogo (la del genérico si el `id` no existe). */
export function familyOf(aircraftId: string): Family {
  return FAMILIES.get(aircraftById(aircraftId).family)!
}

/** Ficha de un aparato del catálogo (la del genérico si el `id` no existe), de la familia que sea. */
export function airframeOf(aircraftId: string, floats = false): AirframeBase {
  const a = aircraftById(aircraftId)
  return FAMILIES.get(a.family)!.airframe(a.id, floats)
}

/**
 * Lema del menú para una edición que vuela estas familias: «Vuela un autogiro sobre el mundo real» si es
 * una sola, «Vuela autogiros y planeadores sobre el mundo real» si son varias. Sale de las familias
 * (su `noun`), no de un texto por juego: añadir una familia a una edición cambia el lema solo.
 */
export function familiesTagline(ids: FamilyId[]): Record<Lang, string> {
  const list = ids.map((id) => FAMILIES.get(id)).filter((f): f is Family => f !== undefined)
  const out = {} as Record<Lang, string>
  for (const lang of LANGS) {
    const what =
      list.length === 1
        ? noun(list[0], lang, 'one')
        : new Intl.ListFormat(lang, { type: 'conjunction' }).format(list.map((f) => noun(f, lang, 'many')))
    out[lang] = keyed('menu.taglineFmt', { es: 'Vuela {what} sobre el mundo real', en: 'Fly {what} over the real world' }, lang).replace('{what}', what)
  }
  return out
}

/** «un autogiro» / «autogiros» en un idioma (los de fuera de es/en, de src/core/locales). */
function noun(f: Family, lang: Lang, n: 'one' | 'many'): string {
  return keyed(`family.${f.id}.${n}`, { es: f.noun.es[n], en: f.noun.en[n] }, lang)
}

export function familyName(f: Family): string {
  return keyed(`family.${f.id}.name`, f.name)
}
