// Mosaico de imagen del terreno de la versión de tienda (store.ts, STORE_BUILD): en cada tesela, la
// mejor foto que haya (las ortofotos nacionales de providers.ts) sobre un fondo mundial (Landsat de
// NASA GIBS). Lo decide la tesela que se pide, no el punto de salida: al cruzar una frontera la foto
// cambia sola, sin huecos.
//
// Por tesela (x, y, z), con los contornos de regions.ts:
//   - dentro de un país con ortofoto ('in'): su tesela tal cual, los mismos bytes que si se pidiera
//     directamente (en España, el PNOA de siempre);
//   - cerca de una raya o de la costa ('band'): fondo mundial + cada ortofoto que pueda tener algo,
//     quitando sus píxeles «sin imagen» (blanco, negro o transparente según el servicio);
//   - en el resto: solo el fondo mundial.
// Por encima del zoom máximo de una fuente se amplía el recorte de su tesela de ese zoom (como hace
// esriImagery.ts con los niveles que le faltan a Esri), con una caché pequeña de esas teselas.
//
// Lo usan el terreno (mosaicOverlay), los mosaicos z16 de tejados, árboles y puentes
// (mapTiles.loadOrthoMosaic) y las muestras de color (orthoSample.ts), con la URL ficticia
// MOSAIC_URL en lugar de la plantilla de un servidor.

import { SRGBColorSpace, Texture } from 'three'
import { GLOBE_BACKGROUND, PROVIDERS, WORLD_BACKGROUND, type ImageryProvider } from './providers.ts'
import { classify, coverageLoaded, coverageReady, ringsNear, type CoverageClass } from './regions.ts'

export { coverageReady }

/** «URL» del mosaico para las capas que reciben la plantilla de la ortofoto */
export const MOSAIC_URL = 'mosaic:auto/{z}/{x}/{y}'
export function isMosaic(url: string | null | undefined): boolean {
  return !!url && url.startsWith('mosaic:')
}

const TILE = 256
const ACTIVE = PROVIDERS
/** teselas de un zoom menor guardadas para ampliar recortes (256 kB cada una) */
const MAX_ANCESTORS = 64

function tileBox(x: number, y: number, z: number): [number, number, number, number] {
  const n = 2 ** z
  const lon = (v: number) => (v / n) * 360 - 180
  const lat = (v: number) => (Math.atan(Math.sinh(Math.PI * (1 - (2 * v) / n))) * 180) / Math.PI
  return [lon(x), lat(y + 1), lon(x + 1), lat(y)]
}

interface Candidate {
  p: ImageryProvider
  c: CoverageClass
}

/** Ortofotos nacionales que pueden tener algo en la tesela, por prioridad. */
function candidates(x: number, y: number, z: number, minZoomFor = z): Candidate[] {
  const [w, s, e, n] = tileBox(x, y, z)
  const key = `${z}/${x}/${y}`
  const out: Candidate[] = []
  for (const p of ACTIVE) {
    if (minZoomFor < p.minZoom || !p.coverage) continue
    const c = classify(p.coverage, key, w, s, e, n)
    if (c !== 'out') out.push({ p, c })
  }
  return out
}

/** Un fallo que puede pasar solo: la capa lo vuelve a pedir más tarde (cacheRetry.ts). */
class TransientError extends Error {}

/** Bytes de la tesela; null si el servicio dice que no tiene (4xx). */
async function fetchBuf(p: ImageryProvider, x: number, y: number, z: number, signal?: AbortSignal): Promise<ArrayBuffer | null> {
  let r: Response
  try {
    r = await fetch(p.url(x, y, z), { signal })
  } catch (e) {
    if (signal?.aborted) throw e
    throw new TransientError(`${p.id}: ${String(e)}`)
  }
  if (r.status === 429 || r.status >= 500) throw new TransientError(`${p.id}: HTTP ${r.status}`)
  if (!r.ok || r.status === 204) return null
  const buf = await r.arrayBuffer()
  return buf.byteLength > 0 ? buf : null
}

