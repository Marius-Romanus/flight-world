// Validación del modelo de vuelo del planeador contra los datos publicados del aparato.
//
//   node --experimental-strip-types tools/glider-validate.ts [af=ask21] [clave=valor ...] [secciones] [-v]
//
// Claves de ajuste (`Glider.tune`): cd0, cdK, oswald, bodyCdA, clMax, tailIncidence, brakeCd, brakeDcl.
// Secciones: polar stall brakes roll turn stability spin ground landing (por defecto, todas).
//
// De dónde salen las cifras del ASK 21 (detalle y enlaces en DESARROLLO.md, «Planeadores»):
//   · Manual de vuelo (Schleicher, 1983) y Nota Técnica 4b: pérdida a 65 km/h con 470 kg y a 74 km/h con
//     600 kg; con aerofrenos, 68 y 77. No entra en barrena con el centrado normal. Aproximación a 90 km/h.
//   · Fabricante y Wikipedia: fineza máxima 34 a ~90 km/h; caída mínima 0,65 m/s.
//   · Polar de XCSoar (468 kg): 74,1 km/h → 0,67 m/s · 101,9 → 0,90 · 166,7 → 2,68.
//   · CS-22 (norma con la que se certifica): con aerofrenos fuera la senda no puede ser más tendida que
//     1:7 a 1,3·Vs0 (22.75), y la inversión de alabeo de 45° a 45° a 1,5·Vs1 no puede tardar más de
//     envergadura/3 segundos (22.147): 5,7 s con 17 m.
//   · Viraje: en un viraje coordinado la caída es la de vuelo recto a V·√cos φ dividida por cos^1,5 φ.
//   · Toma: aproximación a 90 km/h con los aerofrenos a medias (manual); el freno de la rueda va al final
//     del recorrido de la palanca de aerofrenos.

import { Vector3 } from 'three'
import { attitude, calmEnv, check, DEG, DT, f1, f2, G, make, parseArgs, report, RHO0, steady, TestPilot, within } from './glider-lib.ts'
import { wingArea } from '../src/families/glider/sim/airframes.ts'

const { af, tune, want, verbose } = parseArgs()
const env = calmEnv()
console.log(`Planeador: ${af.id}`)

interface Refs {
  /** masas de las cifras publicadas (kg): un piloto y dos */
  solo: number
  dual: number
  stallSolo: number
  stallDual: number
  /** cuánto sube la pérdida con los aerofrenos fuera (km/h) */
  stallBrakes: number
  bestLD: [number, number]
  bestLDKmh: [number, number]
  minSink: [number, number]
  minSinkKmh: [number, number]
  /** polar publicada: masa y puntos [km/h, m/s] */
  polarMass: number
  polar: [number, number][]
  approach: number
}
const REFS: Record<string, Refs> = {
  ask21: {
    solo: 470,
    dual: 600,
    stallSolo: 65,
    stallDual: 74,
    stallBrakes: 3,
    bestLD: [32, 35],
    bestLDKmh: [84, 96],
    minSink: [0.62, 0.72],
    minSinkKmh: [66, 78],
    polarMass: 468,
    polar: [
      [74.1, 0.67],
      [101.9, 0.9],
      [166.7, 2.68],
    ],
    approach: 90,
  },
}
const ref = REFS[af.id]
const S = wingArea(af.wing)
const span = 2 * af.wing.stations[af.wing.stations.length - 1][0]

