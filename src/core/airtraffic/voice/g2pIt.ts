// Italiano escrito → fonemas (AFI con las convenciones de eSpeak NG para el italiano, que es con lo
// que se entrenó la voz Piper it_IT-paola) para las llamadas de radio del tráfico.
//
// La fraseología es un vocabulario cerrado: cada palabra que puede salir (plantillas de
// radioText.ts, alfabeto aeronáutico como lo dicen los pilotos italianos, cifras y números) está en
// el léxico, escrita a mano con el inventario de eSpeak (geminadas dobles, «ts»/«dz», «tʃ»/«dʒ», e/o
// abiertas ɛ ɔ en la sílaba tónica, ŋ ante velar, acento ˈ delante de la vocal). Lo que no está (el
// nombre del aeródromo, de cualquier país) se lee con las reglas del italiano.

import { fold, joinUnits, nuclei, phraseWith, type Unit } from './phrase.ts'

/** léxico cerrado (exportado para las pruebas) */
export const LEX: Record<string, string> = {
  traffico: 'trˈaffiko', dal: 'dal', piazzale: 'pjattsˈale', rullo: 'rˈullo', al: 'al', punto: 'pˈunto',
  attesa: 'attˈeza', pista: 'pˈista', mantengo: 'mantˈɛŋɡo', entro: 'ˈentro', e: 'e', mi: 'mi',
  allineo: 'allˈineo', in: 'in', decollo: 'dekˈɔllo', rimango: 'rimˈaŋɡo', circuito: 'tʃirkˈuito',
  lascio: 'lˈaʃʃo', la: 'la', zona: 'dzˈɔna', sottovento: 'sottovˈɛnto', sinistro: 'sinˈistro',
  destro: 'dˈɛstro', per: 'per', tocca: 'tˈokka', riparti: 'ripˈarti', atterraggio: 'atterrˈaddʒo',
  completo: 'komplˈɛto', finale: 'finˈale', occupata: 'okkupˈata', riattacco: 'riattˈakko',
  libera: 'lˈibera', autogiro: 'autodʒˈiro', a: 'a', miglia: 'mˈiʎʎa', miglio: 'mˈiʎʎo',
  inserimento: 'inserimˈento', sinistra: 'sinˈistra', destra: 'dˈɛstra', centro: 'tʃˈɛntro',
  // alfabeto, como lo dicen los piloti italiani
  alfa: 'ˈalfa', bravo: 'brˈavo', charlie: 'tʃˈarli', delta: 'dˈɛlta', echo: 'ˈɛko', foxtrot: 'fˈɔkstrot',
  golf: 'ɡˈɔlf', hotel: 'otˈɛl', india: 'ˈindja', juliett: 'dʒuljˈɛt', kilo: 'kˈilo', lima: 'lˈima',
  mike: 'mˈaik', november: 'novˈɛmber', oscar: 'ˈɔskar', papa: 'pˈapa', quebec: 'kebˈɛk', romeo: 'romˈɛo',
  sierra: 'sjˈɛrra', tango: 'tˈaŋɡo', uniform: 'ˈuniform', victor: 'vˈiktor', whiskey: 'wˈiski',
  'x-ray': 'ˈɛksrei', yankee: 'jˈɛŋki', zulu: 'dzˈulu',
  // cifras y números
  zero: 'dzˈɛro', un: 'un', uno: 'ˈuno', due: 'dˈue', tre: 'trˈe', quattro: 'kwˈattro', cinque: 'tʃˈiŋkwe',
  sei: 'sˈɛi', sette: 'sˈɛtte', otto: 'ˈɔtto', nove: 'nˈɔve', dieci: 'djˈɛtʃi', undici: 'ˈunditʃi',
  dodici: 'dˈoditʃi', tredici: 'trˈeditʃi', quattordici: 'kwattˈorditʃi', quindici: 'kwˈinditʃi',
  sedici: 'sˈeditʃi', diciassette: 'ditʃassˈɛtte', diciotto: 'ditʃˈɔtto', diciannove: 'ditʃannˈɔve',
  venti: 'vˈenti',
}

