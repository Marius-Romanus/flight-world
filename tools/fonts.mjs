// Trae a public/fonts/ los tipos de letra del juego (Inter, Barlow, Barlow Condensed y JetBrains Mono,
// todos con licencia SIL Open Font License 1.1) para que la versión de tienda los sirva ella misma en
// vez de pedirlos a Google: funciona sin conexión y no manda la dirección del jugador a un tercero.
//
//   node tools/fonts.mjs
//
// Lee de index.html la hoja de Google Fonts que usa el juego, se queda con los juegos de caracteres
// latinos (los seis idiomas del juego caben en «latin» y «latin-ext»), baja cada archivo .woff2 y
// escribe public/fonts/fonts.css con las mismas reglas apuntando a los archivos locales. También baja
// el texto de la licencia de cada tipo (del repositorio de Google Fonts). La versión de tienda cambia el
// enlace de la página por esa hoja al compilar (vite.config.ts, `store`); la libre sigue como estaba.
// Solo hay que volver a lanzarlo si index.html cambia de tipos o de pesos.
import { mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'

const root = resolve(fileURLToPath(new URL('..', import.meta.url)))
const out = join(root, 'public/fonts')
const SUBSETS = ['latin', 'latin-ext']
/** Carpeta de cada tipo en github.com/google/fonts (ahí está su OFL.txt con el titular). */
const LICENCES = { Inter: 'inter', Barlow: 'barlow', 'Barlow Condensed': 'barlowcondensed', 'JetBrains Mono': 'jetbrainsmono' }
// (Google sirve .woff2 con rangos solo a un navegador moderno)
const UA = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36'

const html = readFileSync(join(root, 'index.html'), 'utf8')
const href = /href="(https:\/\/fonts\.googleapis\.com\/css2[^"]+)"/.exec(html)?.[1]?.replace(/&amp;/g, '&')
if (!href) throw new Error('No encuentro la hoja de Google Fonts en index.html')

const get = async (url, as = 'text') => {
  const r = await fetch(url, { headers: { 'User-Agent': UA } })
  if (!r.ok) throw new Error(`${r.status} al pedir ${url}`)
  return as === 'text' ? r.text() : Buffer.from(await r.arrayBuffer())
}

const css = await get(href)
// cada regla va precedida de un comentario con su juego de caracteres: /* latin */ @font-face { … }
const rules = [...css.matchAll(/\/\*\s*([\w-]+)\s*\*\/\s*(@font-face\s*\{[^}]+\})/g)].map((m) => ({ subset: m[1], rule: m[2] }))
if (!rules.length) throw new Error('La hoja de Google Fonts no trae reglas con juego de caracteres (¿ha cambiado el formato?)')

rmSync(out, { recursive: true, force: true })
mkdirSync(out, { recursive: true })

const files = new Map() // dirección de Google → nombre local
let local = `/* Tipos de letra del juego, servidos desde el propio juego. Lo escribe tools/fonts.mjs: no editar. */\n`
let bytes = 0
for (const { subset, rule } of rules) {
  if (!SUBSETS.includes(subset)) continue
  const family = /font-family:\s*'([^']+)'/.exec(rule)?.[1]
  const weight = /font-weight:\s*([\d ]+)/.exec(rule)?.[1].trim().replace(/\s+/g, '-')
  const url = /url\((https:[^)]+\.woff2)\)/.exec(rule)?.[1]
  if (!family || !weight || !url) throw new Error(`Regla que no entiendo:\n${rule}`)
  if (!files.has(url)) {
    // (un tipo variable repite el mismo archivo en cada peso: se baja una vez, con el primer peso en el nombre)
    const name = `${family.replace(/ /g, '')}-${weight}-${subset}.woff2`
    const data = await get(url, 'bin')
    writeFileSync(join(out, name), data)
    bytes += data.length
    files.set(url, name)
  }
  local += `/* ${subset} */\n${rule.replace(url, files.get(url))}\n`
}
writeFileSync(join(out, 'fonts.css'), local)

for (const [family, dir] of Object.entries(LICENCES)) {
  const text = await get(`https://raw.githubusercontent.com/google/fonts/main/ofl/${dir}/OFL.txt`)
  if (!/SIL OPEN FONT LICENSE/i.test(text)) throw new Error(`La licencia de ${family} no es la OFL que esperaba`)
  writeFileSync(join(out, `OFL-${family.replace(/ /g, '')}.txt`), text)
}

console.log(`public/fonts: ${files.size} archivos .woff2 (${Math.round(bytes / 1024)} kB), fonts.css y ${Object.keys(LICENCES).length} licencias`)
