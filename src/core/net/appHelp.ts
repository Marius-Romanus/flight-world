// Guía «Jugar por Internet» cuando el juego corre dentro de la app de escritorio (src-tauri).
// La app ya lleva dentro el servidor de partidas (juego + salas en /mp) en un puerto local,
// así que sobran los pasos de `npm run build` / `npm run server` de onlineHelp.ts.
// Todos los textos salen de claves `mpapp.*` (src/core/i18n.ts); aquí solo se calculan los huecos.

import { gpuHelpHtml } from '../hud/gpuHelp.ts'
import { addStrings, t } from '../i18n.ts'

addStrings('es', {
  'mpapp.where':
    'Estás jugando en la <b>app de Autogiro</b>: ya lleva en marcha el servidor de partidas en tu ordenador (puerto {port}). Tus amigos solo necesitan una de las direcciones de abajo.',
  'mpapp.eyebrow': 'Multijugador',
  'mpapp.title': 'Jugar con amigos',
  'mpapp.lanTitle': 'Amigos en la misma wifi',
  'mpapp.lanIntro': 'No hace falta túnel. Crea una sala y pásales el código. Pueden entrar:',
  'mpapp.lanBrowserIp': '<b>Desde Chrome o Edge</b>, sin instalar nada: abren {address}',
  'mpapp.lanBrowserNoIp': '<b>Desde Chrome o Edge</b>, sin instalar nada: abren <code>http://&lt;tu-IP&gt;:{port}</code>',
  'mpapp.lanAppIp': '<b>Desde su propia app</b>: en <i>Servidor de salas</i> escriben {address}',
  'mpapp.lanAppNoIp': '<b>Desde su propia app</b>: en <i>Servidor de salas</i> escriben <code>&lt;tu-IP&gt;:{port}</code>',
  'mpapp.fwLinux': 'Si tienes el cortafuegos activado (ufw, firewalld…), tiene que dejar entrar el puerto {port}.',
  'mpapp.fwWindows': 'Si al abrir Autogiro la primera vez Windows preguntó por el firewall, tiene que estar permitido en redes privadas.',
  'mpapp.fwMac': 'Si tienes activado el cortafuegos del Mac y preguntó si Autogiro acepta conexiones entrantes, tiene que estar en «Permitir».',
  'mpapp.homeTitle': 'Amigos en su casa',
  'mpapp.homeIntro':
    'Tu ordenador tiene que verse desde Internet. Lo más fácil es un <b>túnel de Cloudflare</b>: gratis, sin cuenta y sin tocar el router. Solo lo haces tú.',
  'mpapp.installLinux':
    'En una terminal:{cmd} <small>Descarga el programa en la carpeta en la que estés.</small>',
  'mpapp.installWindows':
    'En PowerShell:{cmd} <small>Cierra y vuelve a abrir PowerShell después de instalarlo.</small>',
  'mpapp.installMac': 'En la app Terminal:{cmd} <small>Descarga el programa en la carpeta en la que estés.</small>',
  'mpapp.step1': '<b>Instala cloudflared</b> (solo la primera vez). {install}',
  'mpapp.step2':
    '<b>Abre el túnel</b> y deja esa ventana abierta:{cmd} <small>A los pocos segundos muestra, dentro de un recuadro, una dirección <code>https://…trycloudflare.com</code>.</small>',
  'mpapp.step3':
    '<b>Crea una sala</b> aquí y pásales a tus amigos esa dirección con el código al final: <code>https://…trycloudflare.com/?sala=CÓDIGO</code>. Abierta en Chrome o Edge, entran directamente en tu sala. Si tienen la app, pegan la dirección en <i>Servidor de salas</i> y se unen con el código.',
  'mpapp.goodTitle': 'Conviene saber',
  'mpapp.windowLinux': 'la ventana de la terminal',
  'mpapp.windowWindows': 'la ventana de PowerShell',
  'mpapp.shellLinux': 'la terminal',
  'mpapp.shellWindows': 'PowerShell',
  'mpapp.note1':
    'La dirección del túnel <b>cambia cada vez</b> que lo abres. Deja abiertas la app y {window}; para terminar, <kbd>Ctrl</kbd>+<kbd>C</kbd> en {shell}.',
  'mpapp.note2Linux':
    'Los que jueguen en el navegador necesitan un ordenador con una gráfica decente. En un portátil con dos gráficas el navegador suele arrancar con la integrada y va a tirones. {gpu}',
  'mpapp.note2Windows':
    'Los que jueguen en el navegador necesitan un ordenador con una gráfica decente. En un portátil con dos gráficas el navegador suele arrancar con la integrada y va a tirones (la app usa siempre la dedicada). {gpu}',
  'mpapp.note3':
    '<b>Clave de Google:</b> cada uno pone la suya en el menú. O volad en «Ortofoto + relieve», que no necesita clave.',
  'mpapp.note4':
    'Gasta poco: unos 4 KB/s por piloto en vuelo. El paisaje lo descarga cada uno directamente del IGN o de Google.',
  'mpapp.ok': 'Entendido',
})

