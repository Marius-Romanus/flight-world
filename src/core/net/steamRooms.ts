// Salas por Steam (solo en la compilación de Steam de la app de escritorio: src-tauri/src/steam.rs).
//
// En Steam no hay túnel de Cloudflare ni direcciones que pasar: quien crea la sala la publica como
// sala de Steam y sus amigos entran con una invitación o con el código de siempre. Por debajo el
// juego sigue hablando por WebSocket con el servidor local de su app, y la app lo lleva por la red
// de Steam hasta la app del anfitrión (ver tunnel.rs). Aquí está lo que la página necesita:
//
//   steam()                 datos de Steam que inyecta la app, o null (versión libre, navegador)
//   steamHost / steamUnhost publicar o retirar mi sala
//   steamFind               ¿qué sala de Steam tiene este código?
//   steamSocketUrl          el WebSocket que lleva a esa sala
//   watchSteamInvites       invitaciones aceptadas (desde Steam o al abrir el juego con una)
//   onSteamEvent            los demás avisos de la app (una familia de aparatos recién comprada)
//   steamStore              abre la tienda de Steam en una familia de aparatos
//   createSteamInvite       ventana con la lista de amigos (la capa de Steam no se dibuja sobre WebView2)

import { desktopApp } from './appHelp.ts'
import { addStrings, onLangChange, t } from '../i18n.ts'

export interface SteamInfo {
  /** nombre del jugador en Steam */
  name: string
  id: string
  /** clave de las rutas /steam de la app (solo la conoce esta página) */
  token: string
  /** familias de aparatos que tiene el jugador (src/core/ownership.ts) */
  owned?: string[]
  /** aparatos que se vuelan sin tener su familia (src-tauri/steam-ids.json, `free`) */
  free?: string[]
  /** idioma que el jugador ha puesto al juego en Steam, con el nombre que le da Steam («spanish», «german»…) */
  lang?: string
}

export interface SteamFriend {
  id: string
  name: string
  online: boolean
  /** ya tiene el juego abierto */
  here: boolean
}

export function steam(): SteamInfo | null {
  return (desktopApp() as { steam?: SteamInfo | null } | null)?.steam ?? null
}

function url(path: string, params: Record<string, string> = {}): string {
  const q = new URLSearchParams({ ...params, k: steam()?.token ?? '' })
  return `/steam/${path}?${q}`
}

async function call<T>(path: string, params: Record<string, string> = {}, timeoutMs = 25000): Promise<T | null> {
  try {
    const r = await fetch(url(path, params), { cache: 'no-store', signal: AbortSignal.timeout(timeoutMs) })
    return r.ok ? ((await r.json()) as T) : null
  } catch {
    return null
  }
}

/** Publica mi sala en Steam. `taken`: ya hay otra con ese código (hay que crear otra sala). */
export const steamHost = (code: string) => call<{ ok: boolean; taken?: boolean; lobby?: string }>('host', { code })
export const steamUnhost = () => call<{ ok: boolean }>('unhost')
export const steamFind = async (code: string) => (await call<{ lobby: string | null }>('find', { code }))?.lobby ?? null
export const steamFriends = async () => (await call<SteamFriend[]>('friends')) ?? []
export const steamInvite = async (id: string) => (await call<{ ok: boolean }>('invite', { id }))?.ok ?? false

export function steamSocketUrl(lobby: string): string {
  return `ws://${location.host}${url('mp', { lobby })}`
}

/** Abre la tienda de Steam (en el propio Steam) en esa familia de aparatos. */
export const steamStore = async (family: string) => (await call<{ ok: boolean }>('store', { family }))?.ok ?? false

/** Un aviso de la app: `t` dice cuál («join», «owned») y lo demás son sus datos. */
export interface SteamEvent {
  t?: string
  lobby?: string
  code?: string
  families?: string[]
}

const handlers = new Map<string, Array<(ev: SteamEvent) => void>>()
let watching = false

/**
 * Escucha un tipo de aviso de la app. Hay una sola espera larga contra la app para todos (cada aviso
 * se entrega una vez): arranca con el primero que escucha.
 */
export function onSteamEvent(type: string, handler: (ev: SteamEvent) => void): void {
  if (!steam()) return
  const list = handlers.get(type) ?? []
  list.push(handler)
  handlers.set(type, list)
  if (watching) return
  watching = true
  const loop = async () => {
    for (;;) {
      const ev = await call<SteamEvent>('event', {}, 40000)
      if (ev?.t) for (const h of handlers.get(ev.t) ?? []) h(ev)
      // sin respuesta (la app cerrándose, un corte): no insistir en bucle
      if (!ev) await new Promise((r) => setTimeout(r, 5000))
    }
  }
  void loop()
}

