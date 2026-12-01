// Banco de pruebas del planeador en una térmica, con el modelo de térmicas del núcleo
// (src/core/sim/wind/thermals.ts: Allen 2006, NASA Dryden). Sin navegador.
//
//   node --experimental-strip-types tools/glider-thermal.ts [af=ask21] [-v]
//
// Qué se comprueba:
//   · Al cruzar el borde de una térmica con los mandos sueltos, el ala que entra en la ascendencia
//     sube: el planeador se inclina hacia FUERA de la térmica (lo que nota el piloto en la palanca).
//   · Virando dentro, sube lo que sube el aire en su círculo menos lo que cae el planeador en ese
//     viraje (la polar en viraje de tools/glider-validate.ts).
//   · El variómetro de energía total marca la subida real, no los tirones de palanca.

import { Vector3 } from 'three'
import { attitude, check, DEG, DT, f1, f2, flat, G, make, parseArgs, report, RHO0, steady, TestPilot, within } from './glider-lib.ts'
import type { Environment } from '../src/core/sim/flight.ts'
import { allenProfile, sampleThermals, type ThermalField, type ThermalSample } from '../src/core/sim/wind/thermals.ts'
import type { Glider } from '../src/families/glider/sim/glider.ts'

const { af, tune, verbose } = parseArgs()
console.log(`Planeador: ${af.id}`)

// tarde de verano en la meseta: capa convectiva de 1800 m, w* = 2,5 m/s, sin viento
const field: ThermalField = { zi: 1800, wstar: 2.5, vE: 0, vN: 0, seed: 11, gate: 1, fill: 0.5 }
const smp: ThermalSample = { w: 0, sigma: 0, dist: -1, radius: 0, peak: 0, de: 0, dn: 0 }
const T0 = 400 // s: un instante con las térmicas de la zona ya formadas
/** aire que sube (m/s) en (x este, n norte) a la altura z */
const lift = (x: number, n: number, z: number): number => sampleThermals(field, x, n, z, T0, null, smp).w

// la térmica más fuerte cerca del origen a 700 m
let best = { x: 0, n: 0, peak: 0, r: 0 }
for (let x = -3000; x <= 3000; x += 100)
  for (let n = -3000; n <= 3000; n += 100) {
    sampleThermals(field, x, n, 700, T0, null, smp)
    if (smp.dist >= 0 && smp.peak > best.peak) best = { x: x + smp.de, n: n + smp.dn, peak: smp.peak, r: smp.radius }
  }
const prof = allenProfile(field.zi, field.wstar, 700)
console.log(`Térmica en (${Math.round(best.x)}, ${Math.round(best.n)}) m: ${f1(best.peak)} m/s en el eje, radio ${Math.round(best.r)} m (Allen medio a 700 m: ${f1(prof.wPeak)} m/s, ${Math.round(prof.r2)} m)`)

const _right = new Vector3()
/** Aire en el planeador: el del centro y cómo cambia de una punta de ala a la otra. */
function airAt(ac: Glider, env: Environment): void {
  const z = ac.pos.y
  env.wind.set(0, lift(ac.pos.x, -ac.pos.z, z), 0)
  const r = _right.set(0, 0, 1).applyQuaternion(ac.quat)
  const b2 = 8.5
  const wr = lift(ac.pos.x + r.x * b2, -(ac.pos.z + r.z * b2), z + r.y * b2)
  const wl = lift(ac.pos.x - r.x * b2, -(ac.pos.z - r.z * b2), z - r.y * b2)
  env.windSpan!.set(0, (wr - wl) / (2 * b2), 0)
}
const newEnv = (): Environment => ({ rho: RHO0, wind: new Vector3(), windSpan: new Vector3(), ground: flat })

// ---------------------------------------------------------------------------
console.log('\n— Cruzar el borde con los mandos sueltos —')
{
  // pasa a 0,7 radios del eje, dejándolo a su derecha (rumbo norte, la térmica al este)
  const off = 0.7 * best.r
  const ac = make(af, tune, 470, false)
  const env = newEnv()
  const trim = steady(make(af, tune, 470, false), { rho: RHO0, wind: new Vector3(), ground: flat }, { kmh: 90 })
  // (posición: x este, z = −norte)
  ac.placeInAir(best.x - off, 700, -(best.n - 600), 0, 90 / 3.6)
  const p = new TestPilot()
  let maxRoll = 0
  let minRoll = 0
  let diff = 0
  let closest = 1e9
  for (let i = 0; i < 40 / DT && !ac.crash; i++) {
    airAt(ac, env)
    diff = Math.max(diff, Math.abs(env.windSpan!.y) * 17)
    ac.step(DT, p.step(DT, ac, { stick: trim.stick, roll: 0, yaw: 0 }), env)
    const roll = attitude(ac).roll / DEG
    closest = Math.min(closest, Math.hypot(ac.pos.x - best.x, -ac.pos.z - best.n))
    // (solo hasta pasar a la altura del eje: después el planeador ya se ha ido de la térmica)
    if (-ac.pos.z < best.n) {
      maxRoll = Math.max(maxRoll, roll)
      minRoll = Math.min(minRoll, roll)
    }
    if (verbose && i % 480 === 0) console.log(`   t ${Math.round(i * DT)} s · a ${Math.round(Math.hypot(ac.pos.x - best.x, -ac.pos.z - best.n))} m del eje · aire ${f1(env.wind.y)} m/s · vario ${f1(ac.vario)} · ${f1(ac.ias * 3.6)} km/h · alabeo ${f1(roll)}°`)
  }
  check(minRoll < -2 && -minRoll > maxRoll, `con la térmica a la derecha, el ala derecha sube y el planeador se inclina a la izquierda: ${f1(-minRoll)}° (entre puntas, hasta ${f1(diff)} m/s de diferencia de aire)`)
  check(closest > off, `suelto, la térmica lo echa fuera: iba a pasar a ${Math.round(off)} m del eje y pasa a ${Math.round(closest)} m`)
}

