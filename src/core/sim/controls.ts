// Mandos de vuelo: lo que el piloto (o el piloto simulado) le pide al aparato en cada paso.
//
// Los comunes los entiende cualquier aparato; los propios de una familia van aquí también (así los
// rellena un solo `Input` y viajan juntos por la repetición y la red), y el aparato que no los tiene
// no los mira.

export interface Controls {
  /** palanca cabeceo −1 (adelante) .. +1 (atrás) */
  pitch: number
  /** palanca alabeo −1 (izq) .. +1 (dcha) */
  roll: number
  /** pedales −1 (izq) .. +1 (dcha) */
  yaw: number
  /** gas 0..1 */
  throttle: number
  /** compensador de cabeceo −1..1 (positivo = morro arriba) */
  trim: number
  /** freno de ruedas 0..1 */
  wheelBrake: number

  // --- autogiros ---
  prerotator: boolean
  rotorBrake: boolean

  // --- planeadores ---
  /** aerofrenos: 0 dentro y blocados … 1 fuera del todo */
  airbrake: number
  /** tirador amarillo: suelta el cable del torno o la cuerda de remolque */
  release: boolean
}

/** Qué mandos está moviendo el piloto ahora (para que la ayuda no se pelee con él). */
export interface AssistInput {
  pitchActive: boolean
  rollActive: boolean
  yawActive: boolean
  /** mando analógico (joystick): solo amortiguación ligera */
  analog: boolean
}

export function defaultControls(): Controls {
  return { pitch: 0, roll: 0, yaw: 0, throttle: 0, trim: 0, prerotator: false, rotorBrake: false, wheelBrake: 0, airbrake: 0, release: false }
}
