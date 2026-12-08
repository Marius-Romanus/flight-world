// Tienda para la que se ha compilado el juego.
//
// La versión libre es la de GitHub y la del navegador. La de una tienda (hoy, Steam) lleva sus
// propias fuentes de datos (tiempo real, buscador, imagen del terreno, voces, tipos de letra) y lo
// propio de esa tienda (salas e invitaciones de Steam, familias de aparatos…).
//
// Se elige al compilar con la variable VITE_STORE (vacía = versión libre):
//   VITE_STORE=steam npm run dev        para probarla en el navegador
//   VITE_STORE=steam npm run build      la que va dentro de la app de Steam (cargo build --features steam)
//
// Solo datos: lo pueden importar también los bancos de pruebas de tools/ (allí no hay tienda).

/** 'steam' o '' (versión libre). */
export const STORE: string = (import.meta as { env?: Record<string, string | undefined> }).env?.VITE_STORE ?? ''

/** Compilación para una tienda. */
export const STORE_BUILD = STORE !== ''
