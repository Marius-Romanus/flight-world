//! /meteo/locationforecast?lat=…&lon=…[&altitude=…] → https://api.met.no/weatherapi/locationforecast/2.0/complete
//!
//! Tiempo real de la versión de tienda (src/core/menu/metNorway.ts). Las condiciones de MET Norway
//! (https://api.met.no/doc/TermsOfService) piden un User-Agent que identifique la aplicación (la
//! página no lo puede poner), guardar cada respuesta hasta su `Expires` y revalidar con
//! If-Modified-Since, coordenadas con 4 decimales como mucho y aceptar gzip. Este servidor hace de
//! intermediario solo para esa ruta y guarda las respuestas en memoria (tal como llegan, en gzip:
//! las descomprime el WebView). Es lo mismo que `server/meteo.ts`: mantener iguales.

use std::collections::HashMap;
use std::sync::{Mutex, OnceLock};
use std::time::{Duration, Instant};

use axum::http::{header, StatusCode, Uri};
use axum::response::{IntoResponse, Response};
use percent_encoding::percent_decode_str;

const UPSTREAM: &str = "https://api.met.no/weatherapi/locationforecast/2.0/complete";
/// Quién pide: nombre, versión y la página pública del proyecto (sin correos personales).
const USER_AGENT: &str = concat!("FlightWorld/", env!("CARGO_PKG_VERSION"), " (+https://github.com/Marius-Romanus/flight-world)");
const MAX_ENTRIES: usize = 200;

#[derive(Clone)]
struct Entry {
    body: Vec<u8>,
    encoding: Option<String>,
    expires: Instant,
    last_modified: Option<String>,
    stored: Instant,
}

fn cache() -> &'static Mutex<HashMap<String, Entry>> {
    static C: OnceLock<Mutex<HashMap<String, Entry>>> = OnceLock::new();
    C.get_or_init(|| Mutex::new(HashMap::new()))
}

fn client() -> Option<&'static reqwest::Client> {
    static C: OnceLock<Option<reqwest::Client>> = OnceLock::new();
    C.get_or_init(|| {
        // TLS con el mismo proveedor que el actualizador (ring); si ya hay uno instalado, ese vale
        let _ = rustls::crypto::ring::default_provider().install_default();
        reqwest::Client::builder().user_agent(USER_AGENT).timeout(Duration::from_secs(15)).build().ok()
    })
    .as_ref()
}

/// Parámetros válidos ya recortados (como `meteoQuery` en server/meteo.ts): lat y lon con 4
/// decimales y altitud en metros enteros; si algo no cuadra, None.
pub fn query(raw: &str) -> Option<String> {
    let (mut lat, mut lon, mut alt) = (None, None, None);
    for pair in raw.split('&') {
        let (k, v) = pair.split_once('=').unwrap_or((pair, ""));
        let v = percent_decode_str(v).decode_utf8().ok()?;
        let n = || v.trim().parse::<f64>().ok().filter(|x| x.is_finite());
        match k {
            "lat" => lat = Some(n()?),
            "lon" => lon = Some(n()?),
            "altitude" if !v.is_empty() => alt = Some(n()?),
            _ => {}
        }
    }
    let (lat, lon) = (lat?, lon?);
    if lat.abs() > 90.0 || lon.abs() > 180.0 {
        return None;
    }
    // (como toFixed(4) de JavaScript; -0.0000 queda «-0.0000» igual en los dos)
    let mut q = format!("lat={lat:.4}&lon={lon:.4}");
    if let Some(a) = alt {
        if !(-500.0..=9000.0).contains(&a) {
            return None;
        }
        q.push_str(&format!("&altitude={}", a.round() as i64));
    }
    Some(q)
}

/// Segundos desde 1970 de una fecha HTTP («Mon, 07 Dec 2026 19:30:56 GMT»).
fn http_date(s: &str) -> Option<i64> {
    let p: Vec<&str> = s.split_whitespace().collect();
    let [_, day, mon, year, time, _] = p.as_slice() else { return None };
    let d: i64 = day.parse().ok()?;
    let m = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"].iter().position(|x| x == mon)? as i64 + 1;
    let y: i64 = year.parse().ok()?;
    let t: Vec<i64> = time.split(':').map(|x| x.parse().ok()).collect::<Option<_>>()?;
    let [hh, mm, ss] = t.as_slice() else { return None };
    // días desde 1970 (algoritmo de Howard Hinnant)
    let (y2, m2) = if m <= 2 { (y - 1, m + 9) } else { (y, m - 3) };
    let era = y2.div_euclid(400);
    let yoe = y2 - era * 400;
    let doy = (153 * m2 + 2) / 5 + d - 1;
    let doe = yoe * 365 + yoe / 4 - yoe / 100 + doy;
    let days = era * 146097 + doe - 719468;
    Some(days * 86400 + hh * 3600 + mm * 60 + ss)
}

/// Validez de una respuesta: Expires − Date (entre 1 min y 6 h); sin ellas, 30 min.
fn ttl(h: &reqwest::header::HeaderMap) -> Duration {
    let get = |k: reqwest::header::HeaderName| h.get(k).and_then(|v| v.to_str().ok()).and_then(http_date);
    let secs = match (get(reqwest::header::EXPIRES), get(reqwest::header::DATE)) {
        (Some(e), Some(d)) => e - d,
        _ => 30 * 60,
    };
    Duration::from_secs(secs.clamp(60, 6 * 3600) as u64)
}

