// Qué voz de Piper habla cada idioma de la radio del tráfico, de dónde se baja y con qué licencia.
// Lo leen el hilo de la voz (tts.worker.ts, para bajarla) y RadioVoice.ts (hablantes y tamaño).
//
// Cada voz de Piper lleva la licencia de las grabaciones con que se entrenó (su MODEL_CARD) y la
// del modelo del que parte. Las de la rama principal del repositorio (vueltas a entrenar a finales
// de 2026 desde las bases hifi_tts_92, de Hi-Fi TTS, CC BY 4.0, y rdh, CC0) se piden por su commit
// (`PINNED`) para que no cambien solas. Son de Piper 1.5: juntan los diptongos en un solo símbolo
// (`vowel_clusters` del .onnx.json; tts.worker.ts lo hace).
//
// Voces y origen (7-12-2026):
//   es  sharvard (2 hablantes)  Sharvard Corpus, CC BY 3.0; base hifi_tts_92
//   pt  tugão (1)               OHF voice-datasets, CC0; base hifi_tts_92
//   it  paola (1)               OHF voice-datasets, CC0; base hifi_tts_92
//   fr  mls (125)               Multilingual LibriSpeech, CC BY 4.0
//   de  mls (236)               Multilingual LibriSpeech, CC BY 4.0
//   en  libre: libritts_r (904) LibriTTS-R, CC BY 4.0
//   en  tienda: arctic, los 7 hablantes originales de CMU ARCTIC (licencia CMU); base hifi_tts_92

import { STORE_BUILD } from '../../store.ts'

const V1 = 'https://huggingface.co/rhasspy/piper-voices/resolve/v1.0.0/'
/** rama principal de rhasspy/piper-voices el 7-12-2026 (voces vueltas a entrenar) */
const PINNED = 'https://huggingface.co/rhasspy/piper-voices/resolve/7e394cbe8861b97c4b4bccbae60f2ce57dcd916f/'

export type VoiceLang = 'es' | 'en' | 'pt' | 'it' | 'fr' | 'de'

export interface VoiceDef {
  /** URL sin la extensión (.onnx y .onnx.json); lo que no es ASCII, ya codificado (la «ã» de tugão:
   *  %C3%A3), para que la URL pedida y la guardada en la caché sean la misma cadena */
  url: string
  /** tamaño aproximado del .onnx (MB), para el aviso de la primera descarga */
  mb: number
  /** hablantes que se usan (identificadores de la voz) o cuántos hay, todos válidos */
  speakers: number | readonly number[]
}

const FREE_EN: VoiceDef = { url: V1 + 'en/en_US/libritts_r/medium/en_US-libritts_r-medium', mb: 79, speakers: 904 }
/** awb 0, rms 1, slt 2, ksp 3, clb 4, bdl 7, jmk 8 (speaker_id_map de la voz) */
const STORE_EN: VoiceDef = { url: PINNED + 'en/en_US/arctic/medium/en_US-arctic-medium', mb: 77, speakers: [0, 1, 2, 3, 4, 7, 8] }

export const VOICES: Record<VoiceLang, VoiceDef> = {
  es: { url: PINNED + 'es/es_ES/sharvard/medium/es_ES-sharvard-medium', mb: 77, speakers: 2 },
  en: STORE_BUILD ? STORE_EN : FREE_EN,
  pt: { url: PINNED + 'pt/pt_PT/tug%C3%A3o/medium/pt_PT-tug%C3%A3o-medium', mb: 63, speakers: 1 },
  it: { url: PINNED + 'it/it_IT/paola/medium/it_IT-paola-medium', mb: 63, speakers: 1 },
  fr: { url: V1 + 'fr/fr_FR/mls/medium/fr_FR-mls-medium', mb: 77, speakers: 125 },
  de: { url: V1 + 'de/de_DE/mls/medium/de_DE-mls-medium', mb: 77, speakers: 236 },
}

/** Voces de antes que pueden seguir en la caché de quien ya jugó: se borran. */
export const OLD_VOICES: readonly string[] = [
  V1 + 'es/es_ES/sharvard/medium/es_ES-sharvard-medium',
  V1 + 'pt/pt_PT/tug%C3%A3o/medium/pt_PT-tug%C3%A3o-medium',
  V1 + 'it/it_IT/paola/medium/it_IT-paola-medium',
  ...(STORE_BUILD ? [FREE_EN.url] : []),
]

/** Cuántos hablantes distintos tiene la voz de un idioma. */
export function speakerCount(lang: VoiceLang): number {
  const s = VOICES[lang].speakers
  return typeof s === 'number' ? s : s.length
}

/** El hablante número `k` (0 … speakerCount − 1) → su identificador en la voz. */
export function speakerId(lang: VoiceLang, k: number): number {
  const s = VOICES[lang].speakers
  const n = typeof s === 'number' ? s : s.length
  const i = ((k % n) + n) % n
  return typeof s === 'number' ? i : s[i]
}
