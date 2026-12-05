// Guía dentro del juego: jugar por Internet con amigos mediante un túnel de Cloudflare.
// Se abre desde la banda Multijugador del menú y adapta el texto a la dirección actual
// (localhost, red local, túnel trycloudflare.com u otra). Todos los textos salen de claves
// `mponline.*` (src/core/i18n.ts); aquí solo se calculan los huecos.

import { gpuHelpHtml } from '../hud/gpuHelp.ts'
import { addStrings, onLangChange, t } from '../i18n.ts'
import { appCardHtml, appWhereText, desktopApp } from './appHelp.ts'

addStrings('es', {
  'mponline.whereDev':
    'Ahora estás en <b>localhost</b> con el servidor de desarrollo: tus amigos no pueden abrir esta dirección. Sigue los pasos de abajo.',
  'mponline.whereLocal':
    'Ya tienes el <b>servidor de partidas</b> en marcha (puerto {port}), pero <b>localhost</b> solo existe en tu ordenador. Te faltan los pasos 4 y 5.',
  'mponline.whereTunnel':
    'Estás jugando <b>a través de un túnel de Cloudflare</b>. Crea una sala y pulsa <b>Copiar enlace</b>: ese enlace ya les vale a tus amigos.',
  'mponline.whereLan':
    'Estás en una dirección de tu <b>red local</b>: vale para amigos conectados a la misma wifi. Para amigos en su casa, usa el túnel.',
  'mponline.wherePublic':
    'Estás en <b>{host}</b>. Si tus amigos pueden abrir esta dirección, solo tienes que crear una sala y pasarles el enlace.',
  'mponline.eyebrow': 'Multijugador',
  'mponline.title': 'Jugar por Internet con amigos',
  'mponline.intro':
    'Para que tus amigos entren desde su casa, tu ordenador tiene que verse desde Internet. Lo más fácil es un <b>túnel de Cloudflare</b>: gratis, sin cuenta y sin tocar el router. Lo hace solo quien comparte; los demás solo necesitan el enlace.',
  'mponline.step1':
    '<b>Instala cloudflared</b> (solo la primera vez). En PowerShell:{cmd} <small>Cierra y vuelve a abrir PowerShell después de instalarlo.</small>',
  'mponline.step2': '<b>Compila el juego</b> en la carpeta del proyecto:{cmd}',
  'mponline.step3':
    '<b>Arranca el servidor de partidas</b> y deja esa ventana abierta:{cmd} <small>Sirve el juego y las salas en <code>http://localhost:8080</code>.</small>',
  'mponline.step4':
    '<b>Abre el túnel</b> en otra ventana de PowerShell:{cmd} <small>A los pocos segundos muestra, dentro de un recuadro, una dirección <code>https://…trycloudflare.com</code>.</small>',
  'mponline.step5':
    '<b>Abre esa dirección</b> en tu navegador (tú también), crea una sala y pulsa <b>Copiar enlace</b>. Pásaselo a tus amigos: entran directamente en tu sala.',
  'mponline.goodTitle': 'Conviene saber',
  'mponline.note1':
    'La dirección del túnel <b>cambia cada vez</b> que lo abres. Tu ordenador tiene que seguir encendido con las dos ventanas abiertas; para terminar, <kbd>Ctrl</kbd>+<kbd>C</kbd> en cada una.',
  'mponline.note2':
    'Tus amigos <b>no instalan nada</b>: Chrome o Edge en un ordenador con una gráfica decente. Si tienen un portátil con dos gráficas, el navegador suele arrancar con la integrada (Intel) y va a tirones: el menú del juego les avisa y les explica cómo cambiarlo. {gpu}',
  'mponline.note3':
    '<b>Clave de Google:</b> cada uno pone la suya en el menú y se guarda solo en su navegador. Si restringiste la tuya a localhost, añade <code>https://*.trycloudflare.com/*</code> a los sitios permitidos, o volad en «Ortofoto + relieve», que no necesita clave.',
  'mponline.note4':
    'No pongas tu clave en <code>.env.local</code> para compartir: esa clave solo se usa con <code>npm run dev</code> y nunca se incluye en el juego compilado.',
  'mponline.note5':
    'Gasta poco: tus amigos descargan el juego una vez (unos MB) y en vuelo son unos 4 KB/s por piloto. El paisaje lo descarga cada uno directamente del IGN o de Google.',
  'mponline.note6':
    'No uses <code>npm run dev</code> con el túnel: Vite rechaza las direcciones de fuera y dejaría ver el código fuente.',
  'mponline.note7':
    'En la <b>misma wifi</b> no hace falta túnel: arranca con <code>npm run dev:lan</code> y pásales la dirección de red que muestra Vite.',
  'mponline.ok': 'Entendido',
})

