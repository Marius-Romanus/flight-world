//! Túnel de las salas por una red que solo lleva paquetes de bytes (la de Steam: steam.rs).
//!
//! Sustituye al túnel de Cloudflare de la versión libre. El juego no se entera: sigue hablando
//! por WebSocket con el servidor local de SU app, y la app se encarga del resto.
//!
//!   invitado:  página ──WebSocket──▶ /steam/mp de su app ──`pump_ws`──▶ red
//!   anfitrión: red ──`TunnelLink`──▶ `rooms::handle_link` (el mismo servidor de salas de /mp)
//!
//! Aquí no hay nada de Steam: solo los dos extremos y el formato de los paquetes, para poder
//! probarlo sin Steam (ruta `/tunnel-test` de las pruebas de server.rs).
//!
//! Paquete = 1 byte de tipo (`T` texto, `B` binario) + el cuerpo del mensaje de WebSocket.

use axum::body::Bytes;
use axum::extract::ws::{Message, Utf8Bytes, WebSocket};
use tokio::sync::mpsc::{unbounded_channel, UnboundedReceiver, UnboundedSender};

use crate::rooms::{Link, MAX_PAYLOAD};

const TEXT: u8 = b'T';
const BINARY: u8 = b'B';

/// Mensaje de WebSocket → paquete. `None` para lo que no viaja (ping, pong, cierre).
pub fn encode(m: &Message) -> Option<Vec<u8>> {
    let (kind, body): (u8, &[u8]) = match m {
        Message::Text(t) => (TEXT, t.as_bytes()),
        Message::Binary(b) => (BINARY, b),
        _ => return None,
    };
    let mut out = Vec::with_capacity(body.len() + 1);
    out.push(kind);
    out.extend_from_slice(body);
    Some(out)
}

/// Paquete → mensaje de WebSocket. `None` si está mal formado o pasa del tamaño de /mp.
pub fn decode(data: &[u8]) -> Option<Message> {
    let (&kind, body) = data.split_first()?;
    if body.len() > MAX_PAYLOAD {
        return None;
    }
    match kind {
        TEXT => Some(Message::Text(Utf8Bytes::from(std::str::from_utf8(body).ok()?))),
        BINARY => Some(Message::Binary(Bytes::copy_from_slice(body))),
        _ => None,
    }
}

/// Extremo de la app (tareas de tokio): lo que se envía sale a la red, lo que llega viene de ella.
pub struct AppEnd {
    tx: UnboundedSender<Vec<u8>>,
    rx: UnboundedReceiver<Vec<u8>>,
}

/// Extremo de la red (el hilo de Steam): `rx` es lo que hay que mandar, `tx` lo que ha llegado.
/// Cuando la app suelta su extremo, `tx` queda cerrado y `rx` da «desconectado».
pub struct NetEnd {
    pub tx: UnboundedSender<Vec<u8>>,
    pub rx: UnboundedReceiver<Vec<u8>>,
}

pub fn pipe() -> (AppEnd, NetEnd) {
    let (to_net, from_app) = unbounded_channel();
    let (to_app, from_net) = unbounded_channel();
    (AppEnd { tx: to_net, rx: from_net }, NetEnd { tx: to_app, rx: from_app })
}

/// Lado del anfitrión: un jugador que entra por la red, visto por las salas como un cliente más.
pub struct TunnelLink(pub AppEnd);

impl Link for TunnelLink {
    const HEARTBEAT: bool = false;
    async fn recv(&mut self) -> Option<Message> {
        loop {
            let data = self.0.rx.recv().await?;
            // (un paquete que no se entiende se ignora, como hace /mp con un mensaje raro)
            if let Some(m) = decode(&data) {
                return Some(m);
            }
        }
    }
    async fn send(&mut self, m: Message) -> bool {
        match encode(&m) {
            Some(data) => self.0.tx.send(data).is_ok(),
            None => !self.0.tx.is_closed(),
        }
    }
}

/// Lado del invitado: une el WebSocket de su página con la red hasta que uno de los dos se cierra.
pub async fn pump_ws(mut socket: WebSocket, mut app: AppEnd) {
    loop {
        tokio::select! {
            msg = socket.recv() => match msg {
                Some(Ok(Message::Close(_))) | Some(Err(_)) | None => break,
                Some(Ok(m)) => {
                    if let Some(data) = encode(&m) {
                        if app.tx.send(data).is_err() {
                            break;
                        }
                    }
                }
            },
            data = app.rx.recv() => match data {
                Some(data) => {
                    if let Some(m) = decode(&data) {
                        if socket.send(m).await.is_err() {
                            break;
                        }
                    }
                }
                // la red se ha cortado: se cierra el WebSocket y el juego reintenta por su cuenta
                None => break,
            },
        }
    }
    let _ = socket.send(Message::Close(None)).await;
}

#[cfg(test)]
pub mod tests {
    use super::*;

    #[test]
    fn ida_y_vuelta() {
        let t = Message::Text(Utf8Bytes::from("{\"t\":\"create\"}"));
        let b = Message::Binary(Bytes::from_static(&[1, 2, 3]));
        assert!(matches!(decode(&encode(&t).unwrap()), Some(Message::Text(x)) if x.as_str() == "{\"t\":\"create\"}"));
        assert!(matches!(decode(&encode(&b).unwrap()), Some(Message::Binary(x)) if x[..] == [1, 2, 3]));
        assert!(encode(&Message::Ping(Default::default())).is_none());
        assert!(decode(&[]).is_none());
        assert!(decode(b"Xhola").is_none());
        assert!(decode(&[TEXT, 0xff, 0xfe]).is_none());
        let mut big = vec![BINARY];
        big.resize(MAX_PAYLOAD + 2, 0);
        assert!(decode(&big).is_none());
    }

    /// Una «red» de mentira entre dos extremos, para probar el túnel entero sin Steam.
    pub async fn relay(mut a: NetEnd, mut b: NetEnd) {
        loop {
            tokio::select! {
                x = a.rx.recv() => match x {
                    Some(x) => if b.tx.send(x).is_err() { break },
                    None => break,
                },
                x = b.rx.recv() => match x {
                    Some(x) => if a.tx.send(x).is_err() { break },
                    None => break,
                },
            }
        }
    }
}
