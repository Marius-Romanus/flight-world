//! Los juegos de Flight World descargados de GitHub (Autogiro, Planeador…) se conocen entre sí.
//!
//! Cada juego es una app aparte, con su instalador y sus actualizaciones. Para que la portada «elige tu
//! juego» (src/core/menu/gamesUi.ts) sepa cuáles hay en el ordenador y pueda pasar de uno a otro:
//!
//! - **Lista común.** Cada juego, al abrirse, se apunta en `FlightWorld/juegos.json`, dentro de la
//!   carpeta de datos del usuario (`%LOCALAPPDATA%` en Windows, `~/Library/Application Support` en Mac,
//!   `~/.local/share` en Linux): su edición, su nombre, su versión y lo que hay que abrir para lanzarlo.
//!   La ruta se vuelve a escribir cada vez, así que si se mueve el juego (una AppImage) se corrige sola.
//!   Uno que se ha instalado y nunca se ha abierto se busca donde lo deja su instalador (`probe`).
//! - **Cambiar de juego.** Se abre el otro y este se cierra. Antes se deja en `FlightWorld/traspaso.json`
//!   lo que conviene llevarse (idioma, mandos, nombre de piloto, ajustes generales: lo elige la página,
//!   src/core/handoff.ts) y el otro lo recoge al arrancar (`take_handoff`), si es reciente.
//!
//! La página solo puede pedir lanzar un juego por su edición: la ruta la pone siempre esta app (la de la
//! lista o la de su instalador), nunca la página. En la compilación de Steam no hace nada: ahí todos los
//! juegos van dentro de la misma app.
//!
//! Para probar: `FLIGHTWORLD_JUEGOS=<carpeta>` cambia la carpeta de la lista y el traspaso. Una
//! compilación de depuración sin esa variable no se apunta en la lista (no tapa al juego instalado).

use std::path::{Path, PathBuf};
use std::process::Command;
use std::time::{SystemTime, UNIX_EPOCH};

use serde_json::{json, Map, Value};
use tauri::{AppHandle, Manager, Runtime};

const LIST: &str = "juegos.json";
const HANDOFF: &str = "traspaso.json";
/// Lo lleva el juego que se abre desde la portada de otro: recoge el traspaso y no saca la portada.
pub const FROM_ARG: &str = "--desde-otro-juego";
/// Un traspaso más viejo que esto ya no es de este cambio de juego.
const HANDOFF_SECS: u64 = 120;
/// Lo más que se lleva un traspaso (los ajustes ocupan unos pocos KB).
const HANDOFF_MAX: usize = 256 * 1024;

fn dir<R: Runtime>(app: &AppHandle<R>) -> Option<PathBuf> {
    if let Some(d) = std::env::var_os("FLIGHTWORLD_JUEGOS") {
        return Some(PathBuf::from(d));
    }
    app.path().local_data_dir().ok().map(|d| d.join("FlightWorld"))
}

fn now() -> u64 {
    SystemTime::now().duration_since(UNIX_EPOCH).map(|d| d.as_secs()).unwrap_or(0)
}

fn read_json(p: &Path) -> Value {
    std::fs::read(p).ok().and_then(|b| serde_json::from_slice(&b).ok()).unwrap_or(Value::Null)
}

/// Escribe entero o nada (otro juego puede estar leyéndolo a la vez).
fn write_json(p: &Path, v: &Value) -> std::io::Result<()> {
    if let Some(d) = p.parent() {
        std::fs::create_dir_all(d)?;
    }
    let tmp = p.with_extension(format!("{}.tmp", std::process::id()));
    std::fs::write(&tmp, serde_json::to_vec_pretty(v).unwrap_or_default())?;
    std::fs::rename(&tmp, p)
}

/// Identificador de edición (src/editions.ts): minúsculas, cifras y guiones.
fn valid_id(s: &str) -> bool {
    !s.is_empty() && s.len() <= 32 && s.bytes().all(|b| b.is_ascii_lowercase() || b.is_ascii_digit() || b == b'-')
}