const ancestors = new Map<string, Promise<ImageBitmap | null>>()

function ancestorImage(p: ImageryProvider, x: number, y: number, z: number): Promise<ImageBitmap | null> {
  const key = `${p.id}/${z}/${x}/${y}`
  let pr = ancestors.get(key)
  if (pr) {
    ancestors.delete(key)
    ancestors.set(key, pr)
    return pr
  }
  // (sin señal de aborto: la comparten todas las teselas hijas)
  pr = fetchBuf(p, x, y, z).then((buf) => (buf ? createImageBitmap(new Blob([buf])) : null))
  pr.catch(() => ancestors.delete(key)) // un fallo de red no se guarda
  ancestors.set(key, pr)
  // (las que salen no se cierran: puede estar esperándolas un recorte)
  if (ancestors.size > MAX_ANCESTORS) ancestors.delete(ancestors.keys().next().value!)
  return pr
}

/** Imagen de una fuente para la tesela: la suya o el recorte ampliado de la de su zoom máximo. */
interface Layer {
  img: ImageBitmap
  /** la imagen es solo de esta tesela (se cierra al acabar) */
  own: boolean
  sx: number
  sy: number
  sw: number
  /** los bytes de la tesela, si es suya */
  buf?: ArrayBuffer
}

async function loadLayer(p: ImageryProvider, x: number, y: number, z: number, signal?: AbortSignal): Promise<Layer | null> {
  if (z <= p.maxZoom) {
    const buf = await fetchBuf(p, x, y, z, signal)
    if (!buf) return null
    const img = await createImageBitmap(new Blob([buf]))
    return { img, own: true, sx: 0, sy: 0, sw: img.width, buf }
  }
  const d = z - p.maxZoom
  const img = await ancestorImage(p, x >> d, y >> d, p.maxZoom)
  signal?.throwIfAborted()
  if (!img) return null
  const sw = img.width / 2 ** d
  return { img, own: false, sx: (x - ((x >> d) << d)) * sw, sy: (y - ((y >> d) << d)) * sw, sw }
}

function drawLayer(ctx: OffscreenCanvasRenderingContext2D, l: Layer): void {
  ctx.imageSmoothingEnabled = true
  ctx.imageSmoothingQuality = 'high'
  if (l.own) {
    ctx.drawImage(l.img, 0, 0, TILE, TILE)
    return
  }
  // recorte ampliado, con dos píxeles de margen (recortados por el clip) para que dos teselas
  // vecinas casen sin costura (como esriImagery.drawTileCrop)
  const x0 = Math.max(0, Math.floor(l.sx) - 2)
  const y0 = Math.max(0, Math.floor(l.sy) - 2)
  const x1 = Math.min(l.img.width, Math.ceil(l.sx + l.sw) + 2)
  const y1 = Math.min(l.img.height, Math.ceil(l.sy + l.sw) + 2)
  const k = TILE / l.sw
  ctx.save()
  ctx.beginPath()
  ctx.rect(0, 0, TILE, TILE)
  ctx.clip()
  ctx.drawImage(l.img, x0, y0, x1 - x0, y1 - y0, (x0 - l.sx) * k, (y0 - l.sy) * k, (x1 - x0) * k, (y1 - y0) * k)
  ctx.restore()
}

let scratch: OffscreenCanvasRenderingContext2D | null = null

/** por debajo de esta fracción de píxeles «sin imagen» la tesela se toma entera (son tejados, espuma…) */
const EMPTY_MIN = 0.02

/** margen alrededor del contorno de las fuentes con `clip` */
const CLIP_PAD_M = 1000

let clipCtx: OffscreenCanvasRenderingContext2D | null = null

