// Registro de las fuentes de imagen del terreno (ortofotos nacionales y fondo mundial) que usa la
// versión de tienda (store.ts, STORE_BUILD). La versión libre sigue con el PNOA en España y Esri
// fuera (World.ts), como siempre.
//
// Cada fuente lleva lo que pide su licencia (atribución), dónde se leyó y cuándo.
//
// Para añadir un país: una entrada aquí (id, URL, zooms, color de «sin imagen», licencia) y su
// contorno en tools/imagery-coverage.mjs (que regenera coverage.ts). El orden de PROVIDERS es la
// prioridad: donde se solapan dos, gana la primera. Las que llevan `clip` van detrás de sus vecinas.

/** Cómo marca el servicio los píxeles sin imagen (fuera de su país, dentro de su tesela). */
export type NoData = 'white' | 'black' | 'alpha'

export interface ImageryProvider {
  id: string
  /** nombre para las notas y los créditos */
  name: string
  /** atribución corta que se ve en pantalla mientras se usa */
  attribution: string
  licence: { name: string; url: string; /** fecha en que se leyó */ read: string }
  /** condiciones del servicio de teselas (si son aparte de la licencia) */
  terms?: string
  /** URL de la tesela Web Mercator (x, y, z) */
  url: (x: number, y: number, z: number) => string
  /** servidores (para netWatch.ts) */
  hosts: string[]
  minZoom: number
  maxZoom: number
  nodata: NoData
  /** id del contorno en coverage.ts; null = todo el mundo (fondo) */
  coverage: string | null
  /**
   * El servicio pinta fuera de su país (borroso o con imagen de otro sitio) también donde no tiene
   * vecino con ortofoto: se recorta siempre por su contorno (con 1 km de margen). Las demás solo se
   * recortan donde comparten tesela con otra.
   */
  clip?: boolean
}

const R = 6378137 * Math.PI
/** caja EPSG:3857 de la tesela, «oeste,sur,este,norte» (para WMS 1.3.0 con CRS=EPSG:3857) */
function bbox3857(x: number, y: number, z: number): string {
  const size = (2 * R) / 2 ** z
  const w = -R + x * size
  const n = R - y * size
  return `${w},${n - size},${w + size},${n}`
}
function wms(base: string, layers: string): (x: number, y: number, z: number) => string {
  const sep = base.includes('?') ? '&' : '?'
  return (x, y, z) =>
    `${base}${sep}SERVICE=WMS&VERSION=1.3.0&REQUEST=GetMap&LAYERS=${layers}&STYLES=&CRS=EPSG:3857&BBOX=${bbox3857(x, y, z)}&WIDTH=256&HEIGHT=256&FORMAT=image/jpeg`
}
const xyz = (tpl: string) => (x: number, y: number, z: number) =>
  tpl.replace('{z}', String(z)).replace('{x}', String(x)).replace('{y}', String(y))

const READ = '2026-12-07'
const DL_BY = { name: 'Datenlizenz Deutschland – Namensnennung 2.0', url: 'https://www.govdata.de/dl-de/by-2-0', read: READ }
const CC_BY = 'https://creativecommons.org/licenses/by/4.0/'

/** PNOA (España): la misma URL que World.ts usa en las dos versiones */
export const PNOA_URL =
  'https://www.ign.es/wmts/pnoa-ma?request=GetTile&service=WMTS&VERSION=1.0.0&Layer=OI.OrthoimageCoverage&Style=default&Format=image/jpeg&TileMatrixSet=GoogleMapsCompatible&TileMatrix={z}&TileRow={y}&TileCol={x}'

