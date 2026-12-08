//! Steam: salas, invitaciones y red entre jugadores. Solo en la compilación de Steam
//! (`cargo build --features steam`); la versión libre no enlaza el SDK ni llega aquí.
//!
//! Qué hace, en una frase: lo que antes era «abre un túnel de Cloudflare y pasa la dirección»
//! ahora es «crea la sala e invita a tus amigos de Steam» (o dales el código).
//!
//! - **Anfitrión.** El juego crea la sala en el servidor local de siempre (/mp) y luego pide
//!   `/steam/host?code=K7QX`: aquí se crea una sala de Steam (*lobby*, pública) con ese código en
//!   sus datos y se abre una escucha en la red de Steam. Cada jugador que conecta entra en las
//!   salas como un cliente más (`tunnel::TunnelLink` → `rooms::handle_link`).
//! - **Invitado.** El juego pregunta `/steam/find?code=K7QX` (o recibe una invitación) y abre su
//!   WebSocket contra `/steam/mp?lobby=…` de SU app, que lo une con la app del anfitrión por la
//!   red de Steam (relés de Valve: sin puertos, sin router, sin servidor nuestro).
//! - **Invitaciones.** `/steam/friends` y `/steam/invite`: la lista de amigos se dibuja en el
//!   menú del juego porque la capa de Steam (Mayús+Tab) no se pinta sobre WebView2. Al aceptar,
//!   Steam avisa (`GameLobbyJoinRequested`) o arranca el juego con `+connect_lobby <id>`; el
//!   juego lo recoge en `/steam/event`.
//! - **Familias de aparatos.** En Steam hay un solo juego con todas las familias dentro, cada una
//!   como contenido descargable. Aquí se mira cuáles tiene el jugador (`owned`) y se le dice a la
//!   página; `/steam/store` abre la tienda en la familia que le falta. Los números del juego y de
//!   cada familia están en `src-tauri/steam-ids.json`.
//!
//! Todo lo de Steam vive en un hilo propio (`run`), que es el único que llama a su API; las
//! rutas HTTP le mandan órdenes por un canal. Las rutas solo contestan a este ordenador y con
//! la clave que la app le pasa a su página (`Steam::info`).

use std::collections::{HashMap, VecDeque};
use std::net::SocketAddr;
use std::sync::mpsc::{channel, Receiver, Sender};
use std::sync::{Arc, Mutex, OnceLock};
use std::time::{Duration, Instant};

use axum::extract::ws::WebSocketUpgrade;
use axum::extract::{ConnectInfo, State};
use axum::http::{header, StatusCode, Uri};
use axum::response::{IntoResponse, Response};
use axum::routing::get;
use axum::Router;
use percent_encoding::percent_decode_str;
use serde_json::{json, Value};
use steamworks::networking_sockets::{ListenSocket, NetConnection};
use steamworks::networking_types::{
    AppNetConnectionEnd, ConnectionRequest, ListenSocketEvent, NetConnectionEnd, NetworkingConnectionState,
    NetworkingIdentity, SendFlags,
};
use steamworks::{
    sys, AppId, Client, DistanceFilter, FriendFlags, FriendState, GameLobbyJoinRequested, LobbyDataUpdate, LobbyId, LobbyKey,
    LobbyType, SteamId, StringFilter, StringFilterKind,
};
use tokio::sync::mpsc::error::TryRecvError;
use tokio::sync::{oneshot, Notify};

use crate::rooms::{handle_link, Rooms, MAX_PAYLOAD};
use crate::tunnel::{pipe, pump_ws, NetEnd, TunnelLink};

/// El juego de pruebas de Valve («Spacewar»): vale para desarrollar mientras no hay número propio.
const DEV_APP: u32 = 480;

/// Los números que Valve da al juego (src-tauri/steam-ids.json; los rellena el dueño al crear el juego en
/// Steamworks): `app`, el del juego; `dlc`, el del contenido descargable de cada familia de
/// aparatos. Un 0 es «todavía no hay»: sin número de juego se usa el de pruebas, y una familia
/// sin número va incluida en el juego base.
struct Ids {
    app: u32,
    dlc: Vec<(String, u32)>,
    /// aparatos que se pueden volar sin tener su familia
    free: Vec<String>,
}

fn ids() -> &'static Ids {
    static IDS: OnceLock<Ids> = OnceLock::new();
    IDS.get_or_init(|| parse_ids(include_str!("../steam-ids.json")))
}

fn parse_ids(text: &str) -> Ids {
    let v: Value = serde_json::from_str(text).unwrap_or(Value::Null);
    let num = |x: &Value| x.as_u64().and_then(|n| u32::try_from(n).ok()).unwrap_or(0);
    let dlc = v["dlc"].as_object().map(|m| m.iter().map(|(k, x)| (k.clone(), num(x))).collect()).unwrap_or_default();
    let free = v["free"].as_array().map(|a| a.iter().filter_map(|x| x.as_str().map(String::from)).collect()).unwrap_or_default();
    Ids { app: num(&v["app"]), dlc, free }
}

