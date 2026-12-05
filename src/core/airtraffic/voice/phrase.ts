// Frase escrita → fonemas, común a los idiomas que se leen con léxico cerrado más reglas
// (g2pPt.ts, g2pIt.ts, g2pFr.ts, g2pDe.ts): cada palabra se busca entera en el léxico (también con
// guion o apóstrofo: «posé-décollé», «d'arrêt»); si no está, se parte por los guiones y cada trozo
// se busca o se lee con las reglas del idioma (el nombre del aeródromo). Comas y puntos, pausas.

export interface G2P {
  /** palabra en minúsculas → fonemas AFI estilo eSpeak NG */
  lex: Record<string, string>
  /** reglas de letra a sonido para lo que no está en el léxico */
  word: (w: string) => string
}

/** Una frase (ya con los números en letra) → fonemas. */
export function phraseWith(text: string, g: G2P): string {
  const parts = text
    .normalize('NFC')
    .toLowerCase()
    .replace(/[’`´]/g, "'")
    .replace(/[–—/]/g, ' ')
    .split(/([,.;:!?])/)
  const out: string[] = []
  for (const p of parts) {
    if (/^[,.;:!?]$/.test(p)) {
      if (out.length) out[out.length - 1] += p === ',' || p === ';' || p === ':' ? ',' : '.'
      continue
    }
    for (const tok of p.split(/\s+/)) {
      const t = tok.replace(/[^\p{L}'-]/gu, '').replace(/^[-']+|[-']+$/g, '')
      if (!t) continue
      if (g.lex[t]) {
        out.push(g.lex[t])
        continue
      }
      for (const piece of t.split('-')) {
        if (!piece) continue
        const ph = g.lex[piece] ?? g.word(piece)
        if (ph) out.push(ph)
      }
    }
  }
  // vocales nasales con la tilde aparte, como las escribe eSpeak (ẽ → e + ◌̃): las voces no tienen
  // los caracteres compuestos
  let s = out.join(' ').replace(/[ãẽĩõũ]/g, (c) => c.normalize('NFD'))
  if (!/[.,]$/.test(s)) s += '.'
  return s
}

/**
 * Letras que el idioma no tiene («ñ» en un nombre francés, «å»…) → la letra base sin tilde; lo que
 * no sea letra, fuera. `keep`: las letras con tilde propias del idioma.
 */
export function fold(w: string, keep: string): string {
  let out = ''
  for (const c of w) {
    if ((c >= 'a' && c <= 'z') || keep.includes(c)) out += c
    else {
      const base = c.normalize('NFD').replace(/[̀-ͯ]/g, '')
      if (base.length === 1 && base >= 'a' && base <= 'z') out += base
      else if (c === 'ß') out += 'ss'
      else if (c === 'ø') out += 'o'
      else if (c === 'æ') out += 'ae'
      else if (c === 'œ') out += 'oe'
    }
  }
  return out
}

/** Unidad de sonido al leer con reglas: `v` si es núcleo de sílaba (donde va la marca de acento). */
export interface Unit {
  ph: string
  v?: boolean
}

/** Las unidades, con la marca de acento ˈ delante del núcleo número `stress` (−1: sin acento). */
export function joinUnits(u: Unit[], stress: number): string {
  let out = ''
  let n = 0
  for (const x of u) {
    if (x.v) {
      if (n === stress) out += 'ˈ'
      n++
    }
    out += x.ph
  }
  return out
}

/** cuántos núcleos tiene */
export function nuclei(u: Unit[]): number {
  let n = 0
  for (const x of u) if (x.v) n++
  return n
}