/** Deja en `ctx` solo lo que cae dentro del contorno de `p` (más CLIP_PAD_M) en la tesela. */
function clipToCoverage(ctx: OffscreenCanvasRenderingContext2D, p: ImageryProvider, x: number, y: number, z: number): void {
  const [w, s, e, n] = tileBox(x, y, z)
  const pad = CLIP_PAD_M / 111320
  const rings = ringsNear(p.coverage!, w - 2 * pad, s - pad, e + 2 * pad, n + pad)
  clipCtx ??= new OffscreenCanvas(TILE, TILE).getContext('2d')!
  const m = clipCtx
  m.clearRect(0, 0, TILE, TILE)
  const N = 2 ** z
  const path = new Path2D()
  for (const pts of rings) {
    for (let i = 0; i < pts.length; i += 2) {
      const r = (pts[i + 1] * Math.PI) / 180
      const px = (((pts[i] + 180) / 360) * N - x) * TILE
      const py = (((1 - Math.log(Math.tan(r) + 1 / Math.cos(r)) / Math.PI) / 2) * N - y) * TILE
      if (i === 0) path.moveTo(px, py)
      else path.lineTo(px, py)
    }
    path.closePath()
  }
  m.fillStyle = '#fff'
  m.strokeStyle = '#fff'
  m.fill(path, 'evenodd')
  // (el margen: el contorno pintado con un trazo de dos márgenes de ancho)
  const tileM = (40075016.7 * Math.cos((((s + n) / 2) * Math.PI) / 180)) / N
  m.lineWidth = (2 * CLIP_PAD_M * TILE) / tileM
  m.lineJoin = 'round'
  m.stroke(path)
  ctx.save()
  ctx.globalCompositeOperation = 'destination-in'
  ctx.drawImage(m.canvas, 0, 0)
  ctx.restore()
}

/**
 * Píxeles «sin imagen» de la capa: null si no tiene (o tan pocos que son detalles de la foto: un
 * tejado blanco, la espuma de una ola), o la imagen con esos píxeles transparentes y la fracción
 * que quedan con imagen. El relleno de los JPEG queda entre 250 y 255: se quita lo ≥ 248 y, junto
 * a lo quitado, el cerco claro que deja la compresión (si no, una raya de puntos blancos en la
 * frontera). Con `clip`, además, solo dentro de su contorno (+ 1 km): las de `clip` siempre y todas
 * donde la tesela la comparten dos o más (al otro lado de la raya muchas pintan algo que no es suyo),
 * y todas en los niveles lejanos, z ≤ 12 (allí varias pintan el mundo entero).
 */
function emptyPixels(l: Layer, p: ImageryProvider, x: number, y: number, z: number, clip: boolean): { masked: ImageData; kept: number } | null {
  scratch ??= new OffscreenCanvas(TILE, TILE).getContext('2d', { willReadFrequently: true })!
  scratch.clearRect(0, 0, TILE, TILE)
  drawLayer(scratch, l)
  if (clip) clipToCoverage(scratch, p, x, y, z)
  const im = scratch.getImageData(0, 0, TILE, TILE)
  const d = im.data
  const nodata = p.nodata
  const empty = new Uint8Array(TILE * TILE)
  let cut = 0
  for (let i = 0, o = 0; i < empty.length; i++, o += 4) {
    const r = d[o]
    const g = d[o + 1]
    const b = d[o + 2]
    if (d[o + 3] < 128 || (nodata === 'white' && r >= 248 && g >= 248 && b >= 248) || (nodata === 'black' && r <= 3 && g <= 3 && b <= 3)) {
      empty[i] = 1
      cut++
    }
  }
  if (cut / empty.length < EMPTY_MIN) return null
  for (let i = 0, o = 0; i < empty.length; i++, o += 4) {
    if (empty[i]) {
      d[o + 3] = 0
      continue
    }
    const lo = nodata === 'white' ? Math.min(d[o], d[o + 1], d[o + 2]) >= 215 : nodata === 'black' ? Math.max(d[o], d[o + 1], d[o + 2]) <= 30 : d[o + 3] < 250
    if (!lo) continue
    const px = i % TILE
    const py = (i - px) / TILE
    let near = false
    for (let dy = -2; dy <= 2 && !near; dy++) {
      const yy = py + dy
      if (yy < 0 || yy >= TILE) continue
      for (let dx = -2; dx <= 2; dx++) {
        const xx = px + dx
        if (xx >= 0 && xx < TILE && empty[yy * TILE + xx]) {
          near = true
          break
        }
      }
    }
    if (near) {
      d[o + 3] = 0
      cut++
    }
  }
  return { masked: im, kept: 1 - cut / empty.length }
}

