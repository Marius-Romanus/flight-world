import { defineConfig, type Plugin } from 'vite'
import { readFileSync } from 'node:fs'
import type { Server } from 'node:http'
import { attachMultiplayer } from './server/rooms.ts'
import { catastroProxy } from './server/catastro.ts'
import { tejadosProxy } from './server/tejados.ts'
import { meteoProxy } from './server/meteo.ts'
import { DEFAULT_EDITION, EDITIONS } from './src/editions.ts'

// Edición del juego que se compila (src/editions.ts): VITE_EDITION, o Autogiro si no se dice nada.
const editionId = process.env.VITE_EDITION || DEFAULT_EDITION
const ed = EDITIONS[editionId]
if (!ed) throw new Error(`Edición desconocida: «${editionId}». Las que hay: ${Object.keys(EDITIONS).join(', ')} (src/editions.ts)`)

/** Un icono de edición (SVG, desde la raíz del proyecto) sin comentarios ni espacios de más. */
function iconSvg(path: string): string {
  const svg = readFileSync(new URL(path, import.meta.url), 'utf8')
  return svg.replace(/<!--[\s\S]*?-->/g, '').replace(/\s+/g, ' ').replace(/> </g, '><').trim()
}

/**
 * La silueta del icono de una edición de una sola familia, para el logo del menú: el <g> que sigue al
 * marco del cartel, con el color del dibujo cambiado por el del texto (`currentColor`) y recortada al
 * recuadro que dice `data-logo`. `prefix` separa sus `id` de los de las demás siluetas de la página.
 */