fn send(e: &Entry) -> Response {
    let mut res = Response::builder()
        .status(StatusCode::OK)
        .header(header::CONTENT_TYPE, "application/json")
        .header(header::CACHE_CONTROL, "no-store")
        .header(header::CONTENT_LENGTH, e.body.len());
    if let Some(enc) = &e.encoding {
        res = res.header(header::CONTENT_ENCODING, enc.as_str());
    }
    res.body(axum::body::Body::from(e.body.clone())).unwrap_or_else(|_| StatusCode::INTERNAL_SERVER_ERROR.into_response())
}

fn store(key: String, e: Entry) {
    let Ok(mut c) = cache().lock() else { return };
    c.insert(key, e);
    // (las más viejas fuera)
    while c.len() > MAX_ENTRIES {
        let Some(oldest) = c.iter().min_by_key(|(_, v)| v.stored).map(|(k, _)| k.clone()) else { break };
        c.remove(&oldest);
    }
}

pub async fn proxy(uri: Uri) -> Response {
    let Some(key) = query(uri.query().unwrap_or("")) else {
        return StatusCode::BAD_REQUEST.into_response();
    };
    let old = cache().lock().ok().and_then(|c| c.get(&key).cloned());
    if let Some(e) = &old {
        if e.expires > Instant::now() {
            return send(e);
        }
    }
    let Some(client) = client() else {
        return (StatusCode::BAD_GATEWAY, "MET Norway: sin cliente HTTP").into_response();
    };
    let mut req = client
        .get(format!("{UPSTREAM}?{key}"))
        .header(reqwest::header::ACCEPT, "application/json")
        .header(reqwest::header::ACCEPT_ENCODING, "gzip");
    if let Some(lm) = old.as_ref().and_then(|e| e.last_modified.clone()) {
        req = req.header(reqwest::header::IF_MODIFIED_SINCE, lm);
    }
    // sin respuesta nueva (sin red, 429, 5xx): la última guardada, aunque haya caducado
    let fail = |status: StatusCode, msg: String| match &old {
        Some(e) => send(e),
        None => (status, msg).into_response(),
    };
    let up = match req.send().await {
        Ok(r) => r,
        Err(e) => return fail(StatusCode::BAD_GATEWAY, format!("MET Norway: {e}")),
    };
    let status = up.status().as_u16();
    let headers = up.headers().clone();
    let last_modified = headers.get(reqwest::header::LAST_MODIFIED).and_then(|v| v.to_str().ok()).map(str::to_string);
    if status == 304 {
        if let Some(mut e) = old.clone() {
            e.expires = Instant::now() + ttl(&headers);
            e.last_modified = last_modified.or(e.last_modified);
            let res = send(&e);
            store(key, e);
            return res;
        }
    }
    if !(200..300).contains(&status) {
        let code = if status == 429 { StatusCode::TOO_MANY_REQUESTS } else { StatusCode::BAD_GATEWAY };
        return fail(code, format!("MET Norway: HTTP {status}"));
    }
    let encoding = headers.get(reqwest::header::CONTENT_ENCODING).and_then(|v| v.to_str().ok()).map(str::to_string);
    let body = match up.bytes().await {
        Ok(b) => b.to_vec(),
        Err(e) => return fail(StatusCode::BAD_GATEWAY, format!("MET Norway: {e}")),
    };
    let now = Instant::now();
    let e = Entry { body, encoding, expires: now + ttl(&headers), last_modified, stored: now };
    let res = send(&e);
    store(key, e);
    res
}

#[cfg(test)]
mod tests {
    use super::{http_date, query};

    #[test]
    fn parametros() {
        assert_eq!(query("lat=40.23456789&lon=-4.0264").as_deref(), Some("lat=40.2346&lon=-4.0264"));
        assert_eq!(query("lat=40.235&lon=-4.0264&altitude=624.6").as_deref(), Some("lat=40.2350&lon=-4.0264&altitude=625"));
        assert_eq!(query("lat=40.235&lon=-4.0264&altitude=").as_deref(), Some("lat=40.2350&lon=-4.0264"));
        assert!(query("lat=91&lon=0").is_none());
        assert!(query("lat=40").is_none());
        assert!(query("lat=x&lon=0").is_none());
        assert!(query("lat=40&lon=0&altitude=99999").is_none());
    }

    #[test]
    fn fechas() {
        // 2026-12-07T19:30:56Z
        assert_eq!(http_date("Mon, 07 Dec 2026 19:30:56 GMT"), Some(1796671856));
        assert_eq!(http_date("Thu, 01 Jan 1970 00:00:00 GMT"), Some(0));
        assert_eq!(http_date("ayer"), None);
    }

    /// Con red: `cargo test -- --ignored met_norway`
    #[tokio::test]
    #[ignore]
    async fn met_norway_real() {
        use axum::http::Uri;
        let res = super::proxy(Uri::from_static("/meteo/locationforecast?lat=40.235&lon=-4.0264&altitude=625")).await;
        assert_eq!(res.status(), 200);
        assert_eq!(res.headers().get(axum::http::header::CONTENT_ENCODING).map(|v| v.to_str().unwrap()), Some("gzip"));
        // la segunda, de la memoria
        let t = std::time::Instant::now();
        let res = super::proxy(Uri::from_static("/meteo/locationforecast?lat=40.2350&lon=-4.0264&altitude=625")).await;
        assert_eq!(res.status(), 200);
        assert!(t.elapsed().as_millis() < 50);
    }
}