// ---------------------------------------------------------------------------
if (want('polar')) {
  console.log('\n— Polar de velocidades (aire en calma, nivel del mar) —')
  for (const [mass, dual, name] of [
    [ref.solo, false, 'un piloto'],
    [ref.dual, true, 'dos'],
  ] as [number, boolean, string][]) {
    let best = { kmh: 0, ld: 0 }
    let min = { kmh: 0, sink: 9 }
    const rows: string[] = []
    for (let kmh = 66; kmh <= 200; kmh += kmh < 110 ? 2 : 10) {
      const r = steady(make(af, tune, mass, dual), env, { kmh })
      if (r.crash || Math.abs(r.kmh - kmh) > 1) continue
      if (r.ld > best.ld) best = { kmh, ld: r.ld }
      if (r.sink < min.sink) min = { kmh, sink: r.sink }
      if (kmh % 10 === 0) rows.push(`${kmh}: ${f2(r.sink)}`)
    }
    console.log(`  ${mass} kg (${name}) · km/h: m/s → ${rows.join(' · ')}`)
    if (!dual) {
      check(within(best.ld, ...ref.bestLD) && within(best.kmh, ...ref.bestLDKmh), `fineza máxima ${f1(best.ld)} a ${best.kmh} km/h con ${mass} kg (publicado: 34 a 90 km/h; admitido ${ref.bestLD.join('-')} a ${ref.bestLDKmh.join('-')})`)
      check(within(min.sink, ...ref.minSink) && within(min.kmh, ...ref.minSinkKmh), `caída mínima ${f2(min.sink)} m/s a ${min.kmh} km/h con ${mass} kg (publicado: 0,65-0,67; admitido ${ref.minSink.join('-')} a ${ref.minSinkKmh.join('-')} km/h)`)
    } else console.log(`       ${mass} kg: fineza máxima ${f1(best.ld)} a ${best.kmh} km/h · caída mínima ${f2(min.sink)} m/s a ${min.kmh} km/h`)
  }
  for (const [kmh, sink] of ref.polar) {
    const r = steady(make(af, tune, ref.polarMass, false), env, { kmh })
    const tol = kmh > 150 ? 0.15 : 0.1
    check(Math.abs(r.sink - sink) <= tol * sink, `polar publicada (${ref.polarMass} kg): a ${kmh} km/h cae ${f2(r.sink)} m/s (XCSoar: ${f2(sink)}, ±${tol * 100} %)`)
  }
}

// ---------------------------------------------------------------------------
/**
 * Pérdida: se frena 1 km/h por segundo tirando poco a poco. La velocidad de pérdida es la que lleva
 * cuando una cuarta parte del ala pasa de su ángulo de pérdida (ahí deja de sostenerse a 1 g); si la
 * palanca llega antes al tope, la mínima que mantiene con ella atrás del todo.
 */
function stallSpeed(mass: number, dual: boolean, airbrake: number): { kmh: number; drop: number; stick: number } {
  const ac = make(af, tune, mass, dual)
  const v0 = 1.35 * Math.sqrt((2 * mass * G) / (RHO0 * S * 1.3)) * 3.6
  ac.placeInAir(0, 3000, 0, 90, v0 / 3.6)
  const p = new TestPilot()
  let kmh = 0
  let maxRoll = 0
  let stopT = 0
  let stopV = 0
  for (let i = 0; i < 90 / DT && !ac.crash; i++) {
    const t = i * DT
    const target = t < 15 ? v0 : v0 - (t - 15) * 1
    ac.step(DT, p.step(DT, ac, { kmh: target, airbrake }), env)
    if (t < 15) continue
    kmh = ac.ias * 3.6
    maxRoll = Math.max(maxRoll, Math.abs(attitude(ac).roll) / DEG)
    if (ac.stallFraction > 0.25) break
    if (p.ctl.pitch > 0.995) {
      stopT += DT
      stopV += kmh * DT
      if (stopT > 6) {
        kmh = stopV / stopT
        break
      }
    } else stopT = stopV = 0
  }
  // y dos segundos más con la palanca atrás, para ver si cae un ala
  for (let i = 0; i < 2 / DT && !ac.crash; i++) {
    ac.step(DT, p.step(DT, ac, { stick: 1, airbrake }), env)
    maxRoll = Math.max(maxRoll, Math.abs(attitude(ac).roll) / DEG)
  }
  return { kmh, drop: maxRoll, stick: p.ctl.pitch }
}

if (want('stall')) {
  console.log('\n— Pérdida (deceleración de 1 km/h por segundo) —')
  const s1 = stallSpeed(ref.solo, false, 0)
  const s2 = stallSpeed(ref.dual, true, 0)
  check(Math.abs(s1.kmh - ref.stallSolo) <= 3, `pérdida con ${ref.solo} kg: ${f1(s1.kmh)} km/h (manual: ${ref.stallSolo}; ±3) · palanca ${f2(s1.stick)}`)
  check(Math.abs(s2.kmh - ref.stallDual) <= 3, `pérdida con ${ref.dual} kg: ${f1(s2.kmh)} km/h (manual: ${ref.stallDual}; ±3) · palanca ${f2(s2.stick)}`)
  const b1 = stallSpeed(ref.solo, false, 1)
  const b2 = stallSpeed(ref.dual, true, 1)
  check(within(b1.kmh - s1.kmh, 1, 6) && within(b2.kmh - s2.kmh, 1, 6), `con aerofrenos fuera: ${f1(b1.kmh)} y ${f1(b2.kmh)} km/h (manual: +${ref.stallBrakes} km/h; admitido +1 a +6)`)
  check(s1.drop < 15 && s2.drop < 15, `sin caída de ala apreciable en la pérdida recta (alabeo máximo ${f1(Math.max(s1.drop, s2.drop))}°; manual: sin caída de ala significativa)`)
}

