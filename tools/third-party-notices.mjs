// Avisos de terceros: public/THIRD-PARTY-NOTICES.txt (va dentro del juego, también en la app de
// escritorio, y la pantalla de créditos lo enlaza). Junta:
//   - los datos, voces y servicios que el juego usa y su atribución (lista escrita a mano abajo,
//     DATA: tenerla al día cuando se añada una fuente);
//   - los paquetes de npm que acaban en el juego (dependencias de producción y las suyas), con su
//     licencia y su texto (LICENSE, NOTICE…) tal cual;
//   - los crates de Rust de la app de escritorio (src-tauri, con el rasgo `steam`), con su licencia
//     y su texto (los de crates.io están en la caché de cargo, sin compilar nada).
// Los textos iguales se escriben una sola vez, con la lista de quién los usa.
//
//   node tools/third-party-notices.mjs            escribe el archivo y saca el resumen de licencias
//   node tools/third-party-notices.mjs --check    solo el resumen (y sale con error si hay alguna
//                                                 licencia que pida más que citar o que no se conozca)
//
// Antes de cada versión: volver a lanzarlo y mirar el resumen.

import { execFileSync } from 'node:child_process'
import { existsSync, readdirSync, readFileSync, writeFileSync } from 'node:fs'
import { dirname, join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..')
const OUT = join(ROOT, 'public', 'THIRD-PARTY-NOTICES.txt')
const CHECK = process.argv.includes('--check')

// ---------------------------------------------------------------------------
// Datos, voces y servicios (a mano: no salen de ningún gestor de paquetes)

const DATA = `
DATOS, VOCES Y SERVICIOS / DATA, VOICES AND SERVICES
====================================================

Relieve y ortofoto de España / Terrain and orthophoto of Spain
  MDT05 (modelo digital del terreno), PNOA (ortofoto): © Instituto Geográfico Nacional
  (scne.es), CC BY 4.0. https://www.ign.es  https://creativecommons.org/licenses/by/4.0/

Relieve mundial / World terrain
  Terrain Tiles (formato Terrarium) en AWS Open Data, Mapzen y colaboradores. Fuentes y
  atribuciones: https://github.com/tilezen/joerd/blob/master/docs/attribution.md
  (incluye SRTM, GMTED, ETOPO1, NRCan CDEM, Copernicus/EU-DEM, LINZ, INEGI, Geoscience Australia,
  Kartverket, USGS 3DEP y otros; © los respectivos titulares).

OpenStreetMap
  Edificios, agua, puentes, tendidos eléctricos, carreteras, vías y pistas:
  © colaboradores de OpenStreetMap / © OpenStreetMap contributors, ODbL 1.0.
  https://www.openstreetmap.org/copyright
  Teselas vectoriales de OpenFreeMap (https://openfreemap.org) con el esquema OpenMapTiles
  (© OpenMapTiles, https://openmaptiles.org). Volcados de Geofabrik (https://download.geofabrik.de)
  para public/power-es.bin, public/osm-roofs.bin y public/bridges.bin (bases de datos derivadas
  de OSM, ODbL 1.0). Esas bases de datos se ofrecen con la misma licencia ODbL 1.0, junto con las
  herramientas que las generan, en https://github.com/Marius-Romanus/flight-world (public/, tools/).
  These derived databases are offered under the ODbL 1.0, with the tools that build them, at
  https://github.com/Marius-Romanus/flight-world (public/, tools/).

Catastro
  Edificios de España: © Dirección General del Catastro (servicio INSPIRE), uso libre citando a
  la DGC como autora. https://www.catastro.hacienda.gob.es

Aeródromos / Airports
  OurAirports (https://ourairports.com/data/), dominio público / public domain.

Tejados del mundo / World roofs
  Overture Maps Foundation (https://overturemaps.org), tema de edificios: los atributos de
  tejado vienen de OpenStreetMap, ODbL 1.0.

Puentes / Bridges
  Tipo, longitud y vano: Wikidata (https://www.wikidata.org), CC0 1.0.

Tiempo real / Live weather
  Según la edición / depending on the edition:
  Open-Meteo.com (https://open-meteo.com), datos CC BY 4.0.
  MET Norway (Meteorologisk institutt), Locationforecast 2.0, CC BY 4.0 / NLOD 2.0.
  https://api.met.no

Búsqueda de lugares / Place search
  public/places.bin: pueblos y ciudades de GeoNames (https://www.geonames.org), CC BY 4.0.
  Según la edición / depending on the edition, además / also: Nominatim
  (https://nominatim.openstreetmap.org), © colaboradores de OpenStreetMap, ODbL 1.0.

Tipos de letra / Typefaces
  Inter, Barlow, Barlow Condensed y JetBrains Mono, SIL Open Font License 1.1
  (public/fonts, con el texto de la licencia de cada uno: OFL-*.txt).

Nubes y atmósfera / Clouds and atmosphere
  Texturas de public/clouds y public/atmosphere: de los paquetes @takram/three-clouds y
  @takram/three-atmosphere (MIT, más abajo). El ruido azul de las nubes (public/clouds/stbn.bin)
  es propio (tools/stbn.mjs) / the clouds' blue-noise texture is our own.

Imágenes del terreno fuera de España / Imagery outside Spain
  Según la edición / depending on the edition:
  Esri World Imagery: © Esri y sus proveedores (Maxar, Earthstar Geographics, CNES/Airbus DS,
  USDA, USGS, AeroGRID, IGN y la comunidad de usuarios de GIS).
  O bien / or (src/core/world/imagery/providers.ts):
  - Fondo mundial / worldwide background: Landsat WELD True Color, NASA Global Imagery Browse
    Services (GIBS), part of NASA's ESDIS; NASA Earth science data, CC0.
    https://nasa-gibs.github.io/gibs-api-docs/
  - Francia / France: IGN – BD ORTHO®, Licence Ouverte Etalab 2.0 (Géoplateforme, data.geopf.fr).
  - Suiza / Switzerland: © swisstopo (SWISSIMAGE), swisstopo OGD.
  - Países Bajos / Netherlands: Luchtfoto © Beeldmateriaal.nl, CC BY 4.0 (PDOK).
  - Bélgica / Belgium: Bron: Luchtopnamen Digitaal Vlaanderen (Modellicentie gratis hergebruik);
    Source : Service public de Wallonie (SPW) - Orthophotos, CC BY 4.0.
  - Luxemburgo / Luxembourg: Orthophoto © ACT Luxembourg (geoportail.lu), CC0.
  - Portugal: Fonte: Direção-Geral do Território (DGT), Ortos 2025, CC BY 4.0.
  - Austria: Datenquelle: basemap.at, CC BY 4.0.
  - Alemania / Germany: Bayerische Vermessungsverwaltung – www.geodaten.bayern.de, CC BY 4.0;
    Geobasis NRW, dl-de/zero-2-0; © GeoBasis-DE/LGB, © Geoportal Berlin, dl-de/by-2-0;
    Hessische Verwaltung für Bodenmanagement und Geoinformation; LGLN, CC BY 4.0;
    Landesamt GeoInformation Bremen, CC BY; Quelle: GeoSN, dl-de/by-2-0; © GDI-Th, CC BY 4.0;
    ©GeoBasis-DE / LVermGeoRP, dl-de/by-2-0.
  - Chequia / Czechia: ČÚZK, CC BY 4.0.  Polonia / Poland: GUGiK / geoportal.gov.pl.
  - EE. UU. / USA: USGS The National Map: Orthoimagery (public domain).
  - Japón / Japan: 地理院タイル (GSI Japan), Public Data License 1.0.
  - Contornos de cobertura / coverage outlines: Natural Earth (public domain).
  - Rótulos del mapa del mundo / world map labels: © OpenStreetMap contributors (OpenFreeMap).

Cierva C.30A
  Plano de tres vistas y despiece de «Flight» (agosto de 1934), reproducidos en la NACA Aircraft
  Circular 196 (dominio público, https://ntrs.nasa.gov/citations/19930090361).

Voces de la radio del tráfico / Traffic radio voices (Piper, https://github.com/rhasspy/piper)
  Se descargan la primera vez de https://huggingface.co/rhasspy/piper-voices (MIT) y cada voz
  tiene la licencia de sus grabaciones (la inglesa cambia según la edición / the English one
  depends on the edition):
  - es_ES-sharvard-medium: Sharvard Corpus (Aubanel, García Lecumberri, Cooke), CC BY 3.0,
    https://datashare.ed.ac.uk/handle/10283/574
  - pt_PT-tugão-medium, it_IT-paola-medium: Open Home Foundation voice-datasets, CC0 1.0,
    https://github.com/OHF-Voice/voice-datasets
  - fr_FR-mls-medium, de_DE-mls-medium: Multilingual LibriSpeech (Pratap et al., Facebook AI),
    CC BY 4.0, http://openslr.org/94/
  - en_US-arctic-medium: CMU ARCTIC, © 2004 Carnegie Mellon
    University, licencia CMU (cualquier uso / any use), http://www.festvox.org/cmu_arctic/
  - en_US-libritts_r-medium: LibriTTS-R (Koizumi et al.), CC BY 4.0,
    http://www.openslr.org/141/
  Las voces es, pt, it y en (arctic) parten del modelo base hifi_tts_92: Hi-Fi Multi-Speaker
  English TTS Dataset, © NVIDIA Corporation, CC BY 4.0 (https://www.openslr.org/109/), lectora
  Cori Samuel (LibriVox, dominio público).
`

// licencias que obligan a algo más que citar (para el resumen)
const BAD = /\b(A?GPL|LGPL|SSPL|BUSL|CC-BY-NC|NonCommercial|Noncommercial|PolyForm)/i
const OK = /^(\(?(MIT|ISC|BSD-[0-9]-Clause|BSD-2-Clause-Patent|Apache-2\.0( WITH LLVM-exception)?|Zlib|0BSD|Unicode-3\.0|Unicode-DFS-2016|CC0-1\.0|Unlicense|MPL-2\.0|BSL-1\.0|CDLA-Permissive-2\.0|Python-2\.0)\)?( (OR|AND) \(?(MIT|ISC|BSD-[0-9]-Clause|Apache-2\.0( WITH LLVM-exception)?|Zlib|0BSD|Unicode-3\.0|Unicode-DFS-2016|CC0-1\.0|Unlicense|MPL-2\.0|BSL-1\.0|MIT-0|LGPL-2\.1-or-later|LGPL-3\.0|GPL-2\.0|GPL-3\.0)\)?)*)$/

const LICENSE_FILE = /^(licen[cs]e|copying|notice|copyright|authors)([-._].*)?$/i

function licenseTexts(dir) {
  if (!existsSync(dir)) return []
  return readdirSync(dir)
    .filter((f) => LICENSE_FILE.test(f))
    .sort()
    .map((f) => {
      try {
        return { file: f, text: readFileSync(join(dir, f), 'utf8').replace(/\r\n/g, '\n').trim() }
      } catch {
        return null
      }
    })
    .filter((x) => x && x.text)
}

// ---------------------------------------------------------------------------
// npm: dependencias de producción, siguiendo la resolución de Node (node_modules anidados)

function npmPackages() {
  const seen = new Map()
  const rootPkg = JSON.parse(readFileSync(join(ROOT, 'package.json'), 'utf8'))
  const findDir = (name, from) => {
    let d = from
    for (;;) {
      const c = join(d, 'node_modules', name)
      if (existsSync(join(c, 'package.json'))) return c
      const up = dirname(d)
      if (up === d) return null
      d = up
    }
  }
  const visit = (name, from) => {
    const dir = findDir(name, from)
    if (!dir) return
    const pkg = JSON.parse(readFileSync(join(dir, 'package.json'), 'utf8'))
    const key = `${pkg.name}@${pkg.version}`
    if (seen.has(key)) return
    let license = pkg.license ?? (Array.isArray(pkg.licenses) ? pkg.licenses.map((l) => l.type ?? l).join(' OR ') : '')
    if (typeof license === 'object') license = license.type ?? ''
    const repo = typeof pkg.repository === 'string' ? pkg.repository : pkg.repository?.url ?? pkg.homepage ?? ''
    seen.set(key, { name: pkg.name, version: pkg.version, license: String(license || 'DESCONOCIDA'), repo, texts: licenseTexts(dir) })
    for (const dep of Object.keys({ ...pkg.dependencies, ...pkg.optionalDependencies })) visit(dep, dir)
  }
  for (const dep of Object.keys(rootPkg.dependencies ?? {})) visit(dep, ROOT)
  return [...seen.values()].sort((a, b) => a.name.localeCompare(b.name))
}

// ---------------------------------------------------------------------------
// cargo: los crates que entran en la app (dependencias normales de cualquier plataforma)

function cargoPackages() {
  const tauri = join(ROOT, 'src-tauri')
  let json
  for (const extra of [['--offline'], []]) {
    try {
      json = execFileSync('cargo', ['metadata', '--format-version', '1', '--features', 'steam', '--locked', ...extra], { cwd: tauri, maxBuffer: 1 << 28, encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] })
      break
    } catch {
      /* sin la caché de cargo: se prueba con red */
    }
  }
  if (!json) {
    console.warn('cargo metadata no funciona: los crates de Rust se quedan fuera')
    return []
  }
  const meta = JSON.parse(json)
  const byId = new Map(meta.packages.map((p) => [p.id, p]))
  const nodes = new Map(meta.resolve.nodes.map((n) => [n.id, n]))
  const keep = new Set()
  const stack = [meta.resolve.root]
  while (stack.length) {
    const id = stack.pop()
    if (keep.has(id)) continue
    keep.add(id)
    for (const d of nodes.get(id)?.deps ?? []) {
      // solo lo que se enlaza en el programa: ni las de compilar (build) ni las de pruebas (dev)
      if (d.dep_kinds.some((k) => k.kind === null)) stack.push(d.pkg)
    }
  }
  keep.delete(meta.resolve.root)
  return [...keep]
    .map((id) => byId.get(id))
    .filter(Boolean)
    .map((p) => ({
      name: p.name,
      version: p.version,
      license: p.license ?? (p.license_file ? `ver ${p.license_file}` : 'DESCONOCIDA'),
      repo: p.repository ?? p.homepage ?? '',
      texts: licenseTexts(dirname(p.manifest_path)),
    }))
    .sort((a, b) => a.name.localeCompare(b.name) || a.version.localeCompare(b.version))
}