/// Identificador del juego en Steam: el de src-tauri/steam-ids.json (o `STEAM_APP_ID` al compilar, para
/// probar otro sin tocar el archivo); mientras no haya uno propio, el de pruebas.
fn app_id() -> u32 {
    let id = option_env!("STEAM_APP_ID").and_then(|s| s.parse().ok()).unwrap_or(ids().app);
    if id == 0 {
        DEV_APP
    } else {
        id
    }
}

/// Abierto por fuera de Steam (doble clic en el .exe): Steam lo vuelve a abrir él y esta copia
/// tiene que cerrarse. Solo con número propio y en la compilación que se publica.
pub fn must_restart() -> bool {
    let id = app_id();
    id != DEV_APP && !cfg!(debug_assertions) && steamworks::restart_app_if_necessary(AppId(id))
}

/// Familias de aparatos que tiene el jugador: las que van en el juego base (sin número) y las
/// que ha comprado. Con el juego de pruebas, todas (o las de `STEAM_OWNED=gyro,glider`, para
/// probar el hangar con familias sin comprar).
fn owned(client: &Client) -> Vec<String> {
    let all = || ids().dlc.iter().map(|(f, _)| f.clone());
    if app_id() == DEV_APP {
        return match std::env::var("STEAM_OWNED") {
            Ok(list) => all().filter(|f| list.split(',').any(|x| x.trim() == f)).collect(),
            Err(_) => all().collect(),
        };
    }
    // Las familias son contenidos descargables «de licencia»: no traen archivos (todo va en el juego
    // base, porque quien no la tiene vuela junto a quien sí). Lo que cuenta es tener la licencia
    // (`BIsSubscribedApp`); `BIsDlcInstalled` además pide que esté marcada en las propiedades del
    // juego. Vale cualquiera de las dos.
    let apps = client.apps();
    let has = |id: u32| apps.is_subscribed_app(AppId(id)) || apps.is_dlc_installed(AppId(id));
    ids().dlc.iter().filter(|(_, id)| *id == 0 || has(*id)).map(|(f, _)| f.clone()).collect()
}

/// Lo que el hilo de Steam cuenta al arrancar.
struct Ready {
    name: String,
    id: u64,
    families: Vec<String>,
    /// idioma del juego elegido en Steam, con el nombre que le da Steam («spanish», «english»…)
    lang: String,
}

/// Cada cuánto se vuelve a mirar qué familias tiene (se pueden comprar con el juego abierto).
const OWNED_EVERY: Duration = Duration::from_secs(2);
/// Avisos para la página que aún no ha recogido (`/steam/event`).
const MAX_EVENTS: usize = 8;

/// Puerto virtual de la escucha entre jugadores (no es un puerto de red: solo un número acordado).
const PORT: i32 = 0;
/// Jugadores por sala, como `MAX_PLAYERS` de rooms.rs.
const LOBBY_SIZE: u32 = 8;
/// Conexiones entrantes a la vez (los de la sala y alguno reconectando).
const MAX_REMOTES: usize = 16;
/// Lo que se guarda de un invitado mientras su conexión aún se está abriendo.
const BACKLOG: usize = 64;
/// Clave de los datos de la sala de Steam donde va el código de la sala del juego.
const KEY_CODE: &str = "code";

/// Lo que ven las rutas HTTP y main.rs. Clonarlo es barato.
#[derive(Clone)]
pub struct Steam {
    tx: Sender<Cmd>,
    shared: Arc<Shared>,
}

struct Shared {
    name: String,
    id: u64,
    token: String,
    /// idioma del juego en Steam (ver `Ready`)
    lang: String,
    /// familias de aparatos que tiene el jugador (ver `owned`)
    owned: Mutex<Vec<String>>,
    /// avisos que el juego aún no ha recogido: una invitación aceptada, una familia recién comprada
    events: Mutex<VecDeque<Value>>,
    notify: Notify,
}

impl Shared {
    fn push(&self, ev: Value) {
        let mut q = self.events.lock().unwrap_or_else(|e| e.into_inner());
        if q.len() >= MAX_EVENTS {
            q.pop_front();
        }
        q.push_back(ev);
        drop(q);
        self.notify.notify_one();
    }
}

enum HostReply {
    Ok(u64),
    /// ya hay otra sala de Steam con ese código: el juego crea otra sala (otro código)
    Taken,
    Failed,
}

enum Cmd {
    Host { code: String, reply: oneshot::Sender<HostReply> },
    Unhost,
    Find { code: String, reply: oneshot::Sender<Option<u64>> },
    Friends { reply: oneshot::Sender<Vec<Value>> },
    Invite { friend: u64, reply: oneshot::Sender<bool> },
    Connect { lobby: u64, net: NetEnd },
    JoinRequest { lobby: u64 },
}

/// Lo que contestan las llamadas de Steam (llegan dentro de `run_callbacks`, en el hilo de Steam).
enum Back {
    Listed { lobbies: Vec<LobbyId>, then: Listed },
    Created { code: String, lobby: Option<LobbyId>, reply: oneshot::Sender<HostReply> },
    Joined { lobby: LobbyId, ok: bool },
    JoinRequested(LobbyId),
    LobbyData(LobbyId),
}

