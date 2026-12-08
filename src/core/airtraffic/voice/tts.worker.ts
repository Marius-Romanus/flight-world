// Voz de la radio del tráfico: Piper (VITS) con onnxruntime-web, en un hilo aparte para no tocar el
// fotograma. Recibe fonemas (speech.ts) y devuelve el audio (Float32, 22 050 Hz).
//
// Las voces no van con el juego (cada una pesa 63–79 MB): se bajan del repositorio oficial de Piper
// en Hugging Face la primera vez que hace falta una y se guardan en la caché del navegador
// (Cache API), así que después funcionan sin conexión. Cuáles son y con qué licencia: voices.ts.
// La versión de una tienda sí puede llevarlas dentro (`bundled`).

import * as ort from 'onnxruntime-web/wasm'
import wasmUrl from 'onnxruntime-web/ort-wasm-simd-threaded.wasm?url'
import { STORE_BUILD } from '../../store.ts'
import { OLD_VOICES, VOICES, type VoiceLang } from './voices.ts'

export type { VoiceLang }

ort.env.wasm.wasmPaths = { wasm: wasmUrl }
ort.env.wasm.numThreads = 1
ort.env.logLevel = 'error'

const CACHE = 'autogiro-voces-radio-v1'

export type ToWorker = { type: 'speak'; id: number; lang: VoiceLang; phonemes: string; speaker: number; speed: number }
export type FromWorker =
  | { type: 'audio'; id: number; samples: Float32Array; rate: number }
  | { type: 'progress'; lang: VoiceLang; loaded: number; total: number }
  | { type: 'ready'; lang: VoiceLang; speakers: number }
  | { type: 'error'; id: number; message: string }

interface Voice {
  session: ort.InferenceSession
  map: Record<string, number[]>
  rate: number
  speakers: number
  scales: [number, number, number]
  /** diptongos que la voz lee como un solo símbolo («aɪ», «eɪ»…; voces de Piper 1.5) */
  clusters: Set<string>
}

const voices = new Map<VoiceLang, Promise<Voice>>()
const post = (m: FromWorker, transfer: Transferable[] = []) => (self as unknown as Worker).postMessage(m, transfer)

/**
 * La versión de una tienda puede traer las voces dentro, en `voices/<idioma>.onnx` junto al juego (las
 * pone `node tools/steam-build.mjs --voices`): si el archivo está ahí se lee de ahí, sin red ni caché,
 * y la radio habla desde el primer vuelo aunque no haya conexión.
 */
async function bundled(name: string): Promise<ArrayBuffer | null> {
  if (!STORE_BUILD) return null
  try {
    const res = await fetch(new URL(`/voices/${name}`, self.location.origin))
    // (el servidor del juego contesta con la página a lo que no existe)
    if (!res.ok || (res.headers.get('content-type') ?? '').includes('text/html')) return null
    return await res.arrayBuffer()
  } catch {
    return null
  }
}

/** Un archivo de la voz: del propio juego si lo trae (`name`), de la caché o de la red (guardándolo), avisando del progreso. */
async function fetchCached(url: string, name: string, onProgress?: (loaded: number, total: number) => void): Promise<ArrayBuffer> {
  const own = await bundled(name)
  if (own) return own
  const cache = 'caches' in self ? await caches.open(CACHE).catch(() => null) : null
  const hit = await cache?.match(url)
  if (hit) return hit.arrayBuffer()
  const res = await fetch(url)
  if (!res.ok || !res.body) throw new Error(`${res.status} ${url}`)
  const total = Number(res.headers.get('content-length')) || 0
  const reader = res.body.getReader()
  const chunks: Uint8Array[] = []
  let loaded = 0
  let last = 0
  for (;;) {
    const { done, value } = await reader.read()
    if (done) break
    chunks.push(value)
    loaded += value.length
    if (onProgress && performance.now() - last > 500) {
      last = performance.now()
      onProgress(loaded, total)
    }
  }
  const buf = new Uint8Array(loaded)
  let o = 0
  for (const c of chunks) {
    buf.set(c, o)
    o += c.length
  }
  await cache?.put(url, new Response(buf.slice().buffer, { headers: { 'content-type': 'application/octet-stream' } })).catch(() => {})
  return buf.buffer
}

