// Prepara lo que se sube a Steam: compila el juego de Steam (edición «flightworld», versión de tienda,
// app con el SDK de Steam) y deja en steam/build/ la carpeta de contenido y los guiones de SteamPipe.
//
//   node tools/steam-build.mjs                 compila y monta steam/build/
//   node tools/steam-build.mjs --skip-build    solo vuelve a montar la carpeta con lo ya compilado
//   node tools/steam-build.mjs --voices        mete además las seis voces de la radio (unos 435 MB más)
//
// Lo que sale (steam/build/, fuera del repositorio):
//   content/FlightWorld.exe        la app (Tauri) con el servidor del juego y Steam dentro
//   content/steam_api64.dll        la biblioteca de Steam que la app necesita a su lado
//   content/dist/                  el juego compilado (lo que sirve la app a su ventana)
//   content/dist/voices/           solo con --voices: las voces de la radio, para no bajarlas al jugar
//   content/redist/ + installscript.vdf   solo si has dejado el instalador de WebView2 en steam/redist/
//                                  (ver abajo): Steam lo lanza antes de la primera partida
//   app_build_<juego>.vdf          guion de subida: `steamcmd +login <cuenta> +run_app_build <ruta> +quit`
//   output/                        registros y caché de SteamPipe (lo llena steamcmd)
//
// Los números del juego están en src-tauri/steam-ids.json (los da Valve al crear el juego en Steamworks). Con
// `app` a 0 se compila con el juego de pruebas de Valve (480): sirve para probar, no para subir.
// `depot` a 0 es `app + 1` (el depósito que Steam crea por defecto); `dlc` es el número del contenido
// descargable de cada familia (a 0, la familia va incluida en el juego base); `free`, los aparatos que se
// vuelan sin tener su familia, por su identificador del catálogo.
// Solo Windows por ahora.
//
// WebView2 (el motor de la ventana del juego) viene con Windows 11 y con cualquier Windows 10 al día,
// pero puede faltar en un Windows 10 sin actualizar. Si dejas en steam/redist/ el instalador pequeño
// de Microsoft (MicrosoftEdgeWebview2Setup.exe, «Evergreen Bootstrapper», de
// https://developer.microsoft.com/microsoft-edge/webview2/), el guion lo mete en lo que se sube con un
// guion de instalación de Steam que lo lanza en silencio una vez. Sin ese archivo, no se añade nada.
import { spawnSync } from 'node:child_process'
import { cpSync, createWriteStream, existsSync, mkdirSync, readdirSync, readFileSync, renameSync, rmSync, statSync, writeFileSync } from 'node:fs'
import { homedir } from 'node:os'
import { join, resolve } from 'node:path'
import { Readable } from 'node:stream'
import { pipeline } from 'node:stream/promises'
import { fileURLToPath } from 'node:url'

const root = resolve(fileURLToPath(new URL('..', import.meta.url)))
const skipBuild = process.argv.includes('--skip-build')
const withVoices = process.argv.includes('--voices')
const EDITION = 'flightworld'
const EXE = 'FlightWorld.exe'

const fail = (msg) => {
  console.error(`\n✗ ${msg}`)
  process.exit(1)
}
const step = (msg) => console.log(`\n— ${msg}`)

if (process.platform !== 'win32') fail('Por ahora la versión de Steam solo se prepara en Windows.')

const ids = JSON.parse(readFileSync(join(root, 'src-tauri/steam-ids.json'), 'utf8'))
const pkg = JSON.parse(readFileSync(join(root, 'package.json'), 'utf8'))
const app = Number(ids.app) || 0
const depot = Number(ids.depot) || (app ? app + 1 : 0)

// --- 1. compilar -------------------------------------------------------------------------------
if (!skipBuild) {
  step(`Compilando Flight World ${pkg.version} para Steam (juego ${app || '480, el de pruebas'})`)
  // `tauri build` lanza antes `npm run build`, que hereda la edición y la tienda de aquí
  const r = spawnSync('npx', ['tauri', 'build', '--no-bundle', '--features', 'steam', '--config', 'src-tauri/tauri.steam.conf.json'], {
    cwd: root,
    stdio: 'inherit',
    shell: true,
    env: { ...process.env, VITE_EDITION: EDITION, VITE_STORE: 'steam' },
  })
  if (r.status !== 0) fail('La compilación ha fallado (mira arriba).')
}

