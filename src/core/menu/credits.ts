// Créditos y licencias: botón «Créditos» en el pie del menú y una ventana con las atribuciones que
// piden los datos, las voces y el software que lleva el juego; abajo, los avisos de terceros
// completos (public/THIRD-PARTY-NOTICES.txt, que hace tools/third-party-notices.mjs).
// Se engancha solo al pie del menú (sin tocar index.html); lo importa main.ts.
//
// Al añadir una fuente de datos, una voz o una librería que pida atribución: aquí y en DATA de
// tools/third-party-notices.mjs.

import { STORE_BUILD } from '../store.ts'
import { PROVIDERS, WORLD_BACKGROUND } from '../world/imagery/providers.ts'
import '../world/imagery/imageryText.ts'
import { addStrings, onLangChange, t } from '../i18n.ts'
import './credits.css'

addStrings('es', {
  'credits.button': 'Créditos',
  'credits.title': 'Créditos y licencias',
  'credits.by': 'Creado por',
  'credits.data': 'Mapas y datos',
  'credits.terrainEs': 'Relieve y ortofoto de España',
  'credits.terrainWorld': 'Relieve mundial',
  'credits.imagery': 'Imágenes del terreno fuera de España',
  'credits.osm': 'Edificios, agua, puentes, carreteras, vías y tendidos',
  'credits.catastro': 'Edificios de España',
  'credits.roofs': 'Tejados del mundo',
  'credits.airports': 'Aeródromos',
  'credits.bridges': 'Tipo y medidas de los puentes',
  'credits.weather': 'Tiempo real',
  'credits.search': 'Búsqueda de lugares',
  'credits.google': 'Con tu clave de Google',
  'credits.history': 'Documentación histórica',
  'credits.c30': 'Cierva C.30A: plano y despiece de «Flight» (1934) en la NACA Aircraft Circular 196, dominio público',
  'credits.voices': 'Voces de la radio',
  'credits.voicesNote': 'Piper (Open Home Foundation); cada voz, con las grabaciones de:',
  'credits.base': 'modelo base',
  'credits.software': 'Software',
  'credits.fonts': 'Tipos de letra',
  'credits.notices': 'Avisos de terceros completos',
  'credits.noticesError': 'No se han podido abrir los avisos',
  'credits.close': 'Cerrar',
})
addStrings('en', {
  'credits.button': 'Credits',
  'credits.title': 'Credits and licences',
  'credits.by': 'Made by',
  'credits.data': 'Maps and data',
  'credits.terrainEs': 'Terrain and orthophoto of Spain',
  'credits.terrainWorld': 'World terrain',
  'credits.imagery': 'Ground imagery outside Spain',
  'credits.osm': 'Buildings, water, bridges, roads, railways and power lines',
  'credits.catastro': 'Buildings in Spain',
  'credits.roofs': 'World roofs',
  'credits.airports': 'Airfields',
  'credits.bridges': 'Bridge types and sizes',
  'credits.weather': 'Live weather',
  'credits.search': 'Place search',
  'credits.google': 'With your Google key',
  'credits.history': 'Historical documentation',
  'credits.c30': 'Cierva C.30A: drawing and cutaway from «Flight» (1934) in NACA Aircraft Circular 196, public domain',
  'credits.voices': 'Radio voices',
  'credits.voicesNote': 'Piper (Open Home Foundation); each voice, with recordings from:',
  'credits.base': 'base model',
  'credits.software': 'Software',
  'credits.fonts': 'Typefaces',
  'credits.notices': 'Full third-party notices',
  'credits.noticesError': 'Could not open the notices',
  'credits.close': 'Close',
})
addStrings('pt', {
  'credits.button': 'Créditos',
  'credits.title': 'Créditos e licenças',
  'credits.by': 'Criado por',
  'credits.data': 'Mapas e dados',
  'credits.terrainEs': 'Relevo e ortofoto de Espanha',
  'credits.terrainWorld': 'Relevo mundial',
  'credits.imagery': 'Imagens do terreno fora de Espanha',
  'credits.osm': 'Edifícios, água, pontes, estradas, ferrovias e linhas elétricas',
  'credits.catastro': 'Edifícios de Espanha',
  'credits.roofs': 'Telhados do mundo',
  'credits.airports': 'Aeródromos',
  'credits.bridges': 'Tipo e medidas das pontes',
  'credits.weather': 'Tempo real',
  'credits.search': 'Pesquisa de lugares',
  'credits.google': 'Com a tua chave do Google',
  'credits.history': 'Documentação histórica',
  'credits.c30': 'Cierva C.30A: planta e vista explodida da «Flight» (1934) na NACA Aircraft Circular 196, domínio público',
  'credits.voices': 'Vozes do rádio',
  'credits.voicesNote': 'Piper (Open Home Foundation); cada voz, com as gravações de:',
  'credits.base': 'modelo base',
  'credits.software': 'Software',
  'credits.fonts': 'Tipos de letra',
  'credits.notices': 'Avisos de terceiros completos',
  'credits.noticesError': 'Não foi possível abrir os avisos',
  'credits.close': 'Fechar',
})
addStrings('it', {
  'credits.button': 'Crediti',
  'credits.title': 'Crediti e licenze',
  'credits.by': 'Creato da',
  'credits.data': 'Mappe e dati',
  'credits.terrainEs': 'Rilievo e ortofoto della Spagna',
  'credits.terrainWorld': 'Rilievo mondiale',
  'credits.imagery': 'Immagini del terreno fuori dalla Spagna',
  'credits.osm': 'Edifici, acqua, ponti, strade, ferrovie e linee elettriche',
  'credits.catastro': 'Edifici della Spagna',
  'credits.roofs': 'Tetti del mondo',
  'credits.airports': 'Aeroporti e aviosuperfici',
  'credits.bridges': 'Tipo e misure dei ponti',
  'credits.weather': 'Meteo in tempo reale',
  'credits.search': 'Ricerca di luoghi',
  'credits.google': 'Con la tua chiave Google',
  'credits.history': 'Documentazione storica',
  'credits.c30': 'Cierva C.30A: trittico e spaccato di «Flight» (1934) nella NACA Aircraft Circular 196, pubblico dominio',
  'credits.voices': 'Voci della radio',
  'credits.voicesNote': 'Piper (Open Home Foundation); ogni voce, con le registrazioni di:',
  'credits.base': 'modello base',
  'credits.software': 'Software',
  'credits.fonts': 'Caratteri',
  'credits.notices': 'Avvisi di terze parti completi',
  'credits.noticesError': 'Impossibile aprire gli avvisi',
  'credits.close': 'Chiudi',
})
addStrings('fr', {
  'credits.button': 'Crédits',
  'credits.title': 'Crédits et licences',
  'credits.by': 'Créé par',
  'credits.data': 'Cartes et données',
  'credits.terrainEs': "Relief et orthophoto de l'Espagne",
  'credits.terrainWorld': 'Relief mondial',
  'credits.imagery': "Images du terrain hors d'Espagne",
  'credits.osm': 'Bâtiments, eau, ponts, routes, voies ferrées et lignes électriques',
  'credits.catastro': "Bâtiments de l'Espagne",
  'credits.roofs': 'Toits du monde',
  'credits.airports': 'Aérodromes',
  'credits.bridges': 'Type et dimensions des ponts',
  'credits.weather': 'Météo en direct',
  'credits.search': 'Recherche de lieux',
  'credits.google': 'Avec votre clé Google',
  'credits.history': 'Documentation historique',
  'credits.c30': 'Cierva C.30A : plan et écorché de « Flight » (1934) dans la NACA Aircraft Circular 196, domaine public',
  'credits.voices': 'Voix de la radio',
  'credits.voicesNote': 'Piper (Open Home Foundation) ; chaque voix, avec les enregistrements de :',
  'credits.base': 'modèle de base',
  'credits.software': 'Logiciels',
  'credits.fonts': 'Polices',
  'credits.notices': 'Avis de tiers complets',
  'credits.noticesError': "Impossible d'ouvrir les avis",
  'credits.close': 'Fermer',
})
addStrings('de', {
  'credits.button': 'Mitwirkende',
  'credits.title': 'Mitwirkende und Lizenzen',
  'credits.by': 'Erstellt von',
  'credits.data': 'Karten und Daten',
  'credits.terrainEs': 'Gelände und Orthofoto Spaniens',
  'credits.terrainWorld': 'Weltweites Gelände',
  'credits.imagery': 'Bodenbilder außerhalb Spaniens',
  'credits.osm': 'Gebäude, Gewässer, Brücken, Straßen, Bahnen und Stromleitungen',
  'credits.catastro': 'Gebäude in Spanien',
  'credits.roofs': 'Dächer weltweit',
  'credits.airports': 'Flugplätze',
  'credits.bridges': 'Art und Maße der Brücken',
  'credits.weather': 'Live-Wetter',
  'credits.search': 'Ortssuche',
  'credits.google': 'Mit deinem Google-Schlüssel',
  'credits.history': 'Historische Unterlagen',
  'credits.c30': 'Cierva C.30A: Dreiseitenansicht und Schnittbild aus «Flight» (1934) im NACA Aircraft Circular 196, gemeinfrei',
  'credits.voices': 'Funkstimmen',
  'credits.voicesNote': 'Piper (Open Home Foundation); jede Stimme mit Aufnahmen aus:',
  'credits.base': 'Basismodell',
  'credits.software': 'Software',
  'credits.fonts': 'Schriften',
  'credits.notices': 'Vollständige Hinweise zu Drittanbietern',
  'credits.noticesError': 'Die Hinweise konnten nicht geöffnet werden',
  'credits.close': 'Schließen',
})