addStrings('en', {
  'mpapp.where':
    'You are playing in the <b>Autogiro app</b>: it already runs the game server on your computer (port {port}). Your friends only need one of the addresses below.',
  'mpapp.eyebrow': 'Multiplayer',
  'mpapp.title': 'Play with friends',
  'mpapp.lanTitle': 'Friends on the same wifi',
  'mpapp.lanIntro': 'No tunnel needed. Create a room and give them the code. They can join:',
  'mpapp.lanBrowserIp': '<b>From Chrome or Edge</b>, installing nothing: they open {address}',
  'mpapp.lanBrowserNoIp': '<b>From Chrome or Edge</b>, installing nothing: they open <code>http://&lt;your-IP&gt;:{port}</code>',
  'mpapp.lanAppIp': '<b>From their own app</b>: in <i>Room server</i> they type {address}',
  'mpapp.lanAppNoIp': '<b>From their own app</b>: in <i>Room server</i> they type <code>&lt;your-IP&gt;:{port}</code>',
  'mpapp.fwLinux': 'If you have a firewall turned on (ufw, firewalld…), it has to let port {port} in.',
  'mpapp.fwWindows': 'If Windows asked about the firewall the first time you opened Autogiro, it has to be allowed on private networks.',
  'mpapp.fwMac': 'If the Mac firewall is turned on and asked whether Autogiro may accept incoming connections, it has to be set to “Allow”.',
  'mpapp.homeTitle': 'Friends at their homes',
  'mpapp.homeIntro':
    'Your computer has to be reachable from the Internet. The easiest way is a <b>Cloudflare tunnel</b>: free, no account and no router changes. Only you do this.',
  'mpapp.installLinux':
    'In a terminal:{cmd} <small>It downloads the program into the folder you are in.</small>',
  'mpapp.installWindows':
    'In PowerShell:{cmd} <small>Close and reopen PowerShell after installing it.</small>',
  'mpapp.installMac': 'In the Terminal app:{cmd} <small>It downloads the program into the folder you are in.</small>',
  'mpapp.step1': '<b>Install cloudflared</b> (first time only). {install}',
  'mpapp.step2':
    '<b>Open the tunnel</b> and leave that window open:{cmd} <small>After a few seconds it shows, inside a box, an address like <code>https://…trycloudflare.com</code>.</small>',
  'mpapp.step3':
    '<b>Create a room</b> here and send your friends that address with the code at the end: <code>https://…trycloudflare.com/?sala=CODE</code>. Opened in Chrome or Edge it takes them straight into your room. If they have the app, they paste the address in <i>Room server</i> and join with the code.',
  'mpapp.goodTitle': 'Good to know',
  'mpapp.windowLinux': 'the terminal window',
  'mpapp.windowWindows': 'the PowerShell window',
  'mpapp.shellLinux': 'the terminal',
  'mpapp.shellWindows': 'PowerShell',
  'mpapp.note1':
    'The tunnel address <b>changes every time</b> you open it. Keep the app and {window} open; to finish, press <kbd>Ctrl</kbd>+<kbd>C</kbd> in {shell}.',
  'mpapp.note2Linux':
    'Friends playing in the browser need a computer with decent graphics. On a laptop with two GPUs the browser often starts on the integrated one and stutters. {gpu}',
  'mpapp.note2Windows':
    'Friends playing in the browser need a computer with decent graphics. On a laptop with two GPUs the browser often starts on the integrated one and stutters (the app always uses the dedicated one). {gpu}',
  'mpapp.note3':
    '<b>Google key:</b> everyone enters their own in the menu. Or fly with “Orthophoto + terrain”, which needs no key.',
  'mpapp.note4':
    'It uses little bandwidth: about 4 KB/s per pilot in flight. Everyone downloads the scenery directly from IGN or Google.',
  'mpapp.ok': 'Got it',
})

