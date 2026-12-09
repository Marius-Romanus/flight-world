// Roturas en vuelo por exceso de carga o de velocidad (Menú › Opciones del aparato › «Roturas en vuelo»).
//
// Con `breakup` (lo normal) el aparato que pasa de lo que aguanta su estructura revienta en el aire y
// sus piezas caen con la física de los restos (src/core/sim/wreck). Sin él, los modelos de vuelo solo
// avisan (límite de g, VNE) y el aparato aguanta lo que le echen en el aire; los choques contra el
// suelo, los obstáculos y el agua siguen igual. Lo pone main.ts con el ajuste `breakup` al salir.

export const structure = {
  /** ¿revienta el aparato en vuelo cuando se pasa de carga (g) o de velocidad (bataneo)? */
  breakup: true,
}
