// Edición del juego que está en marcha: Autogiro, Planeador, Ultraligero…
//
// Cada edición es el mismo programa con otra portada: su nombre, su icono y las familias de aparatos
// que trae en el hangar. La lista está en src/editions.ts y la elige la compilación (VITE_EDITION);
// src/main.ts la fija al arrancar. Sin edición fijada (bancos de pruebas) se puede volar todo.

import type { FamilyId } from './family.ts'

export interface Edition {
  /** identificador: el de su instalador y su repositorio público */
  id: string
  /** nombre del juego, como sale en la barra de arriba y en la ventana */
  name: string
  /** título de la página en cada idioma (si falta, el de i18n.ts: el de Autogiro) */
  title?: { es: string; en: string; pt?: string; it?: string; fr?: string; de?: string }
  /**
   * Su icono (SVG, desde la raíz del proyecto): el del instalador, y de él salen el logo del menú y el
   * de la pestaña del navegador (vite.config.ts). Lleva en `data-logo` el recuadro de la silueta.
   */
  icon: string
  /** familias de aparatos que trae para volar; las demás se ven en el tráfico y en multijugador */
  families: FamilyId[]
  /**
   * Familias anunciadas que aún no tienen aparatos: salen como «Próximamente» en la portada de una
   * edición con varios juegos (src/core/menu/gamePicker.ts). Quitarla de aquí es dejar de anunciarla.
   */
  soon?: FamilyId[]
  /**
   * Página de descarga de su versión libre (la de GitHub). Con ella, los demás juegos de GitHub lo
   * anuncian en su portada «elige tu juego» con «Descargar» (src/core/menu/gamesUi.ts); sin ella solo
   * sale en la de quien ya lo tenga instalado.
   */
  download?: string
  /** false: todavía no tiene aparatos que volar; no se compila para publicar */
  ready: boolean
}

let current: Edition | null = null
let all: Edition[] = []

/** Todas las ediciones (src/editions.ts, que el núcleo no importa: las pasa src/main.ts). */
export function setEditions(list: Edition[]): void {
  all = list
}

export function editions(): Edition[] {
  return all
}

export function setEdition(e: Edition): void {
  current = e
}

/** La edición en marcha (null en los bancos de pruebas, que no fijan ninguna). */
export function edition(): Edition | null {
  return current
}

/** ¿Se pueden volar en esta edición los aparatos de esa familia? */
export function canFly(family: FamilyId): boolean {
  return current === null || current.families.includes(family)
}
