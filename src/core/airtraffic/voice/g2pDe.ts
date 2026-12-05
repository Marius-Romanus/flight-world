// Alemán escrito → fonemas (AFI con las convenciones de eSpeak NG para el alemán, que es con lo que
// se entrenó la voz Piper de_DE-mls) para las llamadas de radio del tráfico.
//
// La fraseología es un vocabulario cerrado: cada palabra que puede salir (plantillas de
// radioText.ts, alfabeto aeronáutico como lo dicen los pilotos alemanes, cifras —«zwo» por 2, como
// por radio— y números) está en el léxico, escrita a mano con el inventario de eSpeak (vocales largas
// con ː, ɪ ʊ ɛ ɔ ʏ œ breves, schwa ə, -er final ɜ, ç/x, ts, ŋ, diptongos aɪ aʊ ɔø; acento ˈ delante de
// la vocal). Lo que no está (el nombre del aeródromo, de cualquier país) se lee con las reglas del
// alemán: acento en la primera sílaba, vocal larga en sílaba abierta o ante h, breve ante dos
// consonantes, ensordecimiento final, st/sp iniciales, ch tras a o u…

import { fold, joinUnits, phraseWith, type Unit } from './phrase.ts'

/** léxico cerrado (exportado para las pruebas) */
export const LEX: Record<string, string> = {
  radio: 'rˈaːdioː', rolle: 'rˈɔlə', vom: 'fɔm', vorfeld: 'fˈoːɾfɛlt', zum: 'tsʊm', rollhalt: 'rˈɔlhalt',
  piste: 'pˈɪstə', am: 'am', warte: 'vˈaɾtə', auf: 'ˈaʊf', starte: 'ʃtˈaɾtə', bleibe: 'blˈaɪbə', in: 'ɪn',
  der: 'dɛɾ', platzrunde: 'plˈatsrʊndə', verlasse: 'fɛɾlˈasə', die: 'diː', im: 'ɪm', linken: 'lˈɪŋkən',
  rechten: 'rˈɛçtən', gegenanflug: 'ɡˈeːɡənˌanfluːk', aufsetzen: 'ˈaʊfzɛtsən', und: 'ʊnt',
  durchstarten: 'dˈʊɾçʃtˌaɾtən', zur: 'tsuːɾ', landung: 'lˈandʊŋ', endanflug: 'ˈɛntanfluːk',
  belegt: 'bəlˈeːkt', durch: 'dˈʊɾç', verlassen: 'fɛɾlˈasən', tragschrauber: 'trˈaːkʃraʊbɜ',
  meilen: 'mˈaɪlən', meile: 'mˈaɪlə', entfernt: 'ɛntfˈɛɾnt', einflug: 'ˈaɪnfluːk', den: 'deːn',
  eine: 'ˈaɪnə', links: 'lˈɪŋks', rechts: 'rˈɛçts', mitte: 'mˈɪtə', funk: 'fˈʊŋk',
  // alfabeto, como lo dicen los pilotos alemanes
  alfa: 'ˈalfa', bravo: 'brˈaːvoː', charlie: 'tʃˈaːli', delta: 'dˈɛlta', echo: 'ˈɛkoː', foxtrot: 'fˈɔkstrɔt',
  golf: 'ɡˈɔlf', hotel: 'hoːtˈɛl', india: 'ˈɪndia', juliett: 'dʒˈuːliɛt', kilo: 'kˈiːloː', lima: 'lˈiːma',
  mike: 'mˈaɪk', november: 'noːvˈɛmbɜ', oscar: 'ˈɔskaɾ', papa: 'papˈaː', quebec: 'kebˈɛk', romeo: 'rˈoːmeoː',
  sierra: 'siˈɛra', tango: 'tˈaŋɡoː', uniform: 'jˈuːnifɔɾm', victor: 'vˈɪktɔɾ', whiskey: 'vˈɪski',
  'x-ray': 'ˈɛksreː', yankee: 'jˈɛŋkiː', zulu: 'tsˈuːluː',
  // cifras y números
  null: 'nˈʊl', eins: 'ˈaɪns', zwo: 'tsvˈoː', drei: 'drˈaɪ', vier: 'fˈiːɾ', fünf: 'fˈʏnf', sechs: 'zˈɛks',
  sieben: 'zˈiːbən', acht: 'ˈaxt', neun: 'nˈɔøn', zehn: 'tsˈeːn', elf: 'ˈɛlf', zwölf: 'tsvˈœlf',
  dreizehn: 'drˈaɪtseːn', vierzehn: 'fˈɪɾtseːn', fünfzehn: 'fˈʏnftseːn', sechzehn: 'zˈɛçtseːn',
  siebzehn: 'zˈiːptseːn', achtzehn: 'ˈaxtseːn', neunzehn: 'nˈɔøntseːn', zwanzig: 'tsvˈantsɪç',
}

const SHORT: Record<string, string> = { a: 'a', e: 'ɛ', i: 'ɪ', o: 'ɔ', u: 'ʊ', ä: 'ɛ', ö: 'œ', ü: 'ʏ', y: 'ʏ' }
const LONG: Record<string, string> = { a: 'aː', e: 'eː', i: 'iː', o: 'oː', u: 'uː', ä: 'ɛː', ö: 'øː', ü: 'yː', y: 'yː' }
const DIPH: Record<string, string> = { ei: 'aɪ', ai: 'aɪ', ey: 'aɪ', ay: 'aɪ', eu: 'ɔø', äu: 'ɔø', au: 'aʊ', ie: 'iː', aa: 'aː', ee: 'eː', oo: 'oː' }
/** grafías de varias letras que son una consonante (o un grupo fijo) */
const CONS = ['tsch', 'sch', 'chs', 'ch', 'ck', 'ph', 'th', 'qu', 'pf', 'tz', 'ng', 'ss', 'ß']

