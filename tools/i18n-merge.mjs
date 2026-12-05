// Junta traducciones en src/core/locales/<idioma>.ts y comprueba que respetan el inglés.
//
//   node tools/i18n-merge.mjs <idioma> <fuente.json> <traducción.json> [más traducciones…]
//   node tools/i18n-merge.mjs <idioma> <fuente.json> --check      (solo comprueba lo que ya hay)
//
// <fuente.json>: { clave: { en, es } }, el volcado de los textos del juego (DESARROLLO.md, «Idiomas»).
// <traducción.json>: { clave: texto }. Lo nuevo se suma a lo que ya tiene el archivo del idioma (lo
// nuevo gana) y el archivo se reescribe en el orden de la fuente; las claves que la fuente ya no tiene
// se conservan al final (pueden ser de textos que no estaban cargados al volcar).
//
// Comprobaciones, clave a clave, contra el inglés: los mismos huecos {x} y {key:x}, las mismas
// etiquetas HTML (cuántas de cada); si cambia el contenido de un <kbd> o un <code>, solo avisa (los
// nombres de tecla se traducen). Con errores no escribe.

import { readFileSync, writeFileSync } from 'node:fs'

const LANGS = ['pt', 'it', 'fr', 'de']
const [lang, sourcePath, ...rest] = process.argv.slice(2)
if (!LANGS.includes(lang) || !sourcePath) {
  console.error('uso: node tools/i18n-merge.mjs <pt|it|fr|de> <fuente.json> <traducción.json>… | --check')
  process.exit(2)
}
const checkOnly = rest[0] === '--check'
const source = JSON.parse(readFileSync(sourcePath, 'utf8'))
const file = new URL(`../src/core/locales/${lang}.ts`, import.meta.url)

/** Lo que ya tiene el archivo del idioma. */
function current() {
  const text = readFileSync(file, 'utf8')
  const body = text.slice(text.indexOf('= {') + 2, text.lastIndexOf('}') + 1)
  return Function(`return (${body})`)()
}

const holes = (s) => [...s.matchAll(/\{(key:)?\w+\}/g)].map((m) => m[0].replace(/^\{(\w)/, (_, c) => `{${c.toLowerCase()}`)).sort()
const tags = (s) => [...s.matchAll(/<\/?([a-z][a-z0-9]*)\b/gi)].map((m) => m[0].toLowerCase()).sort()
const inner = (s, tag) => [...s.matchAll(new RegExp(`<${tag}>([^<]*)</${tag}>`, 'g'))].map((m) => m[1]).sort()
const same = (a, b) => a.length === b.length && a.every((x, i) => x === b[i])

function problems(key, tr) {
  const en = source[key]?.en
  if (en === undefined) return []
  const out = []
  if (typeof tr !== 'string' || (!tr.trim() && en.trim())) out.push('vacío')
  else {
    if (!same(holes(en), holes(tr))) out.push(`huecos ${holes(en).join(' ')} ≠ ${holes(tr).join(' ')}`)
    if (!same(tags(en), tags(tr))) out.push('etiquetas HTML distintas')
  }
  return out
}

/** <kbd> o <code> con otro contenido: solo aviso (los nombres de tecla y «tu-IP» se traducen). */
function note(key, tr) {
  const en = source[key]?.en
  if (en === undefined || typeof tr !== 'string') return []
  const out = []
  for (const tag of ['kbd', 'code']) {
    const a = inner(en, tag)
    const b = inner(tr, tag)
    const gone = a.filter((x) => !b.includes(x))
    if (gone.length) out.push(`<${tag}> ${gone.join(' ')} → ${b.filter((x) => !a.includes(x)).join(' ')}`)
  }
  return out
}

const dict = current()
if (!checkOnly) for (const p of rest) Object.assign(dict, JSON.parse(readFileSync(p, 'utf8')))

let bad = 0
for (const [k, v] of Object.entries(dict)) {
  const p = problems(k, v)
  if (p.length) {
    bad++
    console.log(`✗ ${k}: ${p.join('; ')}`)
  }
}
const notes = new Set()
for (const [k, v] of Object.entries(dict)) for (const n of note(k, v)) notes.add(n)
if (notes.size) console.log(`  <kbd>/<code> traducidos (revisar): ${[...notes].join(' · ')}`)
const missing = Object.keys(source).filter((k) => !(k in dict))
console.log(`${lang}: ${Object.keys(dict).length} textos, ${missing.length} sin traducir, ${bad} con errores`)
if (missing.length) console.log('  sin traducir:', missing.slice(0, 30).join(', ') + (missing.length > 30 ? '…' : ''))
if (checkOnly || bad) process.exit(bad ? 1 : 0)

const ordered = [...Object.keys(source).filter((k) => k in dict), ...Object.keys(dict).filter((k) => !(k in source))]
const NAMES = { pt: 'portugués (de Portugal)', it: 'italiano', fr: 'francés', de: 'alemán' }
let out = `// Textos en ${NAMES[lang]}: traducción del inglés (ver src/core/i18n.ts y DESARROLLO.md, «Idiomas»).\n`
out += '// Archivo generado con tools/i18n-merge.mjs: se puede corregir a mano, pero sin cambiar los huecos {x}.\n\n'
out += `export const ${lang}: Record<string, string> = {\n`
let prev = ''
for (const k of ordered) {
  const group = k.split('.')[0]
  if (prev && group !== prev) out += '\n'
  prev = group
  out += `  ${JSON.stringify(k)}: ${JSON.stringify(dict[k])},\n`
}
out += '}\n'
writeFileSync(file, out)
console.log(`escrito src/core/locales/${lang}.ts`)