/// Nombre de un juego (el de su instalador): letras, cifras y espacios; nada que salga de su carpeta.
fn valid_name(s: &str) -> bool {
    !s.is_empty() && s.len() <= 40 && s.chars().all(|c| c.is_alphanumeric() || c == ' ' || c == '-')
}

/// Lo que hay que abrir para volver a lanzar esta copia del juego.
fn this_launcher() -> Option<PathBuf> {
    // (una AppImage se monta en otra carpeta cada vez: la de verdad la dice esta variable)
    #[cfg(target_os = "linux")]
    if let Some(p) = std::env::var_os("APPIMAGE") {
        return Some(PathBuf::from(p));
    }
    let exe = std::env::current_exe().ok()?;
    // (en Mac, la app entera: `Autogiro.app`)
    #[cfg(target_os = "macos")]
    if let Some(app) = exe.ancestors().find(|p| p.extension().is_some_and(|e| e == "app")) {
        return Some(app.to_path_buf());
    }
    Some(exe)
}

/// Dónde deja su instalador un juego que aún no se ha abierto nunca.
fn probe(name: &str) -> Option<PathBuf> {
    if !valid_name(name) {
        return None;
    }
    #[cfg(windows)]
    {
        // NSIS, para el usuario: %LOCALAPPDATA%\<Nombre>\<programa>.exe (con uninstall.exe al lado)
        let base = PathBuf::from(std::env::var_os("LOCALAPPDATA")?).join(name);
        let mut exes: Vec<PathBuf> = std::fs::read_dir(&base)
            .ok()?
            .flatten()
            .map(|e| e.path())
            .filter(|p| p.extension().is_some_and(|e| e.eq_ignore_ascii_case("exe")))
            .filter(|p| !p.file_name().is_some_and(|f| f.to_string_lossy().to_lowercase().starts_with("uninstall")))
            .collect();
        exes.sort();
        exes.into_iter().next()
    }
    #[cfg(target_os = "macos")]
    {
        let home = std::env::var_os("HOME").map(PathBuf::from);
        let places = [Some(PathBuf::from("/Applications")), home.map(|h| h.join("Applications"))];
        places.into_iter().flatten().map(|d| d.join(format!("{name}.app"))).find(|p| p.is_dir())
    }
    // (Linux: la AppImage puede estar en cualquier sitio; se conoce al abrirla una vez)
    #[cfg(not(any(windows, target_os = "macos")))]
    None
}

fn entries(list: &Value) -> Map<String, Value> {
    list.get("juegos").and_then(Value::as_object).cloned().unwrap_or_default()
}

/// Lo que hay que abrir para lanzar esa edición: la de la lista si sigue ahí; si no, la de su instalador.
fn launcher_of(list: &Value, id: &str, name: &str) -> Option<PathBuf> {
    let listed = entries(list)
        .get(id)
        .and_then(|e| e.get("exe"))
        .and_then(Value::as_str)
        .map(PathBuf::from)
        .filter(|p| p.exists());
    listed.or_else(|| probe(name))
}

/// Del objeto de la página: `{ id, name }`.
fn id_name(v: &Value) -> Option<(String, String)> {
    let id = v.get("id")?.as_str()?.to_string();
    let name = v.get("name")?.as_str()?.to_string();
    (valid_id(&id) && valid_name(&name)).then_some((id, name))
}