// Lo de Mac en los otros cuatro idiomas (el resto de sus textos está en src/core/locales/<idioma>.ts).
addStrings('pt', {
  'mpapp.fwMac': 'Se tiveres a firewall do Mac ativa e ela perguntou se o Autogiro pode aceitar ligações de entrada, tem de estar em «Permitir».',
  'mpapp.installMac': 'Na aplicação Terminal:{cmd} <small>Descarrega o programa para a pasta onde estás.</small>',
})
addStrings('it', {
  'mpapp.fwMac': 'Se hai attivato il firewall del Mac e ha chiesto se Autogiro può accettare connessioni in entrata, deve essere su «Consenti».',
  'mpapp.installMac': "Nell'app Terminale:{cmd} <small>Scarica il programma nella cartella in cui ti trovi.</small>",
})
addStrings('fr', {
  'mpapp.fwMac': 'Si le pare-feu du Mac est activé et a demandé si Autogiro peut accepter les connexions entrantes, il doit être sur « Autoriser ».',
  'mpapp.installMac': "Dans l'app Terminal :{cmd} <small>Le programme est téléchargé dans le dossier où vous êtes.</small>",
})
addStrings('de', {
  'mpapp.fwMac': 'Wenn die Mac-Firewall eingeschaltet ist und gefragt hat, ob Autogiro eingehende Verbindungen annehmen darf, muss das auf „Erlauben“ stehen.',
  'mpapp.installMac': 'In der App „Terminal“:{cmd} <small>Das Programm wird in den Ordner heruntergeladen, in dem du gerade bist.</small>',
})

/** Lo que inyecta la app (src-tauri/src/main.rs) antes de cargar la página. */
export interface DesktopApp {
  version: string
  /** puerto del servidor local (http://localhost:<port>) */
  port: number
  /** IP de este ordenador en la red local, si se sabe */
  lan: string | null
  /** sistema de la app: "windows", "macos" o "linux" (las versiones anteriores a Linux no lo mandan) */
  os?: string
}