// ---------------------------------------------------------------------------
if (want('brakes')) {
  console.log('\n— Aerofrenos —')
  const vs0 = stallSpeed(ref.dual, true, 1).kmh
  const kmh = Math.round(1.3 * vs0)
  const clean = steady(make(af, tune, ref.dual, true), env, { kmh })
  const full = steady(make(af, tune, ref.dual, true), env, { kmh, airbrake: 1 })
  const half = steady(make(af, tune, ref.dual, true), env, { kmh, airbrake: 0.5 })
  check(within(full.ld, 4.5, 7), `aerofrenos fuera a ${kmh} km/h (1,3·Vs0) con ${ref.dual} kg: fineza ${f1(full.ld)}, caída ${f1(full.sink)} m/s (CS 22.75: no más de 7; admitido 4,5-7) · limpio ${f1(clean.ld)}, a medias ${f1(half.ld)}`)
  const ap = steady(make(af, tune, ref.solo, false), env, { kmh: ref.approach, airbrake: 1 })
  console.log(`       aproximación a ${ref.approach} km/h con ${ref.solo} kg y aerofrenos fuera: fineza ${f1(ap.ld)}, caída ${f1(ap.sink)} m/s`)
}

// ---------------------------------------------------------------------------
if (want('roll')) {
  console.log('\n— Alabeo —')
  const vs1 = stallSpeed(ref.dual, true, 0).kmh
  const kmh = 1.5 * vs1
  const ac = make(af, tune, ref.dual, true)
  ac.placeInAir(0, 3000, 0, 90, kmh / 3.6)
  const p = new TestPilot()
  // se establece en 45° a la izquierda y se invierte a fondo, con los pedales acompañando
  for (let i = 0; i < 25 / DT; i++) ac.step(DT, p.step(DT, ac, { kmh, bank: -45 }), env)
  let t = 0
  let peak = 0
  let slip = 0
  while (t < 12 && attitude(ac).roll < 45 * DEG) {
    const c = p.step(DT, ac, { kmh, roll: 1, yaw: 1 })
    // (pedal a fondo solo mientras hace falta: el piloto no deja que la bola se pase al otro lado)
    c.yaw = Math.max(0, Math.min(1, 1 + 6 * ac.beta))
    ac.step(DT, c, env)
    peak = Math.max(peak, ac.omega.x / DEG)
    slip = Math.max(slip, Math.abs(ac.beta) / DEG)
    t += DT
  }
  check(within(t, 2.8, span / 3), `inversión de alabeo 45°→45° a ${f1(kmh)} km/h (1,5·Vs1): ${f1(t)} s (CS 22.147: ≤ ${f1(span / 3)} s; admitido 2,8-${f1(span / 3)}) · ${f1(peak)} °/s de pico, derrape ${f1(slip)}°`)
  // guiñada adversa: alerones a fondo sin pedal, el morro se va primero al lado contrario
  const b = make(af, tune, ref.dual, true)
  b.placeInAir(0, 3000, 0, 90, kmh / 3.6)
  const q = new TestPilot()
  for (let i = 0; i < 15 / DT; i++) b.step(DT, q.step(DT, b, { kmh }), env)
  const h0 = attitude(b).heading
  let adverse = 0
  for (let i = 0; i < 1.5 / DT; i++) {
    b.step(DT, q.step(DT, b, { kmh, roll: 1, yaw: 0 }), env)
    let dh = attitude(b).heading - h0
    dh = Math.atan2(Math.sin(dh), Math.cos(dh))
    adverse = Math.min(adverse, dh / DEG)
  }
  check(adverse < -0.5, `guiñada adversa: con alerones a la derecha y sin pedal el morro se va ${f1(-adverse)}° a la izquierda antes de virar`)
}

