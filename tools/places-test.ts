// Nomenclátor del buscador del mapa (src/core/menu/places.ts, public/places.bin de tools/places.ts).
//   node --experimental-strip-types tools/places-test.ts
// Busca unos cuantos sitios como lo haría el jugador (sin acentos, en otro idioma, a medias…), mira
// el «nombre de este punto» y que los aeródromos se encuentren por código en public/airports.tsv.

import { readFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { decodePlaces, foldName, localName, nearestPlace, searchGazetteer } from '../src/core/menu/places.ts'
import { countryName, setLang } from '../src/core/i18n.ts'

const root = join(dirname(fileURLToPath(import.meta.url)), '..')
let fails = 0
function check(name: string, ok: boolean, text = ''): void {
  if (!ok) fails++
  console.log(`${ok ? ' OK  ' : 'FALLA'} ${name}${text ? `: ${text}` : ''}`)
}

const bytes = readFileSync(join(root, 'public', 'places.bin'))
let t0 = performance.now()
const g = await decodePlaces(new Uint8Array(bytes))
console.log(`places.bin: ${(bytes.length / 1e6).toFixed(1)} MB, ${g.places.length} lugares, cargado en ${(performance.now() - t0).toFixed(0)} ms`)

const top = (q: string, lang = 'es', n = 3) => {
  const hits = searchGazetteer(g, q, 8, countryName)
  return hits.slice(0, n).map((h) => `${localName(h.place.names, h.place.name, lang)} (${h.place.cc}, ${h.place.pop})`)
}
function first(q: string, want: (name: string, cc: string) => boolean, lang = 'es'): void {
  t0 = performance.now()
  const hits = searchGazetteer(g, q, 8, countryName)
  const ms = performance.now() - t0
  const p = hits[0]?.place
  check(`«${q}»`, !!p && want(p.name, p.cc), `${top(q, lang).join(' · ')} [${ms.toFixed(0)} ms]`)
}

setLang('es')
first('Chamonix', (n, cc) => n.startsWith('Chamonix') && cc === 'FR')
first('Tokio', (n, cc) => n === 'Tokyo' && cc === 'JP')
first('tokyo', (n, cc) => n === 'Tokyo' && cc === 'JP')
first('São Paulo', (n, cc) => n === 'São Paulo' && cc === 'BR')
first('sao paulo', (n, cc) => n === 'São Paulo' && cc === 'BR')
first('Múnich', (n, cc) => n === 'Munich' && cc === 'DE')
first('munchen', (n, cc) => n === 'Munich' && cc === 'DE')
first('Nueva York', (n, cc) => n === 'New York City' && cc === 'US')
first('Casarrubios', (n, cc) => n === 'Casarrubios del Monte' && cc === 'ES')
first('valdemorillo de la sierra', (n, cc) => n === 'Valdemorillo de la Sierra' && cc === 'ES')
first('Paris', (n, cc) => n === 'Paris' && cc === 'FR')
first('Paris, Texas', (n, cc) => n === 'Paris' && cc === 'US')
first('San José, Costa Rica', (n, cc) => n === 'San José' && cc === 'CR')
first('Londres', (n, cc) => n === 'London' && cc === 'GB')
first('Zürich', (n, cc) => n === 'Zürich' && cc === 'CH')
first('zurich', (n, cc) => n === 'Zürich' && cc === 'CH')
first("L'Hospitalet", (n, cc) => n.startsWith("L'Hospitalet") && cc === 'ES')
check('Sin resultados: «xqzw»', searchGazetteer(g, 'xqzw').length === 0)
check('Una letra no busca', searchGazetteer(g, 'm').length === 0)
check('Normalizado', foldName('Chamonix-Mont-Blanc') === 'chamonix mont blanc' && foldName('Straße') === 'strasse' && foldName('Øslo') === 'oslo')

// nombres en el idioma del juego
const munich = searchGazetteer(g, 'Munich')[0].place
check(
  'Nombres en los seis idiomas',
  localName(munich.names, munich.name, 'es') === 'Múnich' && localName(munich.names, munich.name, 'de') === 'München' && localName(munich.names, munich.name, 'it') === 'Monaco di Baviera' && localName(munich.names, munich.name, 'en') === 'Munich',
  ['es', 'en', 'pt', 'it', 'fr', 'de'].map((l) => localName(munich.names, munich.name, l)).join(' / '),
)

// «nombre de este punto»
const near = (lat: number, lon: number) => {
  const n = nearestPlace(g, lat, lon)
  return n ? `${localName(n.place.names, n.place.name, 'es')}, ${countryName(n.place.cc)} (${(n.d / 1000).toFixed(1)} km)` : null
}
t0 = performance.now()
const lemt = near(40.235, -4.0264)
check('Punto en LEMT', !!lemt && /Casarrubios|El Álamo|Navalcarnero/.test(lemt), `${lemt} [${(performance.now() - t0).toFixed(1)} ms]`)
check('Punto en el centro de Madrid', (near(40.4168, -3.7038) ?? '').startsWith('Madrid'), near(40.4168, -3.7038) ?? '')
check('Punto en Chamonix', (near(45.9237, 6.8694) ?? '').startsWith('Chamonix'), near(45.9237, 6.8694) ?? '')
check('Punto en mitad del Atlántico: nada', near(35, -40) === null)
check('Punto junto al antimeridiano (Fiyi)', near(-16.8, 179.3) !== null, near(-16.8, 179.3) ?? '')

// aeródromos por código (los busca WorldMap en public/airports.tsv)
const airports = readFileSync(join(root, 'public', 'airports.tsv'), 'utf8').split('\n').map((l) => l.split('\t'))
const byCode = (c: string) => airports.find((f) => f[1] === c || f[2] === c)
check('LEMT en airports.tsv', byCode('LEMT')?.[6]?.includes('Casarrubios') ?? false, byCode('LEMT')?.[6])
check('MAD (IATA) en airports.tsv', byCode('MAD')?.[1] === 'LEMD', byCode('MAD')?.[6])

console.log(fails ? `\n${fails} comprobación(es) con fallos.` : '\nTodo correcto.')
process.exit(fails ? 1 : 0)
