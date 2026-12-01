// Cómo de deprisa mueve el teclado los mandos: lo usan `Input` y los pilotos de los bancos de pruebas,
// que vuelan con las mismas teclas que el jugador.

/** Velocidad del mando de gas con teclado (0..1 por segundo). */
export const KEY_THROTTLE_RATE = 0.45

/** Velocidad de la palanca de aerofrenos con teclado (0..1 por segundo). */
export const KEY_AIRBRAKE_RATE = 0.9

/**
 * Velocidad de la palanca con teclado en función del tiempo que lleva pulsada
 * la tecla: toques cortos = ajuste fino; mantener = movimiento amplio y rápido
 * (necesario para la recogida). Recorrido completo −1..1 = 2.
 */
export function keyPitchRate(holdTime: number): number {
  const k = Math.min(1, holdTime / 0.7)
  return 0.3 + 1.5 * k * k
}