/**
 * Fondo de la tesela. En el mapa-globo (`globe`): Blue Marble en los niveles lejanos y, más cerca,
 * Landsat con su mar negro cambiado por el de Blue Marble. En el juego basta Landsat: el agua la
 * pinta el sombreado del agua (render/Water.ts).
 */
async function loadBackground(x: number, y: number, z: number, signal: AbortSignal | undefined, globe: boolean): Promise<Layer | null> {
  if (!globe) return loadLayer(WORLD_BACKGROUND, x, y, z, signal)
  if (z <= GLOBE_BACKGROUND.maxZoom) return loadLayer(GLOBE_BACKGROUND, x, y, z, signal)
  const [w, bm] = await Promise.all([loadLayer(WORLD_BACKGROUND, x, y, z, signal), loadLayer(GLOBE_BACKGROUND, x, y, z, signal)])
  if (!w || !bm) return w ?? bm
  const m = emptyPixels(w, WORLD_BACKGROUND, x, y, z, false)
  if (!m) {
    if (bm.own) bm.img.close()
    return w
  }
  const cv = new OffscreenCanvas(TILE, TILE)
  const ctx = cv.getContext('2d')!
  drawLayer(ctx, bm)
  scratch!.putImageData(m.masked, 0, 0)
  ctx.drawImage(scratch!.canvas, 0, 0)
  for (const l of [w, bm]) if (l.own) l.img.close()
  return { img: cv.transferToImageBitmap(), own: true, sx: 0, sy: 0, sw: TILE }
}

/** Resultado: los bytes de una sola fuente, tal cual, o la imagen compuesta. */
export type MosaicTile = { buffer: ArrayBuffer; bitmap?: undefined } | { bitmap: ImageBitmap; buffer?: undefined }

/** La tesela (x, y, z) del mosaico (imagen sin voltear). */
export async function mosaicTile(x: number, y: number, z: number, signal?: AbortSignal, globe = false): Promise<MosaicTile> {
  await coverageReady()
  const cands = candidates(x, y, z)
  const inner = cands.find((c) => c.c === 'in')
  // dentro de un país: su foto tal cual
  if (inner && z <= inner.p.maxZoom) {
    const buf = await fetchBuf(inner.p, x, y, z, signal)
    if (buf) return { buffer: buf }
  }
  const layers = inner ? [inner] : cands
  // en mitad de la nada: el fondo tal cual
  if (layers.length === 0 && z <= WORLD_BACKGROUND.maxZoom && !globe) {
    const buf = await fetchBuf(WORLD_BACKGROUND, x, y, z, signal)
    if (buf) return { buffer: buf }
  }
  // cerca de una raya: primero las nacionales; si la de más prioridad cubre la tesela entera, ella
  // sola, tal cual (en las costas y fronteras de España, el PNOA de siempre)
  const loaded = await Promise.all(
    layers.map((c) =>
      loadLayer(c.p, x, y, z, signal).catch((e) => {
        // (una nacional caída no deja la tesela sin fondo; sí se reintenta si era pasajero)
        if (e instanceof TransientError) throw e
        return null
      }),
    ),
  )
  signal?.throwIfAborted()
  // (dentro del país no se miran los píxeles: la foto lo cubre todo)
  const masks = loaded.map((l, i) => (l && layers[i].c === 'band' ? emptyPixels(l, layers[i].p, x, y, z, layers.length > 1 || !!layers[i].p.clip || z <= 12) : null))
  try {
    const top = loaded.findIndex((l, i) => l && (masks[i]?.kept ?? 1) > 0)
    if (top >= 0 && !masks[top]) {
      const l = loaded[top]!
      if (l.buf) return { buffer: l.buf }
      // (recorte ampliado de una que cubre la tesela entera: sin fondo debajo)
      const cv = new OffscreenCanvas(TILE, TILE)
      drawLayer(cv.getContext('2d')!, l)
      return { bitmap: cv.transferToImageBitmap() }
    }
    // compuesta: fondo y encima las nacionales con imagen, de menos a más prioridad
    const bg = await loadBackground(x, y, z, signal, globe)
    signal?.throwIfAborted()
    const cv = new OffscreenCanvas(TILE, TILE)
    const ctx = cv.getContext('2d')!
    if (bg) {
      drawLayer(ctx, bg)
      if (bg.own) bg.img.close()
    }
    for (let i = layers.length - 1; i >= 0; i--) {
      const l = loaded[i]
      const m = masks[i]
      if (!l || (m && m.kept === 0)) continue
      if (!m) drawLayer(ctx, l)
      else {
        scratch!.putImageData(m.masked, 0, 0)
        ctx.drawImage(scratch!.canvas, 0, 0)
      }
    }
    return { bitmap: cv.transferToImageBitmap() }
  } finally {
    for (const l of loaded) if (l?.own) l.img.close()
  }
}

