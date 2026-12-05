// Portugués de Portugal escrito → fonemas (AFI con las convenciones de eSpeak NG para el portugués
// europeo, que es con lo que se entrenó la voz Piper pt_PT-tugão) para las llamadas de radio del
// tráfico.
//
// La fraseología es un vocabulario cerrado: cada palabra que puede salir (plantillas de
// radioText.ts, alfabeto aeronáutico como lo dicen los pilotos portugueses, cifras y números) está en
// el léxico, escrita a mano con el inventario de eSpeak (vocales átonas reducidas ɐ ɨ u, nasales con
// tilde combinable ɐ̃ ẽ ĩ õ ũ y diptongos nasales ɐ̃w̃ ɐ̃j̃, s final ʃ, r fuerte ʁ, l final ɫ; acento ˈ
// delante de la vocal). Lo que no está (el nombre del aeródromo, de cualquier país) se lee con las
// reglas del portugués europeo.

import { fold, joinUnits, phraseWith, type Unit } from './phrase.ts'

/** léxico cerrado (exportado para las pruebas) */
export const LEX: Record<string, string> = {
  tráfego: 'tɾˈafɨɡu', na: 'nɐ', placa: 'plˈakɐ', a: 'ɐ', rolar: 'ʁulˈaɾ', para: 'pɐɾɐ', o: 'u', ponto: 'pˈõtu',
  de: 'dɨ', espera: 'ɨʃpˈɛɾɐ', da: 'dɐ', pista: 'pˈiʃtɐ', no: 'nu', aguardar: 'ɐɡwɐɾdˈaɾ', entrar: 'ẽtɾˈaɾ',
  e: 'i', alinhar: 'ɐliɲˈaɾ', descolar: 'dɨʃkulˈaɾ', circuitos: 'siɾkˈujtuʃ', deixar: 'dɐjʃˈaɾ',
  zona: 'zˈonɐ', perna: 'pˈɛɾnɐ', do: 'du', vento: 'vˈẽtu', esquerda: 'ɨʃkˈeɾdɐ', direita: 'diɾˈɐjtɐ',
  toque: 'tˈɔkɨ', anda: 'ˈɐ̃dɐ', aterragem: 'ɐtɨʁˈaʒɐ̃j̃', final: 'finˈaɫ', ocupada: 'okupˈadɐ',
  borregar: 'buʁɨɡˈaɾ', livre: 'lˈivɾɨ', autogiro: 'awtɔʒˈiɾu', milhas: 'mˈiʎɐʃ', milha: 'mˈiʎɐ',
  centro: 'sˈẽtɾu', rádio: 'ʁˈadiu',
  // alfabeto, como lo dicen los pilotos portugueses
  alfa: 'ˈalfɐ', bravo: 'bɾˈavu', charlie: 'ʃˈaɾli', delta: 'dˈɛltɐ', echo: 'ˈɛku', foxtrot: 'fˈɔkstɾɔt',
  golf: 'ɡˈɔlf', hotel: 'ɔtˈɛɫ', india: 'ˈĩdiɐ', juliett: 'dʒˈuliɛt', kilo: 'kˈilu', lima: 'lˈimɐ',
  mike: 'mˈajk', november: 'nɔvˈẽbɛɾ', oscar: 'ˈɔʃkaɾ', papa: 'pɐpˈa', quebec: 'kɛbˈɛk', romeo: 'ʁˈɔmiu',
  sierra: 'siˈɛʁɐ', tango: 'tˈɐ̃ɡu', uniform: 'junifˈɔɾm', victor: 'vˈiktɔɾ', whiskey: 'uˈiʃki',
  'x-ray': 'ˈɛkʃɾɐj', yankee: 'jˈɐ̃ki', zulu: 'zˈulu',
  // cifras y números
  zero: 'zˈɛɾu', um: 'ˈũ', uma: 'ˈumɐ', dois: 'dˈojʃ', duas: 'dˈuɐʃ', três: 'tɾˈeʃ', quatro: 'kwˈatɾu',
  cinco: 'sˈĩku', seis: 'sˈɐjʃ', sete: 'sˈɛtɨ', oito: 'ˈojtu', nove: 'nˈɔvɨ', dez: 'dˈɛʃ', onze: 'ˈõzɨ',
  doze: 'dˈozɨ', treze: 'tɾˈezɨ', catorze: 'kɐtˈoɾzɨ', quinze: 'kˈĩzɨ', dezasseis: 'dɨzɐsˈɐjʃ',
  dezassete: 'dɨzɐsˈɛtɨ', dezoito: 'dɨzˈojtu', dezanove: 'dɨzɐnˈɔvɨ', vinte: 'vˈĩtɨ',
}

