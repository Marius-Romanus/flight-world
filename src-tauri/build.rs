fn main() {
    // Las órdenes propias de la app (xr.rs, games.rs) pasan por la lista de permisos: la página del juego se
    // sirve desde localhost (origen «remoto» para Tauri) y solo llega a ellas con una capacidad.
    tauri_build::try_build(
        tauri_build::Attributes::new()
            .app_manifest(tauri_build::AppManifest::new().commands(&["xr_runtime", "games_list", "games_launch"])),
    )
    .expect("tauri-build");
}