/** palabras que se dicen sin acento */
const ATONE = new Set('il lo la i gli le di a da in con su per tra fra e o un una uno del dal al nel sul della delle dei degli'.split(' '))
const VOW = 'aeiouàèéìíòóùú'
const ACC: Record<string, string> = { à: 'a', è: 'ɛ', é: 'e', ì: 'i', í: 'i', ò: 'ɔ', ó: 'o', ù: 'u', ú: 'u' }
const isV = (c: string | undefined): boolean => c !== undefined && VOW.includes(c)
const front = (c: string | undefined): boolean => c !== undefined && 'eiéèìí'.includes(c)

/** Una palabra (minúsculas) → fonemas, con las reglas del italiano. */
export function wordIt(word: string): string {
  const w = fold(word.replace(/'/g, ''), 'àèéìíòóùú')
  const u: (Unit & { acc?: boolean })[] = []
  for (let i = 0; i < w.length; i++) {
    const c = w[i]
    const nx = w[i + 1]
    const pv = w[i - 1]
    if (isV(c)) {
      const acc = c in ACC
      const ph = ACC[c] ?? c
      if (!acc && (c === 'i' || c === 'u')) {
        // i/u sin tilde junto a otra vocal: semivocal (j w delante; detrás, cola del diptongo)
        if (isV(nx)) {
          u.push({ ph: c === 'i' ? 'j' : 'w' })
          continue
        }
        if (isV(pv)) {
          u.push({ ph })
          continue
        }
      }
      u.push({ ph, v: true, acc })
      continue
    }
    switch (c) {
      case 'c':
        if (nx === 'h') {
          u.push({ ph: 'k' })
          i++
        } else if (nx === 'c' && front(w[i + 2])) u.push({ ph: 't' })
        else if (front(nx)) {
          u.push({ ph: 'tʃ' })
          // «cia», «cio»: la i solo marca la c
          if (nx === 'i' && isV(w[i + 2])) i++
        } else u.push({ ph: 'k' })
        break
      case 'g':
        if (nx === 'h') {
          u.push({ ph: 'ɡ' })
          i++
        } else if (nx === 'n') {
          u.push({ ph: 'ɲ' })
          i++
        } else if (nx === 'l' && w[i + 2] === 'i') {
          u.push({ ph: 'ʎ' })
          i++
          if (isV(w[i + 2])) i++
        } else if (nx === 'g' && front(w[i + 2])) u.push({ ph: 'd' })
        else if (front(nx)) {
          u.push({ ph: 'dʒ' })
          if (nx === 'i' && isV(w[i + 2])) i++
        } else if (nx === 'u' && isV(w[i + 2])) {
          u.push({ ph: 'ɡw' })
          i++
        } else u.push({ ph: 'ɡ' })
        break
      case 'q':
        u.push({ ph: nx === 'u' ? 'kw' : 'k' })
        if (nx === 'u') i++
        break
      case 's':
        if (nx === 'c' && front(w[i + 2])) {
          u.push({ ph: 'ʃ' })
          i++
          if (w[i + 1] === 'i' && isV(w[i + 2])) i++
        } else if (nx === 'c' && w[i + 2] === 'h') {
          u.push({ ph: 'sk' })
          i += 2
        } else if ((isV(pv) && isV(nx)) || (nx !== undefined && 'bdglmnrv'.includes(nx))) u.push({ ph: 'z' })
        else u.push({ ph: 's' })
        break
      case 'z':
        if (nx === 'z') u.push({ ph: 't' })
        else u.push({ ph: i === 0 ? 'dz' : 'ts' })
        break
      case 'h':
        break
      case 'x':
        u.push({ ph: 'ks' })
        break
      case 'y':
        u.push(isV(nx) ? { ph: 'j' } : { ph: 'i', v: true })
        break
      case 'j':
        u.push({ ph: 'j' })
        break
      case 'w':
        u.push({ ph: 'w' })
        break
      default:
        u.push({ ph: c })
    }
  }
  // n ante velar: ŋ
  for (let k = 0; k + 1 < u.length; k++) if (u[k].ph === 'n' && /^[kɡ]/.test(u[k + 1].ph)) u[k].ph = 'ŋ'
  const n = nuclei(u)
  let stress = -1
  if (!ATONE.has(w) && n) {
    let idx = 0
    stress = n === 1 ? 0 : n - 2
    for (const x of u) {
      if (!x.v) continue
      if (x.acc) stress = idx
      idx++
    }
  }
  return joinUnits(u, stress)
}

/** Una frase en italiano (ya con los números en letra) → fonemas. */
export function phraseIt(text: string): string {
  return phraseWith(text, { lex: LEX, word: wordIt })
}