// ---------------------------------------------------------------------------
if (want('turn')) {
  console.log('\n— Viraje (lo que se hace en una térmica) —')
  for (const bank of [30, 45]) {
    const kmh = 85
    const mass = ref.solo
    const r = steady(make(af, tune, mass, false), env, { kmh, bank }, 90, 25)
    // teoría: caída en viraje = caída recta a V·√cos φ, dividida por cos^1,5 φ
    const c = Math.cos(bank * DEG)
    const straight = steady(make(af, tune, mass, false), env, { kmh: kmh * Math.sqrt(c) })
    const theory = straight.sink / Math.pow(c, 1.5)
    const radius = ((kmh / 3.6) * (kmh / 3.6)) / (G * Math.tan(bank * DEG))
    check(Math.abs(r.sink - theory) <= 0.12 * theory && Math.abs(r.g - 1 / c) < 0.04, `viraje a ${bank}° y ${kmh} km/h: cae ${f2(r.sink)} m/s (teoría ${f2(theory)}, ±12 %), ${f2(r.g)} g (1/cos φ = ${f2(1 / c)}), radio ${Math.round(radius)} m`)
  }
}

// ---------------------------------------------------------------------------
if (want('stability')) {
  console.log('\n— Estabilidad (palanca fija) —')
  // fugoide: palanca fija en la de equilibrio a 95 km/h y un empujón de velocidad
  const trim = steady(make(af, tune, ref.solo, false), env, { kmh: 95 })
  const ac = make(af, tune, ref.solo, false)
  ac.placeInAir(0, 3000, 0, 90, 110 / 3.6)
  const p = new TestPilot()
  const peaks: { t: number; v: number }[] = []
  let prev = ac.ias
  let rising = false
  for (let i = 0; i < 150 / DT && !ac.crash; i++) {
    ac.step(DT, p.step(DT, ac, { stick: trim.stick }), env)
    const up = ac.ias > prev
    if (rising && !up) peaks.push({ t: i * DT, v: prev * 3.6 })
    rising = up
    prev = ac.ias
  }
  const period = peaks.length > 2 ? (peaks[peaks.length - 1].t - peaks[0].t) / (peaks.length - 1) : 0
  // teoría de Lanchester: T = π·√2·V/g
  const lan = (Math.PI * Math.SQRT2 * (95 / 3.6)) / G
  const amp0 = peaks.length ? peaks[0].v - 95 : 0
  const amp1 = peaks.length > 2 ? peaks[peaks.length - 1].v - 95 : 0
  // (con una cola larga y poca carga alar, el amortiguamiento de cabeceo alarga el periodo: margen de maniobra > margen estático)
  check(period > 0 && within(period, lan, 2 * lan) && amp1 < amp0, `fugoide: periodo ${f1(period)} s (Lanchester: ${f1(lan)} s; con cola larga, de 1 a 2 veces), amortiguado (${f1(amp0)} → ${f1(amp1)} km/h en ${peaks.length} ciclos)`)
  // estabilidad estática: más palanca atrás, menos velocidad
  const slow = steady(make(af, tune, ref.solo, false), env, { kmh: 75 })
  const fast = steady(make(af, tune, ref.solo, false), env, { kmh: 130 })
  check(slow.stick > trim.stick && trim.stick > fast.stick, `estable en cabeceo: palanca ${f2(slow.stick)} a 75 km/h, ${f2(trim.stick)} a 95, ${f2(fast.stick)} a 130 (cuanto más atrás, más despacio)`)
  const dualTrim = steady(make(af, tune, ref.dual, true), env, { kmh: 95 })
  console.log(`       con dos (centrado más adelantado): palanca ${f2(dualTrim.stick)} a 95 km/h`)
  // espiral: mandos sueltos con 20° de alabeo, cuánto cambia en 20 s
  const sp = make(af, tune, ref.solo, false)
  sp.placeInAir(0, 3000, 0, 90, 95 / 3.6)
  const q = new TestPilot()
  for (let i = 0; i < 20 / DT; i++) sp.step(DT, q.step(DT, sp, { kmh: 95, bank: 20 }), env)
  const st = q.ctl.pitch
  for (let i = 0; i < 20 / DT; i++) sp.step(DT, q.step(DT, sp, { stick: st, roll: 0, yaw: 0 }), env)
  const bank = attitude(sp).roll / DEG
  check(within(bank, 5, 60), `espiral: suelto con 20° de alabeo, a los 20 s lleva ${f1(bank)}° (ni se endereza de golpe ni se cierra enseguida)`)
  if (verbose) console.log(`       cumbres del fugoide: ${peaks.map((k) => f1(k.v)).join(', ')}`)
}

