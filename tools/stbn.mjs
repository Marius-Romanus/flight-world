// Ruido azul en el espacio y en el tiempo para las nubes: public/clouds/stbn.bin
// (128 × 128 × 64, un byte por valor; lo lee STBNLoader de @takram/three-geospatial).
//
//   node tools/stbn.mjs            lo genera (tarda un par de minutos) y saca sus medidas
//   node tools/stbn.mjs --check    solo mide el archivo que hay
//
// Es propio: en vez de bajar la textura que la biblioteca de nubes trae por defecto, se genera
// aquí, con código propio, a partir del método publicado (Wolfe y otros, «Spatiotemporal Blue Noise Masks», 2022,
// sobre el «void and cluster» de Ulichney, 1993): se van colocando puntos donde hay más hueco,
// midiendo el hueco con una gaussiana entre los puntos de la misma imagen (espacio) y otra entre
// los del mismo píxel en imágenes vecinas (tiempo). Cada imagen queda con ruido azul y cada píxel
// con valores bien repartidos de una imagen a la siguiente. El resultado es siempre el mismo
// (semilla fija).
import { existsSync, readFileSync, writeFileSync } from 'node:fs'
import { join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'

const OUT = join(resolve(fileURLToPath(new URL('..', import.meta.url))), 'public/clouds/stbn.bin')
const W = 128
const H = 128
const D = 64
const SLICE = W * H
const N = SLICE * D
/** anchura de las dos gaussianas (píxeles e imágenes) y hasta dónde se cuentan */
const SIGMA = 1.9
const R = 7
/** parte de los puntos del reparto inicial al azar */
const START = 0.1

// --- medidas -------------------------------------------------------------------------------------
/** Diferencia media entre vecinos, de 0 a 1 (ruido blanco: 1/3; cuanto más alta, más «azul»). */
function measure(bytes) {
  let space = 0
  let time = 0
  const hist = new Uint32Array(256)
  for (let z = 0; z < D; z++) {
    for (let y = 0; y < H; y++) {
      for (let x = 0; x < W; x++) {
        const v = bytes[z * SLICE + y * W + x]
        hist[v]++
        space += Math.abs(v - bytes[z * SLICE + y * W + ((x + 1) % W)]) + Math.abs(v - bytes[z * SLICE + ((y + 1) % H) * W + x])
        time += Math.abs(v - bytes[((z + 1) % D) * SLICE + y * W + x])
      }
    }
  }
  let min = Infinity
  let max = 0
  for (const h of hist) {
    min = Math.min(min, h)
    max = Math.max(max, h)
  }
  return { space: space / (2 * N) / 255, time: time / N / 255, min, max }
}
function report(bytes) {
  const m = measure(bytes)
  console.log(`  vecinos en la imagen: ${m.space.toFixed(3)} · mismo píxel en la imagen siguiente: ${m.time.toFixed(3)}  (ruido blanco: 0.333)`)
  console.log(`  cada valor sale entre ${m.min} y ${m.max} veces (ideal: ${N / 256})`)
  return m
}

if (process.argv.includes('--check')) {
  if (!existsSync(OUT)) throw new Error(`no está ${OUT}`)
  const bytes = readFileSync(OUT)
  if (bytes.length !== N) throw new Error(`${OUT}: ${bytes.length} bytes, tenían que ser ${N}`)
  const m = report(bytes)
  process.exit(m.space > 0.37 && m.time > 0.4 ? 0 : 1)
}

// --- generación ----------------------------------------------------------------------------------
const t0 = Date.now()
/** números al azar repetibles (mulberry32) */
let seed = 0x5eed1234
const random = () => {
  seed = (seed + 0x6d2b79f5) | 0
  let t = Math.imul(seed ^ (seed >>> 15), 1 | seed)
  t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t
  return ((t ^ (t >>> 14)) >>> 0) / 4294967296
}

const gauss = new Float64Array(2 * R + 1)
for (let d = -R; d <= R; d++) gauss[d + R] = Math.exp(-(d * d) / (2 * SIGMA * SIGMA))

const ones = new Uint8Array(N)
/** lo «apretado» que está cada sitio: suma de las gaussianas de los puntos que tiene cerca */
const energy = new Float64Array(N)
// Para no recorrer el millón de sitios en cada paso: el mejor de cada imagen se guarda, y solo se
// vuelve a buscar en las imágenes que han cambiado.
const dirty = new Uint8Array(D).fill(1)
const voidAt = new Int32Array(D) // sitio vacío con menos energía de cada imagen (−1: no hay)
const clusterAt = new Int32Array(D) // punto con más energía de cada imagen (−1: no hay)

function scan(z) {
  let lo = Infinity
  let hi = -Infinity
  let v = -1
  let c = -1
  for (let i = z * SLICE, end = i + SLICE; i < end; i++) {
    const e = energy[i]
    if (ones[i]) {
      if (e > hi) {
        hi = e
        c = i
      }
    } else if (e < lo) {
      lo = e
      v = i
    }
  }
  voidAt[z] = v
  clusterAt[z] = c
  dirty[z] = 0
}

/** Pone (+1) o quita (−1) el punto `i` y apunta su efecto en los vecinos. */
function set(i, sign) {
  ones[i] = sign > 0 ? 1 : 0
  const z = (i / SLICE) | 0
  const y = ((i - z * SLICE) / W) | 0
  const x = i - z * SLICE - y * W
  for (let dy = -R; dy <= R; dy++) {
    const row = z * SLICE + ((y + dy + H) % H) * W
    const gy = gauss[dy + R] * sign
    for (let dx = -R; dx <= R; dx++) energy[row + ((x + dx + W) % W)] += gy * gauss[dx + R]
  }
  dirty[z] = 1
  // en las imágenes vecinas solo cambia un sitio: se corrige lo guardado sin volver a recorrerlas
  for (let dz = -R; dz <= R; dz++) {
    if (!dz) continue
    const zz = (z + dz + D) % D
    const p = zz * SLICE + y * W + x
    energy[p] += gauss[dz + R] * sign
    if (dirty[zz]) continue
    if (ones[p]) {
      if (sign > 0) {
        if (energy[p] > energy[clusterAt[zz]]) clusterAt[zz] = p
      } else if (p === clusterAt[zz]) dirty[zz] = 1
    } else if (sign < 0) {
      if (energy[p] < energy[voidAt[zz]]) voidAt[zz] = p
    } else if (p === voidAt[zz]) dirty[zz] = 1
  }
}

/** El sitio vacío con más hueco alrededor. */
function largestVoid() {
  let best = -1
  for (let z = 0; z < D; z++) {
    if (dirty[z]) scan(z)
    const v = voidAt[z]
    if (v >= 0 && (best < 0 || energy[v] < energy[best])) best = v
  }
  return best
}
/** El punto más apretado entre los suyos. */
function tightestCluster() {
  let best = -1
  for (let z = 0; z < D; z++) {
    if (dirty[z]) scan(z)
    const c = clusterAt[z]
    if (c >= 0 && (best < 0 || energy[c] > energy[best])) best = c
  }
  return best
}

// 1. reparto inicial al azar, y se va moviendo el punto más apretado al mayor hueco hasta que no mejora
const count = Math.round(N * START)
for (let placed = 0; placed < count; ) {
  const i = (random() * N) | 0
  if (ones[i]) continue
  set(i, 1)
  placed++
}
let moves = 0
for (;;) {
  const c = tightestCluster()
  set(c, -1)
  const v = largestVoid()
  if (v === c) {
    set(c, 1)
    break
  }
  set(v, 1)
  moves++
}
console.log(`  reparto inicial: ${count} puntos, ${moves} movimientos (${((Date.now() - t0) / 1000).toFixed(0)} s)`)

// 2. orden de los puntos iniciales: se quitan del más apretado al más suelto
const rank = new Uint32Array(N)
const initial = ones.slice()
for (let k = count - 1; k >= 0; k--) {
  const c = tightestCluster()
  set(c, -1)
  rank[c] = k
}
// 3. se vuelve al reparto inicial y se rellena lo demás, siempre en el mayor hueco
energy.fill(0)
ones.fill(0)
for (let i = 0; i < N; i++) if (initial[i]) set(i, 1)
for (let k = count; k < N; k++) {
  const v = largestVoid()
  set(v, 1)
  rank[v] = k
  if (k % 200000 === 0) console.log(`  ${Math.round((100 * k) / N)} % (${((Date.now() - t0) / 1000).toFixed(0)} s)`)
}

const bytes = new Uint8Array(N)
for (let i = 0; i < N; i++) bytes[i] = Math.floor((rank[i] * 256) / N)
writeFileSync(OUT, bytes)
console.log(`${OUT}: ${N} bytes en ${((Date.now() - t0) / 1000).toFixed(0)} s`)
report(bytes)
