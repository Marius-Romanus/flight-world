// Lo que dice en voz alta cada mensaje de radio del tráfico: el mismo texto que sale escrito
// (radioText.ts), pero como se dice por radio: el indicativo deletreado con el alfabeto aeronáutico
// («EC-GK9» → «Eco Charlie Golf Kilo Nueve»), la pista cifra a cifra («26» → «dos seis») y en fonemas
// para la voz (g2pEs.ts, g2pEn.ts, g2pPt.ts, g2pIt.ts, g2pFr.ts, g2pDe.ts).

import { dictionary, getLang, type Lang } from '../../i18n.ts'
import { oncePrefix } from '../radioText.ts'
import type { RadioMsg } from '../sim.ts'
import { phraseDe } from './g2pDe.ts'
import { phraseEn } from './g2pEn.ts'
import { phraseEs } from './g2pEs.ts'
import { phraseFr } from './g2pFr.ts'
import { phraseIt } from './g2pIt.ts'
import { phrasePt } from './g2pPt.ts'

interface SpeechLang {
  /** alfabeto aeronáutico de A a Z, escrito para que el léxico o las reglas del idioma lo lean bien */
  nato: string[]
  /** cifras 0–9 como se dicen por radio */
  dig: string[]
  /** números 0–20 en letra (millas: concuerdan con la palabra «millas» de cada idioma) */
  num: string[]
  /** pista 08L / 08R / 08C */
  L: string
  R: string
  C: string
  /** con 1: la palabra en plural que hay que poner en singular ([plural, singular]) */
  one: [string, string]
  phonemes: (text: string) => string
}

const words = (s: string) => s.split(' ')

const LANGS: Record<Lang, SpeechLang> = {
  // alfabeto tal y como lo pronuncian los pilotos españoles (para las reglas del español)
  es: {
    nato: words('Alfa Bravo Charli Delta Eco Foxtrot Golf Otel India Yuliet Kilo Lima Maik Novémber Óscar Papa Kébec Romeo Sierra Tango Yúniform Víctor Güiski Éxrei Yanqui Zulú'),
    dig: words('cero uno dos tres cuatro cinco seis siete ocho nueve'),
    num: words('cero una dos tres cuatro cinco seis siete ocho nueve diez once doce trece catorce quince dieciséis diecisiete dieciocho diecinueve veinte'),
    L: 'izquierda',
    R: 'derecha',
    C: 'centro',
    one: ['millas', 'milla'],
    phonemes: phraseEs,
  },
  en: {
    nato: words('Alfa Bravo Charlie Delta Echo Foxtrot Golf Hotel India Juliett Kilo Lima Mike November Oscar Papa Quebec Romeo Sierra Tango Uniform Victor Whiskey X-ray Yankee Zulu'),
    dig: words('zero one two three four five six seven eight niner'),
    num: words('zero one two three four five six seven eight nine ten eleven twelve thirteen fourteen fifteen sixteen seventeen eighteen nineteen twenty'),
    L: 'left',
    R: 'right',
    C: 'center',
    one: ['miles', 'mile'],
    phonemes: phraseEn,
  },
  // Portugal: las cifras normales; «milhas» es femenino (uma, duas)
  pt: {
    nato: words('Alfa Bravo Charlie Delta Echo Foxtrot Golf Hotel India Juliett Kilo Lima Mike November Oscar Papa Quebec Romeo Sierra Tango Uniform Victor Whiskey X-ray Yankee Zulu'),
    dig: words('zero um dois três quatro cinco seis sete oito nove'),
    num: words('zero uma duas três quatro cinco seis sete oito nove dez onze doze treze catorze quinze dezasseis dezassete dezoito dezanove vinte'),
    L: 'esquerda',
    R: 'direita',
    C: 'centro',
    one: ['milhas', 'milha'],
    phonemes: phrasePt,
  },
  // Italia: las cifras normales; «un miglio», «due miglia»
  it: {
    nato: words('Alfa Bravo Charlie Delta Echo Foxtrot Golf Hotel India Juliett Kilo Lima Mike November Oscar Papa Quebec Romeo Sierra Tango Uniform Victor Whiskey X-ray Yankee Zulu'),
    dig: words('zero uno due tre quattro cinque sei sette otto nove'),
    num: words('zero un due tre quattro cinque sei sette otto nove dieci undici dodici tredici quattordici quindici sedici diciassette diciotto diciannove venti'),
    L: 'sinistra',
    R: 'destra',
    C: 'centro',
    one: ['miglia', 'miglio'],
    phonemes: phraseIt,
  },
  // Francia: las cifras normales; el alfabeto con la grafía francesa (Québec, Roméo, Whisky, Zoulou)
  fr: {
    nato: words('Alfa Bravo Charlie Delta Echo Foxtrot Golf Hotel India Juliett Kilo Lima Mike November Oscar Papa Québec Roméo Sierra Tango Uniform Victor Whisky X-ray Yankee Zoulou'),
    dig: words('zéro un deux trois quatre cinq six sept huit neuf'),
    num: words('zéro un deux trois quatre cinq six sept huit neuf dix onze douze treize quatorze quinze seize dix-sept dix-huit dix-neuf vingt'),
    L: 'gauche',
    R: 'droite',
    C: 'centre',
    one: ['nautiques', 'nautique'],
    phonemes: phraseFr,
  },
  // Alemania: «zwo» por 2, como se dice siempre por radio para no confundirlo con «drei»; «fünf» sin
  // el «fünnef» militar, que en la aviación general casi no se oye
  de: {
    nato: words('Alfa Bravo Charlie Delta Echo Foxtrot Golf Hotel India Juliett Kilo Lima Mike November Oscar Papa Quebec Romeo Sierra Tango Uniform Victor Whiskey X-ray Yankee Zulu'),
    dig: words('null eins zwo drei vier fünf sechs sieben acht neun'),
    num: words('null eine zwo drei vier fünf sechs sieben acht neun zehn elf zwölf dreizehn vierzehn fünfzehn sechzehn siebzehn achtzehn neunzehn zwanzig'),
    L: 'links',
    R: 'rechts',
    C: 'Mitte',
    one: ['Meilen', 'Meile'],
    phonemes: phraseDe,
  },
}

