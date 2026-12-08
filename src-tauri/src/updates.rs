//! Actualizaciones automáticas: al abrir la app mira si en GitHub hay una versión más nueva
//! (latest.json de la última release, firmado con la clave de `TAURI_SIGNING_PRIVATE_KEY`,
//! ver .github/workflows/release.yml). Si la hay, lo pregunta; si se acepta, descarga el
//! instalador, lo ejecuta con barra de progreso y vuelve a abrir el juego ya actualizado.

use std::time::Duration;

use tauri::AppHandle;
use tauri_plugin_dialog::{DialogExt, MessageDialogButtons, MessageDialogKind};
use tauri_plugin_updater::UpdaterExt;

type Error = Box<dyn std::error::Error + Send + Sync>;

/// Lanza la comprobación en segundo plano (no en las compilaciones de desarrollo).
pub fn check_in_background(app: AppHandle) {
    if cfg!(debug_assertions) || std::env::var_os("AUTOGIRO_NO_UPDATE").is_some() {
        return;
    }
    tauri::async_runtime::spawn(async move {
        // que el juego arranque primero; sin conexión, simplemente no pasa nada
        tokio::time::sleep(Duration::from_secs(4)).await;
        if let Err(e) = check(&app).await {
            log(&format!("no se pudo comprobar si hay versión nueva: {e}"));
        }
    });
}

async fn check(app: &AppHandle) -> Result<(), Error> {
    let Some(update) = app.updater()?.check().await? else { return Ok(()) };
    log(&format!("versión nueva {} disponible (esta es la {})", update.version, update.current_version));
    let lang = lang();
    // las novedades en su idioma (latest.json trae «notes_i18n» desde la 2.0.0); si no están en el
    // suyo, en inglés, y si tampoco, las de siempre (en español)
    let translated = update.raw_json.get("notes_i18n").and_then(|n| {
        n.get(lang)
            .or_else(|| if lang == "es" { None } else { n.get("en") })
            .and_then(|v| v.as_str())
            .map(str::to_string)
    });
    let mut notes = translated.or_else(|| update.body.clone()).unwrap_or_default().trim().to_string();
    if notes.chars().count() > 700 {
        notes = notes.chars().take(700).collect::<String>() + "…";
    }
    let t = texts(lang);
    let title = t.title.to_string();
    let text = t
        .ask
        .replace("{current}", &update.current_version)
        .replace("{new}", &update.version)
        .replace("{notes}", &notes);
    let (ok, later) = (t.ok, t.later);

    let (tx, rx) = tokio::sync::oneshot::channel();
    app.dialog()
        .message(text.replace("\n\n\n\n", "\n\n"))
        .title(title)
        .kind(MessageDialogKind::Info)
        .buttons(MessageDialogButtons::OkCancelCustom(ok.into(), later.into()))
        .show(move |yes| {
            let _ = tx.send(yes);
        });
    if !rx.await.unwrap_or(false) {
        return Ok(());
    }

    // en Windows esto ejecuta el instalador (modo pasivo: solo barra de progreso) y cierra la app;
    // el instalador la vuelve a abrir al terminar. En Linux reemplaza el AppImage (o instala el
    // .deb/.rpm pidiendo la contraseña) y en Mac sustituye Autogiro.app por la del .app.tar.gz;
    // en los dos casos vuelve aquí, así que el juego se reinicia él mismo
    match update.download_and_install(|_, _| {}, || {}).await {
        Ok(()) => {
            if !cfg!(windows) {
                app.restart();
            }
        }
        Err(e) => {
            let msg = texts(lang).failed.replace("{e}", &e.to_string());
            app.dialog().message(msg).title("Autogiro").kind(MessageDialogKind::Error).show(|_| {});
        }
    }
    Ok(())
}

/// Mismo criterio que el juego (detectLang en src/core/i18n.ts): español, catalán, gallego o
/// euskera → es; portugués, italiano, francés o alemán → el suyo; cualquier otro → en.
fn lang() -> &'static str {
    let locale = sys_locale::get_locale().unwrap_or_default().to_lowercase();
    match locale.split(['-', '_']).next().unwrap_or("") {
        "es" | "ca" | "gl" | "eu" => "es",
        "pt" => "pt",
        "it" => "it",
        "fr" => "fr",
        "de" => "de",
        _ => "en",
    }
}

/// Textos de los avisos en un idioma. En `ask` van {current}, {new} y {notes}; en `failed`, {e}.
struct Texts {
    title: &'static str,
    ask: &'static str,
    ok: &'static str,
    later: &'static str,
    failed: &'static str,
}

fn texts(lang: &str) -> Texts {
    match lang {
        "es" => Texts {
            title: "Hay una versión nueva de Autogiro",
            ask: "Tienes la {current} y ya está la {new}.\n\n{notes}\n\n¿Actualizar ahora? Se descarga, se instala sola y el juego se vuelve a abrir.",
            ok: "Actualizar ahora",
            later: "Más tarde",
            failed: "No se pudo actualizar: {e}\n\nPuedes descargar la versión nueva desde GitHub.",
        },
        "pt" => Texts {
            title: "Há uma versão nova do Autogiro",
            ask: "Tens a {current} e já saiu a {new}.\n\n{notes}\n\nAtualizar agora? Descarrega-se, instala-se sozinha e o jogo volta a abrir.",
            ok: "Atualizar agora",
            later: "Mais tarde",
            failed: "Não foi possível atualizar: {e}\n\nPodes descarregar a versão nova no GitHub.",
        },
        "it" => Texts {
            title: "È uscita una nuova versione di Autogiro",
            ask: "Hai la {current} ed è uscita la {new}.\n\n{notes}\n\nAggiornare adesso? Si scarica, si installa da sola e il gioco si riapre.",
            ok: "Aggiorna adesso",
            later: "Più tardi",
            failed: "Aggiornamento non riuscito: {e}\n\nPuoi scaricare la nuova versione da GitHub.",
        },
        "fr" => Texts {
            title: "Une nouvelle version d’Autogiro est disponible",
            ask: "Vous avez la {current} et la {new} est sortie.\n\n{notes}\n\nMettre à jour maintenant ? Elle se télécharge, s’installe toute seule et le jeu se rouvre.",
            ok: "Mettre à jour",
            later: "Plus tard",
            failed: "La mise à jour a échoué : {e}\n\nVous pouvez télécharger la nouvelle version sur GitHub.",
        },
        "de" => Texts {
            title: "Eine neue Version von Autogiro ist da",
            ask: "Du hast {current}, und {new} ist erschienen.\n\n{notes}\n\nJetzt aktualisieren? Sie wird heruntergeladen, installiert sich selbst und das Spiel startet neu.",
            ok: "Jetzt aktualisieren",
            later: "Später",
            failed: "Die Aktualisierung ist fehlgeschlagen: {e}\n\nDu kannst die neue Version von GitHub herunterladen.",
        },
        _ => Texts {
            title: "A new version of Autogiro is available",
            ask: "You have {current} and {new} is out.\n\n{notes}\n\nUpdate now? It downloads, installs itself and the game opens again.",
            ok: "Update now",
            later: "Later",
            failed: "The update failed: {e}\n\nYou can download the new version from GitHub.",
        },
    }
}

fn log(msg: &str) {
    use std::io::Write;
    let _ = writeln!(std::io::stderr(), "[actualizar] {msg}");
}