/** Las voces de antes que ya no se usan (voices.ts): fuera de la caché, una vez. */
let cleaned: Promise<void> | null = null
function cleanOld(): Promise<void> {
  cleaned ??= (async () => {
    const cache = 'caches' in self ? await caches.open(CACHE).catch(() => null) : null
    if (!cache) return
    for (const u of OLD_VOICES) for (const ext of ['.onnx', '.onnx.json']) await cache.delete(u + ext).catch(() => false)
  })().catch(() => {})
  return cleaned
}

function loadVoice(lang: VoiceLang): Promise<Voice> {
  let p = voices.get(lang)
  if (!p) {
    p = (async () => {
      await cleanOld()
      const path = VOICES[lang].url
      const cfg = JSON.parse(new TextDecoder().decode(await fetchCached(`${path}.onnx.json`, `${lang}.onnx.json`)))
      const model = await fetchCached(`${path}.onnx`, `${lang}.onnx`, (loaded, total) => post({ type: 'progress', lang, loaded, total }))
      const session = await ort.InferenceSession.create(new Uint8Array(model), { executionProviders: ['wasm'] })
      const inf = cfg.inference ?? {}
      const v: Voice = {
        session,
        map: cfg.phoneme_id_map,
        rate: cfg.audio?.sample_rate ?? 22050,
        speakers: cfg.num_speakers ?? 1,
        scales: [inf.noise_scale ?? 0.667, inf.length_scale ?? 1, inf.noise_w ?? 0.8],
        clusters: new Set(((cfg.vowel_clusters ?? []) as string[][]).map((c) => c.join(''))),
      }
      post({ type: 'ready', lang, speakers: v.speakers })
      return v
    })()
    // si falla (sin red), se vuelve a intentar con el siguiente mensaje
    p.catch(() => voices.delete(lang))
    voices.set(lang, p)
  }
  return p
}

/** fonemas → identificadores, como piper: ^ _ f _ f _ … $ (con los diptongos de la voz juntos) */
function ids(v: Voice, phonemes: string): BigInt64Array {
  const m = v.map
  const out: number[] = [...m['^'], ...m['_']]
  const chars = [...phonemes]
  for (let i = 0; i < chars.length; i++) {
    let ch = chars[i]
    const pair = ch + (chars[i + 1] ?? '')
    if (v.clusters.has(pair) && m[pair]) {
      ch = pair
      i++
    }
    const id = m[ch]
    if (!id) continue
    out.push(...id, ...m['_'])
  }
  out.push(...m['$'])
  return BigInt64Array.from(out, (n) => BigInt(n))
}

async function speak(msg: Extract<ToWorker, { type: 'speak' }>): Promise<void> {
  const v = await loadVoice(msg.lang)
  const input = ids(v, msg.phonemes)
  const feeds: Record<string, ort.Tensor> = {
    input: new ort.Tensor('int64', input, [1, input.length]),
    input_lengths: new ort.Tensor('int64', BigInt64Array.from([BigInt(input.length)]), [1]),
    scales: new ort.Tensor('float32', Float32Array.from([v.scales[0], v.scales[1] / msg.speed, v.scales[2]]), [3]),
  }
  if (v.speakers > 1) feeds.sid = new ort.Tensor('int64', BigInt64Array.from([BigInt(Math.abs(msg.speaker) % v.speakers)]), [1])
  const r = await v.session.run(feeds)
  const out = r[v.session.outputNames[0]]
  const samples = new Float32Array(out.data as Float32Array)
  post({ type: 'audio', id: msg.id, samples, rate: v.rate }, [samples.buffer])
}

// los mensajes, de uno en uno (una sola sesión por voz)
let chain: Promise<void> = Promise.resolve()
self.onmessage = (e: MessageEvent<ToWorker>) => {
  const msg = e.data
  if (msg.type !== 'speak') return
  chain = chain.then(() => speak(msg)).catch((err) => post({ type: 'error', id: msg.id, message: String(err?.message ?? err) }))
}
