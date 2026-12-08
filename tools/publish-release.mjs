// Último paso de .github/workflows/build-edition.yml (corre en GitHub, no en local):
// sube a la release de la etiqueta lo que han compilado los trabajos de Windows, Mac y Linux, con
// nombres fijos (Autogiro-Setup.exe, Autogiro-Mac.dmg, Autogiro-Linux.AppImage/.deb/.rpm, para que
// .../releases/latest/download/<nombre> sea un enlace permanente a la última versión), y el
// latest.json firmado que leen las apps instaladas (src-tauri/src/updates.rs).
//
//   node tools/publish-release.mjs <carpeta>   (la de actions/download-artifact: windows/, macos/, linux/)
//
// Variables: TAG (vX.Y.Z), GITHUB_REPOSITORY (dueño/repo del JUEGO, que es donde se publica: el
// código está en flight-world y la etiqueta se crea allí al publicar), GH_TOKEN. Notas en
// release-notes.md (el mensaje de la etiqueta): primero en español y después, si las hay, en los
// demás idiomas, cada uno tras una línea «[en]», «[pt]», «[it]», «[fr]» o «[de]» (ver tools/release.mjs). Con DRAFT=1 es una prueba: publica un borrador «prueba-vX.Y.Z» que no ve
// nadie y no toca la última versión.
// Sin el instalador de Windows no publica nada; sin lo de Mac o lo de Linux publica lo demás.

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
  // Mac: una sola app para Apple Silicon e Intel; el actualizador sustituye la app entera por la del .tar.gz
  [
    ['darwin-aarch64', 'darwin-x86_64', 'darwin-aarch64-app', 'darwin-x86_64-app'],
    built(`${product}.app.tar.gz`),
    `${product}-Mac.app.tar.gz`,
  ],
  // el AppImage también es lo que reciben las instalaciones de Linux sin tipo conocido
  [['linux-x86_64', 'linux-x86_64-appimage'], built(`${product}_${version}_amd64.AppImage`), `${product}-Linux.AppImage`],
  [['linux-x86_64-deb'], built(`${product}_${version}_amd64.deb`), `${product}-Linux.deb`],
  [['linux-x86_64-rpm'], built(`${product}-${version}-1.x86_64.rpm`), `${product}-Linux.rpm`],
]
for (const [, file, name] of packages) {
  if (!file && name.endsWith('.exe')) throw new Error(`No encuentro el instalador de Windows ni su .sig en ${root}`)
  if (!file) console.log(`::warning::No está ${name} (¿falló la compilación de Mac o de Linux?): la release sale sin él`)
}
const ready = packages.filter(([, file]) => file)

// el .dmg de Mac es solo para descargar (no lleva .sig: las actualizaciones usan el .app.tar.gz)
const dmgFile = files.find((f) => basename(f) === `${product}_${version}_universal.dmg`)
const dmg = `${product}-Mac.dmg`
if (!dmgFile) console.log(`::warning::No está ${dmg} (¿falló la compilación de Mac?): la release sale sin él`)

const download = (name) => `https://github.com/${repo}/releases/download/${tag}/${name}`
const mb = {}
for (const [file, name] of [...ready.map(([, f, n]) => [f, n]), ...(dmgFile ? [[dmgFile, dmg]] : [])]) {
  copyFileSync(file, name)
  mb[name] = (statSync(name).size / 2 ** 20).toFixed(0)
}

/** Las notas por idioma: lo que va antes del primer «[xx]» es el español. */
const notesByLang = { es: '' }
{
  let lang = 'es'
  const text = existsSync('release-notes.md') ? readFileSync('release-notes.md', 'utf8') : ''
  for (const line of text.split(/\r?\n/)) {
    const m = /^\[(en|pt|it|fr|de)\]\s*$/.exec(line.trim())
    if (m) lang = m[1]
    else notesByLang[lang] = `${notesByLang[lang] ?? ''}${line}\n`
  }
  for (const k of Object.keys(notesByLang)) notesByLang[k] = notesByLang[k].trim()
  for (const k of Object.keys(notesByLang)) if (!notesByLang[k]) delete notesByLang[k]
}
const notes = notesByLang.es ?? ''

const platforms = {}
for (const [keys, file, name] of ready) {
  const entry = { signature: readFileSync(`${file}.sig`, 'utf8').trim(), url: download(name) }
  for (const k of keys) platforms[k] = entry
}
// «notes» en español es lo que enseñan las apps hasta la 1.6.0; las nuevas (src-tauri/src/updates.rs)
// buscan antes su idioma en «notes_i18n»
writeFileSync(
  'latest.json',
  JSON.stringify({ version, notes, notes_i18n: notesByLang, pub_date: new Date().toISOString(), platforms }, null, 2),
)

