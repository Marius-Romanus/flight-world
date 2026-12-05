// Francés escrito → fonemas (AFI con las convenciones de eSpeak NG para el francés, que es con lo
// que se entrenó la voz Piper fr_FR-mls) para las llamadas de radio del tráfico.
//
// La fraseología es un vocabulario cerrado: cada palabra que puede salir (plantillas de
// radioText.ts, alfabeto aeronáutico como lo dicen los pilotos franceses, cifras y números) está en
// el léxico, escrita a mano con el inventario de eSpeak (ʁ, vocales nasales con tilde combinable
// ɑ̃ ɛ̃ ɔ̃ œ̃, ɥ, schwa ə; acento ˈ en la última sílaba de cada palabra con contenido). Lo que no está
// (el nombre del aeródromo, de cualquier país) se lee con las reglas del francés: consonantes finales
// mudas salvo c r f l, e muda, nasales, «eau», «oi», «ill»…

import { fold, joinUnits, nuclei, phraseWith, type Unit } from './phrase.ts'

/** léxico cerrado (exportado para las pruebas) */
export const LEX: Record<string, string> = {
  trafic: 'tʁafˈik', au: 'o', parking: 'paʁkˈiŋ', je: 'ʒə', roule: 'ʁˈul', vers: 'vɛʁ', le: 'lə',
  point: 'pwˈɛ̃', "d'arrêt": 'daʁˈɛ', piste: 'pˈist', maintiens: 'mɛ̃tjˈɛ̃', "m'aligne": 'malˈiɲ',
  décolle: 'dekˈɔl', reste: 'ʁˈɛst', dans: 'dɑ̃', circuit: 'siʁkɥˈi', quitte: 'kˈit', vent: 'vˈɑ̃',
  arrière: 'aʁjˈɛʁ', main: 'mˈɛ̃', gauche: 'ɡˈoʃ', droite: 'dʁwˈat', pour: 'puʁ', un: 'œ̃',
  'posé-décollé': 'pozˈe dekɔlˈe', complet: 'kɔ̃plˈɛ', en: 'ɑ̃', finale: 'finˈal', occupée: 'ɔkypˈe',
  remets: 'ʁəmˈɛ', les: 'le', gaz: 'ɡˈaz', dégagée: 'deɡaʒˈe', autogire: 'otoʒˈiʁ', à: 'a',
  nautiques: 'notˈik', nautique: 'notˈik', intégrer: 'ɛ̃teɡʁˈe', la: 'la', centre: 'sˈɑ̃tʁ',
  // alfabeto, como lo dicen los pilotos franceses
  alfa: 'alfˈa', bravo: 'bʁavˈo', charlie: 'ʃaʁlˈi', delta: 'dɛltˈa', echo: 'ekˈo', foxtrot: 'fɔkstʁˈɔt',
  golf: 'ɡˈɔlf', hotel: 'otˈɛl', india: 'indjˈa', juliett: 'ʒyljˈɛt', kilo: 'kilˈo', lima: 'limˈa',
  mike: 'mˈajk', november: 'nɔvɛmbˈɛʁ', oscar: 'ɔskˈaʁ', papa: 'papˈa', québec: 'kebˈɛk', roméo: 'ʁɔmeˈo',
  sierra: 'sjeʁˈa', tango: 'tɑ̃ɡˈo', uniform: 'junifˈɔʁm', victor: 'viktˈɔʁ', whisky: 'wiskˈi',
  'x-ray': 'ɛksʁˈɛ', yankee: 'jɑ̃kˈi', zoulou: 'zulˈu',
  // cifras y números
  zéro: 'zeʁˈo', deux: 'dˈø', trois: 'tʁwˈa', quatre: 'kˈatʁ', cinq: 'sˈɛ̃k', six: 'sˈis', sept: 'sˈɛt',
  huit: 'ɥˈit', neuf: 'nˈœf', dix: 'dˈis', onze: 'ˈɔ̃z', douze: 'dˈuz', treize: 'tʁˈɛz', quatorze: 'katˈɔʁz',
  quinze: 'kˈɛ̃z', seize: 'sˈɛz', 'dix-sept': 'disˈɛt', 'dix-huit': 'dizɥˈit', 'dix-neuf': 'diznˈœf',
  vingt: 'vˈɛ̃',
}