export const PROVIDERS: ImageryProvider[] = [
  {
    id: 'fr-ign',
    name: 'BD ORTHO® (IGN France, Géoplateforme)',
    attribution: 'IGN – BD ORTHO® (Licence Ouverte 2.0)',
    licence: { name: 'Licence Ouverte / Open Licence Etalab 2.0', url: 'https://www.data.gouv.fr/pages/legal/licences/etalab-2.0', read: READ },
    terms: 'https://cartes.gouv.fr/cgu',
    url: xyz(
      'https://data.geopf.fr/wmts?SERVICE=WMTS&REQUEST=GetTile&VERSION=1.0.0&LAYER=ORTHOIMAGERY.ORTHOPHOTOS&STYLE=normal&FORMAT=image/jpeg&TILEMATRIXSET=PM&TILEMATRIX={z}&TILEROW={y}&TILECOL={x}',
    ),
    hosts: ['data.geopf.fr'],
    minZoom: 8,
    maxZoom: 19,
    nodata: 'white',
    coverage: 'fr-ign',
  },
  {
    id: 'nl-pdok',
    name: 'Luchtfoto PDOK (Beeldmateriaal Nederland)',
    attribution: 'Luchtfoto © Beeldmateriaal.nl (CC BY 4.0)',
    licence: { name: 'CC BY 4.0', url: 'https://www.nationaalgeoregister.nl' /* registro 7b424340… (25 cm) */, read: READ },
    // (la capa de 8 cm deja franjas blancas en la frontera; la de 25 cm llega más lejos)
    url: xyz('https://service.pdok.nl/hwh/luchtfotorgb/wmts/v1_0/Actueel_ortho25/EPSG:3857/{z}/{x}/{y}.jpeg'),
    hosts: ['service.pdok.nl'],
    minZoom: 8,
    maxZoom: 19,
    nodata: 'white',
    coverage: 'nl-pdok',
  },
  {
    id: 'be-vl',
    name: 'Orthofoto Digitaal Vlaanderen',
    attribution: 'Bron: Luchtopnamen Digitaal Vlaanderen',
    licence: {
      name: 'Modellicentie voor gratis hergebruik',
      url: 'https://www.vlaanderen.be/digitaal-vlaanderen/onze-diensten-en-platformen/open-data/voorwaarden-voor-het-hergebruik-van-overheidsinformatie/modellicentie-gratis-hergebruik',
      read: READ,
    },
    // (su WMTS solo da PNG de ~150 kB; el WMS da JPEG)
    url: wms('https://geo.api.vlaanderen.be/OMWRGBMRVL/wms', 'Ortho'),
    hosts: ['geo.api.vlaanderen.be'],
    minZoom: 8,
    maxZoom: 19,
    nodata: 'white',
    coverage: 'be-vl',
  },
  {
    id: 'be-wal',
    name: 'Orthophotos SPW (Wallonie)',
    attribution: 'Source : Service public de Wallonie (SPW) - Orthophotos',
    licence: { name: 'CC BY 4.0', url: 'https://metawal.wallonie.be/geonetwork/srv/api/records/dfc9f3a2-adff-4b7f-ab77-8a890c4cabbb', read: READ },
    terms: 'https://geoportail.wallonie.be/files/documents/ConditionsSPW/LicServicesSPW.pdf',
    url: wms('https://geoservices.wallonie.be/arcgis/services/IMAGERIE/ORTHO_LAST/MapServer/WMSServer', '0'),
    hosts: ['geoservices.wallonie.be'],
    minZoom: 8,
    maxZoom: 19,
    nodata: 'white',
    coverage: 'be-wal',
  },
  {
    id: 'lu-act',
    name: 'Orthophoto ACT (Luxembourg, geoportail.lu)',
    attribution: 'Orthophoto © ACT Luxembourg (CC0)',
    licence: { name: 'CC0', url: 'https://data.public.lu/en/datasets/inspire-annex-ii-theme-orthoimagery-orthoimagecoverage-2025-summer/', read: READ },
    terms: 'https://geoportal.lu/en/about-us/terms-conditions/',
    url: xyz('https://wmts1.geoportail.lu/opendata/wmts/ortho_latest/GLOBAL_WEBMERCATOR_4_V3/{z}/{x}/{y}.jpeg'),
    hosts: ['wmts1.geoportail.lu'],
    minZoom: 8,
    maxZoom: 19,
    nodata: 'white',
    coverage: 'lu-act',
  },
  {
    id: 'pt-dgt',
    name: 'Ortos 2025 (Direção-Geral do Território)',
    attribution: 'Fonte: Direção-Geral do Território (DGT), CC BY 4.0',
    licence: { name: 'CC BY 4.0', url: 'https://snig.dgterritorio.gov.pt/rndg/srv/api/records/96d83932-f957-40d6-a2ea-3a25751c4b2d', read: READ },
    terms: 'https://www.dgterritorio.gov.pt/dados-abertos',
    url: wms('https://geo.dgterritorio.gov.pt/wms/ortos2025', 'Ortos2025-RGB'),
    hosts: ['geo.dgterritorio.gov.pt'],
    minZoom: 8,
    maxZoom: 19,
    nodata: 'white',
    coverage: 'pt-dgt',
  },
  {
    id: 'at-basemap',
    name: 'basemap.at Orthofoto',
    attribution: 'Datenquelle: basemap.at',
    licence: { name: 'CC BY 4.0', url: 'https://basemap.at/', read: READ },
    url: xyz('https://mapsneu.wien.gv.at/basemap/bmaporthofoto30cm/normal/google3857/{z}/{y}/{x}.jpeg'),
    hosts: ['mapsneu.wien.gv.at'],
    minZoom: 8,
    maxZoom: 19,
    nodata: 'white',
    coverage: 'at-basemap',
  },
  // Alemania: por estados (no hay un servicio federal abierto)
  {
    id: 'de-by',
    name: 'DOP Bayern (Bayerische Vermessungsverwaltung)',
    attribution: 'Bayerische Vermessungsverwaltung – www.geodaten.bayern.de (CC BY 4.0)',
    licence: { name: 'CC BY 4.0', url: 'https://geodaten.bayern.de/odd/m/3/html/nutzungsbedingungen.html', read: READ },
    url: (x, y, z) => `https://wmtsod${1 + ((x + y) % 9)}.bayernwolke.de/wmts/by_dop/smerc/${z}/${x}/${y}`,
    hosts: [1, 2, 3, 4, 5, 6, 7, 8, 9].map((i) => `wmtsod${i}.bayernwolke.de`),
    minZoom: 8,
    maxZoom: 19,
    nodata: 'alpha',
    coverage: 'de-by',
  },
  {
    id: 'de-nw',
    name: 'DOP Nordrhein-Westfalen (Geobasis NRW)',
    attribution: 'Geobasis NRW (dl-de/zero-2-0)',
    licence: { name: 'Datenlizenz Deutschland – Zero 2.0', url: 'https://www.govdata.de/dl-de/zero-2-0', read: READ },
    url: wms('https://www.wms.nrw.de/geobasis/wms_nw_dop', 'nw_dop_rgb'),
    hosts: ['www.wms.nrw.de'],
    minZoom: 8,
    maxZoom: 19,
    nodata: 'white',
    coverage: 'de-nw',
  },
  {
    id: 'de-bb',
    name: 'DOP Brandenburg + Berlin (LGB)',
    attribution: '© GeoBasis-DE/LGB, © Geoportal Berlin (dl-de/by-2-0)',
    licence: DL_BY,
    url: wms('https://isk.geobasis-bb.de/mapproxy/dop20c/service/wms', 'bebb_dop20c'),
    hosts: ['isk.geobasis-bb.de'],
    minZoom: 8,
    maxZoom: 19,
    nodata: 'white',
    coverage: 'de-bb',
  },
  {
    id: 'de-he',
    name: 'DOP Hessen (HVBG)',
    attribution: 'Hessische Verwaltung für Bodenmanagement und Geoinformation',
    licence: { name: 'Nutzung ohne Einschränkung (Capabilities)', url: 'https://www.gds-srv.hessen.de/cgi-bin/lika-services/ogc-free-images.ows?SERVICE=WMS&REQUEST=GetCapabilities', read: READ },
    url: wms('https://www.gds-srv.hessen.de/cgi-bin/lika-services/ogc-free-images.ows', 'he_dop_rgb'),
    hosts: ['www.gds-srv.hessen.de'],
    minZoom: 8,
    maxZoom: 19,
    nodata: 'white',
    coverage: 'de-he',
  },
  {
    id: 'de-ni',
    name: 'DOP Niedersachsen (LGLN)',
    attribution: 'LGLN, CC BY 4.0',
    licence: { name: 'CC BY 4.0', url: CC_BY, read: READ },
    url: wms('https://opendata.lgln.niedersachsen.de/doorman/noauth/dop_wms', 'ni_dop20'),
    hosts: ['opendata.lgln.niedersachsen.de'],
    minZoom: 8,
    maxZoom: 19,
    nodata: 'white',
    coverage: 'de-ni',
  },
  {
    id: 'de-hb',
    name: 'DOP Bremen (Landesamt GeoInformation Bremen)',
    attribution: 'Landesamt GeoInformation Bremen (CC BY)',
    licence: { name: 'CC BY 4.0', url: CC_BY, read: READ },
    url: wms('https://geodienste.bremen.de/wms_dop20_2023', 'DOP20_2023_HB,DOP20_2023_BHV'),
    hosts: ['geodienste.bremen.de'],
    minZoom: 8,
    maxZoom: 19,
    nodata: 'white',
    coverage: 'de-hb',
  },
  {
    id: 'de-sn',
    name: 'DOP Sachsen (GeoSN)',
    attribution: 'Quelle: GeoSN, dl-de/by-2-0',
    licence: { ...DL_BY, url: 'https://www.landesvermessung.sachsen.de/allgemeine-nutzungsbedingungen-8954.html' },
    url: wms('https://geodienste.sachsen.de/wms_geosn_dop-rgb/guest', 'sn_dop_020'),
    hosts: ['geodienste.sachsen.de'],
    minZoom: 8,
    maxZoom: 19,
    nodata: 'white',
    coverage: 'de-sn',
  },
  {
    id: 'de-th',
    name: 'DOP Thüringen (GDI-Th)',
    attribution: '© GDI-Th (CC BY 4.0)',
    licence: { name: 'CC BY 4.0', url: CC_BY, read: READ },
    url: wms('https://www.geoproxy.geoportal-th.de/geoproxy/services/DOP', 'th_dop'),
    hosts: ['www.geoproxy.geoportal-th.de'],
    minZoom: 10,
    maxZoom: 19,
    nodata: 'white',
    coverage: 'de-th',
  },
  {
    id: 'de-rp',
    name: 'DOP Rheinland-Pfalz (LVermGeo)',
    attribution: '©GeoBasis-DE / LVermGeoRP, dl-de/by-2-0',
    licence: DL_BY,
    url: wms('https://geo4.service24.rlp.de/wms/rp_dop20.fcgi', 'rp_dop20'),
    hosts: ['geo4.service24.rlp.de'],
    minZoom: 8,
    maxZoom: 19,
    nodata: 'white',
    coverage: 'de-rp',
  },
  {
    id: 'cz-cuzk',
    name: 'Ortofoto ČÚZK',
    attribution: 'ČÚZK – on-line (CC BY 4.0)',
    licence: { name: 'CC BY 4.0', url: 'https://cuzk.gov.cz' /* «Podmínky poskytování síťových služeb» */, read: READ },
    url: xyz('https://ags.cuzk.gov.cz/arcgis1/rest/services/ORTOFOTO_WM/MapServer/tile/{z}/{y}/{x}'),
    hosts: ['ags.cuzk.gov.cz'],
    minZoom: 8,
    maxZoom: 19,
    nodata: 'alpha',
    coverage: 'cz-cuzk',
  },
  {
    id: 'pl-gugik',
    name: 'Ortofotomapa (GUGiK, geoportal.gov.pl)',
    attribution: 'GUGiK / geoportal.gov.pl',
    licence: { name: 'Uso libre y gratuito (ustawa Pgik)', url: 'https://www.geoportal.gov.pl/pl/dane/ortofotomapa/', read: READ },
    // (prohíben la descarga automática masiva: el juego solo pide lo que se ve, sin precargar)
    url: xyz(
      'https://mapy.geoportal.gov.pl/wss/service/PZGIK/ORTO/WMTS/StandardResolution?SERVICE=WMTS&REQUEST=GetTile&VERSION=1.0.0&LAYER=ORTOFOTOMAPA&STYLE=default&TILEMATRIXSET=EPSG:3857&TILEMATRIX=EPSG:3857:{z}&TILEROW={y}&TILECOL={x}&FORMAT=image/jpeg',
    ),
    hosts: ['mapy.geoportal.gov.pl'],
    minZoom: 8,
    maxZoom: 19,
    nodata: 'black',
    coverage: 'pl-gugik',
  },
  // El PNOA detrás de Francia y Portugal: en la raya manda la foto que sabe dónde acaba
  {
    id: 'es-pnoa',
    name: 'PNOA (Instituto Geográfico Nacional)',
    attribution: 'PNOA © Instituto Geográfico Nacional (scne.es)',
    licence: { name: 'CC BY 4.0', url: CC_BY, read: READ },
    url: xyz(PNOA_URL),
    hosts: ['www.ign.es'],
    minZoom: 0,
    maxZoom: 20,
    nodata: 'white',
    coverage: 'es-pnoa',
    // (fuera de España da un relleno borroso de color, no blanco: en la raya con Francia y Portugal
    // se recorta por el contorno como todas las que comparten tesela; en la costa va entera)
  },
  // Suiza la última de Europa: su capa también pinta los países vecinos (a menos resolución)
  {
    id: 'ch-swisstopo',
    name: 'SWISSIMAGE (swisstopo)',
    attribution: '© swisstopo',
    licence: { name: 'swisstopo OGD', url: 'https://www.swisstopo.admin.ch/en/terms-of-use-free-geodata-and-geoservices', read: READ },
    terms: 'https://www.geo.admin.ch/en/general-terms-of-use-fsdi',
    url: xyz('https://wmts.geo.admin.ch/1.0.0/ch.swisstopo.swissimage/default/current/3857/{z}/{x}/{y}.jpeg'),
    hosts: ['wmts.geo.admin.ch'],
    minZoom: 8,
    maxZoom: 19,
    nodata: 'white',
    coverage: 'ch-swisstopo',
    clip: true,
  },
  {
    id: 'us-usgs',
    name: 'USGS The National Map: Orthoimagery',
    attribution: 'USGS The National Map: Orthoimagery',
    licence: { name: 'Public domain', url: 'https://basemap.nationalmap.gov/arcgis/rest/services/USGSImageryOnly/MapServer', read: READ },
    url: xyz('https://basemap.nationalmap.gov/arcgis/rest/services/USGSImageryOnly/MapServer/tile/{z}/{y}/{x}'),
    hosts: ['basemap.nationalmap.gov'],
    minZoom: 8,
    maxZoom: 16,
    nodata: 'white',
    coverage: 'us-usgs',
  },
  {
    id: 'jp-gsi',
    name: '地理院タイル (GSI Japan) シームレス空中写真',
    attribution: '地理院タイル (GSI Japan)',
    licence: { name: 'Public Data License 1.0', url: 'https://maps.gsi.go.jp/development/ichiran.html', read: READ },
    // (de z14 a z18 es foto aérea; por debajo, Landsat con otras atribuciones: ahí va el fondo)
    url: xyz('https://cyberjapandata.gsi.go.jp/xyz/seamlessphoto/{z}/{x}/{y}.jpg'),
    hosts: ['cyberjapandata.gsi.go.jp'],
    minZoom: 14,
    maxZoom: 18,
    nodata: 'white',
    coverage: 'jp-gsi',
  },
]