// ---------------------------------------------------------------------------

const npm = npmPackages()
const crates = cargoPackages()

function summary(title, list) {
  const counts = new Map()
  const flagged = []
  for (const p of list) {
    counts.set(p.license, (counts.get(p.license) ?? 0) + 1)
    // «MIT/Apache-2.0» y «MIT / Apache-2.0» son la forma antigua de «MIT OR Apache-2.0»
    const spdx = p.license.replace(/\s*\/\s*/g, ' OR ')
    if ((BAD.test(spdx) && !/\bOR\b/.test(spdx)) || !OK.test(spdx)) flagged.push(p)
  }
  console.log(`\n${title}: ${list.length}`)
  for (const [l, n] of [...counts].sort((a, b) => b[1] - a[1])) console.log(`  ${String(n).padStart(4)}  ${l}`)
  if (flagged.length) {
    console.log('  para mirar a mano:')
    for (const p of flagged) console.log(`    ${p.name} ${p.version}: ${p.license}  ${p.repo}`)
  }
  return flagged
}
const flagged = [...summary('npm (producción)', npm), ...summary('crates de Rust (con steam)', crates)]

if (CHECK) process.exit(flagged.length ? 1 : 0)

// textos iguales, una vez
const groups = new Map()
for (const p of [...npm, ...crates]) {
  for (const t of p.texts) {
    const k = t.text
    if (!groups.has(k)) groups.set(k, [])
    groups.get(k).push(`${p.name} ${p.version} (${t.file})`)
  }
}