/** Avisa cada vez que el jugador acepta una invitación de Steam. */
export function watchSteamInvites(onJoin: (lobby: string, code: string) => void): void {
  onSteamEvent('join', (ev) => {
    if (ev.lobby && ev.code) onJoin(ev.lobby, ev.code)
  })
}

// ---------------------------------------------------------------------------------------------
// Ventana «Invitar amigos»
// ---------------------------------------------------------------------------------------------

export interface SteamInvite {
  open(code: string): void
  close(): void
}

const esc = (s: string) => s.replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`)

export function createSteamInvite(): SteamInvite {
  const overlay = document.createElement('div')
  overlay.id = 'steam-invite'
  overlay.className = 'overlay mp-online-overlay hidden'
  overlay.setAttribute('role', 'dialog')
  overlay.setAttribute('aria-modal', 'true')
  overlay.setAttribute('aria-labelledby', 'steam-invite-title')
  document.body.appendChild(overlay)

  let code = ''
  const invited = new Set<string>()
  const close = () => overlay.classList.add('hidden')
  overlay.addEventListener('click', (e) => {
    if (e.target === overlay) close()
  })

  const fill = async () => {
    const list = overlay.querySelector<HTMLUListElement>('.steam-friends')
    if (!list) return
    list.innerHTML = `<li class="muted">${t('steam.loading')}</li>`
    const friends = await steamFriends()
    if (!friends.length) {
      list.innerHTML = `<li class="muted">${t('steam.noFriends')}</li>`
      return
    }
    list.replaceChildren()
    for (const f of friends) {
      const li = document.createElement('li')
      const state = f.here ? 'here' : f.online ? 'online' : 'offline'
      li.className = state
      li.innerHTML = `<span class="steam-dot"></span><span class="steam-name">${esc(f.name)}</span><span class="steam-state muted">${t(`steam.${state}`)}</span>`
      const b = document.createElement('button')
      b.type = 'button'
      const done = invited.has(f.id)
      b.textContent = t(done ? 'steam.sent' : 'steam.send')
      b.disabled = done
      b.addEventListener('click', async () => {
        b.disabled = true
        const ok = await steamInvite(f.id)
        if (ok) invited.add(f.id)
        b.textContent = t(ok ? 'steam.sent' : 'steam.failed')
        if (!ok) setTimeout(() => ((b.disabled = false), (b.textContent = t('steam.send'))), 2500)
      })
      li.append(b)
      list.append(li)
    }
  }

  const render = () => {
    overlay.innerHTML = `
      <div class="card mp-online steam-invite">
        <button type="button" class="close" aria-label="${t('common.close')}">×</button>
        <div class="eyebrow">${t('mpapp.eyebrow')}</div>
        <h2 id="steam-invite-title">${t('steam.inviteTitle')}</h2>
        <p>${t('steam.inviteIntro', { code: `<code>${esc(code)}</code>` })}</p>
        <ul class="steam-friends"></ul>
        <div class="row">
          <button type="button" class="steam-refresh">${t('steam.refresh')}</button>
          <button type="button" class="primary mp-online-ok">${t('mpapp.ok')}</button>
        </div>
      </div>`
    overlay.querySelector('.close')!.addEventListener('click', close)
    overlay.querySelector('.mp-online-ok')!.addEventListener('click', close)
    overlay.querySelector('.steam-refresh')!.addEventListener('click', () => void fill())
    void fill()
  }
  onLangChange(() => {
    if (!overlay.classList.contains('hidden')) render()
  })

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
    open(roomCode: string) {
      // (otra sala: las invitaciones de la anterior ya no cuentan)
      if (roomCode !== code) invited.clear()
      code = roomCode
      render()
      overlay.classList.remove('hidden')
      overlay.scrollTop = 0
      overlay.querySelector<HTMLButtonElement>('.close')!.focus({ preventScroll: true })
    },
    close,
  }
}

// ---------------------------------------------------------------------------------------------
// Textos (los seis idiomas aquí mismo: solo los usa la compilación de Steam)
// ---------------------------------------------------------------------------------------------

addStrings('es', {
  'steam.cantJoin': 'No se pudo llegar a la sala por Steam. Comprueba que sigue abierta e inténtalo otra vez.',
  'steam.intro': 'Vuela con amigos: crea una sala e invítalos desde aquí, o pásales el código.',
  'steam.invite': 'Invitar amigos',
  'steam.inviteTitle': 'Invitar amigos de Steam',
  'steam.inviteIntro':
    'Les llega la invitación por Steam y, al aceptarla, entran en tu sala. También puedes darles el código {code}: lo escriben en su juego y pulsan «Unirse».',
  'steam.here': 'en el juego',
  'steam.online': 'conectado',
  'steam.offline': 'desconectado',
  'steam.send': 'Invitar',
  'steam.sent': 'Invitado ✓',
  'steam.failed': 'No se pudo',
  'steam.refresh': 'Actualizar',
  'steam.loading': 'Cargando amigos…',
  'steam.noFriends': 'Tu lista de amigos de Steam está vacía.',
  'steam.searching': 'Buscando la sala {code}…',
  'steam.publishing': 'Publicando la sala en Steam…',
  'steam.notPublished': 'No se pudo publicar la sala en Steam: tus amigos no podrán entrar. Sal de la sala y vuelve a crearla.',
  'steam.where': 'Tus amigos entran desde su juego: invítalos o dales el código.',
  'steam.accepted': 'Invitación aceptada: entrando en la sala {code}…',
})

addStrings('en', {
  'steam.cantJoin': 'Could not reach the room through Steam. Check that it is still open and try again.',
  'steam.intro': 'Fly with friends: create a room and invite them from here, or give them the code.',
  'steam.invite': 'Invite friends',
  'steam.inviteTitle': 'Invite Steam friends',
  'steam.inviteIntro':
    'They get the invitation through Steam and join your room when they accept it. You can also give them the code {code}: they type it in their game and press “Join”.',
  'steam.here': 'in the game',
  'steam.online': 'online',
  'steam.offline': 'offline',
  'steam.send': 'Invite',
  'steam.sent': 'Invited ✓',
  'steam.failed': 'Failed',
  'steam.refresh': 'Refresh',
  'steam.loading': 'Loading friends…',
  'steam.noFriends': 'Your Steam friends list is empty.',
  'steam.searching': 'Looking for room {code}…',
  'steam.publishing': 'Publishing the room on Steam…',
  'steam.notPublished': 'The room could not be published on Steam: your friends will not be able to join. Leave the room and create it again.',
  'steam.where': 'Your friends join from their own game: invite them or give them the code.',
  'steam.accepted': 'Invitation accepted: joining room {code}…',
})

addStrings('pt', {
  'steam.cantJoin': 'Não foi possível chegar à sala pelo Steam. Confirma que continua aberta e tenta outra vez.',
  'steam.intro': 'Voa com amigos: cria uma sala e convida-os a partir daqui, ou dá-lhes o código.',
  'steam.invite': 'Convidar amigos',
  'steam.inviteTitle': 'Convidar amigos do Steam',
  'steam.inviteIntro':
    'Recebem o convite pelo Steam e, ao aceitá-lo, entram na tua sala. Também podes dar-lhes o código {code}: escrevem-no no jogo deles e carregam em «Entrar».',
  'steam.here': 'no jogo',
  'steam.online': 'ligado',
  'steam.offline': 'desligado',
  'steam.send': 'Convidar',
  'steam.sent': 'Convidado ✓',
  'steam.failed': 'Não foi possível',
  'steam.refresh': 'Atualizar',
  'steam.loading': 'A carregar amigos…',
  'steam.noFriends': 'A tua lista de amigos do Steam está vazia.',
  'steam.searching': 'A procurar a sala {code}…',
  'steam.publishing': 'A publicar a sala no Steam…',
  'steam.notPublished': 'Não foi possível publicar a sala no Steam: os teus amigos não vão conseguir entrar. Sai da sala e cria-a de novo.',
  'steam.where': 'Os teus amigos entram a partir do jogo deles: convida-os ou dá-lhes o código.',
  'steam.accepted': 'Convite aceite: a entrar na sala {code}…',
})

addStrings('it', {
  'steam.cantJoin': 'Non è stato possibile raggiungere la stanza tramite Steam. Controlla che sia ancora aperta e riprova.',
  'steam.intro': 'Vola con gli amici: crea una stanza e invitali da qui, oppure dai loro il codice.',
  'steam.invite': 'Invita amici',
  'steam.inviteTitle': 'Invita amici di Steam',
  'steam.inviteIntro':
    "Ricevono l'invito su Steam e, accettandolo, entrano nella tua stanza. Puoi anche dare loro il codice {code}: lo scrivono nel loro gioco e premono «Entra».",
  'steam.here': 'nel gioco',
  'steam.online': 'online',
  'steam.offline': 'offline',
  'steam.send': 'Invita',
  'steam.sent': 'Invitato ✓',
  'steam.failed': 'Non riuscito',
  'steam.refresh': 'Aggiorna',
  'steam.loading': 'Caricamento amici…',
  'steam.noFriends': 'La tua lista di amici di Steam è vuota.',
  'steam.searching': 'Ricerca della stanza {code}…',
  'steam.publishing': 'Pubblicazione della stanza su Steam…',
  'steam.notPublished': 'Non è stato possibile pubblicare la stanza su Steam: i tuoi amici non potranno entrare. Esci dalla stanza e creala di nuovo.',
  'steam.where': 'I tuoi amici entrano dal loro gioco: invitali o dai loro il codice.',
  'steam.accepted': 'Invito accettato: ingresso nella stanza {code}…',
})

addStrings('fr', {
  'steam.cantJoin': 'Impossible d’atteindre le salon par Steam. Vérifiez qu’il est toujours ouvert et réessayez.',
  'steam.intro': 'Volez entre amis : créez un salon et invitez-les d’ici, ou donnez-leur le code.',
  'steam.invite': 'Inviter des amis',
  'steam.inviteTitle': 'Inviter des amis Steam',
  'steam.inviteIntro':
    'Ils reçoivent l’invitation par Steam et rejoignent votre salon en l’acceptant. Vous pouvez aussi leur donner le code {code} : ils le saisissent dans leur jeu et cliquent sur « Rejoindre ».',
  'steam.here': 'en jeu',
  'steam.online': 'en ligne',
  'steam.offline': 'hors ligne',
  'steam.send': 'Inviter',
  'steam.sent': 'Invité ✓',
  'steam.failed': 'Échec',
  'steam.refresh': 'Actualiser',
  'steam.loading': 'Chargement des amis…',
  'steam.noFriends': 'Votre liste d’amis Steam est vide.',
  'steam.searching': 'Recherche du salon {code}…',
  'steam.publishing': 'Publication du salon sur Steam…',
  'steam.notPublished': 'Le salon n’a pas pu être publié sur Steam : vos amis ne pourront pas entrer. Quittez le salon et recréez-le.',
  'steam.where': 'Vos amis entrent depuis leur jeu : invitez-les ou donnez-leur le code.',
  'steam.accepted': 'Invitation acceptée : entrée dans le salon {code}…',
})

addStrings('de', {
  'steam.cantJoin': 'Der Raum war über Steam nicht erreichbar. Prüfe, ob er noch offen ist, und versuche es erneut.',
  'steam.intro': 'Flieg mit Freunden: Erstelle einen Raum und lade sie von hier aus ein, oder gib ihnen den Code.',
  'steam.invite': 'Freunde einladen',
  'steam.inviteTitle': 'Steam-Freunde einladen',
  'steam.inviteIntro':
    'Sie bekommen die Einladung über Steam und kommen in deinen Raum, sobald sie sie annehmen. Du kannst ihnen auch den Code {code} geben: Sie tippen ihn in ihrem Spiel ein und klicken auf „Beitreten“.',
  'steam.here': 'im Spiel',
  'steam.online': 'online',
  'steam.offline': 'offline',
  'steam.send': 'Einladen',
  'steam.sent': 'Eingeladen ✓',
  'steam.failed': 'Fehlgeschlagen',
  'steam.refresh': 'Aktualisieren',
  'steam.loading': 'Freunde werden geladen…',
  'steam.noFriends': 'Deine Steam-Freundesliste ist leer.',
  'steam.searching': 'Raum {code} wird gesucht…',
  'steam.publishing': 'Raum wird auf Steam veröffentlicht…',
  'steam.notPublished': 'Der Raum konnte nicht auf Steam veröffentlicht werden: Deine Freunde können nicht beitreten. Verlasse den Raum und erstelle ihn neu.',
  'steam.where': 'Deine Freunde kommen aus ihrem eigenen Spiel dazu: Lade sie ein oder gib ihnen den Code.',
  'steam.accepted': 'Einladung angenommen: Raum {code} wird betreten…',
})