const a = (href: string, text: string) => `<a href="${href}" target="_blank" rel="noopener noreferrer">${text}</a>`
const CC_BY_4 = a('https://creativecommons.org/licenses/by/4.0/', 'CC BY 4.0')
const ODBL = a('https://www.openstreetmap.org/copyright', 'ODbL')

/** filas «qué: de quién y con qué licencia» (los nombres propios no se traducen) */
function dataRows(): Array<[string, string]> {
  return [
    ['credits.terrainEs', `MDT05 y PNOA © ${a('https://www.ign.es', 'Instituto Geográfico Nacional')} (scne.es), ${CC_BY_4}`],
    ['credits.terrainWorld', `${a('https://registry.opendata.aws/terrain-tiles/', 'Terrain Tiles')} (Mapzen, AWS Open Data): ${a('https://github.com/tilezen/joerd/blob/master/docs/attribution.md', 'SRTM, GMTED, ETOPO1, EU-DEM…')}`],
    // (la versión de tienda no usa Esri: world/imagery/providers.ts, cada una con su licencia)
    ...(STORE_BUILD
      ? ([
          ['credits.imageryNational', PROVIDERS.filter((p) => p.id !== 'es-pnoa')
            .map((p) => `${p.attribution} (${a(p.licence.url, p.licence.name)})`)
            .join(' · ')],
          ['credits.imageryWorld', `${a('https://nasa-gibs.github.io/gibs-api-docs/', WORLD_BACKGROUND.name)}: imagery provided by services from NASA's Global Imagery Browse Services (GIBS), part of NASA's ESDIS (${a(WORLD_BACKGROUND.licence.url, 'CC0')})`],
        ] as Array<[string, string]>)
      : ([['credits.imagery', `Esri World Imagery © Esri, Maxar, Earthstar Geographics, CNES/Airbus DS, USDA, USGS, AeroGRID, IGN`]] as Array<[string, string]>)),
    ['credits.osm', `© ${a('https://www.openstreetmap.org/copyright', 'OpenStreetMap contributors')}, ${ODBL} · ${a('https://openfreemap.org', 'OpenFreeMap')} · © ${a('https://openmaptiles.org', 'OpenMapTiles')} · ${a('https://download.geofabrik.de', 'Geofabrik')}`],
    ['credits.catastro', `© ${a('https://www.catastro.hacienda.gob.es', 'Dirección General del Catastro')} (INSPIRE)`],
    ['credits.roofs', `${a('https://overturemaps.org', 'Overture Maps Foundation')} · © OpenStreetMap contributors, ${ODBL}`],
    ['credits.airports', `${a('https://ourairports.com/data/', 'OurAirports')} (public domain)`],
    ['credits.bridges', `${a('https://www.wikidata.org', 'Wikidata')} (CC0)`],
    // (la versión de tienda pide el tiempo a MET Norway y solo busca en su nomenclátor; la libre, a
    // Open-Meteo, y además de su nomenclátor pregunta a Nominatim)
    ['credits.weather', STORE_BUILD ? `${a('https://api.met.no/', 'MET Norway')} (Meteorologisk institutt), ${CC_BY_4}` : `${a('https://open-meteo.com/', 'Open-Meteo.com')}, ${CC_BY_4}`],
    [
      'credits.search',
      `${a('https://www.geonames.org', 'GeoNames')}, ${CC_BY_4}` + (STORE_BUILD ? '' : ` · ${a('https://nominatim.openstreetmap.org', 'Nominatim')} · © OpenStreetMap contributors, ${ODBL}`),
    ],
    ['credits.google', 'Google Photorealistic 3D Tiles © Google'],
  ]
}