enum Listed {
    Find(oneshot::Sender<Option<u64>>),
    Host { code: String, reply: oneshot::Sender<HostReply> },
}

/// Arranca Steam. `None` si Steam no está abierto o no deja entrar (el juego sigue como la
/// versión libre). `args` es la línea de órdenes: `+connect_lobby <id>` si se abrió al aceptar
/// una invitación.
pub fn start(rooms: Rooms, args: &[String]) -> Option<Steam> {
    let (tx, rx) = channel::<Cmd>();
    let (ready_tx, ready_rx) = channel::<Result<Ready, String>>();
    let shared_slot: Arc<Mutex<Option<Arc<Shared>>>> = Arc::default();
    let slot = shared_slot.clone();
    std::thread::Builder::new()
        .name("steam".into())
        .spawn(move || {
            let client = match Client::init_app(app_id()) {
                Ok(c) => c,
                Err(e) => {
                    let _ = ready_tx.send(Err(e.to_string()));
                    return;
                }
            };
            let _ = ready_tx.send(Ok(Ready {
                name: client.friends().name(),
                id: client.user().steam_id().raw(),
                families: owned(&client),
                lang: client.apps().current_game_language(),
            }));
            // (espera a que `start` deje aquí lo compartido con las rutas)
            let shared = loop {
                if let Some(s) = slot.lock().unwrap_or_else(|e| e.into_inner()).clone() {
                    break s;
                }
                std::thread::sleep(Duration::from_millis(2));
            };
            run(client, rx, rooms, shared);
        })
        .ok()?;
    let Ready { name, id, families, lang } = match ready_rx.recv_timeout(Duration::from_secs(15)) {
        Ok(Ok(v)) => v,
        Ok(Err(e)) => {
            log(&format!("no disponible: {e}"));
            return None;
        }
        Err(_) => {
            log("no contesta");
            return None;
        }
    };
    let shared = Arc::new(Shared {
        name,
        id,
        token: new_token(),
        lang,
        owned: Mutex::new(families),
        events: Mutex::default(),
        notify: Notify::new(),
    });
    *shared_slot.lock().unwrap_or_else(|e| e.into_inner()) = Some(shared.clone());
    let steam = Steam { tx, shared };
    steam.launch_args(args);
    log(&format!("conectado como {} (juego {}; familias: {})", steam.shared.name, app_id(), steam.owned().join(", ")));
    Some(steam)
}

impl Steam {
    /// Lo que se le pasa a la página del juego (`window.__AUTOGIRO_APP__.steam`).
    pub fn info(&self) -> Value {
        json!({
            "name": self.shared.name,
            "id": self.shared.id.to_string(),
            "token": self.shared.token,
            "owned": self.owned(),
            "free": ids().free,
            "lang": self.shared.lang,
        })
    }

    fn owned(&self) -> Vec<String> {
        self.shared.owned.lock().unwrap_or_else(|e| e.into_inner()).clone()
    }

    /// `+connect_lobby <id>`: Steam abre así el juego (o una segunda copia) al aceptar una invitación.
    pub fn launch_args(&self, args: &[String]) {
        if let Some(lobby) = connect_lobby(args) {
            let _ = self.tx.send(Cmd::JoinRequest { lobby });
        }
    }
}

fn connect_lobby(args: &[String]) -> Option<u64> {
    let i = args.iter().position(|a| a == "+connect_lobby")?;
    args.get(i + 1)?.parse().ok()
}

/// Clave de las rutas: 128 bits de la semilla aleatoria que el sistema da a cada `RandomState`.
fn new_token() -> String {
    use std::hash::{BuildHasher, Hasher};
    let part = || std::collections::hash_map::RandomState::new().build_hasher().finish();
    format!("{:016x}{:016x}", part(), part())
}

fn log(msg: &str) {
    use std::io::Write;
    let _ = writeln!(std::io::stderr(), "[steam] {msg}");
}

// ---------------------------------------------------------------------------------------------
// El hilo de Steam
// ---------------------------------------------------------------------------------------------

/// Un jugador que ha entrado en mi sala por la red de Steam.
struct Remote {
    conn: NetConnection,
    net: NetEnd,
}

/// Mi conexión, como invitado, con la app del anfitrión.
struct Guest {
    lobby: LobbyId,
    net: NetEnd,
    conn: Option<NetConnection>,
    connected: bool,
    backlog: Vec<Vec<u8>>,
}

struct Hosting {
    lobby: LobbyId,
    code: String,
    socket: ListenSocket,
}

struct Net {
    client: Client,
    rooms: Rooms,
    shared: Arc<Shared>,
    me: SteamId,
    back: Sender<Back>,
    hosting: Option<Hosting>,
    /// quien llama antes de que Steam me diga que ya está en mi sala: se le da un momento
    waiting: Vec<(ConnectionRequest, Instant)>,
    remotes: HashMap<i64, Remote>,
    next_remote: i64,
    guests: Vec<Guest>,
    /// salas de Steam de las que he pedido los datos por una invitación
    wanted: Vec<LobbyId>,
}