/** «EC-GK9» → palabras del alfabeto y cifras */
export function spell(s: string, lang: Lang): string {
  const L = LANGS[lang]
  const out: string[] = []
  for (const c of s.toUpperCase()) {
    if (c >= 'A' && c <= 'Z') out.push(L.nato[c.charCodeAt(0) - 65])
    else if (c >= '0' && c <= '9') out.push(L.dig[c.charCodeAt(0) - 48])
  }
  return out.join(' ')
}

/** pista «26», «08L» → «dos seis», «cero ocho izquierda» */
function runway(id: string, lang: Lang): string {
  const L = LANGS[lang]
  const out: string[] = []
  for (const c of id.toUpperCase()) {
    if (c >= '0' && c <= '9') out.push(L.dig[c.charCodeAt(0) - 48])
    else if (c === 'L') out.push(L.L)
    else if (c === 'R') out.push(L.R)
    else if (c === 'C') out.push(L.C)
  }
  return out.join(' ')
}

function number(n: number, lang: Lang): string {
  const w = LANGS[lang].num
  return n >= 0 && n < w.length && Number.isInteger(n) ? w[n] : spell(String(Math.round(n)), lang)
}

/** Texto de una clave en el idioma `lang` (con el inglés y el español de reserva, como t()). */
function text(lang: Lang, key: string, vars: Record<string, string | number> = {}): string {
  const s = dictionary(lang)[key] ?? (lang === 'es' ? undefined : dictionary('en')[key] ?? dictionary('es')[key]) ?? key
  return s.replace(/\{(\w+)\}/g, (m, k: string) => (k in vars ? String(vars[k]) : m))
}

/** El texto hablado de un mensaje, en el idioma del juego (palabras; para la voz, `speechPhonemes`). */
export function speechText(m: RadioMsg, lang: Lang = getLang()): string {
  const field = String(m.vars.field || '') || text(lang, 'atc.field')
  const side = m.vars.side ? text(lang, `atc.${m.vars.side}`) : ''
  const vars: Record<string, string | number> = { ...m.vars, field, side, cs: spell(m.callsign, lang) }
  if (m.vars.rwy !== undefined) vars.rwy = runway(String(m.vars.rwy), lang)
  if (typeof m.vars.nm === 'number') vars.nm = number(m.vars.nm, lang)
  let s = oncePrefix(text(lang, `atc.${m.key}`, vars))
  // «a una millas» → «a una milla», «un miglia» → «un miglio»…
  if (m.vars.nm === 1) s = s.replace(LANGS[lang].one[0], LANGS[lang].one[1])
  return s
}

/** Fonemas de un mensaje para la voz Piper. */
export function speechPhonemes(m: RadioMsg, lang: Lang = getLang()): string {
  return LANGS[lang].phonemes(speechText(m, lang))
}
