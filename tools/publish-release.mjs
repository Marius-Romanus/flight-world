// Último paso de .github/workflows/build-edition.yml (corre en GitHub, no en local):
// sube a la release de la etiqueta lo que han compilado los trabajos de Windows y Linux, con
// nombres fijos (Autogiro-Setup.exe, Autogiro-Linux.AppImage/.deb/.rpm, para que
// .../releases/latest/download/<nombre> sea un enlace permanente a la última versión), y el
// latest.json firmado que leen las apps instaladas (src-tauri/src/updates.rs).
//
//   node tools/publish-release.mjs <carpeta>   (la de actions/download-artifact: windows/, linux/)
//
// Variables: TAG (vX.Y.Z), GITHUB_REPOSITORY (dueño/repo del JUEGO, que es donde se publica: el
// código está en flight-world y la etiqueta se crea allí al publicar), GH_TOKEN. Notas en
// release-notes.md. Con DRAFT=1 es una prueba: publica un borrador «prueba-vX.Y.Z» que no ve
// nadie y no toca la última versión.
// Sin el instalador de Windows no publica nada; sin los paquetes de Linux publica solo Windows.

import { copyFileSync, existsSync, readFileSync, readdirSync, statSync, writeFileSync } from 'node:fs'
import { basename, join } from 'node:path'
import { execFileSync } from 'node:child_process'

const { version } = JSON.parse(readFileSync('package.json', 'utf8'))
/** nombre del juego tal como lo pone Tauri a los paquetes */
const product = JSON.parse(readFileSync('src-tauri/tauri.conf.json', 'utf8')).productName
const draft = process.env.DRAFT === '1'
const repo = process.env.GITHUB_REPOSITORY
if (!repo) throw new Error('Falta GITHUB_REPOSITORY (el repositorio del juego)')
if (!draft && process.env.TAG !== `v${version}`)
  throw new Error(`La etiqueta ${process.env.TAG} no coincide con la versión de package.json (${version})`)
const tag = draft ? `prueba-v${version}` : process.env.TAG

const root = process.argv[2] ?? 'bundles'
const files = existsSync(root) ? readdirSync(root, { recursive: true }).map((f) => join(root, String(f))) : []

/** El paquete compilado (nombre de Tauri con la versión) y su firma, o null si no está. */
function built(name) {
  const file = files.find((f) => basename(f) === name)
  return file && existsSync(`${file}.sig`) ? file : null
}

/** [plataformas de latest.json, archivo compilado, nombre fijo en la release] */
const packages = [
  [['windows-x86_64'], built(`${product}_${version}_x64-setup.exe`), `${product}-Setup.exe`],
  // el AppImage también es lo que reciben las instalaciones de Linux sin tipo conocido
  [['linux-x86_64', 'linux-x86_64-appimage'], built(`${product}_${version}_amd64.AppImage`), `${product}-Linux.AppImage`],
  [['linux-x86_64-deb'], built(`${product}_${version}_amd64.deb`), `${product}-Linux.deb`],
  [['linux-x86_64-rpm'], built(`${product}-${version}-1.x86_64.rpm`), `${product}-Linux.rpm`],
]
for (const [, file, name] of packages) {
  if (!file && name.endsWith('.exe')) throw new Error(`No encuentro el instalador de Windows ni su .sig en ${root}`)
  if (!file) console.log(`::warning::No está ${name} (¿falló la compilación de Linux?): la release sale sin él`)
}
const ready = packages.filter(([, file]) => file)

const download = (name) => `https://github.com/${repo}/releases/download/${tag}/${name}`
const mb = {}
for (const [, file, name] of ready) {
  copyFileSync(file, name)
  mb[name] = (statSync(name).size / 2 ** 20).toFixed(0)
}

const notes = existsSync('release-notes.md') ? readFileSync('release-notes.md', 'utf8').trim() : ''

const platforms = {}
for (const [keys, file, name] of ready) {
  const entry = { signature: readFileSync(`${file}.sig`, 'utf8').trim(), url: download(name) }
  for (const k of keys) platforms[k] = entry
}
writeFileSync('latest.json', JSON.stringify({ version, notes, pub_date: new Date().toISOString(), platforms }, null, 2))