fn run(client: Client, rx: Receiver<Cmd>, rooms: Rooms, shared: Arc<Shared>) {
    let (back, back_rx) = channel::<Back>();
    // (los relés: se piden ya para que la primera conexión no espere a medirlos)
    client.networking_utils().init_relay_network_access();
    let b = back.clone();
    let _join = client.register_callback(move |r: GameLobbyJoinRequested| {
        let _ = b.send(Back::JoinRequested(r.lobby_steam_id));
    });
    let b = back.clone();
    let _data = client.register_callback(move |u: LobbyDataUpdate| {
        if u.success {
            let _ = b.send(Back::LobbyData(u.lobby));
        }
    });
    let me = client.user().steam_id();
    let mut net = Net {
        client,
        rooms,
        shared,
        me,
        back,
        hosting: None,
        waiting: Vec::new(),
        remotes: HashMap::new(),
        next_remote: 0,
        guests: Vec::new(),
        wanted: Vec::new(),
    };
    let mut looked = Instant::now();
    loop {
        net.client.run_callbacks();
        // ¿ha comprado (o le han quitado) una familia con el juego abierto?
        if looked.elapsed() >= OWNED_EVERY {
            looked = Instant::now();
            let now = owned(&net.client);
            let mut mine = net.shared.owned.lock().unwrap_or_else(|e| e.into_inner());
            if *mine != now {
                *mine = now.clone();
                drop(mine);
                log(&format!("familias: {}", now.join(", ")));
                net.shared.push(json!({ "t": "owned", "families": now }));
            }
        }
        loop {
            match rx.try_recv() {
                Ok(cmd) => net.command(cmd),
                Err(std::sync::mpsc::TryRecvError::Empty) => break,
                // la app se cierra
                Err(std::sync::mpsc::TryRecvError::Disconnected) => return,
            }
        }
        while let Ok(b) = back_rx.try_recv() {
            net.answer(b);
        }
        let busy = net.pump_host() | net.pump_guests();
        std::thread::sleep(Duration::from_millis(if busy { 1 } else { 4 }));
    }
}

impl Net {
    fn command(&mut self, cmd: Cmd) {
        match cmd {
            Cmd::Host { code, reply } => {
                if let Some(h) = &self.hosting {
                    if h.code == code {
                        let _ = reply.send(HostReply::Ok(h.lobby.raw()));
                        return;
                    }
                    self.unhost();
                }
                // ¿hay ya otra sala de Steam con ese código? (cada app reparte los suyos)
                self.list(&code, Listed::Host { code: code.clone(), reply });
            }
            Cmd::Unhost => self.unhost(),
            Cmd::Find { code, reply } => self.list(&code, Listed::Find(reply)),
            Cmd::Friends { reply } => {
                let _ = reply.send(self.friends());
            }
            Cmd::Invite { friend, reply } => {
                let lobby = self.hosting.as_ref().map(|h| h.lobby).or_else(|| self.guests.first().map(|g| g.lobby));
                let ok = lobby.is_some_and(|l| unsafe {
                    sys::SteamAPI_ISteamMatchmaking_InviteUserToLobby(sys::SteamAPI_SteamMatchmaking_v009(), l.raw(), friend)
                });
                let _ = reply.send(ok);
            }
            Cmd::Connect { lobby, net } => {
                let lobby = LobbyId::from_raw(lobby);
                self.guests.push(Guest { lobby, net, conn: None, connected: false, backlog: Vec::new() });
                let b = self.back.clone();
                self.client.matchmaking().join_lobby(lobby, move |r| {
                    let _ = b.send(Back::Joined { lobby, ok: r.is_ok() });
                });
            }
            Cmd::JoinRequest { lobby } => self.join_requested(LobbyId::from_raw(lobby)),
        }
    }