// ---------------------------------------------------------------------------
if (want('spin')) {
  console.log('\n— Barrena —')
  // palanca atrás del todo y pedal a fondo desde la pérdida, 12 s: con el centrado normal el ASK 21 no
  // se queda en barrena; sale a una espiral con velocidad
  const ac = make(af, tune, ref.dual, true)
  ac.placeInAir(0, 3000, 0, 90, 85 / 3.6)
  const p = new TestPilot()
  for (let i = 0; i < 12 / DT; i++) ac.step(DT, p.step(DT, ac, { kmh: 78 }), env)
  let turns = 0
  let last = attitude(ac).heading
  let stalledT = 0
  for (let i = 0; i < 12 / DT && !ac.crash; i++) {
    ac.step(DT, p.step(DT, ac, { stick: 1, roll: 0, yaw: 1 }), env)
    const h = attitude(ac).heading
    let dh = h - last
    dh = Math.atan2(Math.sin(dh), Math.cos(dh))
    turns += dh / (2 * Math.PI)
    last = h
    if (i * DT > 6 && ac.stallFraction > 0.5) stalledT += DT
  }
  const kmh = ac.ias * 3.6
  check(stalledT < 3 || kmh > 1.25 * ref.stallDual, `mandos de barrena 12 s con ${ref.dual} kg: ${f1(Math.abs(turns))} vueltas, acaba a ${f1(kmh)} km/h con el ala en pérdida ${f1(stalledT)} s de los últimos 6 (manual: no se mantiene en barrena con el centrado normal)${ac.crash ? ` · ${ac.crash.title}` : ''}`)
  // y suelta los mandos: recupera
  for (let i = 0; i < 6 / DT && !ac.crash; i++) ac.step(DT, p.step(DT, ac, { stick: 0, roll: 0, yaw: 0 }), env)
  check(!ac.crash && ac.stallFraction < 0.2, `al soltar los mandos sale sola: ${f1(ac.ias * 3.6)} km/h, ${f1(ac.gLoad)} g`)
}

// ---------------------------------------------------------------------------
if (want('ground')) {
  console.log('\n— En el suelo —')
  const ac = make(af, tune, undefined, false)
  ac.placeOnGround(0, 0, 0, 90)
  const p = new TestPilot()
  const start = ac.pos.clone()
  for (let i = 0; i < 20 / DT; i++) {
    const c = p.step(DT, ac, { stick: 0, roll: 0, yaw: 0 })
    ac.step(DT, c, env)
  }
  const at = attitude(ac)
  const moved = ac.pos.distanceTo(start)
  check(!ac.crash && ac.onGround && moved < 0.15 && Math.abs(at.roll) < 2 * DEG, `parado en la salida 20 s (un ayudante sujeta el ala): se mueve ${Math.round(moved * 100)} cm, morro ${f1(at.pitch / DEG)}°, alabeo ${f1(at.roll / DEG)}°`)
  // sin ayudante, el ala cae y apoya la punta
  ac.wingHeld = false
  ac.omega.x = 0.02
  for (let i = 0; i < 20 / DT; i++) ac.step(DT, p.step(DT, ac, { stick: 0, roll: 0, yaw: 0 }), env)
  const down = Math.abs(attitude(ac).roll) / DEG
  check(!ac.crash && within(down, 4, 13), `sin ayudante el ala cae y apoya la punta: ${f1(down)}° de alabeo`)
  // viento de frente de 30 km/h: no se levanta ni se mueve con el freno puesto
  const wEnv = { rho: RHO0, wind: new Vector3(-30 / 3.6, 0, 0), ground: env.ground }
  const b = make(af, tune, undefined, false)
  b.placeOnGround(0, 0, 0, 90)
  const s0 = b.pos.clone()
  for (let i = 0; i < 15 / DT; i++) {
    const c = p.step(DT, b, { stick: 0, roll: 0, yaw: 0 })
    c.wheelBrake = 1
    b.step(DT, c, wEnv)
  }
  check(!b.crash && b.pos.distanceTo(s0) < 0.3, `con 30 km/h de viento de frente y el freno puesto: se mueve ${Math.round(b.pos.distanceTo(s0) * 100)} cm`)
}