addStrings('en', {
  'mponline.whereDev':
    'You are on <b>localhost</b> with the development server: your friends cannot open this address. Follow the steps below.',
  'mponline.whereLocal':
    'The <b>game server</b> is already running (port {port}), but <b>localhost</b> only exists on your computer. Steps 4 and 5 are still missing.',
  'mponline.whereTunnel':
    'You are playing <b>through a Cloudflare tunnel</b>. Create a room and press <b>Copy link</b>: that link already works for your friends.',
  'mponline.whereLan':
    'You are on a <b>local network</b> address: it works for friends on the same wifi. For friends at home, use the tunnel.',
  'mponline.wherePublic':
    'You are on <b>{host}</b>. If your friends can open this address, just create a room and send them the link.',
  'mponline.eyebrow': 'Multiplayer',
  'mponline.title': 'Play over the Internet with friends',
  'mponline.intro':
    'For friends to join from their homes, your computer has to be reachable from the Internet. The easiest way is a <b>Cloudflare tunnel</b>: free, no account and no router changes. Only the person sharing does this; everyone else just needs the link.',
  'mponline.step1':
    '<b>Install cloudflared</b> (first time only). In PowerShell:{cmd} <small>Close and reopen PowerShell after installing it.</small>',
  'mponline.step2': '<b>Build the game</b> in the project folder:{cmd}',
  'mponline.step3':
    '<b>Start the game server</b> and leave that window open:{cmd} <small>It serves the game and the rooms at <code>http://localhost:8080</code>.</small>',
  'mponline.step4':
    '<b>Open the tunnel</b> in another PowerShell window:{cmd} <small>After a few seconds it shows, inside a box, an address like <code>https://…trycloudflare.com</code>.</small>',
  'mponline.step5':
    '<b>Open that address</b> in your browser (you too), create a room and press <b>Copy link</b>. Send it to your friends: it takes them straight into your room.',
  'mponline.goodTitle': 'Good to know',
  'mponline.note1':
    'The tunnel address <b>changes every time</b> you open it. Your computer has to stay on with both windows open; to finish, press <kbd>Ctrl</kbd>+<kbd>C</kbd> in each one.',
  'mponline.note2':
    'Your friends <b>install nothing</b>: Chrome or Edge on a computer with decent graphics. On a laptop with two GPUs the browser often starts on the integrated one (Intel) and stutters: the game menu warns them and explains how to switch. {gpu}',
  'mponline.note3':
    '<b>Google key:</b> everyone enters their own in the menu and it is stored only in their browser. If you restricted yours to localhost, add <code>https://*.trycloudflare.com/*</code> to the allowed sites, or fly with “Orthophoto + terrain”, which needs no key.',
  'mponline.note4':
    'Don\'t put your key in <code>.env.local</code> to share it: that key is only used with <code>npm run dev</code> and is never included in the built game.',
  'mponline.note5':
    'It uses little bandwidth: your friends download the game once (a few MB) and in flight it is about 4 KB/s per pilot. Everyone downloads the scenery directly from IGN or Google.',
  'mponline.note6':
    'Don\'t use <code>npm run dev</code> with the tunnel: Vite rejects outside addresses and would expose the source code.',
  'mponline.note7':
    'On the <b>same wifi</b> you don\'t need a tunnel: start with <code>npm run dev:lan</code> and send them the network address Vite prints.',
  'mponline.ok': 'Got it',
})

export type HostKind = 'local' | 'lan' | 'tunnel' | 'public'

/** ¿Desde dónde se está jugando? Decide si el enlace de la sala les sirve a otros. */
export function hostKind(h = location.hostname): HostKind {
  if (h === 'localhost' || h === '127.0.0.1' || h === '[::1]' || h === '::1' || h.endsWith('.localhost')) return 'local'
  if (h.endsWith('.trycloudflare.com')) return 'tunnel'
  if (/^(10\.|192\.168\.|172\.(1[6-9]|2\d|3[01])\.|169\.254\.)/.test(h) || h.endsWith('.local')) return 'lan'
  return 'public'
}

/** Puerto del servidor de partidas (npm run server) al que debe apuntar el túnel. */
function serverPort(): string {
  // si esta página ya la sirve el servidor de partidas, su puerto; si es Vite (desarrollo), el de por defecto
  return !import.meta.env.DEV && location.port ? location.port : '8080'
}