    fn answer(&mut self, b: Back) {
        match b {
            Back::Listed { lobbies, then: Listed::Find(reply) } => {
                let _ = reply.send(lobbies.first().map(|l| l.raw()));
            }
            Back::Listed { lobbies, then: Listed::Host { code, reply } } => {
                if !lobbies.is_empty() {
                    let _ = reply.send(HostReply::Taken);
                    return;
                }
                let b = self.back.clone();
                self.client.matchmaking().create_lobby(LobbyType::Public, LOBBY_SIZE, move |r| {
                    let _ = b.send(Back::Created { code, lobby: r.ok(), reply });
                });
            }
            Back::Created { code, lobby, reply } => {
                let Some(lobby) = lobby else {
                    log("no se pudo crear la sala de Steam");
                    let _ = reply.send(HostReply::Failed);
                    return;
                };
                let mm = self.client.matchmaking();
                let Ok(socket) = self.client.networking_sockets().create_listen_socket_p2p(PORT, None) else {
                    log("no se pudo abrir la escucha entre jugadores");
                    mm.leave_lobby(lobby);
                    let _ = reply.send(HostReply::Failed);
                    return;
                };
                mm.set_lobby_data(lobby, KEY_CODE, &code);
                mm.set_lobby_data(lobby, "ver", env!("CARGO_PKG_VERSION"));
                log(&format!("sala {code} publicada en Steam ({})", lobby.raw()));
                self.hosting = Some(Hosting { lobby, code, socket });
                let _ = reply.send(HostReply::Ok(lobby.raw()));
            }
            Back::Joined { lobby, ok } => {
                let owner = self.client.matchmaking().lobby_owner(lobby);
                let sockets = self.client.networking_sockets();
                let Some(i) = self.guests.iter().position(|g| g.lobby == lobby && g.conn.is_none()) else {
                    return;
                };
                let conn = (ok && owner != self.me && !owner.is_invalid())
                    .then(|| sockets.connect_p2p(NetworkingIdentity::new_steam_id(owner), PORT, None).ok())
                    .flatten();
                match conn {
                    Some(c) => self.guests[i].conn = Some(c),
                    None => {
                        log(&format!("no se pudo entrar en la sala de Steam {}", lobby.raw()));
                        self.drop_guest(i);
                    }
                }
            }
            Back::JoinRequested(lobby) => self.join_requested(lobby),
            Back::LobbyData(lobby) => {
                let Some(i) = self.wanted.iter().position(|l| *l == lobby) else { return };
                self.wanted.swap_remove(i);
                let Some(code) = self.client.matchmaking().lobby_data(lobby, KEY_CODE) else { return };
                self.shared.push(json!({ "t": "join", "lobby": lobby.raw().to_string(), "code": code }));
            }
        }
    }

    /// Salas de Steam (de cualquier parte del mundo) cuyo código es `code`.
    fn list(&self, code: &str, then: Listed) {
        let mm = self.client.matchmaking();
        mm.add_request_lobby_list_string_filter(StringFilter(LobbyKey::new(KEY_CODE), code, StringFilterKind::Equal));
        mm.set_request_lobby_list_distance_filter(DistanceFilter::Worldwide);
        mm.set_request_lobby_list_result_count_filter(4);
        let b = self.back.clone();
        mm.request_lobby_list(move |r| {
            let _ = b.send(Back::Listed { lobbies: r.unwrap_or_default(), then });
        });
    }

    /// Han aceptado una invitación: hace falta el código de la sala, que va en los datos de la de Steam.
    fn join_requested(&mut self, lobby: LobbyId) {
        if !self.wanted.contains(&lobby) {
            self.wanted.push(lobby);
        }
        unsafe {
            sys::SteamAPI_ISteamMatchmaking_RequestLobbyData(sys::SteamAPI_SteamMatchmaking_v009(), lobby.raw());
        }
    }

    fn unhost(&mut self) {
        self.waiting.clear();
        self.remotes.clear();
        if let Some(h) = self.hosting.take() {
            self.client.matchmaking().leave_lobby(h.lobby);
            log(&format!("sala {} retirada de Steam", h.code));
        }
    }

    fn drop_guest(&mut self, i: usize) {
        let g = self.guests.swap_remove(i);
        // (si otra conexión mía sigue en esa sala de Steam, no se sale)
        if !self.guests.iter().any(|o| o.lobby == g.lobby) {
            self.client.matchmaking().leave_lobby(g.lobby);
        }
    }

    fn friends(&self) -> Vec<Value> {
        let app = self.client.utils().app_id();
        let mut list: Vec<(bool, bool, String, Value)> = self
            .client
            .friends()
            .get_friends(FriendFlags::IMMEDIATE)
            .into_iter()
            .map(|f| {
                let online = !matches!(f.state(), FriendState::Offline);
                let here = f.game_played().is_some_and(|g| g.game.app_id() == app);
                let name = f.name();
                let v = json!({ "id": f.id().raw().to_string(), "name": name, "online": online, "here": here });
                (here, online, name.to_lowercase(), v)
            })
            .collect();
        // primero los que ya están en el juego, luego los conectados, por nombre
        list.sort_by(|a, b| (!a.0, !a.1, &a.2).cmp(&(!b.0, !b.1, &b.2)));
        list.into_iter().take(400).map(|x| x.3).collect()
    }