const line = (p) => `  ${p.name} ${p.version} — ${p.license}${p.repo ? ` — ${p.repo.replace(/^git\+/, '')}` : ''}${p.texts.length ? '' : ' (sin archivo de licencia en el paquete)'}`
let out = `AVISOS DE TERCEROS / THIRD-PARTY NOTICES
Flight World (Autogiro, Planeador…), creado por Mario — https://creativecode.es/
Este archivo lo genera tools/third-party-notices.mjs. / Generated by tools/third-party-notices.mjs.
${DATA}

PAQUETES DE NPM DENTRO DEL JUEGO / NPM PACKAGES IN THE GAME (${npm.length})
===========================================================
${npm.map(line).join('\n')}

CRATES DE RUST DE LA APP DE ESCRITORIO / RUST CRATES IN THE DESKTOP APP (${crates.length})
=====================================================================
${crates.map(line).join('\n')}

Steamworks SDK (steam_api, solo en la versión de Steam / Steam edition only):
  © Valve Corporation, redistribuido según el Steamworks SDK Access Agreement.

TEXTOS DE LAS LICENCIAS / LICENSE TEXTS
=======================================
`
for (const [text, users] of groups) {
  out += `\n----------------------------------------------------------------------\n${users.join('\n')}\n\n${text}\n`
}
writeFileSync(OUT, out.replace(/\r\n/g, '\n'))
console.log(`\n${OUT}: ${(out.length / 1024).toFixed(0)} kB, ${groups.size} textos distintos`)