interface Tok {
  g: string
  v: boolean
}

function tokens(w: string): Tok[] {
  const out: Tok[] = []
  for (let i = 0; i < w.length; ) {
    const two = w.slice(i, i + 2)
    if (DIPH[two]) {
      out.push({ g: two, v: true })
      i += 2
      continue
    }
    if (SHORT[w[i]]) {
      out.push({ g: w[i], v: true })
      i++
      continue
    }
    const multi = CONS.find((m) => w.startsWith(m, i))
    const g = multi ?? w[i]
    out.push({ g, v: false })
    i += g.length
  }
  return out
}

/** Una palabra (minúsculas) → fonemas, con las reglas del alemán. */
export function wordDe(word: string): string {
  const w = fold(word.replace(/'/g, ''), 'äöüß')
  const t = tokens(w)
  const u: Unit[] = []
  let firstV = t.findIndex((x) => x.v)
  if (firstV < 0) firstV = 0
  const isVowel = (k: number) => k >= 0 && k < t.length && t[k].v
  for (let k = 0; k < t.length; k++) {
    const { g, v } = t[k]
    const next = t[k + 1]?.g
    const prev = t[k - 1]?.g
    if (v) {
      if (DIPH[g]) {
        u.push({ ph: DIPH[g], v: true })
        continue
      }
      const stressed = k === firstV
      // e átona: schwa; «-er» final átono: ɜ
      if (g === 'e' && !stressed) {
        if (next === 'r' && k + 2 >= t.length) {
          u.push({ ph: 'ɜ', v: true })
          k++
        } else u.push({ ph: 'ə', v: true })
        continue
      }
      // larga: ante h muda, en sílaba abierta (una consonante y vocal) o tónica al final con una sola consonante
      let long = false
      if (next === 'h' && !isVowel(k + 2)) long = true
      else if (next === undefined) long = stressed
      else if (!t[k + 1].v && t[k + 1].g.length === 1 && t[k + 1].g !== 'x') long = isVowel(k + 2) || (stressed && k + 2 >= t.length)
      else if (next === 'ß') long = true
      u.push({ ph: long ? LONG[g] : SHORT[g], v: true })
      continue
    }
    // consonante doble: suena una vez (la segunda)
    if (g.length === 1 && g === next) continue
    const end = k + 1 >= t.length
    // b d g ensordecen al final y ante consonante (no ante l r n: «Bremen», «Glider»)
    const devoice = end || (!isVowel(k + 1) && !/^[lrnjw]$/.test(next ?? ''))
    switch (g) {
      case 'tsch':
        u.push({ ph: 'tʃ' })
        break
      case 'sch':
        u.push({ ph: 'ʃ' })
        break
      case 'chs':
        u.push({ ph: 'ks' })
        break
      case 'ch':
        u.push({ ph: prev && /^(a|o|u|au)$/.test(prev) ? 'x' : 'ç' })
        break
      case 'ck':
        u.push({ ph: 'k' })
        break
      case 'ph':
        u.push({ ph: 'f' })
        break
      case 'th':
        u.push({ ph: 't' })
        break
      case 'qu':
        u.push({ ph: 'kv' })
        break
      case 'pf':
        u.push({ ph: 'pf' })
        break
      case 'tz':
      case 'z':
        u.push({ ph: 'ts' })
        break
      case 'ng':
        u.push({ ph: 'ŋ' })
        break
      case 'ss':
      case 'ß':
        u.push({ ph: 's' })
        break
      case 'b':
        u.push({ ph: devoice ? 'p' : 'b' })
        break
      case 'd':
        u.push({ ph: devoice ? 't' : 'd' })
        break
      case 'g':
        // «-ig» final: ɪç
        if (end && prev === 'i' && k >= 2) {
          u[u.length - 1] = { ph: 'ɪ', v: true }
          u.push({ ph: 'ç' })
        } else u.push({ ph: devoice ? 'k' : 'ɡ' })
        break
      case 's':
        if (k === 0 && (next === 't' || next === 'p')) u.push({ ph: 'ʃ' })
        else u.push({ ph: isVowel(k + 1) && (k === 0 || isVowel(k - 1) || /^[lnrm]$/.test(prev ?? '')) ? 'z' : 's' })
        break
      case 'v':
        u.push({ ph: 'f' })
        break
      case 'w':
        u.push({ ph: 'v' })
        break
      case 'j':
        u.push({ ph: 'j' })
        break
      case 'x':
        u.push({ ph: 'ks' })
        break
      case 'c':
        u.push({ ph: isVowel(k + 1) && /^[eiäy]/.test(next ?? '') ? 'ts' : 'k' })
        break
      case 'h':
        if (isVowel(k + 1)) u.push({ ph: 'h' })
        break
      case 'r':
        u.push({ ph: isVowel(k + 1) || k === 0 ? 'r' : 'ɾ' })
        break
      case 'n':
        u.push({ ph: next === 'k' ? 'ŋ' : 'n' })
        break
      default:
        u.push({ ph: g })
    }
  }
  return joinUnits(u, 0)
}

/** Una frase en alemán (ya con los números en letra) → fonemas. */
export function phraseDe(text: string): string {
  return phraseWith(text, { lex: LEX, word: wordDe })
}