/** Instalar cloudflared y abrir el túnel, en PowerShell (Windows) o en la terminal (Mac y Linux). */
function tunnelSteps(app: DesktopApp): { install: string; run: string; shell: string; window: string } {
  const url = `http://localhost:${app.port}`
  if (app.os === 'macos') {
    // sin Homebrew: el de Apple Silicon (arm64) o el de Intel (x86_64 → amd64); bajado con curl,
    // macOS no le pone la cuarentena y arranca sin el aviso de app sin firmar
    const tgz = 'https://github.com/cloudflare/cloudflared/releases/latest/download/cloudflared-darwin-$(uname -m | sed s/x86_64/amd64/).tgz'
    return {
      install: t('mpapp.installMac', { cmd: cmd(`curl -L ${tgz} | tar xz`) }),
      run: cmd(`./cloudflared tunnel --url ${url}`),
      shell: t('mpapp.shellLinux'),
      window: t('mpapp.windowLinux'),
    }
  }
  if (app.os === 'linux') {
    const bin = 'https://github.com/cloudflare/cloudflared/releases/latest/download/cloudflared-linux-amd64'
    return {
      install: t('mpapp.installLinux', { cmd: cmd(`curl -L -o cloudflared ${bin} && chmod +x cloudflared`) }),
      run: cmd(`./cloudflared tunnel --url ${url}`),
      shell: t('mpapp.shellLinux'),
      window: t('mpapp.windowLinux'),
    }
  }
  return {
    install: t('mpapp.installWindows', { cmd: cmd('winget install --id Cloudflare.cloudflared') }),
    run: cmd(`cloudflared tunnel --url ${url}`),
    shell: t('mpapp.shellWindows'),
    window: t('mpapp.windowWindows'),
  }
}

export function desktopApp(): DesktopApp | null {
  return (window as { __AUTOGIRO_APP__?: DesktopApp }).__AUTOGIRO_APP__ ?? null
}

function cmd(text: string): string {
  return `<div class="mp-cmd"><code>${text}</code><button type="button" data-copy="${text}">${t('mp.copy')}</button></div>`
}

export function appWhereText(app: DesktopApp): { cls: string; html: string } {
  return { cls: 'info', html: t('mpapp.where', { port: app.port }) }
}

export function appCardHtml(app: DesktopApp): string {
  const port = app.port
  const lanUrl = app.lan ? `http://${app.lan}:${port}` : ''
  // Mac y Linux: sin la nota de «la app usa siempre la gráfica dedicada» (eso es de WebView2)
  const linux = app.os === 'linux' || app.os === 'macos'
  const fw = app.os === 'macos' ? 'mpapp.fwMac' : linux ? 'mpapp.fwLinux' : 'mpapp.fwWindows'
  const tunnel = tunnelSteps(app)
  const gpu = `<details><summary>${t('gpu.howto')}</summary>${gpuHelpHtml()}</details>`
  return `
    <div class="card mp-online">
      <button type="button" class="close" aria-label="${t('common.close')}">×</button>
      <div class="eyebrow">${t('mpapp.eyebrow')}</div>
      <h2 id="mp-online-title">${t('mpapp.title')}</h2>
      <p class="mp-where"></p>
      <h3>${t('mpapp.lanTitle')}</h3>
      <p>${t('mpapp.lanIntro')}</p>
      <ul class="mp-notes">
        <li>${lanUrl ? t('mpapp.lanBrowserIp', { address: cmd(lanUrl) }) : t('mpapp.lanBrowserNoIp', { port })}</li>
        <li>${app.lan ? t('mpapp.lanAppIp', { address: cmd(`${app.lan}:${port}`) }) : t('mpapp.lanAppNoIp', { port })}</li>
      </ul>
      <p><small>${t(fw, { port })}</small></p>
      <h3>${t('mpapp.homeTitle')}</h3>
      <p>${t('mpapp.homeIntro')}</p>
      <ol class="mp-steps">
        <li>${t('mpapp.step1', { install: tunnel.install })}</li>
        <li>${t('mpapp.step2', { cmd: tunnel.run })}</li>
        <li>${t('mpapp.step3')}</li>
      </ol>
      <h3>${t('mpapp.goodTitle')}</h3>
      <ul class="mp-notes">
        <li>${t('mpapp.note1', { window: tunnel.window, shell: tunnel.shell })}</li>
        <li>${t(linux ? 'mpapp.note2Linux' : 'mpapp.note2Windows', { gpu })}</li>
        <li>${t('mpapp.note3')}</li>
        <li>${t('mpapp.note4')}</li>
      </ul>
      <div class="row"><button type="button" class="primary mp-online-ok">${t('mpapp.ok')}</button></div>
    </div>`
}