// --- 2. montar la carpeta de contenido ------------------------------------------------------------
step('Montando steam/build/content')
const target = process.env.CARGO_TARGET_DIR ? resolve(process.env.CARGO_TARGET_DIR) : join(root, 'src-tauri/target')
const exe = join(target, 'release/autogiro.exe')
const dist = join(root, 'dist')
if (!existsSync(exe)) fail(`No está la app compilada: ${exe}`)
if (!existsSync(join(dist, 'index.html'))) fail(`No está el juego compilado: ${dist}`)
const html = readFileSync(join(dist, 'index.html'), 'utf8')
if (!html.includes('<title>Flight World')) fail('El dist/ que hay no es el de la edición de Steam: vuelve a lanzarlo sin --skip-build.')
// (la app tiene que ser posterior al juego: si no, es de otra compilación)
if (statSync(exe).mtimeMs < statSync(join(dist, 'index.html')).mtimeMs - 3600_000) fail('La app compilada es más vieja que el juego: vuelve a lanzarlo sin --skip-build.')

/** La biblioteca de Steam de la versión del SDK con que se ha compilado (la trae la caja `steamworks-sys`). */
function steamDll() {
  const lock = readFileSync(join(root, 'src-tauri/Cargo.lock'), 'utf8')
  const version = /name = "steamworks-sys"\s+version = "([^"]+)"/.exec(lock)?.[1]
  if (!version) fail('No encuentro steamworks-sys en src-tauri/Cargo.lock.')
  const registry = join(process.env.CARGO_HOME ?? join(homedir(), '.cargo'), 'registry/src')
  for (const index of existsSync(registry) ? readdirSync(registry) : []) {
    const dll = join(registry, index, `steamworks-sys-${version}`, 'lib/steam/redistributable_bin/win64/steam_api64.dll')
    if (existsSync(dll)) return dll
  }
  fail(`No encuentro steam_api64.dll de steamworks-sys ${version} en ${registry}.`)
}

const out = join(root, 'steam/build')
const content = join(out, 'content')
rmSync(content, { recursive: true, force: true })
mkdirSync(content, { recursive: true })
mkdirSync(join(out, 'output'), { recursive: true })
cpSync(exe, join(content, EXE))
cpSync(steamDll(), join(content, 'steam_api64.dll'))
cpSync(dist, join(content, 'dist'), { recursive: true })

// WebView2 para quien no lo tenga (opcional: solo si el instalador está en steam/redist/)
const WEBVIEW2 = 'MicrosoftEdgeWebview2Setup.exe'
const INSTALL_SCRIPT = 'installscript.vdf'
const webview2 = join(root, 'steam/redist', WEBVIEW2)
const withWebview2 = existsSync(webview2)
if (withWebview2) {
  mkdirSync(join(content, 'redist'), { recursive: true })
  cpSync(webview2, join(content, 'redist', WEBVIEW2))
  // Steam apunta en esa clave del registro que ya lo ha lanzado (si acaba con código 0) y no repite
  writeFileSync(
    join(content, INSTALL_SCRIPT),
    `"InstallScript"
{
	"Run Process"
	{
		"WebView2"
		{
			"HasRunKey"		"HKEY_LOCAL_MACHINE\\\\Software\\\\Valve\\\\Steam\\\\Apps\\\\${app || 480}"
			"Process 1"		"%INSTALLDIR%\\\\redist\\\\${WEBVIEW2}"
			"Command 1"		"/silent /install"
			"NoCleanUp"		"1"
		}
	}
}
`,
  )
}

// Voces de la radio dentro del juego (opcional: --voices). Sin esto, cada voz se baja de Hugging Face
// la primera vez que hace falta (tts.worker.ts); con esto van en lo que se sube y la radio habla desde
// el primer vuelo, también sin conexión. Se guardan en steam/voices/ para no bajarlas cada vez.
if (withVoices) {
  step('Voces de la radio')
  const src = readFileSync(join(root, 'src/core/airtraffic/voice/voices.ts'), 'utf8')
  const base = { V1: /const V1 = '([^']+)'/.exec(src)?.[1], PINNED: /const PINNED = '([^']+)'/.exec(src)?.[1] }
  /** `PINNED + 'es/…'` → la URL entera (sin extensión) */
  const url = (expr) => {
    const m = /(V1|PINNED) \+ '([^']+)'/.exec(expr ?? '')
    return m && base[m[1]] ? base[m[1]] + m[2] : null
  }
  // las de la versión de tienda: la inglesa es `STORE_EN`, las demás están en la tabla `VOICES`
  const voices = { en: url(/const STORE_EN[^=]*= \{ url: ([^,]+),/.exec(src)?.[1]) }
  for (const lang of ['es', 'pt', 'it', 'fr', 'de']) voices[lang] = url(new RegExp(`^\\s*${lang}: \\{ url: ([^,]+),`, 'm').exec(src)?.[1])
  const cache = join(root, 'steam/voices')
  mkdirSync(cache, { recursive: true })
  mkdirSync(join(content, 'dist/voices'), { recursive: true })
  for (const [lang, from] of Object.entries(voices)) {
    if (!from) fail(`No encuentro la voz de «${lang}» en src/core/airtraffic/voice/voices.ts.`)
    for (const ext of ['.onnx.json', '.onnx']) {
      // (el nombre guardado lleva la voz: si voices.ts cambia de voz, se baja la nueva)
      const kept = join(cache, decodeURIComponent(from.slice(from.lastIndexOf('/') + 1)) + ext)
      if (!existsSync(kept)) {
        process.stdout.write(`  bajando ${lang}${ext}… `)
        const res = await fetch(from + ext)
        if (!res.ok || !res.body) fail(`No se ha podido bajar ${from + ext} (${res.status}).`)
        await pipeline(Readable.fromWeb(res.body), createWriteStream(kept + '.part'))
        renameSync(kept + '.part', kept)
        console.log(`${Math.round(statSync(kept).size / 1048576)} MB`)
      }
      cpSync(kept, join(content, 'dist/voices', lang + ext))
    }
  }
  console.log(`  seis voces en dist/voices → ${sizeMb(join(content, 'dist/voices'))} MB`)
}