/** palabras que se dicen sin acento */
const ATONE = new Set('le la les l de du des d un une au aux a à en et ou je me te se ne ce que qui sur sous par pour dans'.split(' '))
const VOW = 'aàâäeéèêëiîïoôöuùûüy#'
const isV = (c: string | undefined): boolean => c !== undefined && VOW.includes(c)
const isC = (c: string | undefined): boolean => c !== undefined && !isV(c)
const front = (c: string | undefined): boolean => c !== undefined && 'eéèêëiîïy'.includes(c)
/** n/m que nasaliza la vocal de delante: seguida de consonante (que no sea n/m) o al final */
const nasalAt = (w: string, i: number): boolean => (w[i] === 'n' || w[i] === 'm') && (i + 1 >= w.length || (isC(w[i + 1]) && w[i + 1] !== 'n' && w[i + 1] !== 'm' && w[i + 1] !== 'h'))

/** Una palabra (minúsculas) → fonemas, con las reglas del francés. */
export function wordFr(word: string): string {
  let w = fold(word.replace(/'/g, ''), 'àâäçéèêëîïôöùûüÿ').replace(/ÿ/g, 'y')
  // final de palabra: s/x mudas, e muda (la consonante de delante sí suena), -er/-ez → é, -et → è,
  // y el resto de consonantes finales mudas salvo c r f l
  let sounded = false
  if (w.length > 2 && /[sx]$/.test(w)) w = w.slice(0, -1)
  if (w.length > 2 && /e$/.test(w)) {
    sounded = isC(w[w.length - 2])
    w = w.slice(0, -1)
  }
  if (!sounded) {
    if (w.length > 3 && /e[rz]$/.test(w)) w = w.slice(0, -2) + 'é'
    else if (w.length > 3 && /et$/.test(w)) w = w.slice(0, -2) + 'è'
    for (let k = 0; k < 2 && w.length > 2 && /[tdpgszx]$/.test(w); k++) w = w.slice(0, -1)
  }
  if (sounded) w += '#' // vocal muda: cierra la sílaba y la n/m de delante ya no es nasal
  const u: Unit[] = []
  const at = (i: number, s: string) => w.startsWith(s, i)
  for (let i = 0; i < w.length; i++) {
    const c = w[i]
    const nx = w[i + 1]
    const pv = w[i - 1]
    if (c === '#') continue
    if (isV(c)) {
      if (at(i, 'eau')) {
        u.push({ ph: 'o', v: true })
        i += 2
      } else if (at(i, 'au')) {
        u.push({ ph: 'o', v: true })
        i++
      } else if (at(i, 'oin') && nasalAt(w, i + 2)) {
        u.push({ ph: 'w' }, { ph: 'ɛ̃', v: true })
        i += 2
      } else if (at(i, 'oi') || at(i, 'oî')) {
        u.push({ ph: 'w' }, { ph: 'a', v: true })
        i++
      } else if (at(i, 'ou') || at(i, 'où') || at(i, 'oû')) {
        u.push(isV(w[i + 2]) && w[i + 2] !== '#' ? { ph: 'w' } : { ph: 'u', v: true })
        i++
      } else if ((at(i, 'ain') || at(i, 'aim') || at(i, 'ein') || at(i, 'eim')) && nasalAt(w, i + 2)) {
        u.push({ ph: 'ɛ̃', v: true })
        i += 2
      } else if (at(i, 'ail') && i + 3 >= w.length) {
        u.push({ ph: 'a', v: true }, { ph: 'j' })
        i += 2
      } else if (at(i, 'eil') && i + 3 >= w.length) {
        u.push({ ph: 'ɛ', v: true }, { ph: 'j' })
        i += 2
      } else if (at(i, 'ai') || at(i, 'aî') || at(i, 'ei')) {
        u.push({ ph: 'ɛ', v: true })
        i++
      } else if (at(i, 'ay')) {
        u.push({ ph: 'ɛ', v: true })
        if (isV(w[i + 2])) u.push({ ph: 'j' })
        i++
      } else if (at(i, 'eu') || at(i, 'eû')) {
        u.push({ ph: 'ø', v: true })
        i++
      } else if (at(i, 'ien') && nasalAt(w, i + 2)) {
        u.push({ ph: 'j' }, { ph: 'ɛ̃', v: true })
        i += 2
      } else if ('aàâäe'.includes(c) && nasalAt(w, i + 1)) {
        u.push({ ph: 'ɑ̃', v: true })
        i++
      } else if ('iy'.includes(c) && nasalAt(w, i + 1)) {
        u.push({ ph: 'ɛ̃', v: true })
        i++
      } else if (c === 'o' && nasalAt(w, i + 1)) {
        u.push({ ph: 'ɔ̃', v: true })
        i++
      } else if (c === 'u' && nasalAt(w, i + 1)) {
        u.push({ ph: 'œ̃', v: true })
        i++
      } else if ((c === 'i' || c === 'y') && at(i + 1, 'll')) {
        // «ille» → ij (salvo ville, mille); tras vocal, «aille» → aj
        if (pv === 'v' || pv === 'm') u.push({ ph: 'i', v: true }, { ph: 'l' })
        else if (isV(pv)) u.push({ ph: 'j' })
        else u.push({ ph: 'i', v: true }, { ph: 'j' })
        i += 2
      } else if ('aàâä'.includes(c)) u.push({ ph: 'a', v: true })
      else if (c === 'é') u.push({ ph: 'e', v: true })
      else if ('èêë'.includes(c)) u.push({ ph: 'ɛ', v: true })
      else if (c === 'e') {
        // e en sílaba cerrada (dos consonantes detrás, o una y fin de palabra): ɛ; si no, ə
        const c1 = w[i + 1]
        const c2 = w[i + 2]
        const closed = isC(c1) && (c2 === undefined || c2 === '#' || (isC(c2) && !(c2 === 'r' || c2 === 'l' || c2 === 'h') && c1 !== c2) || c1 === c2 || c1 === 'x')
        u.push({ ph: closed ? 'ɛ' : 'ə', v: true })
      } else if ('iîï'.includes(c)) u.push(isV(nx) && nx !== '#' && i > 0 ? { ph: 'j' } : { ph: 'i', v: true })
      else if (c === 'y') u.push(isV(nx) && nx !== '#' ? { ph: 'j' } : { ph: 'i', v: true })
      else if ('oôö'.includes(c)) {
        const closed = c === 'o' && isC(nx) && (w[i + 2] === undefined || w[i + 2] === '#' || isC(w[i + 2]))
        u.push({ ph: closed ? 'ɔ' : 'o', v: true })
      } else if ('uùûü'.includes(c)) u.push(isV(nx) && nx !== '#' && pv !== 'q' && pv !== 'g' ? { ph: 'ɥ' } : { ph: 'y', v: true })
      continue
    }
    // consonantes (las dobles suenan una vez)
    if (c === nx && c !== 'c' && c !== 's') continue
    switch (c) {
      case 't':
        if (at(i, 'tch')) {
          u.push({ ph: 'tʃ' })
          i += 2
        } else if (nx === 'h') {
          u.push({ ph: 't' })
          i++
        } else if (at(i + 1, 'ion') && i > 0) u.push({ ph: 's' })
        else u.push({ ph: 't' })
        break
      case 'c':
        if (nx === 'h') {
          u.push({ ph: 'ʃ' })
          i++
        } else if (nx === 'c') {
          u.push({ ph: front(w[i + 2]) ? 'k' : '' })
        } else u.push({ ph: front(nx) ? 's' : 'k' })
        break
      case 'ç':
        u.push({ ph: 's' })
        break
      case 'g':
        if (nx === 'n') {
          u.push({ ph: 'ɲ' })
          i++
        } else if (nx === 'u' && front(w[i + 2])) {
          u.push({ ph: 'ɡ' })
          i++
        } else u.push({ ph: front(nx) ? 'ʒ' : 'ɡ' })
        break
      case 'q':
        u.push({ ph: 'k' })
        if (nx === 'u') i++
        break
      case 'p':
        if (nx === 'h') {
          u.push({ ph: 'f' })
          i++
        } else u.push({ ph: 'p' })
        break
      case 's':
        if (nx === 's') {
          u.push({ ph: 's' })
          i++
        } else u.push({ ph: isV(pv) && isV(nx) && nx !== '#' ? 'z' : 's' })
        break
      case 'h':
        break
      case 'j':
        u.push({ ph: 'ʒ' })
        break
      case 'r':
        u.push({ ph: 'ʁ' })
        break
      case 'x':
        u.push({ ph: 'ks' })
        break
      case 'w':
        u.push({ ph: 'w' })
        break
      default:
        u.push({ ph: c })
    }
  }
  const n = nuclei(u)
  return joinUnits(u, ATONE.has(word) || !n ? -1 : n - 1)
}

/** Una frase en francés (ya con los números en letra) → fonemas. */
export function phraseFr(text: string): string {
  return phraseWith(text, { lex: LEX, word: wordFr })
}
