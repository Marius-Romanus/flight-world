// Los juegos que se publican. Todos salen de este mismo código: cambia el nombre, el icono y las
// familias de aparatos que trae cada uno en el hangar (src/core/edition.ts).
//
// Se elige al compilar con la variable VITE_EDITION (por defecto, autogiro):
//   npm run edition -- planeador dev      servidor de desarrollo de esa edición
//   npm run edition -- planeador build    su versión web
// Una edición con `ready: false` aún no tiene aparatos que volar: se puede abrir en desarrollo, pero
// `vite build` se niega a compilarla.
//
// Solo datos: este archivo lo lee también vite.config.ts.

import type { Edition } from './core/edition.ts'

export const DEFAULT_EDITION = 'autogiro'

export const EDITIONS: Record<string, Edition> = {
  autogiro: {
    id: 'autogiro',
    name: 'Autogiro',
    icon: 'src-tauri/icons/app-icon.svg',
    families: ['gyro'],
    download: 'https://github.com/Marius-Romanus/autogiro#readme',
    ready: true,
  },
  // El juego de Steam: uno solo con todas las familias dentro, y cada familia se compra aparte
  // (src/core/ownership.ts). Así todos comparten salas, tenga cada uno la familia que tenga.
  // Cada familia es dentro un juego con lo suyo (cartel, hangar, escuela): se elige al arrancar en la
  // portada «elige tu juego» (src/core/menu/gamePicker.ts).
  // Se compila con VITE_EDITION=flightworld VITE_STORE=steam (tools/steam-build.mjs).
  flightworld: {
    id: 'flightworld',
    name: 'Flight World',
    title: {
      es: 'Flight World · Simulador de vuelo sobre el mundo real',
      en: 'Flight World · Flight simulator over the real world',
      pt: 'Flight World · Simulador de voo sobre o mundo real',
      it: 'Flight World · Simulatore di volo sul mondo reale',
      fr: 'Flight World · Simulateur de vol sur le monde réel',
      de: 'Flight World · Flugsimulator über der echten Welt',
    },
    // (los carteles de sus familias superpuestos: lo escribe tools/edition-icon.mjs)
    icon: 'src-tauri/icons/flightworld/app-icon.svg',
    // (la primera es la que queda delante en el icono; los ultraligeros, cuando tengan aparatos)
    families: ['gyro', 'glider'],
    // (en la portada, como «Próximamente»: al tener aparatos pasa a `families`)
    soon: ['ultralight'],
    ready: true,
  },
  // Los dos siguientes llevan nombre provisional hasta que se publiquen.
  planeador: {
    id: 'planeador',
    name: 'Planeador',
    title: { es: 'Planeador · Simulador sobre el mundo real', en: 'Planeador · Glider simulator over the real world' },
    icon: 'src-tauri/icons/planeador/app-icon.svg',
    families: ['glider'],
    // (ya tiene un planeador que volar: se puede compilar su versión web; su instalador aún no existe.
    // Cuando se publique, `download` con su página para que Autogiro lo anuncie en su portada)
    ready: true,
  },
  ultraligero: {
    id: 'ultraligero',
    name: 'Ultraligero',
    title: { es: 'Ultraligero · Simulador sobre el mundo real', en: 'Ultraligero · Ultralight simulator over the real world' },
    // (sin icono propio todavía: lleva el de Autogiro)
    icon: 'src-tauri/icons/app-icon.svg',
    families: ['ultralight'],
    ready: false,
  },
}