function whereText(kind: HostKind): { cls: string; html: string } {
  const host = location.host.replace(/[<>&"]/g, '')
  switch (kind) {
    case 'local':
      return import.meta.env.DEV
        ? { cls: 'warn', html: t('mponline.whereDev') }
        : { cls: 'warn', html: t('mponline.whereLocal', { port: serverPort() }) }
    case 'tunnel':
      return { cls: 'ok', html: t('mponline.whereTunnel') }
    case 'lan':
      return { cls: 'info', html: t('mponline.whereLan') }
    default:
      return { cls: 'info', html: t('mponline.wherePublic', { host }) }
  }
}

function cmd(text: string): string {
  return `<div class="mp-cmd"><code>${text}</code><button type="button" data-copy="${text}">${t('mp.copy')}</button></div>`
}

function cardHtml(port: string): string {
  const gpu = `<details><summary>${t('gpu.howto')}</summary>${gpuHelpHtml()}</details>`
  return `
    <div class="card mp-online">
      <button type="button" class="close" aria-label="${t('common.close')}">×</button>
      <div class="eyebrow">${t('mponline.eyebrow')}</div>
      <h2 id="mp-online-title">${t('mponline.title')}</h2>
      <p class="mp-where"></p>
      <p>${t('mponline.intro')}</p>
      <ol class="mp-steps">
        <li>${t('mponline.step1', { cmd: cmd('winget install --id Cloudflare.cloudflared') })}</li>
        <li>${t('mponline.step2', { cmd: cmd('npm run build') })}</li>
        <li>${t('mponline.step3', { cmd: cmd('npm run server') })}</li>
        <li>${t('mponline.step4', { cmd: cmd(`cloudflared tunnel --url http://localhost:${port}`) })}</li>
        <li>${t('mponline.step5')}</li>
      </ol>
      <h3>${t('mponline.goodTitle')}</h3>
      <ul class="mp-notes">
        <li>${t('mponline.note1')}</li>
        <li>${t('mponline.note2', { gpu })}</li>
        <li>${t('mponline.note3')}</li>
        <li>${t('mponline.note4')}</li>
        <li>${t('mponline.note5')}</li>
        <li>${t('mponline.note6')}</li>
        <li>${t('mponline.note7')}</li>
      </ul>
      <div class="row"><button type="button" class="primary mp-online-ok">${t('mponline.ok')}</button></div>
    </div>`
}

export interface OnlineHelp {
  open(): void
  close(): void
  readonly isOpen: boolean
}

/** Crea la ventana de ayuda. `copy` copia al portapapeles y avisa. */
export function createOnlineHelp(copy: (text: string, ok: string) => void): OnlineHelp {
  const port = serverPort()
  const overlay = document.createElement('div')
  overlay.id = 'mp-online'
  overlay.className = 'overlay mp-online-overlay hidden'
  overlay.setAttribute('role', 'dialog')
  overlay.setAttribute('aria-modal', 'true')
  overlay.setAttribute('aria-labelledby', 'mp-online-title')
  document.body.appendChild(overlay)

  const close = () => overlay.classList.add('hidden')
  overlay.addEventListener('click', (e) => {
    if (e.target === overlay) close()
  })

  /** (Re)dibuja la tarjeta en el idioma actual. */
  const render = () => {
    const app = desktopApp() // dentro de la app de escritorio: guía sin npm
    overlay.innerHTML = app ? appCardHtml(app) : cardHtml(port)
    overlay.querySelector('.close')!.addEventListener('click', close)
    overlay.querySelector('.mp-online-ok')!.addEventListener('click', close)
    for (const b of overlay.querySelectorAll<HTMLButtonElement>('[data-copy]'))
      b.addEventListener('click', () => copy(b.dataset.copy!, t('mp.cmdCopied')))
    const where = overlay.querySelector<HTMLElement>('.mp-where')!
    const w = app ? appWhereText(app) : whereText(hostKind())
    where.className = `mp-where ${w.cls}`
    where.innerHTML = w.html
  }
  render()
  onLangChange(render)

  // Esc cierra solo esta ventana (sin cerrar el menú que hay debajo)
  window.addEventListener(
    'keydown',
    (e) => {
      if (e.key !== 'Escape' || overlay.classList.contains('hidden')) return
      e.preventDefault()
      e.stopImmediatePropagation()
      close()
    },
    true,
  )

  return {
    open() {
      render()
      overlay.classList.remove('hidden')
      overlay.scrollTop = 0
      overlay.querySelector<HTMLButtonElement>('.close')!.focus({ preventScroll: true })
    },
    close,
    get isOpen() {
      return !overlay.classList.contains('hidden')
    },
  }
}
