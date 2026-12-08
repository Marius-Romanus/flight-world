// Árboles donde no hay ortofoto fina (versión de tienda fuera de los países con ortofoto abierta).
//
// Trees.ts encuentra las copas en la foto de ~2 m/píxel; con el fondo mundial (Landsat, 30 m) no
// hay copas que ver. Aquí se pinta una «foto» de mentira para la tesela z14: claro y sin árboles en
// general, y dentro de las manchas de bosque del mapa (capa `landcover` de OpenFreeMap, clase
// `wood`) copas oscuras y verdosas repartidas al azar con la densidad de un bosque. El detector de
// Trees.ts las convierte en árboles como si fueran de una foto. Es determinista (misma tesela,
// mismos árboles).

import type { VectorTile } from '@mapbox/vector-tile'
import { classifyRings } from '../mapTiles.ts'

/** separación media entre copas (m) y radio de copa (m) */
const SPACING_M = 9
const CROWN_M = 3

function rand(a: number, b: number): number {
  const s = Math.sin(a * 127.1 + b * 311.7) * 43758.5453
  return s - Math.floor(s)
}

/** null si la tesela no tiene bosque. */
export function forestImage(vt: VectorTile, x: number, y: number, size: number, mpp: number): ImageData | null {
  const layer = vt.layers.landcover
  if (!layer) return null
  const cv = new OffscreenCanvas(size, size)
  const ctx = cv.getContext('2d', { willReadFrequently: true })!
  // máscara del bosque
  ctx.fillStyle = '#fff'
  const k = size / layer.extent
  let any = false
  for (let i = 0; i < layer.length; i++) {
    const f = layer.feature(i)
    if (f.type !== 3 || f.properties.class !== 'wood') continue
    for (const poly of classifyRings(f.loadGeometry())) {
      const path = new Path2D()
      for (const ring of poly) {
        ring.forEach((p, j) => (j === 0 ? path.moveTo(p.x * k, p.y * k) : path.lineTo(p.x * k, p.y * k)))
        path.closePath()
      }
      ctx.fill(path, 'evenodd')
      any = true
    }
  }
  if (!any) return null
  const mask = ctx.getImageData(0, 0, size, size).data
  // fondo claro (más claro que el umbral de copa de Trees.ts) y copas
  ctx.fillStyle = 'rgb(196, 190, 168)'
  ctx.fillRect(0, 0, size, size)
  const step = Math.max(3, SPACING_M / mpp)
  const r = Math.max(1.2, CROWN_M / mpp)
  for (let gy = step / 2; gy < size; gy += step) {
    for (let gx = step / 2; gx < size; gx += step) {
      const ax = x * 4096 + gx
      const ay = y * 4096 + gy
      const px = Math.floor(gx + (rand(ax, ay) - 0.5) * step * 0.8)
      const py = Math.floor(gy + (rand(ay, ax) - 0.5) * step * 0.8)
      if (px < 0 || py < 0 || px >= size || py >= size || mask[4 * (py * size + px)] < 128) continue
      // claros del bosque
      if (rand(ax + 0.5, ay + 0.7) < 0.12) continue
      const v = rand(ax + 1.3, ay + 2.9)
      const conifer = rand(ax + 3.1, ay + 0.3) < 0.45
      const g = Math.round(conifer ? 52 + v * 18 : 64 + v * 26)
      ctx.fillStyle = `rgb(${Math.round(g * (conifer ? 0.62 : 0.72))}, ${g}, ${Math.round(g * (conifer ? 0.6 : 0.55))})`
      ctx.beginPath()
      ctx.arc(px + 0.5, py + 0.5, r * (0.8 + 0.4 * rand(ax + 7.7, ay + 5.5)), 0, Math.PI * 2)
      ctx.fill()
    }
  }
  return ctx.getImageData(0, 0, size, size)
}
