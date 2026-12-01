// Aerodinámica común: superficies planas (colas, derivas, timones) válidas a cualquier ángulo.

/**
 * Fuerza aerodinámica (por unidad de ½ρS) sobre una superficie plana.
 * ux, un: velocidad de la superficie respecto al aire a lo largo de la cuerda
 * (adelante) y de su normal. Devuelve componentes en esos mismos ejes.
 * Válido para cualquier ángulo: lineal hasta la pérdida y placa plana después
 * (Cn → cd90 con el flujo perpendicular). `cd0`: resistencia mínima del perfil (0,015: una placa con
 * su timón; una cola de planeador, perfilada y sin ranuras, bastante menos).
 */
export function plate(ux: number, un: number, incidence: number, a: number, cd90: number, out: { x: number; n: number }, cd0 = 0.015): void {
  const v2 = ux * ux + un * un
  if (v2 < 1e-6) {
    out.x = 0
    out.n = 0
    return
  }
  const v = Math.sqrt(v2)
  let alpha = Math.atan2(-un, ux) + incidence
  if (alpha > Math.PI) alpha -= 2 * Math.PI
  else if (alpha < -Math.PI) alpha += 2 * Math.PI
  const stall = 0.27
  const abs = Math.abs(alpha)
  const s = Math.sin(alpha)
  const clFlat = 1.05 * Math.sin(2 * alpha)
  const cdFlat = 0.03 + cd90 * s * s
  let cl: number
  let cd: number
  if (abs < stall) {
    cl = a * alpha
    cd = cd0 + 0.09 * cl * cl
  } else {
    const w = Math.min(1, (abs - stall) / 0.2)
    const sm = w * w * (3 - 2 * w)
    const clLin = a * Math.sign(alpha) * stall
    const cdLin = cd0 + 0.09 * clLin * clLin
    cl = clLin * (1 - sm) + clFlat * sm
    cd = cdLin * (1 - sm) + cdFlat * sm
  }
  // sustentación ⟂ al movimiento (girada +90°), resistencia opuesta a él
  out.x = v * (-un * cl - ux * cd)
  out.n = v * (ux * cl - un * cd)
}

/** Pendiente de sustentación (por radián) de un ala de alargamiento `ar` (Helmbold). */
export function liftSlope(ar: number): number {
  return (2 * Math.PI * ar) / (2 + Math.sqrt(ar * ar + 4))
}

/** Escalón suave 0..1 (Hermite) entre 0 y 1. */
export function smooth01(x: number): number {
  const t = Math.max(0, Math.min(1, x))
  return t * t * (3 - 2 * t)
}
