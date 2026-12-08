// Rótulos de países y ciudades para el mapa-globo del menú en la versión de tienda (en la libre son
// las teselas de Esri «World_Boundaries_and_Places»). Se dibujan en cada tesela a partir de la capa
// `place` de las teselas vectoriales de OpenFreeMap (OpenMapTiles, datos de OpenStreetMap, ODbL),
// en el idioma del juego cuando OSM tiene el nombre traducido.
//
// Cada rótulo va en la tesela donde cae su punto y se desplaza lo justo para no salirse de ella
// (así no queda cortado por la mitad en el borde de dos teselas).

import { SRGBColorSpace, Texture } from 'three'
import { fetchVectorTile } from '../mapTiles.ts'

const TILE = 256
/** nivel máximo de las teselas vectoriales (por encima se reutiliza el z14 del antepasado) */
const MAX_Z = 14

interface Style {
  minZoom: number
  font: number
  bold: boolean
}
const STYLE: Record<string, Style> = {
  continent: { minZoom: 0, font: 13, bold: true },
  country: { minZoom: 2, font: 13, bold: true },
  state: { minZoom: 5, font: 11, bold: false },
  city: { minZoom: 4, font: 12, bold: true },
  town: { minZoom: 8, font: 11, bold: false },
  village: { minZoom: 11, font: 10, bold: false },
  hamlet: { minZoom: 13, font: 10, bold: false },
}

export function placeLabelsOverlay(XYZTilesOverlay: new (o: object) => any, lang: () => string): any {
  const overlay = new XYZTilesOverlay({ url: 'labels:{z}/{x}/{y}', levels: 17 })
  const src = overlay.imageSource
  src.fetchItem = async ([x, y, z]: number[], signal: AbortSignal): Promise<Texture> => {
    const cv = new OffscreenCanvas(TILE, TILE)
    const ctx = cv.getContext('2d')!
    const vz = Math.min(z, MAX_Z)
    const d = z - vz
    const vt = await fetchVectorTile(x >> d, y >> d, signal, vz).catch(() => null)
    signal.throwIfAborted()
    const layer = vt?.layers.place
    if (layer) {
      const l = lang()
      // posición de la tesela pedida dentro de la vectorial (cuando es de un nivel menor)
      const scale = (2 ** d * TILE) / layer.extent
      const ox = (x - ((x >> d) << d)) * TILE
      const oy = (y - ((y >> d) << d)) * TILE
      const items: Array<{ text: string; px: number; py: number; st: Style; rank: number }> = []
      for (let i = 0; i < layer.length; i++) {
        const f = layer.feature(i)
        const p = f.properties as Record<string, string | number | undefined>
        const st = STYLE[String(p.class)]
        if (!st || z < st.minZoom) continue
        // en los niveles bajos, solo las ciudades más importantes
        const rank = Number(p.rank ?? 10)
        if (p.class === 'city' && z < 7 && rank > z + (p.capital === 2 ? 4 : 1)) continue
        const text = String(p[`name:${l}`] ?? p.name_int ?? p.name ?? '')
        if (!text) continue
        const g = f.loadGeometry()[0]?.[0]
        if (!g) continue
        const px = g.x * scale - ox
        const py = g.y * scale - oy
        if (px < 0 || py < 0 || px >= TILE || py >= TILE) continue
        items.push({ text, px, py, st, rank })
      }
      items.sort((a, b) => b.st.font - a.st.font || a.rank - b.rank)
      const taken: Array<[number, number, number, number]> = []
      ctx.lineJoin = 'round'
      ctx.textBaseline = 'middle'
      for (const it of items) {
        ctx.font = `${it.st.bold ? '600 ' : ''}${it.st.font}px system-ui, sans-serif`
        const w = ctx.measureText(it.text).width
        const h = it.st.font + 2
        const cx = Math.min(TILE - 3 - w / 2, Math.max(3 + w / 2, it.px))
        const cy = Math.min(TILE - 2 - h / 2, Math.max(2 + h / 2, it.py))
        const box: [number, number, number, number] = [cx - w / 2 - 2, cy - h / 2, cx + w / 2 + 2, cy + h / 2]
        if (taken.some((b) => b[0] < box[2] && b[2] > box[0] && b[1] < box[3] && b[3] > box[1])) continue
        taken.push(box)
        ctx.strokeStyle = 'rgba(0, 0, 0, 0.75)'
        ctx.lineWidth = 3
        ctx.strokeText(it.text, cx - w / 2, cy)
        ctx.fillStyle = it.st.bold ? '#fff' : '#e8e8e0'
        ctx.fillText(it.text, cx - w / 2, cy)
      }
    }
    const img = await createImageBitmap(cv, { imageOrientation: 'flipY', premultiplyAlpha: 'none', colorSpaceConversion: 'none' })
    const tex = new Texture(img)
    tex.generateMipmaps = false
    tex.colorSpace = SRGBColorSpace
    tex.needsUpdate = true
    return tex
  }
  return overlay
}
