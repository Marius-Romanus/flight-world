import { defineConfig, type Plugin } from 'vite'
import { readFileSync } from 'node:fs'
import type { Server } from 'node:http'
import { attachMultiplayer } from './server/rooms.ts'
import { catastroProxy } from './server/catastro.ts'
import { tejadosProxy } from './server/tejados.ts'
import { DEFAULT_EDITION, EDITIONS } from './src/editions.ts'

// Edición del juego que se compila (src/editions.ts): VITE_EDITION, o Autogiro si no se dice nada.
const editionId = process.env.VITE_EDITION || DEFAULT_EDITION
const ed = EDITIONS[editionId]
if (!ed) throw new Error(`Edición desconocida: «${editionId}». Las que hay: ${Object.keys(EDITIONS).join(', ')} (src/editions.ts)`)

/**
 * El icono de la edición (src/editions.ts, `icon`): entero, para la pestaña del navegador, y su silueta
 * sola, para el logo del menú. La silueta es el <g> que sigue al marco del cartel, con el color del
 * dibujo cambiado por el del texto (`currentColor`) y recortada al recuadro que dice `data-logo`.
 */
function editionIcon(): { favicon: string; logo: string } {
  const svg = readFileSync(new URL(ed.icon, import.meta.url), 'utf8')
  const clean = svg.replace(/<!--[\s\S]*?-->/g, '').replace(/\s+/g, ' ').replace(/> </g, '><').trim()
  const box = /data-logo="([^"]+)"/.exec(clean)?.[1]
  const body = /<g [\s\S]*<\/g>/.exec(clean)?.[0]
  if (!box || !body) throw new Error(`El icono ${ed.icon} no tiene la silueta en un <g> con su recuadro en data-logo (src/core/edition.ts)`)
  const defs = /<defs>[\s\S]*?<\/defs>/.exec(clean)?.[0] ?? ''
  const logo = (defs + body.replace(/ transform="[^"]*"/, ''))
    .replace(/#f6c400/gi, 'currentColor')
    // (los id del icono, con prefijo: van dentro de la página)
    .replace(/id="([^"]+)"/g, 'id="m-logo-$1"')
    .replace(/url\(#([^)]+)\)/g, 'url(#m-logo-$1)')
  return {
    favicon: `data:image/svg+xml,${encodeURIComponent(clean.replace(/ data-logo="[^"]*"/, ''))}`,
    logo: `<svg class="m-logo" viewBox="${box}" aria-hidden="true">${logo}</svg>`,
  }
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
      html = html.replace('<!-- edition:favicon -->', `<link rel="icon" href="${icon.favicon}" />`).replace('<!-- edition:logo -->', icon.logo)
      if (!ed.title) return html
      return html.replace(/<title>[^<]*<\/title>/, `<title>${ed.title.es}</title>`).replace('<div id="brand">AUTOGIRO</div>', `<div id="brand">${ed.name.toUpperCase()}</div>`)
    },
  }
}

/**
 * Edificios del Catastro (/catastro/…, ver server/catastro.ts) y tejados del mundo (/tejados/…,
 * server/tejados.ts) en el servidor de Vite.
 */
function catastro(): Plugin {
  return {
    name: 'autogiro-catastro',
    configureServer(server) {
      server.middlewares.use((req, res, next) => {
        if (!catastroProxy(req, res) && !tejadosProxy(req, res)) next()
      })
    },
    configurePreviewServer(server) {
      server.middlewares.use((req, res, next) => {
        if (!catastroProxy(req, res) && !tejadosProxy(req, res)) next()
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
  plugins: [edition(), multiplayer(), catastro()],
  server: { port: 5173, host: 'localhost' },
  build: { target: 'es2022', chunkSizeWarningLimit: 4000 },
  // los workers (tejados, Catastro, voz de la radio) los importan: así no se descubren a mitad de partida
  optimizeDeps: { include: ['straight-skeleton', 'fflate', 'onnxruntime-web/wasm'] },
  worker: { format: 'es' },
})