const exe = `${product}-Setup.exe`
const appimage = `${product}-Linux.AppImage`
const deb = `${product}-Linux.deb`
const rpm = `${product}-Linux.rpm`
const has = (name) => name in mb

/** La parte fija de la página de la release (descarga e instalación), en cada idioma del juego. */
const T = {
  es: {
    name: 'Español',
    installer: (size) => `Instalador de ${size} MB para Windows 10 y 11, sin permisos de administrador.`,
    langs: 'El juego está en español, inglés, portugués, italiano, francés y alemán.',
    net: 'Necesita Internet (el paisaje se descarga en directo) y va mejor con una tarjeta gráfica dedicada.',
    installed: '**¿Ya lo tienes instalado?** Al abrir el juego te ofrecerá actualizarse solo.',
    first:
      '**La primera vez** Windows puede avisar con «Windows protegió su PC» porque el instalador no está firmado: pulsa *Más información → Ejecutar de todas formas*.',
    f11: '**F11** pone la pantalla completa.',
    mac: (size) =>
      `Imagen de disco de ${size} MB para macOS 12 o más nuevo, en Mac con chip de Apple (M1 o posterior) o con Intel: ábrela y arrastra ${product} a *Aplicaciones*. Se actualiza sola.`,
    macFirst:
      `**La primera vez** el Mac dice que no puede comprobar que ${product} no tenga software malicioso, porque la app no está firmada por Apple: cierra el aviso (sin moverla a la papelera), ve a *Ajustes del Sistema → Privacidad y seguridad*, baja hasta el final y pulsa *Abrir igualmente*. Solo hace falta una vez.`,
    appimage: (size, file) =>
      `AppImage de ${size} MB para cualquier Linux de 64 bits reciente (Ubuntu 22.04, Debian 12, Fedora 36 o más nuevos): descárgalo, dale permiso de ejecución (*clic derecho → Propiedades → Permitir ejecutar como programa*, o \`chmod +x ${file}\`) y ábrelo con doble clic. Se actualiza solo.`,
    pkgs: (list) => `También en paquete ${list}, que piden tu contraseña al instalarse y al actualizarse.`,
    and: ' y ',
    noNotes: '',
  },
  en: {
    name: 'English',
    installer: (size) => `${size} MB installer for Windows 10 and 11, no administrator rights needed.`,
    langs: 'The game is in English, Spanish, Portuguese, Italian, French and German.',
    net: 'It needs an Internet connection (the scenery is downloaded as you fly) and works best with a dedicated graphics card.',
    installed: '**Already installed?** The game will offer to update itself when you open it.',
    first:
      "**The first time** Windows may show “Windows protected your PC” because the installer isn't signed: click *More info → Run anyway*.",
    f11: '**F11** toggles full screen.',
    mac: (size) =>
      `A ${size} MB disk image for macOS 12 or newer, on Macs with Apple silicon (M1 or later) or Intel: open it and drag ${product} to *Applications*. It updates itself.`,
    macFirst:
      `**The first time** the Mac says it can't verify that ${product} is free of malware, because the app isn't signed by Apple: close the message (don't move it to the Trash), go to *System Settings → Privacy & Security*, scroll to the bottom and click *Open Anyway*. You only need to do this once.`,
    appimage: (size, file) =>
      `A ${size} MB AppImage for any recent 64-bit Linux (Ubuntu 22.04, Debian 12, Fedora 36 or newer): download it, make it executable (*right click → Properties → Allow executing as program*, or \`chmod +x ${file}\`) and double-click it. It updates itself.`,
    pkgs: (list) => `Also available as ${list} packages, which ask for your password when installing and updating.`,
    and: ' and ',
    noNotes: 'The release notes above are in Spanish.',
  },
  pt: {
    name: 'Português',
    installer: (size) => `Instalador de ${size} MB para Windows 10 e 11, sem permissões de administrador.`,
    langs: 'O jogo está em português, espanhol, inglês, italiano, francês e alemão.',
    net: 'Precisa de Internet (o cenário descarrega-se enquanto voas) e funciona melhor com uma placa gráfica dedicada.',
    installed: '**Já o tens instalado?** Ao abrir o jogo, ele oferece-se para se atualizar sozinho.',
    first:
      '**Da primeira vez** o Windows pode mostrar «O Windows protegeu o computador» porque o instalador não está assinado: clica em *Mais informações → Executar mesmo assim*.',
    f11: '**F11** põe o ecrã inteiro.',
    mac: (size) =>
      `Imagem de disco de ${size} MB para macOS 12 ou mais recente, em Mac com chip da Apple (M1 ou posterior) ou Intel: abre-a e arrasta o ${product} para *Aplicações*. Atualiza-se sozinho.`,
    macFirst:
      `**Da primeira vez** o Mac diz que não consegue verificar que o ${product} não tem software malicioso, porque a aplicação não está assinada pela Apple: fecha o aviso (sem a mover para o lixo), vai a *Definições do Sistema → Privacidade e segurança*, desce até ao fim e clica em *Abrir mesmo assim*. Só é preciso uma vez.`,
    appimage: (size, file) =>
      `AppImage de ${size} MB para qualquer Linux de 64 bits recente (Ubuntu 22.04, Debian 12, Fedora 36 ou mais recente): descarrega-o, torna-o executável (*botão direito → Propriedades → Permitir executar o ficheiro como programa*, ou \`chmod +x ${file}\`) e faz duplo clique. Atualiza-se sozinho.`,
    pkgs: (list) => `Também há pacotes ${list}, que pedem a tua palavra-passe ao instalar e ao atualizar.`,
    and: ' e ',
    noNotes: 'As novidades acima estão em espanhol.',
  },
  it: {
    name: 'Italiano',
    installer: (size) => `Programma di installazione da ${size} MB per Windows 10 e 11, senza permessi di amministratore.`,
    langs: 'Il gioco è in italiano, spagnolo, inglese, portoghese, francese e tedesco.',
    net: 'Serve una connessione a Internet (lo scenario si scarica mentre voli) e va meglio con una scheda grafica dedicata.',
    installed: '**Ce l’hai già installato?** Quando apri il gioco ti proporrà di aggiornarsi da solo.',
    first:
      '**La prima volta** Windows potrebbe mostrare «Windows ha protetto il PC» perché il programma di installazione non è firmato: fai clic su *Ulteriori informazioni → Esegui comunque*.',
    f11: '**F11** attiva lo schermo intero.',
    mac: (size) =>
      `Immagine disco da ${size} MB per macOS 12 o più recente, su Mac con chip Apple (M1 o successivo) o Intel: aprila e trascina ${product} in *Applicazioni*. Si aggiorna da sola.`,
    macFirst:
      `**La prima volta** il Mac dice che non può verificare che ${product} sia privo di malware, perché l'app non è firmata da Apple: chiudi l'avviso (senza spostarla nel cestino), vai in *Impostazioni di Sistema → Privacy e sicurezza*, scorri fino in fondo e fai clic su *Apri comunque*. Basta farlo una volta.`,
    appimage: (size, file) =>
      `AppImage da ${size} MB per qualsiasi Linux a 64 bit recente (Ubuntu 22.04, Debian 12, Fedora 36 o più recente): scaricala, rendila eseguibile (*tasto destro → Proprietà → Consenti l'esecuzione del file come programma*, oppure \`chmod +x ${file}\`) e fai doppio clic. Si aggiorna da sola.`,
    pkgs: (list) => `Ci sono anche i pacchetti ${list}, che chiedono la password durante l'installazione e gli aggiornamenti.`,
    and: ' e ',
    noNotes: 'Le novità qui sopra sono in spagnolo.',
  },
  fr: {
    name: 'Français',
    installer: (size) => `Installateur de ${size} Mo pour Windows 10 et 11, sans droits d'administrateur.`,
    langs: 'Le jeu est en français, espagnol, anglais, portugais, italien et allemand.',
    net: 'Il faut une connexion Internet (le paysage se télécharge pendant le vol) et il tourne mieux avec une carte graphique dédiée.',
    installed: '**Déjà installé ?** À l’ouverture, le jeu vous proposera de se mettre à jour tout seul.',
    first:
      '**La première fois**, Windows peut afficher « Windows a protégé votre ordinateur » parce que l’installateur n’est pas signé : cliquez sur *Informations complémentaires → Exécuter quand même*.',
    f11: '**F11** passe en plein écran.',
    mac: (size) =>
      `Image disque de ${size} Mo pour macOS 12 ou plus récent, sur Mac avec puce Apple (M1 ou ultérieure) ou Intel : ouvrez-la et faites glisser ${product} dans *Applications*. Elle se met à jour toute seule.`,
    macFirst:
      `**La première fois**, le Mac indique qu'il ne peut pas vérifier l'absence de logiciel malveillant dans ${product}, car l'app n'est pas signée par Apple : fermez le message (sans la placer dans la corbeille), allez dans *Réglages Système → Confidentialité et sécurité*, descendez tout en bas et cliquez sur *Ouvrir quand même*. Une seule fois suffit.`,
    appimage: (size, file) =>
      `AppImage de ${size} Mo pour tout Linux 64 bits récent (Ubuntu 22.04, Debian 12, Fedora 36 ou plus récent) : téléchargez-la, rendez-la exécutable (*clic droit → Propriétés → Autoriser l'exécution du fichier comme un programme*, ou \`chmod +x ${file}\`) et double-cliquez dessus. Elle se met à jour toute seule.`,
    pkgs: (list) => `Il existe aussi des paquets ${list}, qui demandent votre mot de passe à l'installation et lors des mises à jour.`,
    and: ' et ',
    noNotes: 'Les nouveautés ci-dessus sont en espagnol.',
  },
  de: {
    name: 'Deutsch',
    installer: (size) => `Installationsprogramm mit ${size} MB für Windows 10 und 11, ohne Administratorrechte.`,
    langs: 'Das Spiel gibt es auf Deutsch, Spanisch, Englisch, Portugiesisch, Italienisch und Französisch.',
    net: 'Es braucht eine Internetverbindung (die Landschaft wird beim Fliegen geladen) und läuft am besten mit einer eigenen Grafikkarte.',
    installed: '**Schon installiert?** Beim Öffnen bietet das Spiel an, sich selbst zu aktualisieren.',
    first:
      '**Beim ersten Mal** zeigt Windows vielleicht „Der Computer wurde durch Windows geschützt“, weil das Installationsprogramm nicht signiert ist: Klick auf *Weitere Informationen → Trotzdem ausführen*.',
    f11: '**F11** schaltet auf Vollbild.',
    mac: (size) =>
      `Disk-Image mit ${size} MB für macOS 12 oder neuer, auf Macs mit Apple-Chip (M1 oder neuer) oder Intel: öffnen und ${product} in *Programme* ziehen. Es aktualisiert sich selbst.`,
    macFirst:
      `**Beim ersten Mal** meldet der Mac, dass er nicht überprüfen kann, ob ${product} frei von Schadsoftware ist, weil die App nicht von Apple signiert ist: Meldung schließen (nicht in den Papierkorb legen), *Systemeinstellungen → Datenschutz & Sicherheit* öffnen, ganz nach unten scrollen und *Dennoch öffnen* klicken. Das ist nur einmal nötig.`,
    appimage: (size, file) =>
      `AppImage mit ${size} MB für jedes aktuelle 64-Bit-Linux (Ubuntu 22.04, Debian 12, Fedora 36 oder neuer): herunterladen, ausführbar machen (*Rechtsklick → Eigenschaften → Ausführen der Datei als Programm erlauben* oder \`chmod +x ${file}\`) und doppelklicken. Es aktualisiert sich selbst.`,
    pkgs: (list) => `Es gibt auch ${list}-Pakete; die fragen beim Installieren und Aktualisieren nach deinem Passwort.`,
    and: ' und ',
    noNotes: 'Die Neuigkeiten oben sind auf Spanisch.',
  },
}