    /// Lado del anfitrión. Devuelve si ha habido movimiento (para no dormir de más).
    fn pump_host(&mut self) -> bool {
        let Some(h) = &self.hosting else { return false };
        let mut busy = false;
        while let Some(ev) = h.socket.try_receive_event() {
            busy = true;
            match ev {
                ListenSocketEvent::Connecting(req) => self.waiting.push((req, Instant::now())),
                ListenSocketEvent::Connected(e) => {
                    let conn = e.take_connection();
                    self.next_remote += 1;
                    let id = self.next_remote;
                    let _ = conn.set_connection_user_data(id);
                    let (app, net) = pipe();
                    tauri::async_runtime::spawn(handle_link(self.rooms.clone(), TunnelLink(app)));
                    self.remotes.insert(id, Remote { conn, net });
                }
                ListenSocketEvent::Disconnected(e) => {
                    self.remotes.remove(&e.user_data());
                }
            }
        }
        // solo entra quien está en mi sala de Steam (Steam tarda un instante en decírmelo)
        if !self.waiting.is_empty() {
            let members = self.client.matchmaking().lobby_members(h.lobby);
            let room = self.remotes.len() < MAX_REMOTES;
            let mut i = 0;
            while i < self.waiting.len() {
                let who = self.waiting[i].0.remote().steam_id();
                let member = who.is_some_and(|w| members.contains(&w));
                if member && room {
                    let _ = self.waiting.swap_remove(i).0.accept();
                } else if !room || self.waiting[i].1.elapsed() > Duration::from_secs(4) {
                    self.waiting.swap_remove(i).0.reject(NetConnectionEnd::App(AppNetConnectionEnd::generic_normal()), None);
                } else {
                    i += 1;
                }
            }
        }
        let mut gone = Vec::new();
        for (id, r) in self.remotes.iter_mut() {
            match pump(&mut r.conn, &mut r.net) {
                Some(moved) => busy |= moved,
                None => gone.push(*id),
            }
        }
        for id in gone {
            self.remotes.remove(&id);
        }
        busy
    }

    /// Lado del invitado.
    fn pump_guests(&mut self) -> bool {
        let mut busy = false;
        let mut i = 0;
        while i < self.guests.len() {
            let g = &mut self.guests[i];
            let mut alive = !g.net.tx.is_closed();
            if let Some(conn) = g.conn.as_mut() {
                while let Some(ev) = conn.try_receive_event() {
                    match ev.new_state {
                        NetworkingConnectionState::Connected => g.connected = true,
                        NetworkingConnectionState::Connecting | NetworkingConnectionState::FindingRoute => {}
                        _ => alive = false,
                    }
                }
                if alive && g.connected {
                    for data in g.backlog.drain(..) {
                        let _ = conn.send_message(&data, SendFlags::RELIABLE_NO_NAGLE);
                    }
                    match pump(conn, &mut g.net) {
                        Some(moved) => busy |= moved,
                        None => alive = false,
                    }
                }
            }
            if alive && !g.connected {
                // el juego ya manda su «join» mientras la conexión se abre: se guarda
                loop {
                    match g.net.rx.try_recv() {
                        Ok(data) if g.backlog.len() < BACKLOG => g.backlog.push(data),
                        Ok(_) | Err(TryRecvError::Empty) => break,
                        Err(TryRecvError::Disconnected) => {
                            alive = false;
                            break;
                        }
                    }
                }
            }
            if alive {
                i += 1;
            } else {
                self.drop_guest(i);
                busy = true;
            }
        }
        busy
    }
}

/// Mueve los paquetes en los dos sentidos entre una conexión de Steam y su extremo del túnel.
/// `None` cuando alguno de los dos se ha cerrado; si no, si se ha movido algo.
fn pump(conn: &mut NetConnection, net: &mut NetEnd) -> Option<bool> {
    let mut moved = false;
    loop {
        match net.rx.try_recv() {
            Ok(data) => {
                moved = true;
                let _ = conn.send_message(&data, SendFlags::RELIABLE_NO_NAGLE);
            }
            Err(TryRecvError::Empty) => break,
            Err(TryRecvError::Disconnected) => return None,
        }
    }
    for m in conn.receive_messages(64).ok()? {
        moved = true;
        // (1 byte de tipo + el cuerpo: lo más grande no cabe en /mp y se tira aquí mismo)
        if m.data().len() <= MAX_PAYLOAD + 1 && net.tx.send(m.data().to_vec()).is_err() {
            return None;
        }
    }
    Some(moved)
}

// ---------------------------------------------------------------------------------------------
// Rutas HTTP (las llama la página del juego: src/core/net/steamRooms.ts)
// ---------------------------------------------------------------------------------------------

pub fn routes(steam: Steam) -> Router {
    Router::new()
        .route("/steam/host", get(host))
        .route("/steam/unhost", get(unhost))
        .route("/steam/find", get(find))
        .route("/steam/friends", get(friends))
        .route("/steam/invite", get(invite))
        .route("/steam/event", get(event))
        .route("/steam/store", get(store))
        .route("/steam/mp", get(mp))
        .with_state(steam)
}

fn param(uri: &Uri, key: &str) -> Option<String> {
    uri.query()?.split('&').find_map(|kv| {
        let (k, v) = kv.split_once('=')?;
        (k == key).then(|| percent_decode_str(v).decode_utf8_lossy().into_owned())
    })
}

/// Solo la página del juego de este ordenador: el servidor escucha en la red local para las
/// salas, y cualquier otra página abierta en un navegador podría probar suerte con localhost.
fn allowed(s: &Steam, addr: &SocketAddr, uri: &Uri) -> bool {
    addr.ip().is_loopback() && param(uri, "k").is_some_and(|k| k == s.shared.token)
}

fn reply(v: Value) -> Response {
    ([(header::CONTENT_TYPE, "application/json"), (header::CACHE_CONTROL, "no-store")], v.to_string()).into_response()
}