function silhouette(path: string, prefix: string, attrs = ''): string {
  const clean = iconSvg(path)
  const box = /data-logo="([^"]+)"/.exec(clean)?.[1]
  const body = /<g [\s\S]*<\/g>/.exec(clean)?.[0]
  if (!box || !body) throw new Error(`El icono ${path} no tiene la silueta en un <g> con su recuadro en data-logo (src/core/edition.ts)`)
  const defs = /<defs>[\s\S]*?<\/defs>/.exec(clean)?.[0] ?? ''
  const logo = (defs + body.replace(/ transform="[^"]*"/, ''))
    .replace(/#f6c400/gi, 'currentColor')
    // (los id del icono, con prefijo: van dentro de la página)
    .replace(/id="([^"]+)"/g, `id="${prefix}$1"`)
    .replace(/url\(#([^)]+)\)/g, `url(#${prefix}$1)`)
  return `<svg class="m-logo"${attrs} viewBox="${box}" aria-hidden="true">${logo}</svg>`
}

/**
 * El icono de la edición (src/editions.ts, `icon`): entero, para la pestaña del navegador, y su silueta
 * sola, para el logo del menú. Una edición con varias familias (el juego de Steam) lleva una silueta por
 * familia, la del icono de la edición que trae solo esa: el menú enseña las de las familias que tiene
 * el jugador (src/core/menu/ownershipUi.ts).
 */
function editionIcon(): { favicon: string; logo: string } {
  const favicon = `data:image/svg+xml,${encodeURIComponent(iconSvg(ed.icon).replace(/ data-logo="[^"]*"/, ''))}`
  if (ed.families.length === 1) {
    // (y, ocultas, las de los demás juegos de una sola familia: las enseña la portada «elige tu juego»
    // de los juegos de GitHub, src/core/menu/gamesUi.ts)
    const f = ed.families[0]
    const others = Object.values(EDITIONS)
      .filter((e) => e.ready && e.families.length === 1 && e.families[0] !== f)
      .map((e) => silhouette(e.icon, `m-logo-${e.families[0]}-`, ` data-family="${e.families[0]}"`))
    const spare = others.length ? `<span class="m-logos-spare" hidden>${others.join('')}</span>` : ''
    return { favicon, logo: silhouette(ed.icon, 'm-logo-', ` data-family="${f}"`) + spare }
  }
  const logos = ed.families.map((f) => {
    const own = Object.values(EDITIONS).find((e) => e.families.length === 1 && e.families[0] === f)
    if (!own) throw new Error(`No hay ninguna edición que traiga solo la familia «${f}»: falta su icono (src/editions.ts)`)
    return silhouette(own.icon, `m-logo-${f}-`, ` data-family="${f}"`)
  })
  return { favicon, logo: `<span class="m-logos">${logos.join('')}</span>` }
}

/** Nombre, título e icono de la edición en la página, y freno a compilar una que aún no tiene aparatos. */
function edition(): Plugin {
  return {
    name: 'autogiro-edition',
    config(_config, env) {
      if (env.command === 'build' && !ed.ready) throw new Error(`La edición «${ed.id}» todavía no tiene aparatos que volar: no se compila para publicar (src/editions.ts)`)
    },
    transformIndexHtml(html) {
      const icon = editionIcon()
      // (`<meta name="edition">`: la lee src/core/handoff.ts antes de que arranque nada)
      html = html.replace('<!-- edition:favicon -->', `<meta name="edition" content="${ed.id}" />
    <link rel="icon" href="${icon.favicon}" />`).replace('<!-- edition:logo -->', icon.logo)
      if (!ed.title) return html
      return html.replace(/<title>[^<]*<\/title>/, `<title>${ed.title.es}</title>`).replace('<div id="brand">AUTOGIRO</div>', `<div id="brand">${ed.name.toUpperCase()}</div>`)
    },
  }
}

/**
 * Versión de tienda (VITE_STORE, ver src/core/store.ts). Al compilar:
 * - el crédito del menú va sin su enlace a Ko-fi, en la página y en los textos de los seis idiomas;
 * - los tipos de letra, servidos por el propio juego (public/fonts, los trae tools/fonts.mjs) en vez de
 *   pedidos a Google: van sin conexión y no se le manda a nadie la dirección del jugador.
 */
function store(): Plugin {
  const on = !!process.env.VITE_STORE
  const cut = (text: string) => text.replace(/\s*·\s*<a\b[^>]*ko-fi\.com[^>]*>[\s\S]*?<\/a>/gi, '')
  const GOOGLE_FONTS = /fonts\.(googleapis|gstatic)\.com/
  const ownFonts = (html: string) => {
    // (las líneas de `preconnect`, fuera; la de la hoja de estilos, por la del juego)
    const out = html
      .split('\n')
      .filter((line) => !(GOOGLE_FONTS.test(line) && line.includes('rel="preconnect"')))
      .map((line) => (GOOGLE_FONTS.test(line) && line.includes('rel="stylesheet"') ? line.replace(/<link\b[^>]*>/, '<link rel="stylesheet" href="/fonts/fonts.css" />') : line))
      .join('\n')
    if (GOOGLE_FONTS.test(out)) throw new Error('index.html sigue pidiendo tipos de letra a Google: revisa `store` en vite.config.ts')
    return out
  }
  return {
    name: 'autogiro-store',
    transformIndexHtml: (html) => (on ? ownFonts(cut(html)) : html),
    transform(code, id) {
      if (!on || !/\/src\/core\/(i18n|locales\/\w+)\.ts$/.test(id.replace(/\\/g, '/').replace(/\?.*$/, ''))) return null
      return code.includes('ko-fi.com') ? { code: cut(code), map: null } : null
    },
  }
}

/**
 * Edificios del Catastro (/catastro/…, ver server/catastro.ts) y tejados del mundo (/tejados/…,
 * server/tejados.ts) y el tiempo real de la versión de tienda (/meteo/…, server/meteo.ts) en el servidor de Vite.
 */
function catastro(): Plugin {
  return {
    name: 'autogiro-catastro',
    configureServer(server) {
      server.middlewares.use((req, res, next) => {
        if (!catastroProxy(req, res) && !tejadosProxy(req, res) && !meteoProxy(req, res)) next()
      })
    },
    configurePreviewServer(server) {
      server.middlewares.use((req, res, next) => {
        if (!catastroProxy(req, res) && !tejadosProxy(req, res) && !meteoProxy(req, res)) next()
      })
    },
  }
}

/** Salas multijugador (WebSocket en /mp) dentro del propio servidor de Vite. */
function multiplayer(): Plugin {
  return {
    name: 'autogiro-multiplayer',
    configureServer(server) {
      if (server.httpServer) attachMultiplayer(server.httpServer as Server, (m) => server.config.logger.info(`[salas] ${m}`))
    },
    configurePreviewServer(server) {
      attachMultiplayer(server.httpServer as Server, (m) => server.config.logger.info(`[salas] ${m}`))
    },
  }
}

export default defineConfig({
  plugins: [edition(), store(), multiplayer(), catastro()],
  server: { port: 5173, host: 'localhost' },
  build: { target: 'es2022', chunkSizeWarningLimit: 4000 },
  // los workers (tejados, Catastro, voz de la radio) los importan: así no se descubren a mitad de partida
  optimizeDeps: { include: ['straight-skeleton', 'fflate', 'onnxruntime-web/wasm'] },
  worker: { format: 'es' },
})