/** Tamaño de una carpeta, en MB. */
function sizeMb(dir) {
  let bytes = 0
  const walk = (d) => {
    for (const e of readdirSync(d, { withFileTypes: true })) {
      const p = join(d, e.name)
      if (e.isDirectory()) walk(p)
      else bytes += statSync(p).size
    }
  }
  walk(dir)
  return Math.round(bytes / 1048576)
}
console.log(`  ${EXE} + steam_api64.dll + dist/${withWebview2 ? ' + instalador de WebView2' : ''} → ${sizeMb(content)} MB`)
if (!withWebview2) console.log(`  (sin instalador de WebView2: no está steam/redist/${WEBVIEW2}; solo hace falta para Windows 10 sin actualizar)`)

// --- 3. repaso: servicios que la versión de tienda no usa ---------------------------------------------
// Solo avisa: un nombre puede quedar en el código sin que se use (la prueba de verdad es mirar la red
// con el juego en marcha). Si sale alguno, compruébalo.
const UNUSED = ['arcgisonline.com', 'api.open-meteo.com', 'nominatim.openstreetmap.org', 'openinframap.org', 'ko-fi.com', 'fonts.googleapis.com', 'fonts.gstatic.com']
const hits = new Map()
const scan = (d) => {
  for (const e of readdirSync(d, { withFileTypes: true })) {
    const p = join(d, e.name)
    if (e.isDirectory()) scan(p)
    else if (/\.(js|html|css)$/.test(e.name)) {
      const text = readFileSync(p, 'utf8')
      for (const host of UNUSED) if (text.includes(host)) hits.set(host, [...(hits.get(host) ?? []), p.slice(content.length + 1)])
    }
  }
}
scan(join(content, 'dist'))
if (hits.size) {
  console.log('\n  ⚠ Nombres de servicios que la versión de tienda no usa y aparecen en el juego compilado:')
  for (const [host, files] of hits) console.log(`    ${host}  (${files.slice(0, 3).join(', ')}${files.length > 3 ? '…' : ''})`)
} else console.log('  Ningún servicio de la versión libre en el juego compilado.')

// --- 4. guion de SteamPipe ---------------------------------------------------------------------------
if (!app) {
  console.log(`
✓ Carpeta lista para probar: ${join(content, EXE)}
  (con Steam abierto; usa el juego de pruebas 480)

  Falta el número del juego en src-tauri/steam-ids.json para escribir el guion de subida.`)
  process.exit(0)
}
const vdf = `"AppBuild"
{
	"AppID" "${app}"
	"Desc" "Flight World ${pkg.version}"
	"ContentRoot" "content"
	"BuildOutput" "output"
	"Depots"
	{
		"${depot}"
		{
			"FileMapping"
			{
				"LocalPath" "*"
				"DepotPath" "."
				"recursive" "1"
			}${withWebview2 ? `
			"InstallScript" "${INSTALL_SCRIPT}"` : ''}
		}
	}
}
`
const script = join(out, `app_build_${app}.vdf`)
writeFileSync(script, vdf)
console.log(`
✓ Listo para subir: juego ${app}, depósito ${depot}, versión ${pkg.version}

  steamcmd +login <tu cuenta de Steamworks> +run_app_build "${script}" +quit

  (steamcmd te pide la contraseña y el código de Steam Guard: eso lo tecleas tú)
  Después, en Steamworks › SteamPipe › Builds, pon la compilación en la rama «default».`)