fn room_code(uri: &Uri) -> Option<String> {
    let code = param(uri, "code")?;
    (code.len() <= 8 && !code.is_empty() && code.bytes().all(|b| b.is_ascii_alphanumeric())).then_some(code)
}

async fn host(State(s): State<Steam>, ConnectInfo(addr): ConnectInfo<SocketAddr>, uri: Uri) -> Response {
    if !allowed(&s, &addr, &uri) {
        return StatusCode::FORBIDDEN.into_response();
    }
    let Some(code) = room_code(&uri) else { return StatusCode::BAD_REQUEST.into_response() };
    let (tx, rx) = oneshot::channel();
    let _ = s.tx.send(Cmd::Host { code, reply: tx });
    match tokio::time::timeout(Duration::from_secs(20), rx).await {
        Ok(Ok(HostReply::Ok(lobby))) => reply(json!({ "ok": true, "lobby": lobby.to_string() })),
        Ok(Ok(HostReply::Taken)) => reply(json!({ "ok": false, "taken": true })),
        _ => reply(json!({ "ok": false })),
    }
}

async fn unhost(State(s): State<Steam>, ConnectInfo(addr): ConnectInfo<SocketAddr>, uri: Uri) -> Response {
    if !allowed(&s, &addr, &uri) {
        return StatusCode::FORBIDDEN.into_response();
    }
    let _ = s.tx.send(Cmd::Unhost);
    reply(json!({ "ok": true }))
}

async fn find(State(s): State<Steam>, ConnectInfo(addr): ConnectInfo<SocketAddr>, uri: Uri) -> Response {
    if !allowed(&s, &addr, &uri) {
        return StatusCode::FORBIDDEN.into_response();
    }
    let Some(code) = room_code(&uri) else { return StatusCode::BAD_REQUEST.into_response() };
    let (tx, rx) = oneshot::channel();
    let _ = s.tx.send(Cmd::Find { code, reply: tx });
    let lobby = tokio::time::timeout(Duration::from_secs(20), rx).await.ok().and_then(Result::ok).flatten();
    reply(json!({ "lobby": lobby.map(|l| l.to_string()) }))
}

async fn friends(State(s): State<Steam>, ConnectInfo(addr): ConnectInfo<SocketAddr>, uri: Uri) -> Response {
    if !allowed(&s, &addr, &uri) {
        return StatusCode::FORBIDDEN.into_response();
    }
    let (tx, rx) = oneshot::channel();
    let _ = s.tx.send(Cmd::Friends { reply: tx });
    let list = tokio::time::timeout(Duration::from_secs(10), rx).await.ok().and_then(Result::ok).unwrap_or_default();
    reply(Value::Array(list))
}

async fn invite(State(s): State<Steam>, ConnectInfo(addr): ConnectInfo<SocketAddr>, uri: Uri) -> Response {
    if !allowed(&s, &addr, &uri) {
        return StatusCode::FORBIDDEN.into_response();
    }
    let Some(friend) = param(&uri, "id").and_then(|i| i.parse::<u64>().ok()) else {
        return StatusCode::BAD_REQUEST.into_response();
    };
    let (tx, rx) = oneshot::channel();
    let _ = s.tx.send(Cmd::Invite { friend, reply: tx });
    let ok = tokio::time::timeout(Duration::from_secs(10), rx).await.ok().and_then(Result::ok).unwrap_or(false);
    reply(json!({ "ok": ok }))
}

/// Abre la tienda de Steam en la familia de aparatos que se pide (o en el juego, si esa familia
/// no tiene página propia). La capa de Steam no se dibuja sobre WebView2: se abre en el propio Steam.
async fn store(State(s): State<Steam>, ConnectInfo(addr): ConnectInfo<SocketAddr>, uri: Uri) -> Response {
    if !allowed(&s, &addr, &uri) {
        return StatusCode::FORBIDDEN.into_response();
    }
    let family = param(&uri, "family").unwrap_or_default();
    let id = ids().dlc.iter().find(|(f, id)| *f == family && *id != 0).map_or(app_id(), |(_, id)| *id);
    let ok = open::that(format!("steam://store/{id}")).is_ok();
    reply(json!({ "ok": ok }))
}

/// Espera larga: contesta en cuanto hay un aviso (una invitación aceptada, una familia recién
/// comprada), o `{}` a los 25 s (y el juego vuelve a pedir).
async fn event(State(s): State<Steam>, ConnectInfo(addr): ConnectInfo<SocketAddr>, uri: Uri) -> Response {
    if !allowed(&s, &addr, &uri) {
        return StatusCode::FORBIDDEN.into_response();
    }
    let take = || s.shared.events.lock().unwrap_or_else(|e| e.into_inner()).pop_front();
    if let Some(v) = take() {
        return reply(v);
    }
    let _ = tokio::time::timeout(Duration::from_secs(25), s.shared.notify.notified()).await;
    reply(take().unwrap_or_else(|| json!({})))
}