/** palabras que se dicen sin acento */
const ATONE = new Set('o a os as de da do das dos em na no nas nos e um uma por para com que se ao à'.split(' '))
const VOW = 'aeiouáàâãéêíóôõúü'
const isV = (c: string | undefined): boolean => c !== undefined && VOW.includes(c)
const front = (c: string | undefined): boolean => c !== undefined && 'eiéêí'.includes(c)
const NASAL: Record<string, string> = { a: 'ɐ̃', â: 'ɐ̃', á: 'ɐ̃', e: 'ẽ', ê: 'ẽ', é: 'ẽ', i: 'ĩ', í: 'ĩ', o: 'õ', ô: 'õ', ó: 'õ', u: 'ũ', ú: 'ũ' }

interface PUnit extends Unit {
  /** letra de la vocal (para el timbre según el acento) */
  l?: string
}

/** Una palabra (minúsculas) → fonemas, con las reglas del portugués europeo. */
export function wordPt(word: string): string {
  const w = fold(word.replace(/'/g, ''), 'áàâãéêíóôõúüç')
  const u: PUnit[] = []
  const n = w.length
  for (let i = 0; i < n; i++) {
    const c = w[i]
    const nx = w[i + 1]
    const pv = w[i - 1]
    if (isV(c)) {
      // nasales: ão, ãe, õe; vocal + m/n ante consonante o al final; -am, -em finales
      if (c === 'ã' && nx === 'o') {
        u.push({ ph: 'ɐ̃', v: true, l: 'ã' }, { ph: 'w̃' })
        i++
      } else if ((c === 'ã' || c === 'õ') && nx === 'e') {
        u.push({ ph: c === 'ã' ? 'ɐ̃' : 'õ', v: true, l: c }, { ph: 'j̃' })
        i++
      } else if (c === 'ã' || c === 'õ') u.push({ ph: c === 'ã' ? 'ɐ̃' : 'õ', v: true, l: c })
      else if ((nx === 'm' || nx === 'n') && NASAL[c] && (i + 2 >= n || (!isV(w[i + 2]) && w[i + 2] !== 'h'))) {
        const end = i + 2 >= n || (w[i + 2] === 's' && i + 3 >= n)
        if (end && c === 'a' && nx === 'm') u.push({ ph: 'ɐ̃', v: true, l: 'ã' }, { ph: 'w̃' })
        else if (end && (c === 'e' || c === 'é' || c === 'ê')) u.push({ ph: 'ɐ̃', v: true, l: 'ã' }, { ph: 'j̃' })
        else u.push({ ph: NASAL[c], v: true, l: 'ñ' + c })
        i++
      } else if ((c === 'i' || c === 'u') && !isV(pv) && isV(nx) && i > 0) {
        // i/u sin tilde ante vocal: semivocal («Casarrubios» → …ˈubjuʃ)
        u.push({ ph: c === 'i' ? 'j' : 'w' })
      } else if ((c === 'i' || c === 'u') && isV(pv) && !isV(nx) && !(nx === 'm' || nx === 'n')) {
        // cola de diptongo: ai ei oi ui au eu ou
        if (pv === 'o' && c === 'u') {
          /* «ou» → o */
        } else u.push({ ph: c === 'i' ? 'j' : 'w' })
      } else u.push({ ph: c, v: true, l: c })
      continue
    }
    switch (c) {
      case 'c':
        if (nx === 'h') {
          u.push({ ph: 'ʃ' })
          i++
        } else u.push({ ph: front(nx) ? 's' : 'k' })
        break
      case 'ç':
        u.push({ ph: 's' })
        break
      case 'g':
        if (nx === 'u' && front(w[i + 2])) {
          u.push({ ph: 'ɡ' })
          i++
        } else u.push({ ph: front(nx) ? 'ʒ' : 'ɡ' })
        break
      case 'q':
        if (nx === 'u') {
          u.push({ ph: front(w[i + 2]) ? 'k' : 'kw' })
          i++
        } else u.push({ ph: 'k' })
        break
      case 'l':
        if (nx === 'h') {
          u.push({ ph: 'ʎ' })
          i++
        } else if (nx === 'l') {
          /* dobles: una vez */
        } else u.push({ ph: isV(nx) ? 'l' : 'ɫ' })
        break
      case 'n':
        if (nx === 'h') {
          u.push({ ph: 'ɲ' })
          i++
        } else if (nx !== 'n') u.push({ ph: 'n' })
        break
      case 'r':
        if (nx === 'r') {
          u.push({ ph: 'ʁ' })
          i++
        } else u.push({ ph: i === 0 || pv === 'n' || pv === 'l' || pv === 's' ? 'ʁ' : 'ɾ' })
        break
      case 's':
        if (nx === 's') {
          u.push({ ph: 's' })
          i++
        } else if (i === 0 && isV(nx)) u.push({ ph: 's' })
        else if (isV(nx)) u.push({ ph: isV(pv) ? 'z' : 's' })
        else u.push({ ph: nx !== undefined && 'bdglmnrvz'.includes(nx) ? 'ʒ' : 'ʃ' })
        break
      case 'z':
        u.push({ ph: isV(nx) ? 'z' : 'ʃ' })
        break
      case 'x':
        u.push({ ph: 'ʃ' })
        break
      case 'j':
        u.push({ ph: 'ʒ' })
        break
      case 'h':
        break
      case 'y':
        u.push(isV(nx) ? { ph: 'j' } : { ph: 'i', v: true, l: 'i' })
        break
      default:
        if (c !== nx) u.push({ ph: c })
    }
  }
  // acento: la tilde; si no, aguda si acaba en r l z i u im um (y plurales), llana en otro caso
  const vs = u.filter((x) => x.v)
  let stress = -1
  if (!ATONE.has(w) && vs.length) {
    const accIdx = vs.findIndex((x) => x.l !== undefined && /[áâéêíóôú]/.test(x.l))
    const tilIdx = vs.findIndex((x) => x.l === 'ã' || x.l === 'õ')
    if (accIdx >= 0) stress = accIdx
    else if (tilIdx >= 0 && !/(am|em|ens)$/.test(w)) stress = tilIdx
    else if (vs.length === 1) stress = 0
    else stress = /([rlzxiu]|[iu]s|[iu][mn]s?)$/.test(w) ? vs.length - 1 : vs.length - 2
  }
  // timbre: tónicas abiertas/cerradas según la tilde; átonas reducidas (a → ɐ, e → ɨ, o → u)
  vs.forEach((x, idx) => {
    const l = x.l ?? ''
    if (l.startsWith('ñ') || l === 'ã' || l === 'õ') return
    if (idx === stress) x.ph = ({ á: 'a', â: 'ɐ', é: 'ɛ', ê: 'e', í: 'i', ó: 'ɔ', ô: 'o', ú: 'u' } as Record<string, string>)[l] ?? x.ph
    else x.ph = ({ a: 'ɐ', á: 'a', à: 'a', e: 'ɨ', é: 'ɛ', ê: 'e', o: 'u', ó: 'ɔ', ô: 'o', í: 'i', ú: 'u' } as Record<string, string>)[l] ?? x.ph
  })
  // «ei» → ɐj, «ai»/«au» con a plena
  for (let k = 0; k + 1 < u.length; k++) {
    if (u[k + 1].ph !== 'j' && u[k + 1].ph !== 'w') continue
    if (u[k].l === 'e' && u[k + 1].ph === 'j') u[k].ph = 'ɐ'
    else if (u[k].l === 'a') u[k].ph = 'a'
  }
  return joinUnits(u, stress)
}

/** Una frase en portugués (ya con los números en letra) → fonemas. */
export function phrasePt(text: string): string {
  return phraseWith(text, { lex: LEX, word: wordPt })
}