/// La portada pregunta qué juegos hay: se apunta este (`me`: `{ id, name, version }`) y dice cuáles de
/// `known` (`[{ id, name }]`, las demás ediciones) están instalados.
#[tauri::command]
pub fn games_list<R: Runtime>(app: AppHandle<R>, me: Value, known: Value) -> Result<Value, String> {
    if cfg!(feature = "steam") {
        return Err("no en Steam".into());
    }
    let dir = dir(&app).ok_or("sin carpeta de datos")?;
    let path = dir.join(LIST);
    let mut list = read_json(&path);
    let register = !cfg!(debug_assertions) || std::env::var_os("FLIGHTWORLD_JUEGOS").is_some();
    if let (Some((id, name)), Some(exe), true) = (id_name(&me), this_launcher(), register) {
        let version = me.get("version").and_then(Value::as_str).unwrap_or("").chars().take(32).collect::<String>();
        let mut all = entries(&list);
        all.insert(
            id,
            json!({ "name": name, "version": version, "exe": exe.to_string_lossy(), "seen": now() }),
        );
        list = json!({ "juegos": all });
        if let Err(e) = write_json(&path, &list) {
            eprintln!("[juegos] no se ha podido escribir {}: {e}", path.display());
        }
    }
    let all = entries(&list);
    let out: Vec<Value> = known
        .as_array()
        .map(|a| a.as_slice())
        .unwrap_or_default()
        .iter()
        .filter_map(id_name)
        .map(|(id, name)| {
            let installed = launcher_of(&list, &id, &name).is_some();
            let version = all.get(&id).and_then(|e| e.get("version")).cloned().unwrap_or(Value::Null);
            json!({ "id": id, "installed": installed, "version": version })
        })
        .collect();
    Ok(Value::Array(out))
}

/// Abre el juego de esa edición (`game`: `{ id, name }`) con lo que se lleva (`shared`) y cierra este.
#[tauri::command]
pub fn games_launch<R: Runtime>(app: AppHandle<R>, game: Value, shared: Value) -> Result<(), String> {
    if cfg!(feature = "steam") {
        return Err("no en Steam".into());
    }
    let (id, name) = id_name(&game).ok_or("juego desconocido")?;
    let dir = dir(&app).ok_or("sin carpeta de datos")?;
    let target = launcher_of(&read_json(&dir.join(LIST)), &id, &name).ok_or_else(|| format!("{name} no está instalado"))?;
    let shared = if shared.to_string().len() <= HANDOFF_MAX { shared } else { Value::Null };
    if let Err(e) = write_json(&dir.join(HANDOFF), &json!({ "to": id, "at": now(), "shared": shared })) {
        eprintln!("[juegos] traspaso sin guardar: {e}");
    }
    launch(&target).map_err(|e| format!("no se ha podido abrir {name}: {e}"))?;
    // (si el otro ya estaba abierto, su propia copia única lo trae al frente; este se cierra igual)
    app.exit(0);
    Ok(())
}

fn launch(target: &Path) -> std::io::Result<()> {
    #[cfg(target_os = "macos")]
    if target.extension().is_some_and(|e| e == "app") {
        return Command::new("open").arg("-a").arg(target).arg("--args").arg(FROM_ARG).spawn().map(|_| ());
    }
    let mut cmd = Command::new(target);
    cmd.arg(FROM_ARG);
    if let Some(d) = target.parent() {
        cmd.current_dir(d);
    }
    cmd.spawn().map(|_| ())
}

/// Al arrancar: si lo ha abierto otro juego, lo que este le ha dejado (`{ to, shared }`, que la página
/// solo aplica si `to` es su edición). Se borra al leerlo. Si no, `null`.
pub fn take_handoff<R: Runtime>(app: &AppHandle<R>) -> Value {
    if cfg!(feature = "steam") || !std::env::args().any(|a| a == FROM_ARG) {
        return Value::Null;
    }
    let Some(path) = dir(app).map(|d| d.join(HANDOFF)) else { return Value::Null };
    let v = read_json(&path);
    let _ = std::fs::remove_file(&path);
    let fresh = v.get("at").and_then(Value::as_u64).is_some_and(|at| now().saturating_sub(at) <= HANDOFF_SECS);
    if !fresh {
        // (abierto desde otro juego, pero sin nada que llevarse: tampoco saca la portada)
        return json!({ "to": null, "shared": null });
    }
    json!({ "to": v.get("to").cloned().unwrap_or(Value::Null), "shared": v.get("shared").cloned().unwrap_or(Value::Null) })
}