const exe = `${product}-Setup.exe`
const appimage = `${product}-Linux.AppImage`
const deb = `${product}-Linux.deb`
const rpm = `${product}-Linux.rpm`
const has = (name) => name in mb
const others = (es) =>
  [has(deb) && `[.deb](${download(deb)}) (Ubuntu, Debian, Mint…)`, has(rpm) && `[.rpm](${download(rpm)}) (Fedora, openSUSE…)`]
    .filter(Boolean)
    .join(es ? ' y ' : ' and ')

const linuxEs = !has(appimage)
  ? ''
  : `
### [🐧 ${product} para Linux · for Linux](${download(appimage)})

AppImage de ${mb[appimage]} MB para cualquier Linux de 64 bits reciente (Ubuntu 22.04, Debian 12, Fedora 36 o más nuevos): descárgalo, dale permiso de ejecución (*clic derecho → Propiedades → Permitir ejecutar como programa*, o \`chmod +x ${appimage}\`) y ábrelo con doble clic. Se actualiza solo.${others(true) ? `\nTambién en paquete ${others(true)}, que piden tu contraseña al instalarse y al actualizarse.` : ''}
`
const linuxEn = !has(appimage)
  ? ''
  : `
**Linux:** a ${mb[appimage]} MB [AppImage](${download(appimage)}) for any recent 64-bit Linux (Ubuntu 22.04, Debian 12, Fedora 36 or newer): download it, make it executable (*right click → Properties → Allow executing as program*, or \`chmod +x ${appimage}\`) and double-click it. It updates itself.${others(false) ? ` Also available as ${others(false)} packages, which ask for your password when installing and updating.` : ''}
`

const body = `${notes || 'Mejoras y correcciones.'}

## Descargar · Download

### [⬇️ ${product} para Windows · for Windows](${download(exe)})

Instalador de ${mb[exe]} MB para Windows 10 y 11, sin permisos de administrador. El juego está en español e inglés. Necesita Internet (el paisaje se descarga en directo) y va mejor con una tarjeta gráfica dedicada.

- **¿Ya lo tienes instalado?** Al abrir el juego te ofrecerá actualizarse solo.
- **La primera vez** Windows puede avisar con «Windows protegió su PC» porque el instalador no está firmado: pulsa *Más información → Ejecutar de todas formas*.
- **F11** pone la pantalla completa.
${linuxEs}
<details>
<summary><b>English</b></summary>

${mb[exe]} MB installer for Windows 10 and 11, no administrator rights needed. The game is in English and Spanish (the release notes above are in Spanish). It needs an Internet connection (the scenery is downloaded as you fly) and works best with a dedicated graphics card.

- **Already installed?** The game will offer to update itself when you open it.
- **The first time** Windows may show “Windows protected your PC” because the installer isn't signed: click *More info → Run anyway*.
- **F11** toggles full screen.
${linuxEn}
</details>

<sub>Hecho con ❤️ por [Mario](https://creativecode.es/) · [☕ Invítame a un café](https://ko-fi.com/mario_creativecode)</sub>
`
writeFileSync('release-body.md', body)

const assets = [...ready.map(([, , name]) => name), 'latest.json']
// siempre con --repo: la carpeta es una copia de flight-world, y la release va al repositorio del juego
const gh = (...args) => execFileSync('gh', [...args, '--repo', repo], { stdio: 'inherit' })
let exists = true
try {
  execFileSync('gh', ['release', 'view', tag, '--repo', repo], { stdio: 'ignore' })
} catch {
  exists = false
}
const title = `${product} ${version}`
if (draft) {
  // prueba: un borrador aparte, que se rehace entero cada vez (nunca es la última versión)
  if (exists) gh('release', 'delete', tag, '--yes')
  gh('release', 'create', tag, ...assets, '--title', `PRUEBA · ${title}`, '--notes-file', 'release-body.md', '--draft')
} else if (exists) {
  // volver a lanzar el flujo sobre la misma etiqueta: se reemplazan los archivos
  gh('release', 'edit', tag, '--title', title, '--notes-file', 'release-body.md', '--latest')
  gh('release', 'upload', tag, ...assets, '--clobber')
} else {
  // la etiqueta se crea aquí, en el repositorio del juego (la del código está en flight-world)
  gh('release', 'create', tag, ...assets, '--title', title, '--notes-file', 'release-body.md', '--latest')
}
console.log(`${draft ? 'Borrador de prueba' : 'Publicada'}: https://github.com/${repo}/releases/tag/${tag}`)