function voiceRows(): string[] {
  const en = STORE_BUILD
    ? `English: ${a('http://www.festvox.org/cmu_arctic/', 'CMU ARCTIC')} © Carnegie Mellon University`
    : `English: ${a('http://www.openslr.org/141/', 'LibriTTS-R')}, ${CC_BY_4}`
  return [
    `Español: ${a('https://datashare.ed.ac.uk/handle/10283/574', 'Sharvard Corpus')} (Aubanel, García Lecumberri, Cooke), ${a('https://creativecommons.org/licenses/by/3.0/', 'CC BY 3.0')}`,
    en,
    `Português, Italiano: ${a('https://github.com/OHF-Voice/voice-datasets', 'OHF voice-datasets')} (CC0)`,
    `Français, Deutsch: ${a('http://openslr.org/94/', 'Multilingual LibriSpeech')}, ${CC_BY_4}`,
    `${t('credits.base')}: ${a('https://www.openslr.org/109/', 'Hi-Fi TTS')} © NVIDIA (Cori Samuel, LibriVox), ${CC_BY_4}`,
  ]
}

function softwareRows(): string {
  const libs: Array<[string, string, string]> = [
    ['three.js', 'https://threejs.org', 'MIT'],
    ['3d-tiles-renderer', 'https://github.com/NASA-AMMOS/3DTilesRendererJS', 'Apache-2.0'],
    ['@takram/three-geospatial', 'https://github.com/takram-design-engineering/three-geospatial', 'MIT'],
    ['postprocessing', 'https://github.com/pmndrs/postprocessing', 'Zlib'],
    ['three-mesh-bvh', 'https://github.com/gkjohnson/three-mesh-bvh', 'MIT'],
    ['Rapier', 'https://rapier.rs', 'Apache-2.0'],
    ['ONNX Runtime Web', 'https://onnxruntime.ai', 'MIT'],
    ['Piper', 'https://github.com/rhasspy/piper', 'MIT'],
    ['straight-skeleton', 'https://github.com/StrandedKitty/straight-skeleton', 'MIT'],
    ['fflate', 'https://github.com/101arrowz/fflate', 'MIT'],
    ['pbf, vector-tile', 'https://github.com/mapbox', 'BSD-3-Clause'],
    ['Draco', 'https://google.github.io/draco/', 'Apache-2.0'],
    ['Tauri', 'https://tauri.app', 'MIT / Apache-2.0'],
  ]
  if (STORE_BUILD) libs.push(['Steamworks SDK', 'https://partner.steamgames.com', '© Valve'])
  return libs.map(([n, u, l]) => `${a(u, n)} (${l})`).join(' · ')
}

