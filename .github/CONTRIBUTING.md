# Cómo colaborar

**Español** · [English](#contributing)

Gracias por querer echar una mano. Flight World es un proyecto personal, pero cualquier aviso o idea
ayuda a que sus juegos vuelen mejor.

## Si juegas

Los fallos y las sugerencias de un juego van en su página, con sus plantillas: piden la versión, las
coordenadas y lo demás que hace falta para encontrarlo.

- [**Autogiro**](https://github.com/Marius-Romanus/autogiro/issues/new/choose)

Si es sobre un aparato o sobre la física, lo que más vale son datos reales: el manual del aparato,
fichas técnicas, fotos desde varios ángulos o vídeos de vuelo. Las prestaciones de cada aparato se
contrastan con datos reales, así que una idea con fuente llega antes.

## Avisar de un fallo en el código

Si falla al arrancarlo desde aquí, al compilarlo o en las pruebas, abre un issue en este repositorio
con la plantilla [**Fallo en el código**](https://github.com/Marius-Romanus/flight-world/issues/new/choose):
el commit, el juego (edición), cómo lo arrancas y lo que sale en la consola.

## Cambiar el código

Antes de ponerte con algo grande, **abre un issue para hablarlo** con la plantilla
[**Propuesta para el código**](https://github.com/Marius-Romanus/flight-world/issues/new/choose): así no
trabajas en algo que choque con lo que ya está en marcha. Los arreglos pequeños puedes mandarlos directamente.

### Arrancarlo

Necesitas [Node.js](https://nodejs.org/) 24 o más nuevo.

```sh
npm install
npm run dev
```

Se abre en <http://localhost:5173>. El escenario gratis (ortofoto y relieve) funciona sin nada más.
Para probar el 3D de Google, crea un archivo `.env.local` con tu clave:

```sh
VITE_GOOGLE_MAPS_API_KEY=tu-clave
```

La aplicación de escritorio se compila con [Tauri](https://tauri.app/) (`npm run app:build`), que
necesita además Rust. Para probar cambios no hace falta: con el navegador basta.

### Dónde va cada cosa

- `src/core/`: lo común a todos los juegos (el mundo, los gráficos, el tiempo, la red, el tráfico, los menús).
- `src/families/<familia>/`: lo propio de cada familia de aparatos (`gyro`, `glider`, `ultralight`): modelo de
  vuelo, fichas, colores, piloto simulado y ejercicios de la escuela. Sus modelos, en `public/models/<familia>/`.
- El núcleo no importa nada de una familia (lo que necesita lo recibe por `src/core/family.ts`):
  `npm run typecheck` lo comprueba.

### Antes de mandar el pull request

- `npm run typecheck` sin errores.
- Si tocas la **física** de un aparato: `npm run fdm-test:all`, y explica de dónde salen los datos nuevos.
- Si tocas los **accidentes**: `npm run crash-test`.
- Si tocas el **multijugador**: `npm run mp-test`.
- Los textos que ve el jugador van **en español y en inglés** (`src/core/i18n.ts`).
- Los comentarios van en español, como el resto del proyecto; los nombres del código (variables, funciones, tipos), en inglés.
- Una captura o un vídeo si el cambio se ve.

### Licencia

El proyecto usa la licencia [PolyForm Noncommercial 1.0.0](../LICENSE). Al mandar un pull request
aceptas que tu aportación se publique con esa misma licencia.

---

# Contributing

Thanks for wanting to help! Bug reports and suggestions are welcome in English too. If you play, use
the game's own templates ([Autogiro](https://github.com/Marius-Romanus/autogiro/issues/new/choose)); this
repository's [templates](https://github.com/Marius-Romanus/flight-world/issues/new/choose) are for the
code: bugs when running from source, building or testing, and proposals for changes.

For code changes, please open an issue first for anything big. To run it you need Node.js 24+:
`npm install`, then `npm run dev` and open <http://localhost:5173>. Before a pull request, run
`npm run typecheck` (plus `npm run fdm-test:all` for flight physics, `npm run crash-test` for crashes and
`npm run mp-test` for multiplayer), and add any player-facing text in both Spanish and English
(`src/core/i18n.ts`). Code comments are in Spanish; identifiers (variables, functions, types) are in English. Shared code lives in `src/core/` and each aircraft family
(`gyro`, `glider`, `ultralight`) in `src/families/<family>/`; the core never imports from a family
(`npm run typecheck` checks it).

By submitting a pull request you agree that your contribution is published under the project's
[PolyForm Noncommercial 1.0.0](../LICENSE) license.