// ---------------------------------------------------------------------------
/**
 * Aproximación y toma como se enseña: final a la velocidad del manual con la senda (1:8) llevada con
 * los aerofrenos, recogida a un metro del suelo y, ya rodando, aerofrenos a fondo (frena la rueda).
 */
function landing(mass: number, dual: boolean, headwind: number): { vs: number; kmh: number; short: number; roll: number; brakes: number; bank: number; crash: string; stopped: boolean; bounces: number } {
  const ac = make(af, tune, mass, dual)
  const wEnv = { rho: RHO0, wind: new Vector3(-headwind, 0, 0), ground: env.ground }
  const kmh = ref.approach + 0.5 * headwind * 3.6
  // rumbo este; el punto de toma, en x = 0; empieza en final a 150 m de altura
  ac.placeInAir(-1300, 150 + 0.6, 0, 90, kmh / 3.6)
  const p = new TestPilot()
  let touch: { vs: number; kmh: number; x: number } | null = null
  let brakeSum = 0
  let brakeN = 0
  let bank = 0
  let bounces = 0
  let wasGround = false
  let stopX = 0
  let stopped = false
  let flare: number | null = null
  for (let i = 0; i < 150 / DT && !ac.crash; i++) {
    const h = ac.agl
    let c
    if (!touch) {
      if (h > 4) {
        const path = Math.max(0, -ac.pos.x) / 8
        const brake = Math.max(0, Math.min(1, 0.5 + 0.06 * (h - path)))
        c = p.step(DT, ac, { kmh, bank: 0, airbrake: brake })
        brakeSum += brake
        brakeN++
      } else {
        // recogida: cuanto más cerca del suelo, menos se baja (0,3 m/s al tocar), sujetando el planeador
        // con la palanca mientras pierde velocidad
        if (flare === null) flare = attitude(ac).pitch
        const vsT = -(0.3 + 0.4 * h)
        flare = Math.max(-4 * DEG, Math.min(8 * DEG, flare + 0.05 * (vsT - ac.vs) * DT))
        c = p.step(DT, ac, { theta: flare + 0.025 * (vsT - ac.vs), bank: 0, airbrake: 0.6 })
      }
      bank = Math.max(bank, Math.abs(attitude(ac).roll) / DEG)
    } else {
      // rodando: palanca atrás, alas niveladas y aerofrenos a fondo
      c = p.step(DT, ac, { stick: 0.3, bank: 0, airbrake: 1, yaw: 0 })
    }
    ac.step(DT, c, wEnv)
    if (ac.onGround && !wasGround) {
      if (!touch) touch = { vs: ac.hardness, kmh: ac.ias * 3.6, x: ac.pos.x }
      else bounces++
    }
    wasGround = ac.onGround
    if (touch && ac.onGround && ac.groundSpeed < 0.3) {
      stopped = true
      stopX = ac.pos.x
      break
    }
  }
  return { vs: touch?.vs ?? 9, kmh: touch?.kmh ?? 0, short: touch ? touch.x : -999, roll: touch ? stopX - touch.x : 0, brakes: brakeN ? brakeSum / brakeN : 0, bank, crash: ac.crash?.title ?? '', stopped, bounces }
}

if (want('landing')) {
  console.log('\n— Aproximación y toma —')
  for (const [mass, dual, wind] of [
    [ref.solo, false, 0],
    [ref.dual, true, 0],
    [ref.dual, true, 5],
  ] as [number, boolean, number][]) {
    const r = landing(mass, dual, wind)
    check(
      !r.crash && r.stopped && r.vs < 1.5 && within(r.kmh, 60, 100) && Math.abs(r.short) < 120 && within(r.roll, 30, 260) && within(r.brakes, 0.15, 0.85),
      `${mass} kg${wind ? `, ${Math.round(wind * 3.6)} km/h de frente` : ''}: toca a ${f2(r.vs)} m/s y ${f1(r.kmh)} km/h, a ${Math.round(r.short)} m del punto, rueda ${Math.round(r.roll)} m hasta parar · aerofrenos al ${Math.round(r.brakes * 100)} % de media en final (ni cerrados ni a fondo: hay margen a los dos lados)${r.bounces ? ` · ${r.bounces} bote(s)` : ''}${r.crash ? ` · ${r.crash}` : ''}`,
    )
  }
}

report('Planeador')