let dialog: HTMLDialogElement | null = null

function render(d: HTMLDialogElement): void {
  const rows = dataRows()
    .map(([k, v]) => `<dt>${t(k)}</dt><dd>${v}</dd>`)
    .join('')
  d.innerHTML = `
    <div class="cr-head"><h2>${t('credits.title')}</h2><button type="button" class="cr-x" aria-label="${t('credits.close')}">×</button></div>
    <div class="cr-body">
      <p>${t('credits.by')} <b>Mario</b> · ${a('https://creativecode.es/', 'creativecode.es')}</p>
      <h3>${t('credits.data')}</h3>
      <dl>${rows}</dl>
      <h3>${t('credits.voices')}</h3>
      <p>${t('credits.voicesNote')}</p>
      <ul>${voiceRows()
        .map((r) => `<li>${r}</li>`)
        .join('')}</ul>
      <h3>${t('credits.history')}</h3>
      <p>${t('credits.c30').replace('NACA Aircraft Circular 196', a('https://ntrs.nasa.gov/citations/19930090361', 'NACA Aircraft Circular 196'))}</p>
      <h3>${t('credits.software')}</h3>
      <p>${softwareRows()}</p>
      <h3>${t('credits.fonts')}</h3>
      <p>Inter, Barlow, Barlow Condensed, JetBrains Mono · ${a('https://openfontlicense.org', 'SIL Open Font License 1.1')}</p>
      <p><button type="button" class="cr-more">${t('credits.notices')}</button></p>
      <pre class="cr-notices" hidden></pre>
    </div>`
  d.querySelector('.cr-x')!.addEventListener('click', () => d.close())
  const pre = d.querySelector<HTMLPreElement>('.cr-notices')!
  d.querySelector('.cr-more')!.addEventListener('click', async () => {
    if (!pre.hidden) {
      pre.hidden = true
      return
    }
    try {
      const r = await fetch(`${import.meta.env.BASE_URL}THIRD-PARTY-NOTICES.txt`)
      if (!r.ok) throw new Error(String(r.status))
      pre.textContent = await r.text()
    } catch {
      pre.textContent = t('credits.noticesError')
    }
    pre.hidden = false
  })
}

/** Abre la ventana de créditos. */
export function openCredits(): void {
  if (!dialog) {
    const d = document.createElement('dialog')
    d.id = 'credits'
    // un clic fuera de la caja (en el fondo) la cierra
    d.addEventListener('click', (e) => {
      if (e.target === d) d.close()
    })
    document.body.append(d)
    dialog = d
  }
  render(dialog)
  dialog.showModal()
}

function hook(): void {
  const foot = document.querySelector('#menu .m-foot')
  if (!foot || foot.querySelector('.m-credits')) return
  const b = document.createElement('button')
  b.type = 'button'
  b.className = 'm-credits'
  b.textContent = t('credits.button')
  b.addEventListener('click', openCredits)
  foot.insertBefore(b, foot.querySelector('#menuVersion'))
  onLangChange(() => {
    b.textContent = t('credits.button')
    if (dialog?.open) render(dialog)
  })
}

if (typeof document !== 'undefined') {
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', hook, { once: true })
  else hook()
}