const packagesList = (t) =>
  [has(deb) && `[.deb](${download(deb)}) (Ubuntu, Debian, Mint…)`, has(rpm) && `[.rpm](${download(rpm)}) (Fedora, openSUSE…)`]
    .filter(Boolean)
    .join(t.and)

/** Instrucciones de Windows, Mac y Linux en un idioma; `links` pone los enlaces de descarga delante. */
function install(t, links) {
  const mac = !has(dmg)
    ? ''
    : `
${links ? `**[🍎 Mac](${download(dmg)})** · ` : ''}${t.mac(mb[dmg])}

- ${t.macFirst}
`
  const linux = !has(appimage)
    ? ''
    : `
${links ? `**[🐧 Linux](${download(appimage)})** · ` : ''}${t.appimage(mb[appimage], appimage)}${packagesList(t) ? ` ${t.pkgs(packagesList(t))}` : ''}
`
  return `${links ? `**[⬇️ Windows](${download(exe)})** · ` : ''}${t.installer(mb[exe])} ${t.langs} ${t.net}

- ${t.installed}
- ${t.first}
- ${t.f11}
${mac}${linux}`
}

const others = ['en', 'pt', 'it', 'fr', 'de']
  .map(
    (lang) => `<details>
<summary><b>${T[lang].name}</b></summary>

${notesByLang[lang] ?? `*${T[lang].noNotes}*`}

${install(T[lang], true)}
</details>
`,
  )
  .join('\n')

const body = `${notes || 'Mejoras y correcciones.'}

## Descargar · Download · Baixar · Scarica · Télécharger · Herunterladen

### [⬇️ ${product} para Windows · for Windows](${download(exe)})
${has(dmg) ? `
### [🍎 ${product} para Mac · for Mac](${download(dmg)})
` : ''}${has(appimage) ? `\n### [🐧 ${product} para Linux · for Linux](${download(appimage)})\n` : ''}
${install(T.es, false)}
${others}
<sub>Hecho con ❤️ por [Mario](https://creativecode.es/) · [☕ Invítame a un café](https://ko-fi.com/mario_creativecode)</sub>
`
writeFileSync('release-body.md', body)

const assets = [...ready.map(([, , name]) => name), ...(has(dmg) ? [dmg] : []), 'latest.json']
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