/** Fondo mundial de la versión de tienda: Landsat de hacia el año 2000, 30 m, hasta z12 (CC0). */
export const WORLD_BACKGROUND: ImageryProvider = {
  id: 'world-gibs',
  name: 'NASA GIBS – Landsat WELD True Color',
  attribution: 'Landsat WELD · NASA GIBS',
  licence: { name: 'CC0 (NASA Earth science data)', url: 'https://www.earthdata.nasa.gov/earth-observation-data/data-use-policy', read: READ },
  terms: 'https://nasa-gibs.github.io/gibs-api-docs/',
  url: xyz(
    'https://gibs.earthdata.nasa.gov/wmts/epsg3857/best/Landsat_WELD_CorrectedReflectance_TrueColor_Global_Annual/default/2000-12-01/GoogleMapsCompatible_Level12/{z}/{y}/{x}.jpg',
  ),
  hosts: ['gibs.earthdata.nasa.gov'],
  minZoom: 0,
  maxZoom: 12,
  nodata: 'black',
  coverage: null,
}

/**
 * Fondo del mapa-globo del menú en los niveles lejanos (500 m, hasta z8) y en el mar, que en
 * Landsat WELD sale negro. Mismas condiciones que el fondo (NASA GIBS, CC0).
 */
export const GLOBE_BACKGROUND: ImageryProvider = {
  ...WORLD_BACKGROUND,
  id: 'world-bluemarble',
  name: 'NASA GIBS – Blue Marble Next Generation',
  attribution: 'Blue Marble · NASA GIBS',
  url: xyz('https://gibs.earthdata.nasa.gov/wmts/epsg3857/best/BlueMarble_NextGeneration/default/GoogleMapsCompatible_Level8/{z}/{y}/{x}.jpg'),
  maxZoom: 8,
}

/**
 * Servidores de las fuentes de la versión de tienda y su servicio para netWatch.ts: 'gibs' el fondo,
 * 'pnoa' el PNOA, 'ortho' las demás ortofotos nacionales.
 */
export function imageryHosts(): Array<[string, string]> {
  return [...PROVIDERS, WORLD_BACKGROUND].flatMap((p) =>
    p.hosts.map((h): [string, string] => [h, p.coverage === null ? 'gibs' : p.id === 'es-pnoa' ? 'pnoa' : 'ortho']),
  )
}