/** La tesela como imagen (quien la pide la cierra). */
export async function mosaicBitmap(x: number, y: number, z: number, signal?: AbortSignal): Promise<ImageBitmap> {
  const t = await mosaicTile(x, y, z, signal)
  return t.bitmap ?? createImageBitmap(new Blob([t.buffer]))
}

/**
 * ¿La tesela z14 (x, y) solo tiene el fondo mundial (30 m/píxel)? Ahí la foto no sirve para
 * encontrar copas de árbol, ni para el color de tejados y calzadas: se usan las manchas de bosque
 * del mapa y colores por defecto. (Con los contornos ya cargados: coverageReady.)
 */
export function coarseOnly(x: number, y: number): boolean {
  return candidates(x, y, 14, 16).filter((c) => c.p.maxZoom >= 16).length === 0
}

/**
 * Capa de imagen para el terreno (un XYZTilesOverlay de 3d-tiles-renderer, que se pasa para no
 * importar aquí sus plugins) con el mosaico: misma textura que la librería cuando la tesela es de
 * una sola fuente.
 */
export function mosaicOverlay(XYZTilesOverlay: new (o: object) => any, levels: number, globe = false): any {
  const overlay = new XYZTilesOverlay({ url: MOSAIC_URL, levels })
  const src = overlay.imageSource
  src.fetchItem = async ([x, y, z]: number[], signal: AbortSignal): Promise<Texture> => {
    const t = await mosaicTile(x, y, z, signal, globe)
    if (t.buffer) return src.processBufferToTexture(t.buffer)
    const img = await createImageBitmap(t.bitmap, { imageOrientation: 'flipY', premultiplyAlpha: 'none', colorSpaceConversion: 'none' })
    t.bitmap.close()
    const tex = new Texture(img)
    tex.generateMipmaps = false
    tex.colorSpace = SRGBColorSpace
    tex.needsUpdate = true
    return tex
  }
  return overlay
}

/**
 * Atribuciones de las fuentes que se ven alrededor de (lat, lon): las nacionales de la zona
 * (tesela z9, unos 50–80 km) y el fondo si hace falta.
 */
export function attributionsNear(lat: number, lon: number): string[] {
  if (!coverageLoaded()) {
    void coverageReady()
    return [WORLD_BACKGROUND.attribution]
  }
  const z = 9
  const n = 2 ** z
  const x = Math.floor(((lon + 180) / 360) * n)
  const r = (lat * Math.PI) / 180
  const y = Math.floor(((1 - Math.log(Math.tan(r) + 1 / Math.cos(r)) / Math.PI) / 2) * n)
  const cands = candidates(x, y, z, 99)
  const out = cands.map((c) => c.p.attribution)
  if (!cands.some((c) => c.c === 'in')) out.push(WORLD_BACKGROUND.attribution)
  return out
}