console.log('\n— Atravesarla con las alas niveladas —')
{
  const ac = make(af, tune, 470, false)
  const env = newEnv()
  ac.placeInAir(best.x - 0.2 * best.r, 700, -(best.n - 600), 0, 90 / 3.6)
  const p = new TestPilot()
  let maxVario = -9
  let maxAir = 0
  let aileron = 0
  for (let i = 0; i < 40 / DT && !ac.crash; i++) {
    airAt(ac, env)
    ac.step(DT, p.step(DT, ac, { kmh: 90, bank: 0 }), env)
    if (i * DT > 10) {
      maxVario = Math.max(maxVario, ac.vario)
      maxAir = Math.max(maxAir, env.wind.y)
      aileron = Math.max(aileron, p.ctl.roll)
    }
  }
  check(Math.abs(maxVario - (maxAir - 0.75)) < 0.6, `el variómetro lo canta: llega a ${f1(maxVario)} m/s con ${f1(maxAir)} m/s de aire (menos los 0,75 que cae el planeador)`)
  check(aileron > 0.02, `y hay que sujetarlo con la palanca hacia la térmica (${Math.round(aileron * 100)} % de alerón)`)
}

// ---------------------------------------------------------------------------
console.log('\n— Virar dentro de la térmica —')
for (const bank of [35, 45]) {
  const kmh = 85
  const ac = make(af, tune, 470, false)
  const env = newEnv()
  ac.placeInAir(0, 700, 0, 90, kmh / 3.6)
  const p = new TestPilot()
  // primero el viraje, en aire en calma; ya establecido, se le pone la térmica con el eje en el centro de su círculo
  const SETTLE = 45
  let ox = 0
  let on = 0
  let radius = 0
  let h0 = 0
  let airSum = 0
  let varioSum = 0
  let rSum = 0
  let n = 0
  const secs = SETTLE + 140
  for (let i = 0; i < secs / DT && !ac.crash; i++) {
    const t = i * DT
    if (t < SETTLE) {
      env.wind.set(0, 0, 0)
      env.windSpan!.set(0, 0, 0)
      ac.step(DT, p.step(DT, ac, { kmh, bank }), env)
      continue
    }
    if (!radius) {
      const v = Math.hypot(ac.vel.x, ac.vel.z)
      radius = (v * v) / (G * Math.tan(attitude(ac).roll))
      // centro del círculo: a la derecha de la velocidad (viraje a derechas); derecha = (−vz, vx) en (x, z)
      const cx = ac.pos.x + (-ac.vel.z / v) * radius
      const cz = ac.pos.z + (ac.vel.x / v) * radius
      ox = cx - best.x
      on = -cz - best.n
      h0 = ac.pos.y
    }
    // (la térmica, desplazada para que su eje caiga en el centro del círculo, y a altura fija: la de
    // Allen cambia con la altura y aquí se mide la subida frente a la polar en viraje)
    const px = ac.pos.x - ox
    const pn = -ac.pos.z - on
    env.wind.set(0, lift(px, pn, 700), 0)
    const rt = _right.set(0, 0, 1).applyQuaternion(ac.quat)
    const wr = lift(px + rt.x * 8.5, pn - rt.z * 8.5, 700)
    const wl = lift(px - rt.x * 8.5, pn + rt.z * 8.5, 700)
    env.windSpan!.set(0, (wr - wl) / 17, 0)
    // el piloto centra como se enseña: cierra el viraje mientras se aleja del eje y lo abre mientras se acerca
    const r = Math.hypot(px - best.x, pn - best.n)
    const rDot = ((px - best.x) * ac.vel.x - (pn - best.n) * ac.vel.z) / Math.max(r, 1)
    const b = bank + Math.max(-6, Math.min(6, 0.6 * rDot))
    ac.step(DT, p.step(DT, ac, { kmh, bank: b }), env)
    if (t >= SETTLE + 20) {
      airSum += env.wind.y
      varioSum += ac.vario
      rSum += r
      n++
    } else h0 = ac.pos.y
    if (verbose && i % 2400 === 0) console.log(`   t ${Math.round(t)} s · ${Math.round(ac.pos.y)} m · radio ${Math.round(r)} m · aire ${f1(env.wind.y)} m/s · vario ${f1(ac.vario)} · ${f1(ac.ias * 3.6)} km/h · alabeo ${f1(attitude(ac).roll / DEG)}°`)
  }
  const span = secs - SETTLE - 20
  const climb = (ac.pos.y - h0) / span
  const air = airSum / n
  const vario = varioSum / n
  const c = Math.cos(bank * DEG)
  const sink = steady(make(af, tune, 470, false), { rho: RHO0, wind: new Vector3(), ground: flat }, { kmh: kmh * Math.sqrt(c) }).sink / Math.pow(c, 1.5)
  check(!ac.crash && Math.abs(climb - (air - sink)) < 0.25 && climb > 0.1, `a ${bank}° y ${kmh} km/h (radio ${Math.round(rSum / n)} m): sube ${f2(climb)} m/s = aire ${f2(air)} − caída en viraje ${f2(sink)} (±0,25)`)
  check(Math.abs(vario - climb) < 0.2, `variómetro medio ${f2(vario)} m/s frente a ${f2(climb)} de subida real`)
  if (bank === 45) check(within(climb * span, 80, 400), `en ${span} s gana ${Math.round(climb * span)} m`)
}

report('Térmica')
