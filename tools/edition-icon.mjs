// Icono de una edición que trae varias familias de aparatos (src/editions.ts): los carteles de cada
// familia superpuestos en escalera, todos con el mismo estilo; delante queda la primera familia de
// la lista. Es la opción que eligió el autor el 2-12-2026 para «cuando tienes varios juegos».
//
//   node tools/edition-icon.mjs flightworld
//
// Escribe el SVG en la ruta `icon` de la edición. De ese SVG salen luego los iconos de la app:
//   npx tauri icon src-tauri/icons/flightworld/app-icon.svg -o src-tauri/icons/flightworld
//
// El cartel de cada familia es el icono de la edición que trae solo esa familia (Autogiro para los
// autogiros, Planeador para los planeadores…): al cambiar uno de esos, vuelve a lanzar esto.
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { dirname } from 'node:path'
import { fileURLToPath } from 'node:url'
import { EDITIONS } from '../src/editions.ts'

const id = process.argv[2]
const ed = EDITIONS[id]
if (!ed) {
  console.error(`Uso: node tools/edition-icon.mjs <edición>   (las que hay: ${Object.keys(EDITIONS).join(', ')})`)
  process.exit(1)
}
if (ed.families.length < 2) {
  console.error(`La edición «${id}» trae una sola familia: su icono se dibuja a mano (${ed.icon}).`)
  process.exit(1)
}

/** El cartel de una familia: el icono de la edición que trae solo esa familia, con sus `id` aparte. */
function tile(family, n) {
  const own = Object.values(EDITIONS).find((e) => e.families.length === 1 && e.families[0] === family)
  if (!own) throw new Error(`No hay ninguna edición que traiga solo la familia «${family}»: falta su cartel`)
  const svg = readFileSync(new URL(`../${own.icon}`, import.meta.url), 'utf8')
  const body = /<svg[^>]*>([\s\S]*)<\/svg>/.exec(svg.replace(/<!--[\s\S]*?-->/g, ''))?.[1]
  if (!body) throw new Error(`No entiendo el icono ${own.icon}`)
  return body
    .replace(/id="([^"]+)"/g, `id="t${n}-$1"`)
    .replace(/url\(#([^)]+)\)/g, `url(#t${n}-$1)`)
    .replace(/\s+/g, ' ')
    .replace(/> </g, '><')
    .trim()
}

const n = ed.families.length
const k = n === 2 ? 0.76 : 0.66
const size = Math.round(1024 * k)
const free = 1024 - size
let out = ''
// (de atrás hacia delante: la primera familia se pinta la última)
for (let i = n - 1; i >= 0; i--) {
  const t = i / (n - 1)
  const x = Math.round(free * t)
  const y = Math.round(free * (1 - t))
  out += `\n  <rect x="${x + 4}" y="${y + 4}" width="${size - 8}" height="${size - 8}" fill="#000" opacity="0.45" transform="translate(-14 14)"/>`
  out += `\n  <svg x="${x}" y="${y}" width="${size}" height="${size}" viewBox="0 0 1024 1024">${tile(ed.families[i], i)}</svg>`
}
const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 1024 1024">
  <!-- Icono del juego ${ed.name}: los carteles de sus familias (${ed.families.join(', ')}) superpuestos.
       No se edita a mano: lo escribe tools/edition-icon.mjs a partir del icono de cada familia. -->${out}
</svg>
`
const path = fileURLToPath(new URL(`../${ed.icon}`, import.meta.url))
mkdirSync(dirname(path), { recursive: true })
writeFileSync(path, svg)
console.log(`${ed.icon}: ${n} carteles (${ed.families.join(' + ')})`)
