// Release de una etiqueta en ESTE repositorio (flight-world, el código), sin instaladores: las novedades
// del mensaje de la etiqueta y el enlace a la release del juego, que es la que lleva los instaladores y
// el latest.json que leen las apps (tools/publish-release.mjs). La lanza tools/release.mjs al publicar.
//
//   node tools/code-release.mjs v2.1.1        crea (o rehace) la release de esa etiqueta
//   node tools/code-release.mjs --all         todas las etiquetas vX.Y.Z (la más nueva queda como «Latest»)
//   … --dry-run                               solo enseña el texto, no publica nada
//
// Notas como en publish-release.mjs: primero en español y después cada idioma tras «[en]», «[pt]»…

import { execFileSync } from 'node:child_process'
import { mkdtempSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'

/** El juego que tiene instalador, y su repositorio (su página). Igual que GAMES en tools/release.mjs. */
const GAME = { name: 'Autogiro', repo: 'Marius-Romanus/autogiro' }

const args = process.argv.slice(2)
const dryRun = args.includes('--dry-run')
const git = (...a) => execFileSync('git', a, { encoding: 'utf8' }).trim()
const repo = git('remote', 'get-url', 'origin').replace(/^.*github\.com[/:]/, '').replace(/\.git$/, '')

const all = git('tag', '-l', 'v*', '--sort=v:refname')
  .split('\n')
  .filter((t) => /^v\d+\.\d+\.\d+$/.test(t))
const tags = args.includes('--all') ? all : args.filter((a) => !a.startsWith('--'))
if (!tags.length) throw new Error('Uso: node tools/code-release.mjs vX.Y.Z | --all  [--dry-run]')
for (const t of tags) if (!all.includes(t)) throw new Error(`No existe la etiqueta ${t}`)
const newest = all.at(-1)

const T = {
  es: { name: 'Español', get: 'Descargar {v}', where: 'los instaladores están en la página del juego', noNotes: '' },
  en: { name: 'English', get: 'Download {v}', where: 'the installers are on the game page', noNotes: 'The notes above are in Spanish.' },
  pt: { name: 'Português', get: 'Baixar {v}', where: 'os instaladores estão na página do jogo', noNotes: 'As novidades acima estão em espanhol.' },
  it: { name: 'Italiano', get: 'Scarica {v}', where: 'i programmi di installazione sono nella pagina del gioco', noNotes: 'Le novità qui sopra sono in spagnolo.' },
  fr: { name: 'Français', get: 'Télécharger {v}', where: 'les installateurs sont sur la page du jeu', noNotes: 'Les nouveautés ci-dessus sont en espagnol.' },
  de: { name: 'Deutsch', get: '{v} herunterladen', where: 'die Installationsprogramme sind auf der Spielseite', noNotes: 'Die Neuigkeiten oben sind auf Spanisch.' },
}

/** Las notas de la etiqueta por idioma: lo que va antes del primer «[xx]» es el español. */
function notesOf(tag) {
  const byLang = { es: '' }
  let lang = 'es'
  for (const line of git('tag', '-l', tag, '--format=%(contents)').split(/\r?\n/)) {
    const m = /^\[(en|pt|it|fr|de)\]\s*$/.exec(line.trim())
    if (m) lang = m[1]
    else byLang[lang] = `${byLang[lang] ?? ''}${line}\n`
  }
  for (const k of Object.keys(byLang)) byLang[k] = byLang[k].trim()
  return byLang
}

function body(tag) {
  const notes = notesOf(tag)
  const page = `https://github.com/${GAME.repo}/releases/tag/${tag}`
  const date = git('tag', '-l', tag, '--format=%(creatordate:short)')
  const link = (t) => `**[⬇️ ${t.get.replace('{v}', `${GAME.name} ${tag.slice(1)}`)}](${page})** · ${t.where}.`
  const others = ['en', 'pt', 'it', 'fr', 'de']
    .map(
      (lang) => `<details>
<summary><b>${T[lang].name}</b></summary>

${notes[lang] || `*${T[lang].noNotes}*`}

${link(T[lang])}
</details>
`,
    )
    .join('\n')
  return `${notes.es || 'Mejoras y correcciones.'}

${link(T.es)}

${others}
<sub>📅 ${date} · Hecho con ❤️ por [Mario](https://creativecode.es/) · [☕ Invítame a un café](https://ko-fi.com/mario_creativecode)</sub>
`
}

const dir = mkdtempSync(join(tmpdir(), 'code-release-'))
for (const tag of tags) {
  const text = body(tag)
  const title = `${GAME.name} ${tag.slice(1)}`
  if (dryRun) {
    console.log(`\n===== ${title} (${repo}) =====\n${text}`)
    continue
  }
  const file = join(dir, `${tag}.md`)
  writeFileSync(file, text)
  const latest = tag === newest ? '--latest' : '--latest=false'
  let exists = true
  try {
    execFileSync('gh', ['release', 'view', tag, '--repo', repo], { stdio: 'ignore' })
  } catch {
    exists = false
  }
  const gh = (...a) => execFileSync('gh', [...a, '--repo', repo], { stdio: 'inherit' })
  if (exists) gh('release', 'edit', tag, '--title', title, '--notes-file', file, latest)
  else gh('release', 'create', tag, '--verify-tag', '--title', title, '--notes-file', file, latest)
  console.log(`${exists ? 'Rehecha' : 'Creada'}: https://github.com/${repo}/releases/tag/${tag}`)
}