/// El WebSocket del invitado: lo mismo que /mp, pero al otro lado está la app del anfitrión.
async fn mp(State(s): State<Steam>, ConnectInfo(addr): ConnectInfo<SocketAddr>, uri: Uri, ws: WebSocketUpgrade) -> Response {
    if !allowed(&s, &addr, &uri) {
        return StatusCode::FORBIDDEN.into_response();
    }
    let Some(lobby) = param(&uri, "lobby").and_then(|l| l.parse::<u64>().ok()) else {
        return StatusCode::BAD_REQUEST.into_response();
    };
    ws.max_message_size(MAX_PAYLOAD).max_frame_size(MAX_PAYLOAD).on_upgrade(move |socket| async move {
        let (app, net) = pipe();
        if s.tx.send(Cmd::Connect { lobby, net }).is_ok() {
            pump_ws(socket, app).await;
        }
    })
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn linea_de_ordenes() {
        let a = |s: &str| s.split(' ').map(String::from).collect::<Vec<_>>();
        assert_eq!(connect_lobby(&a("juego.exe +connect_lobby 109775241234567890")), Some(109775241234567890));
        assert_eq!(connect_lobby(&a("juego.exe")), None);
        assert_eq!(connect_lobby(&a("juego.exe +connect_lobby")), None);
        assert_eq!(connect_lobby(&a("juego.exe +connect_lobby x")), None);
    }

    #[test]
    fn numeros_del_juego() {
        let ids = parse_ids(r#"{ "app": 1234560, "depot": 1234561, "dlc": { "gyro": 0, "glider": 1234570 }, "free": ["generic"] }"#);
        assert_eq!(ids.app, 1234560);
        assert_eq!(ids.free, vec!["generic".to_string()]);
        let mut dlc = ids.dlc.clone();
        dlc.sort();
        assert_eq!(dlc, vec![("glider".to_string(), 1234570), ("gyro".to_string(), 0)]);
        // un archivo roto no tumba el juego: se queda con el de pruebas y sin familias aparte
        let broken = parse_ids("{");
        assert_eq!((broken.app, broken.dlc.len(), broken.free.len()), (0, 0, 0));
        // el archivo del repositorio se lee
        assert!(!super::ids().dlc.is_empty());
    }

    /// Una app «con Steam» sin Steam: solo lo que ven las rutas.
    fn fake(owned: &[&str]) -> (Steam, Receiver<Cmd>) {
        let (tx, rx) = channel::<Cmd>();
        let shared = Arc::new(Shared {
            name: "Ana".into(),
            id: 7,
            token: "clave".into(),
            lang: "german".into(),
            owned: Mutex::new(owned.iter().map(|f| f.to_string()).collect()),
            events: Mutex::default(),
            notify: Notify::new(),
        });
        (Steam { tx, shared }, rx)
    }

    /// Petición HTTP a pelo contra el servidor de la prueba: devuelve la respuesta entera.
    async fn get(addr: SocketAddr, path: &str) -> String {
        use tokio::io::{AsyncReadExt, AsyncWriteExt};
        let mut s = tokio::net::TcpStream::connect(addr).await.unwrap();
        s.write_all(format!("GET {path} HTTP/1.1
Host: localhost
Connection: close

").as_bytes()).await.unwrap();
        let mut out = String::new();
        s.read_to_string(&mut out).await.unwrap();
        out
    }

    /// Lo que la página recoge de la app: qué familias tiene el jugador al arrancar y el aviso
    /// cuando compra una con el juego abierto; sin la clave, nada.
    #[tokio::test]
    async fn avisos_para_la_pagina() {
        let (steam, _rx) = fake(&["gyro"]);
        assert_eq!(steam.info()["owned"], json!(["gyro"]));
        assert_eq!(steam.info()["lang"], "german");
        let listener = tokio::net::TcpListener::bind("127.0.0.1:0").await.unwrap();
        let addr = listener.local_addr().unwrap();
        let app = routes(steam.clone());
        tokio::spawn(async move {
            let _ = axum::serve(listener, app.into_make_service_with_connect_info::<SocketAddr>()).await;
        });

        steam.shared.push(json!({ "t": "owned", "families": ["gyro", "glider"] }));
        let r = get(addr, "/steam/event?k=clave").await;
        assert!(r.starts_with("HTTP/1.1 200"), "{r}");
        assert!(r.contains(r#""t":"owned""#) && r.contains("glider"), "{r}");
        // cada aviso se entrega una vez
        assert!(steam.shared.events.lock().unwrap().is_empty());
        // sin clave (otra página abierta en el mismo ordenador): no pasa
        assert!(get(addr, "/steam/event").await.starts_with("HTTP/1.1 403"));
        assert!(get(addr, "/steam/store?family=glider&k=mala").await.starts_with("HTTP/1.1 403"));
        // los avisos sin recoger no crecen sin límite
        for i in 0..20 {
            steam.shared.push(json!({ "t": "join", "n": i }));
        }
        assert_eq!(steam.shared.events.lock().unwrap().len(), MAX_EVENTS);
    }

    #[test]
    fn claves_distintas() {
        let (a, b) = (new_token(), new_token());
        assert_eq!(a.len(), 32);
        assert_ne!(a, b);
    }
}
