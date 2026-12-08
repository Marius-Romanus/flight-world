// Validación del modelo de vuelo del planeador contra los datos publicados del aparato.
//
//   node --experimental-strip-types tools/glider-validate.ts [af=ask21|asw20] [clave=valor ...] [secciones] [-v]
//
// Claves de ajuste (`Glider.tune`): cd0, cdK, oswald, bodyCdA, clMax, tailIncidence, tailTau, brakeCd,
// brakeDcl, crossCdA, bugs.
// Secciones: polar stall brakes roll turn stability spin slip load dive air rain ground landing
// crosswind flaps water gear (por defecto, todas; las tres últimas, solo en los veleros que los llevan).
//
// De dónde salen las cifras del ASK 21 (detalle y enlaces en DESARROLLO.md, «Planeadores»):
//   · Manual de vuelo (Schleicher, 1983) y Nota Técnica 4b: pérdida a 65 km/h con 470 kg y a 74 km/h con
//     600 kg; con aerofrenos, 68 y 77. Aproximación a 90 km/h. En un picado a 45° con los aerofrenos
//     fuera y 600 kg se queda en 232 km/h. VNE indicada con la altitud: 151 kt a 5000 ft, 144 a 10 000,
//     132 a 15 000 y 121 a 20 000. Con el timón a fondo en un resbale el anemómetro se va a cero.
//   · Carga y centrado (manual, sección 6): asiento delantero de 70 a 110 kg, trasero hasta 90 kg,
//     centrado en vuelo entre 234 y 469 mm detrás del borde de ataque de la raíz.
//   · Barrena (Nota Técnica 4b y ensayos de Schleicher): solo, no pasa de barrena incipiente con el
//     centrado por delante de 381 mm; con dos, por delante de 343 mm. Por detrás se mantiene y sale con
//     el método normal en menos de una vuelta.
//   · Alas mojadas y con mosquitos: manual del ASK 21 Mi 4.5.7 (velocidades mínimas +10 km/h mojado),
//     Grob Astir (+5 km/h), Hansman (Technical Soaring 9(3), 1985: fineza −15 a −30 % con lluvia) y
//     Johnson (Technical Soaring IV(4), 1977: mosquitos, fineza −4 a −19 %, pérdida +2 a +3 kt).
//   · Viento cruzado demostrado: 15 km/h (ASK 21) y 20 km/h (ASK 21 Mi).
//   · Fabricante y Wikipedia: fineza máxima 34 a ~90 km/h; caída mínima 0,65 m/s.
//   · Polar de XCSoar (468 kg): 74,1 km/h → 0,67 m/s · 101,9 → 0,90 · 166,7 → 2,68.
//   · CS-22 (norma con la que se certifica): con aerofrenos fuera la senda no puede ser más tendida que
//     1:7 a 1,3·Vs0 (22.75), y la inversión de alabeo de 45° a 45° a 1,4·Vs1 no puede tardar más de
//     envergadura/3 segundos (22.147): 5,7 s con 17 m.
//   · Viraje: en un viraje coordinado la caída es la de vuelo recto a V·√cos φ dividida por cos^1,5 φ.
//   · Toma: aproximación a 90 km/h con los aerofrenos a medias (manual); el freno de la rueda va al final
//     del recorrido de la palanca de aerofrenos.
//
// Y las del ASW 20 (flaps, lastre de agua y tren retráctil):
//   · R. H. Johnson, «A Flight Test Evaluation of the ASW-20» (Soaring, mayo de 1978): polares medidas
//     con 344,3 kg y cada posición de flap (0°: fineza 41,7 a 57 nudos y caída mínima de 122 pies por
//     minuto a 50; −9°: 37,6 a 64 nudos; +8°: 110 pies por minuto a 40 nudos; las de 0° y −9° se cruzan
//     a 76 nudos), pérdida a 33 nudos con el flap de aterrizaje, senda de unos 4:1 con flaps y aerofrenos,
//     inversión de alabeo de 45° a 45° en unos 5 s a 46 nudos con +8°, y 22 % menos de fineza con mosquitos.
//   · Fabricante (de segunda mano): pérdida a 65 km/h, fineza 42-43, aproximación a 85-90 km/h.
//   · Hoja de datos del certificado de tipo (LBA 314): 454 kg, centrado de 240 a 360 mm, VNE 265 km/h.
//   · Lastre de agua: la polar se va a más velocidad con la raíz del peso y la fineza no cambia.

import { Vector3 } from 'three'
import { attitude, calmEnv, check, DEG, DT, f1, f2, flat, G, make, parseArgs, report, RHO0, steady, TestPilot, within } from './glider-lib.ts'
import { AirModel } from '../src/core/sim/airMass.ts'
import type { Environment } from '../src/core/sim/flight.ts'
import { wingArea } from '../src/families/glider/sim/airframes.ts'

const { af, tune, want, verbose } = parseArgs()
const env = calmEnv()
console.log(`Planeador: ${af.id}`)

interface Refs {
  /** masas de las cifras publicadas (kg): un piloto y dos (o, en un monoplaza con lastre, sin agua y con ella) */
  solo: number
  dual: number
  /** cómo se llaman esas dos cargas */
  names: [string, string]
  stallSolo: number
  stallDual: number
  /** de dónde salen las cifras de pérdida, fineza, caída mínima y polar */
  stallSrc: string
  ldNote: string
  sinkNote: string
  polarSrc: string
  /** posición de la palanca de flaps con la que valen las pérdidas publicadas, y la del aterrizaje */
  flap?: number
  landFlap?: number
  /** cuánto sube la pérdida con los aerofrenos fuera (km/h; 0: sin dato) */
  stallBrakes: number
  /** fineza que se pierde con mosquitos (fracción): margen admitido y de dónde sale */
  bugs: [number, number]
  bugsSrc: string
  /** hay ensayos de barrena publicados con los que comparar */
  spin: boolean
  bestLD: [number, number]
  bestLDKmh: [number, number]
  minSink: [number, number]
  minSinkKmh: [number, number]
  /** polar publicada: masa y puntos [km/h, m/s] */
  polarMass: number
  polar: [number, number][]
  approach: number
  /** velocidad a la que se queda en un picado a 45° con los aerofrenos fuera y la masa `dual` (km/h) */
  diveBrakes?: number
  /** VNE indicada con la altitud: [pies, nudos] */
  vneAlt?: [number, number][]
}
const REFS: Record<string, Refs> = {
  ask21: {
    solo: 470,
    dual: 600,
    names: ['un piloto', 'dos'],
    stallSolo: 65,
    stallDual: 74,
    stallSrc: 'manual',
    ldNote: 'publicado: 34 a 90 km/h',
    sinkNote: 'publicado: 0,65-0,67',
    polarSrc: 'XCSoar',
    stallBrakes: 3,
    bugs: [0.04, 0.19],
    bugsSrc: 'Johnson midió del −4 al −19 %',
    spin: true,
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
    diveBrakes: 232,
    vneAlt: [
      [5000, 151],
      [10000, 144],
      [15000, 132],
      [20000, 121],
    ],
  },
  asw20: {
    // 344,3 kg: el peso de los ensayos de Johnson; 454 kg: la masa máxima, con lastre de agua
    solo: 344.3,
    dual: 454,
    names: ['sin agua', 'con lastre de agua'],
    // pérdida con el flap en 4 (+8°): 65 km/h (fabricante; la polar de Johnson con +8° se dispara hacia
    // los 36 nudos). Con 454 kg, la misma por la raíz del peso
    flap: 3,
    landFlap: 4,
    stallSolo: 65,
    stallDual: 75,
    stallSrc: 'fabricante, flap +8°',
    ldNote: 'Johnson: 41,7 a 106 km/h; fabricante: 42-43',
    sinkNote: 'Johnson: 0,62 a 93 km/h',
    polarSrc: 'Johnson, flap 0°',
    stallBrakes: 0,
    bugs: [0.15, 0.28],
    bugsSrc: 'Johnson midió −22 % en este mismo velero',
    spin: false,
    bestLD: [40, 43.5],
    bestLDKmh: [94, 114],
    minSink: [0.58, 0.67],
    minSinkKmh: [80, 100],
    polarMass: 344.3,
    polar: [
      [83.3, 0.635],
      [105.6, 0.7],
      [129.6, 1.09],
      [166.7, 2.29],
      [203.7, 4.27],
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
    [ref.solo, false, ref.names[0]],
    [ref.dual, true, ref.names[1]],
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
      check(within(best.ld, ...ref.bestLD) && within(best.kmh, ...ref.bestLDKmh), `fineza máxima ${f1(best.ld)} a ${best.kmh} km/h con ${mass} kg (${ref.ldNote}; admitido ${ref.bestLD.join('-')} a ${ref.bestLDKmh.join('-')})`)
      check(within(min.sink, ...ref.minSink) && within(min.kmh, ...ref.minSinkKmh), `caída mínima ${f2(min.sink)} m/s a ${min.kmh} km/h con ${mass} kg (${ref.sinkNote}; admitido ${ref.minSink.join('-')} a ${ref.minSinkKmh.join('-')} km/h)`)
    } else console.log(`       ${mass} kg: fineza máxima ${f1(best.ld)} a ${best.kmh} km/h · caída mínima ${f2(min.sink)} m/s a ${min.kmh} km/h`)
  }
  for (const [kmh, sink] of ref.polar) {
    const r = steady(make(af, tune, ref.polarMass, false), env, { kmh })
    const tol = kmh > 150 ? 0.15 : 0.1
    check(Math.abs(r.sink - sink) <= tol * sink, `polar publicada (${ref.polarMass} kg): a ${kmh} km/h cae ${f2(r.sink)} m/s (${ref.polarSrc}: ${f2(sink)}, ±${tol * 100} %)`)
  }
}

// ---------------------------------------------------------------------------
/**
 * Pérdida: se frena 1 km/h por segundo tirando poco a poco. La velocidad de pérdida es la que lleva
 * cuando una cuarta parte del ala pasa de su ángulo de pérdida (ahí deja de sostenerse a 1 g); si la
 * palanca llega antes al tope, la mínima que mantiene con ella atrás del todo.
 */
function stallSpeed(mass: number, dual: boolean, airbrake: number, air: Environment = env, prep?: (ac: ReturnType<typeof make>) => void, tn = tune, flap = ref.flap): { kmh: number; tas: number; drop: number; stick: number } {
  const ac = make(af, tn, mass, dual)
  prep?.(ac)
  const v0 = 1.35 * Math.sqrt((2 * mass * G) / (RHO0 * S * 1.3)) * 3.6
  ac.placeInAir(0, 3000, 0, 90, v0 / 3.6)
  // (en vuelo, con el tren recogido y la palanca de flaps donde toque)
  if (af.retractGear) ac.setGear(false, true)
  if (flap !== undefined) ac.setFlap(flap, true)
  const p = new TestPilot()
  let kmh = 0
  let tas = 0
  let maxRoll = 0
  let stopT = 0
  let stopV = 0
  for (let i = 0; i < 90 / DT && !ac.crash; i++) {
    const t = i * DT
    const target = t < 15 ? v0 : v0 - (t - 15) * 1
    ac.step(DT, p.step(DT, ac, { kmh: target, airbrake }), air)
    if (t < 15) continue
    kmh = ac.ias * 3.6
    tas = ac.tas * 3.6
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
    ac.step(DT, p.step(DT, ac, { stick: 1, airbrake }), air)
    maxRoll = Math.max(maxRoll, Math.abs(attitude(ac).roll) / DEG)
  }
  return { kmh, tas, drop: maxRoll, stick: p.ctl.pitch }
}

if (want('stall')) {
  console.log('\n— Pérdida (deceleración de 1 km/h por segundo) —')
  const s1 = stallSpeed(ref.solo, false, 0)
  const s2 = stallSpeed(ref.dual, true, 0)
  check(Math.abs(s1.kmh - ref.stallSolo) <= 3, `pérdida con ${ref.solo} kg: ${f1(s1.kmh)} km/h (${ref.stallSrc}: ${ref.stallSolo}; ±3) · palanca ${f2(s1.stick)}`)
  check(Math.abs(s2.kmh - ref.stallDual) <= 3, `pérdida con ${ref.dual} kg: ${f1(s2.kmh)} km/h (${ref.stallSrc}: ${ref.stallDual}; ±3) · palanca ${f2(s2.stick)}`)
  const b1 = stallSpeed(ref.solo, false, 1)
  const b2 = stallSpeed(ref.dual, true, 1)
  check(within(b1.kmh - s1.kmh, 1, 6) && within(b2.kmh - s2.kmh, 1, 6), `con aerofrenos fuera: ${f1(b1.kmh)} y ${f1(b2.kmh)} km/h (${ref.stallBrakes ? `manual: +${ref.stallBrakes} km/h` : 'sin dato publicado'}; admitido +1 a +6)`)
  check(s1.drop < 15 && s2.drop < 15, `sin caída de ala apreciable en la pérdida recta (alabeo máximo ${f1(Math.max(s1.drop, s2.drop))}°; manual: sin caída de ala significativa)`)
}

// ---------------------------------------------------------------------------
if (want('brakes')) {
  console.log('\n— Aerofrenos —')
  const vs0 = stallSpeed(ref.dual, true, 1).kmh
  const kmh = Math.round(1.3 * vs0)
  // (con flaps: en la posición de la aproximación)
  const flap = ref.flap
  const clean = steady(make(af, tune, ref.dual, true), env, { kmh, flap })
  const full = steady(make(af, tune, ref.dual, true), env, { kmh, airbrake: 1, flap })
  const half = steady(make(af, tune, ref.dual, true), env, { kmh, airbrake: 0.5, flap })
  check(within(full.ld, 4.5, 7), `aerofrenos fuera a ${kmh} km/h (1,3·Vs0) con ${ref.dual} kg: fineza ${f1(full.ld)}, caída ${f1(full.sink)} m/s (CS 22.75: no más de 7; admitido 4,5-7) · limpio ${f1(clean.ld)}, a medias ${f1(half.ld)}`)
  const ap = steady(make(af, tune, ref.solo, false), env, { kmh: ref.approach, airbrake: 1, flap })
  console.log(`       aproximación a ${ref.approach} km/h con ${ref.solo} kg y aerofrenos fuera: fineza ${f1(ap.ld)}, caída ${f1(ap.sink)} m/s`)
}

// ---------------------------------------------------------------------------
if (want('roll')) {
  console.log('\n— Alabeo —')
  const vs1 = stallSpeed(ref.dual, true, 0).kmh
  const kmh = 1.4 * vs1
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
  check(within(t, 2.8, span / 3), `inversión de alabeo 45°→45° a ${f1(kmh)} km/h (1,4·Vs1): ${f1(t)} s (CS 22.147: ≤ ${f1(span / 3)} s; admitido 2,8-${f1(span / 3)}) · ${f1(peak)} °/s de pico, derrape ${f1(slip)}°`)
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
/**
 * Barrena como la pide el manual: justo por encima de la pérdida, pedal a fondo y palanca atrás del todo,
 * alerones al centro, `secs` segundos. Luego la salida del manual: pedal contrario, pausa, ceder la palanca.
 */
function spin(front: number, rear: number, secs: number): { cg: number; mass: number; turns: number; stalled: number; kmh: number; recT: number; recTurns: number; recDrop: number; crash: string } {
  const ac = make(af, tune)
  ac.setCrew(front, rear)
  const vs = ac.stallKmh
  ac.placeInAir(0, 3000, 0, 90, (vs + 15) / 3.6)
  const p = new TestPilot()
  for (let i = 0; i < 12 / DT; i++) ac.step(DT, p.step(DT, ac, { kmh: vs + 4 }), env)
  let turns = 0
  let last = attitude(ac).heading
  let stalled = 0
  const turned = (): number => {
    const h = attitude(ac).heading
    const dh = Math.atan2(Math.sin(h - last), Math.cos(h - last))
    last = h
    return Math.abs(dh) / (2 * Math.PI)
  }
  for (let i = 0; i < secs / DT && !ac.crash; i++) {
    ac.step(DT, p.step(DT, ac, { stick: i * DT < 0.3 ? 0.3 : 1, roll: 0, yaw: 1 }), env)
    turns += turned()
    if (i * DT > secs - 6 && ac.stallFraction > 0.4) stalled += DT
  }
  const kmh = ac.ias * 3.6
  // salida: pedal contrario, medio segundo de pausa y ceder la palanca hasta que deja de girar; luego, recoger
  const h0 = ac.pos.y
  let t = 0
  let recT = 0
  let recTurns = 0
  while (t < 15 && !ac.crash) {
    const spinning = ac.stallFraction > 0.15 || Math.abs(ac.omega.y) > 0.3
    const stick = t < 0.5 ? 1 : spinning && !recT ? -0.3 : Math.max(-0.2, Math.min(0.5, 0.012 * (ac.ias * 3.6 - 100) + 0.25))
    ac.step(DT, p.step(DT, ac, { stick, roll: recT ? undefined : 0, bank: 0, yaw: spinning && !recT ? -1 : undefined }), env)
    t += DT
    if (!recT) recTurns += turned()
    if (!recT && !spinning) recT = t
    if (recT && attitude(ac).pitch > -3 * DEG && ac.vs > -2) break
  }
  return { cg: ac.cgAft, mass: ac.mass, turns, stalled, kmh, recT, recTurns, recDrop: h0 - ac.pos.y, crash: ac.crash?.title ?? '' }
}

if (want('spin') && ref.spin) {
  console.log('\n— Barrena (según el centrado) —')
  const sl = af.seatLoad
  // dos a bordo: centrado adelantado. El manual: no se mantiene en barrena; sale a una espiral con velocidad
  const dual = spin(85, 83, 12)
  check(!dual.crash && (dual.stalled < 3 || dual.kmh > 1.25 * ref.stallDual), `dos a bordo (${Math.round(dual.mass)} kg, centrado ${Math.round(dual.cg * 1000)} mm), mandos de barrena 12 s: ${f1(dual.turns)} vueltas, ala en pérdida ${f1(dual.stalled)} s de los últimos 6, acaba a ${f1(dual.kmh)} km/h (manual: con el centrado adelantado no se mantiene; ensayos: incipiente por detrás de 318-330 mm)`)
  const heavy = spin(100, 0, 12)
  check(!heavy.crash && heavy.stalled < 3, `un piloto de 100 kg (centrado ${Math.round(heavy.cg * 1000)} mm): ${f1(heavy.turns)} vueltas, ala en pérdida ${f1(heavy.stalled)} s de los últimos 6: tampoco se mantiene`)
  // piloto ligero solo: centrado retrasado. Nota Técnica 4b: barrena sostenida por detrás de 381 mm
  const light = spin(sl.frontMin, 0, 12)
  check(!light.crash && light.stalled > 5 && light.turns > 2, `un piloto de ${sl.frontMin} kg solo (centrado ${Math.round(light.cg * 1000)} mm): ${f1(light.turns)} vueltas en 12 s con el ala en pérdida ${f1(light.stalled)} s de los últimos 6: se mantiene (ensayos de la Nota Técnica 4b: sostenida por detrás de 381 mm)`)
  const std = spin(85, 0, 12)
  console.log(`       un piloto de 85 kg (centrado ${Math.round(std.cg * 1000)} mm): ${f1(std.turns)} vueltas, ala en pérdida ${f1(std.stalled)} s de los últimos 6`)
  check(!light.crash && light.recT > 0 && light.recTurns <= 1 && within(light.recDrop, 30, 200), `salida del manual (pedal contrario, pausa, ceder la palanca): deja de girar en ${f1(light.recT)} s y ${f2(light.recTurns)} vueltas, y pierde ${Math.round(light.recDrop)} m hasta el vuelo normal (manual: hasta una vuelta; unos 80 m)`)
}

// ---------------------------------------------------------------------------
/** Resbale de rumbo constante a `kmh`: pedal fijo y el alabeo contrario que haga falta para seguir recto. */
function slip(yaw: number, airbrake: number, kmh: number): { beta: number; bank: number; sink: number; ld: number; asi: number; crash: string } {
  const ac = make(af, tune, ref.solo, false)
  ac.placeInAir(0, 3000, 0, 90, kmh / 3.6)
  const p = new TestPilot()
  let tInt = 0
  let pedal = 0
  const acc = { n: 0, sink: 0, beta: 0, bank: 0, tas: 0, asi: 0 }
  for (let i = 0; i < 150 / DT && !ac.crash; i++) {
    pedal += (yaw - pedal) * Math.min(1, DT / 2)
    // la derrota (no el morro) sigue al este: si se va a la derecha, alabeo a la izquierda
    const trk = Math.atan2(ac.vel.x, -ac.vel.z) - Math.PI / 2
    tInt = Math.max(-0.6, Math.min(0.6, tInt + trk * DT * 0.15))
    const bank = Math.max(-35, Math.min(35, (-0.6 * trk - tInt) / DEG))
    // (la velocidad se lleva con la del aire a lo largo de la trayectoria: el anemómetro no vale en un resbale)
    ac.step(DT, p.step(DT, ac, { kmh: kmh * Math.cos(ac.beta), bank, yaw: pedal, airbrake }), env)
    if (i * DT > 110) {
      acc.n++
      acc.sink -= ac.vs
      acc.beta += Math.abs(ac.beta) / DEG
      acc.bank += Math.abs(attitude(ac).roll) / DEG
      acc.tas += ac.tas
      acc.asi += ac.asi * 3.6
    }
  }
  const n = Math.max(1, acc.n)
  return { beta: acc.beta / n, bank: acc.bank / n, sink: acc.sink / n, ld: acc.tas / Math.max(acc.sink, 1e-3), asi: acc.asi / n, crash: ac.crash?.title ?? '' }
}

if (want('slip')) {
  console.log('\n— Resbale —')
  const kmh = ref.approach
  const clean = slip(0, 0, kmh)
  const half = slip(0.5, 0, kmh)
  const full = slip(1, 0, kmh)
  const both = slip(1, 1, kmh)
  const brakes = slip(0, 1, kmh)
  console.log(`       a ${kmh} km/h, recto: cae ${f2(clean.sink)} m/s (fineza ${f1(clean.ld)}) · medio pedal: derrape ${f1(half.beta)}°, alabeo ${f1(half.bank)}°, cae ${f2(half.sink)} m/s (fineza ${f1(half.ld)})`)
  check(!full.crash && within(full.beta, 12, 28) && within(full.bank, 4, 20) && full.sink > 1.7 * clean.sink, `pedal a fondo: derrape ${f1(full.beta)}° con ${f1(full.bank)}° de alabeo contrario, cae ${f2(full.sink)} m/s (fineza ${f1(full.ld)}): ${f1(full.sink / clean.sink)} veces más que recto (manual: «el resbale también sirve para controlar la senda»)`)
  if (af.asiSlipZero) check(full.asi < 0.35 * kmh, `en el resbale a fondo el anemómetro marca ${Math.round(full.asi)} km/h volando a ${kmh} (manual: «la indicación se va a cero»)`)
  check(both.sink > brakes.sink && brakes.sink > full.sink, `aerofrenos fuera: cae ${f2(brakes.sink)} m/s (fineza ${f1(brakes.ld)}); con resbale además, ${f2(both.sink)} m/s (fineza ${f1(both.ld)}): los aerofrenos mandan más que el resbale y juntos, más todavía`)
}

// ---------------------------------------------------------------------------
if (want('ground')) {
  console.log('\n— En el suelo —')
  const ac = make(af, tune, undefined, false)
  ac.placeOnGround(0, 0, 0, 90)
  // (en la cabecera descansa sobre una punta de ala; al pedir el lanzamiento un ayudante la levanta)
  ac.wingHeld = true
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
  b.wingHeld = true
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
function landing(mass: number, dual: boolean, headwind: number, cross = 0, grip = 1): { vs: number; kmh: number; short: number; roll: number; brakes: number; bank: number; crash: string; stopped: boolean; bounces: number; drift: number; side: number; swing: number; tip: number } {
  const ac = make(af, tune, mass, dual)
  // (el viento cruzado viene de la izquierda: sopla hacia el sur, +z)
  const wEnv: Environment = { rho: RHO0, wind: new Vector3(-headwind, 0, cross), ground: env.ground, grip }
  let zInt = 0
  let drift = 0
  let side = 0
  let swing = 0
  let tip = 0
  /** con viento cruzado: alabeo (°) que lleva al eje de la pista, y pedal que alinea el morro con ella */
  const lateral = (): number => {
    zInt = Math.max(-40, Math.min(40, zInt + ac.pos.z * DT))
    return Math.max(-20, Math.min(20, -(0.5 * ac.pos.z + 0.05 * zInt + 2.2 * ac.vel.z)))
  }
  const align = (): number => {
    const dh = attitude(ac).heading - Math.PI / 2
    return Math.max(-1, Math.min(1, -6 * Math.atan2(Math.sin(dh), Math.cos(dh)) + 1.5 * ac.omega.y))
  }
  const kmh = ref.approach + 0.5 * headwind * 3.6
  // rumbo este; el punto de toma, en x = 0; empieza en final a 150 m de altura
  ac.placeInAir(-1300, 150 + 0.6, 0, 90, kmh / 3.6)
  // (tren fuera y los flaps de la aproximación)
  ac.setGear(true, true)
  if (ref.landFlap !== undefined) ac.setFlap(ref.landFlap, true)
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
        // final: en el eje, con el morro al viento (la deriva se corrige con el rumbo, no con los pies)
        c = p.step(DT, ac, { kmh, bank: cross ? lateral() : 0, airbrake: brake })
        brakeSum += brake
        brakeN++
      } else {
        // recogida: cuanto más cerca del suelo, menos se baja (0,3 m/s al tocar), sujetando el planeador
        // con la palanca mientras pierde velocidad
        if (flare === null) flare = attitude(ac).pitch
        const vsT = -(0.3 + 0.4 * h)
        flare = Math.max(-4 * DEG, Math.min(8 * DEG, flare + 0.05 * (vsT - ac.vs) * DT))
        // con viento cruzado, en la recogida: morro a la pista con el pedal y ala baja al viento
        c = p.step(DT, ac, { theta: flare + 0.025 * (vsT - ac.vs), bank: cross ? Math.max(-8, Math.min(8, lateral())) : 0, airbrake: ref.landFlap !== undefined ? 0.15 : 0.6, yaw: cross ? align() : undefined })
      }
      bank = Math.max(bank, Math.abs(attitude(ac).roll) / DEG)
    } else {
      // rodando: palanca atrás, alas niveladas y aerofrenos a fondo
      // (con viento cruzado: alerón al viento y el morro recto con los pies mientras el timón manda)
      // (sin rueda de morro, la palanca cada vez más atrás según pierde velocidad: el freno quiere
      // levantar la cola, y la ruedecilla es la que lo lleva recto)
      c = p.step(DT, ac, { stick: af.noseWheel ? 0.3 : Math.max(0.2, Math.min(1, (95 - ac.ias * 3.6) / 30)), bank: cross ? -2 : 0, airbrake: 1, yaw: cross ? align() : 0 })
    }
    ac.step(DT, c, wEnv)
    if (touch) {
      side = Math.max(side, Math.abs(ac.pos.z))
      const dh = attitude(ac).heading - Math.PI / 2
      swing = Math.max(swing, Math.abs(Math.atan2(Math.sin(dh), Math.cos(dh))) / DEG)
      if (ac.tipOnGround) tip = Math.max(tip, ac.groundSpeed * 3.6)
    }
    if (ac.onGround && !wasGround) {
      if (!touch) {
        touch = { vs: ac.hardness, kmh: ac.ias * 3.6, x: ac.pos.x }
        drift = Math.abs(ac.vel.z)
      } else bounces++
    }
    wasGround = ac.onGround
    if (touch && ac.onGround && ac.groundSpeed < 0.3) {
      stopped = true
      stopX = ac.pos.x
      break
    }
  }
  return { vs: touch?.vs ?? 9, kmh: touch?.kmh ?? 0, short: touch ? touch.x : -999, roll: touch ? stopX - touch.x : 0, brakes: brakeN ? brakeSum / brakeN : 0, bank, crash: ac.crash?.title ?? '', stopped, bounces, drift, side, swing, tip }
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
      !r.crash && r.stopped && r.vs < 1.5 && within(r.kmh, 60, 100) && Math.abs(r.short) < 120 && within(r.roll, 30, 260) && within(r.brakes, ref.landFlap !== undefined ? 0.08 : 0.15, 0.85),
      `${mass} kg${wind ? `, ${Math.round(wind * 3.6)} km/h de frente` : ''}: toca a ${f2(r.vs)} m/s y ${f1(r.kmh)} km/h, a ${Math.round(r.short)} m del punto, rueda ${Math.round(r.roll)} m hasta parar · aerofrenos al ${Math.round(r.brakes * 100)} % de media en final (ni cerrados ni a fondo: hay margen a los dos lados)${r.bounces ? ` · ${r.bounces} bote(s)` : ''}${r.crash ? ` · ${r.crash}` : ''}`,
    )
  }
}

// ---------------------------------------------------------------------------
if (want('load')) {
  console.log('\n— Pesos y centrado —')
  const sl = af.seatLoad
  const [lo, hi] = af.cgRange
  // de la carga más retrasada (el piloto más ligero, solo) a la más adelantada (los dos asientos llenos)
  const two = (af.seats ?? 2) > 1
  const crews: [number, number][] = [
    [sl.frontMin - 15, 0],
    [sl.frontMin, 0],
    [85, 0],
    ...(two ? ([[85, 83]] as [number, number][]) : []),
    [sl.frontMax, 0],
    ...(two ? ([[sl.frontMax, sl.rearMax]] as [number, number][]) : []),
  ]
  let inside = true
  let ordered = true
  let prev: { cg: number; stick: number } | null = null
  for (const [front, rear] of crews) {
    const ac = make(af, tune)
    ac.setCrew(front, rear)
    // a igual coeficiente de sustentación (la velocidad sube con la raíz del peso): así la palanca solo cambia por el centrado
    const kmh = 95 * Math.sqrt(ac.mass / (af.emptyMass + 85))
    const cg = ac.cgAft
    const vs = ac.stallKmh
    const ballast = ac.trimBallast
    const r = steady(ac, env, { kmh })
    console.log(`  delante ${front} kg${ballast ? ` + ${ballast} de lastre` : ''}${rear ? `, detrás ${rear}` : ''}: ${Math.round(ac.mass)} kg · centrado ${Math.round(cg * 1000)} mm · pérdida ${f1(vs)} km/h · palanca ${f2(r.stick)} a ${Math.round(kmh)} km/h`)
    if (cg < lo - 1e-3 || cg > hi + 1e-3) inside = false
    if (prev && (cg > prev.cg + 1e-3 || r.stick < prev.stick - 0.005)) ordered = false
    prev = { cg, stick: r.stick }
  }
  check(inside, `con cualquier carga admitida el centrado queda dentro de los límites del manual (${Math.round(lo * 1000)}-${Math.round(hi * 1000)} mm por detrás del borde de ataque)`)
  check(ordered, 'cuanto más peso delante, más adelantado el centrado y más atrás la palanca para el mismo vuelo')
  const light = make(af, tune)
  light.setCrew(sl.frontMin - 15, 0)
  const min = make(af, tune)
  min.setCrew(sl.frontMin, 0)
check(light.trimBallast === 15 && Math.abs(light.cgAft - min.cgAft) < 1e-6, `a un piloto de ${sl.frontMin - 15} kg se le ponen ${light.trimBallast} kg de lastre en el asiento: mismo centrado que con ${sl.frontMin} kg (carga mínima del asiento: ${sl.frontMin} kg)`)
}

// ---------------------------------------------------------------------------
if (want('dive') && ref.diveBrakes) {
  console.log('\n— Picado con aerofrenos —')
  // manual (IV.7): en un picado a 45° con los aerofrenos fuera se queda en 232 km/h con 600 kg
  const ac = make(af, tune, ref.dual, true)
  ac.placeInAir(0, 9000, 0, 90, 150 / 3.6)
  const p = new TestPilot()
  let gam = 0
  for (let i = 0; i < 70 / DT && !ac.crash; i++) {
    gam = Math.atan2(ac.vel.y, Math.hypot(ac.vel.x, ac.vel.z))
    ac.step(DT, p.step(DT, ac, { theta: -45 * DEG + ac.aoa + 1.5 * (-45 * DEG - gam), bank: 0, airbrake: 1 }), env)
  }
  const kmh = ac.ias * 3.6
  check(!ac.crash && Math.abs(gam / DEG + 45) < 1 && Math.abs(kmh - ref.diveBrakes) <= 0.04 * ref.diveBrakes, `picado a 45° con aerofrenos y ${ref.dual} kg: se queda en ${f1(kmh)} km/h (manual: ${ref.diveBrakes}; ±4 %), por debajo de la VNE (${af.vne})`)
}

// ---------------------------------------------------------------------------
if (want('air')) {
  console.log('\n— Altitud, temperatura y presión —')
  // el mismo planeo a la misma velocidad indicada, abajo y arriba: la senda no cambia, la caída y la
  // velocidad verdadera suben con 1/√σ
  const sea = steady(make(af, tune, ref.solo, false), env, { kmh: 95 })
  const air = new AirModel()
  const high: Environment = { rho: 0, wind: new Vector3(), ground: flat }
  air.fill(high, 3000)
  const up = steady(make(af, tune, ref.solo, false), high, { kmh: 95 })
  const k = Math.sqrt(RHO0 / high.rho)
  check(Math.abs(up.ld - sea.ld) < 0.3 && Math.abs(up.sink / sea.sink - k) < 0.02, `a 3000 m (ISA) y 95 km/h indicados: fineza ${f1(up.ld)} (abajo ${f1(sea.ld)}), cae ${f2(up.sink)} m/s (abajo ${f2(sea.sink)}; × 1/√σ = ${f2(k)})`)
  const s0 = stallSpeed(ref.solo, false, 0).kmh
  const s3 = stallSpeed(ref.solo, false, 0, high)
  check(Math.abs(s3.kmh - s0) < 1 && Math.abs(s3.tas / s3.kmh - k) < 0.035, `pérdida a 3000 m: ${f1(s3.kmh)} km/h indicados (abajo ${f1(s0)}), que son ${f1(s3.tas)} verdaderos`)
  // un día de verano en un campo alto: 35 °C y QNH 1012 a 730 m (Ocaña). Mismo anemómetro, más velocidad
  // sobre el suelo en el despegue y en la toma, y el variómetro marca de menos
  air.elev = 730
  air.set({ isa: false, oatC: 35, qnh: 1012, dewPointC: 8 })
  const hot: Environment = { rho: 0, wind: new Vector3(), ground: flat }
  air.fill(hot, 730 + 600)
  const kh = Math.sqrt(RHO0 / hot.rho)
  const hs = steady(make(af, tune, ref.solo, false), hot, { kmh: 90 })
  const hv = make(af, tune, ref.solo, false)
  const hr = steady(hv, hot, { kmh: 90 })
  const cal = hv.vario / -hr.sink
  console.log(`       35 °C a 730 m, volando a 600 m sobre el campo: altitud de densidad ${Math.round(air.densityAltitude(1330))} m · 90 km/h indicados son ${f1(90 * kh)} verdaderos · cae ${f2(hs.sink)} m/s (ISA al nivel del mar: ${f2(steady(make(af, tune, ref.solo, false), env, { kmh: 90 }).sink)})`)
  check(within(cal, 0.88, 0.97), `el variómetro, tarado para la atmósfera tipo, marca el ${Math.round(cal * 100)} % de lo que baja de verdad con ese calor (T tipo / T real = ${f2(air.vsiFactor(1330))})`)
  // en frío, al revés: aire más denso, menos velocidad verdadera
  air.set({ isa: false, oatC: -5, qnh: 1030, dewPointC: -8 })
  const cold: Environment = { rho: 0, wind: new Vector3(), ground: flat }
  air.fill(cold, 730 + 600)
  const kc = Math.sqrt(RHO0 / cold.rho)
  const cs = steady(make(af, tune, ref.solo, false), cold, { kmh: 90 })
  check(cs.sink < hs.sink && Math.abs(cs.ld - hs.ld) < 0.3, `−5 °C y QNH 1030 en el mismo sitio: 90 km/h indicados son ${f1(90 * kc)} verdaderos y cae ${f2(cs.sink)} m/s; la fineza, la misma (${f1(cs.ld)} y ${f1(hs.ld)})`)
  // VNE: el bataneo va con la velocidad verdadera (tabla del manual)
  const rows: string[] = []
  let ok = true
  for (const [ft, kt] of ref.vneAlt ?? []) {
    const e: Environment = { rho: 0, wind: new Vector3(), ground: flat }
    new AirModel().fill(e, ft * 0.3048)
    const ac = make(af, tune, ref.solo, false)
    ac.placeInAir(0, 3000, 0, 90, 40)
    ac.step(DT, new TestPilot().step(DT, ac, { stick: 0 }), e)
    const got = ac.vneKmh / 1.852
    rows.push(`${ft} ft: ${Math.round(got)} kt (${kt})`)
    if (Math.abs(got - kt) > 3) ok = false
  }
  if (ref.vneAlt) check(ok, `VNE indicada con la altitud: ${rows.join(' · ')} (entre paréntesis, la tabla del manual; ±3 kt)`)
}

// ---------------------------------------------------------------------------
if (want('rain')) {
  console.log('\n— Ala mojada y mosquitos —')
  const best = (prep: (ac: ReturnType<typeof make>) => void, tn = tune): { ld: number; kmh: number; min: number; minKmh: number } => {
    const o = { ld: 0, kmh: 0, min: 9, minKmh: 0 }
    for (let kmh = 70; kmh <= 120; kmh += 2) {
      const ac = make(af, tn, ref.solo, false)
      prep(ac)
      const r = steady(ac, wetEnv, { kmh })
      if (r.crash || Math.abs(r.kmh - kmh) > 1) continue
      if (r.ld > o.ld) (o.ld = r.ld), (o.kmh = kmh)
      if (r.sink < o.min) (o.min = r.sink), (o.minKmh = kmh)
    }
    return o
  }
  // (lluvia sostenida: el ala está mojada todo el ensayo)
  const wetEnv: Environment = { rho: RHO0, wind: new Vector3(), ground: flat }
  const dry = best(() => {})
  wetEnv.rain = 5
  const wet = best((ac) => (ac.wet = 1))
  wetEnv.rain = 0
  const bugTune = { ...tune, bugs: 1 }
  const bug = best(() => {}, bugTune)
  const sDry = stallSpeed(ref.solo, false, 0).kmh
  wetEnv.rain = 5
  const sWet = stallSpeed(ref.solo, false, 0, wetEnv, (ac) => (ac.wet = 1)).kmh
  wetEnv.rain = 0
  const sBug = stallSpeed(ref.solo, false, 0, wetEnv, undefined, bugTune).kmh
  console.log(`       limpia: fineza ${f1(dry.ld)} a ${dry.kmh} km/h, caída mínima ${f2(dry.min)} m/s a ${dry.minKmh}, pérdida ${f1(sDry)} km/h`)
  check(within(1 - wet.ld / dry.ld, 0.15, 0.35) && within(sWet - sDry, 3, 8), `mojada: fineza ${f1(wet.ld)} a ${wet.kmh} km/h (−${Math.round((1 - wet.ld / dry.ld) * 100)} %; admitido −15 a −35), caída mínima ${f2(wet.min)} m/s a ${wet.minKmh}, pérdida ${f1(sWet)} km/h (+${f1(sWet - sDry)}; Astir +5, ASK 21 Mi: sumar 10 a las mínimas; admitido +3 a +8)`)
  check(within(1 - bug.ld / dry.ld, ...ref.bugs) && within(sBug - sDry, 1.5, 6), `con mosquitos (20 por metro): fineza ${f1(bug.ld)} a ${bug.kmh} km/h (−${Math.round((1 - bug.ld / dry.ld) * 100)} %; ${ref.bugsSrc}), pérdida ${f1(sBug)} km/h (+${f1(sBug - sDry)}; Johnson: 2 o 3 nudos)`)
  // cuánto tarda en mojarse y en secarse
  const ac = make(af, tune, ref.solo, false)
  ac.placeInAir(0, 3000, 0, 90, 95 / 3.6)
  const p = new TestPilot()
  wetEnv.rain = 5
  let tWet = 0
  for (let i = 0; i < 120 / DT && ac.wet < 0.9; i++) ac.step(DT, p.step(DT, ac, { kmh: 95 }), wetEnv), (tWet += DT)
  for (let i = 0; i < 60 / DT; i++) ac.step(DT, p.step(DT, ac, { kmh: 95 }), wetEnv)
  wetEnv.rain = 0
  let tDry = 0
  for (let i = 0; i < 900 / DT && ac.wet > 0.1; i++) ac.step(DT, p.step(DT, ac, { kmh: 95 }), wetEnv), (tDry += DT)
  const notes = ac.takeNotices().map((n) => n.key)
  check(within(tWet, 10, 90) && within(tDry, 180, 600) && notes.includes('glider.wet') && notes.includes('glider.dry'), `bajo un chubasco de 5 mm/h el ala se moja en ${Math.round(tWet)} s y, al salir, tarda ${f1(tDry / 60)} min en secarse (avisa al piloto las dos veces)`)
  // mosquitos: se cogen volando bajo con calor
  const b = make(af, tune, ref.solo, false)
  b.placeInAir(0, 800, 0, 90, 95 / 3.6)
  const q = new TestPilot()
  const warm: Environment = { rho: RHO0, oatC: 28, wind: new Vector3(0, 0.75, 0), ground: flat }
  for (let i = 0; i < 3600 / DT && !b.crash; i++) b.step(DT, q.step(DT, b, { kmh: 95 }), warm)
  check(within(b.bugs, 0.4, 0.9), `una hora de vuelo a 95 km/h en aire templado por debajo de 1500 m: mosquitos al ${Math.round(b.bugs * 100)} % (Johnson: 20 por metro en una o dos horas de térmicas de verano)`)
}

// ---------------------------------------------------------------------------
if (want('crosswind')) {
  console.log('\n— Viento cruzado y pista mojada —')
  // 15 km/h de través: lo demostrado en el ASK 21 (el ASK 21 Mi admite 20)
  for (const kmh of [15, 20]) {
    const r = landing(ref.solo, false, 0, kmh / 3.6)
    check(
      !r.crash && r.stopped && r.vs < 1.8 && r.drift < (kmh > 15 ? 2.2 : 1.5) && r.side < 12 && r.swing < 25 && r.tip < 25,
      `toma con ${kmh} km/h de través (${ref.solo} kg): toca a ${f2(r.vs)} m/s con ${f1(r.drift)} m/s de deriva, rueda ${Math.round(r.roll)} m sin salirse más de ${f1(r.side)} m del eje, el morro se le va ${f1(r.swing)}° como mucho${r.tip ? ` y la punta del ala toca a ${Math.round(r.tip)} km/h` : ' y no toca con la punta del ala'}${r.crash ? ` · ${r.crash}` : ''}`,
    )
  }
  // hierba o pista mojada: la rueda agarra menos y la carrera se alarga
  const dry = landing(ref.dual, true, 0)
  const wet = landing(ref.dual, true, 0, 0, 0.655)
  check(!wet.crash && wet.stopped && within(wet.roll / dry.roll, 1.1, 1.8), `pista mojada (${ref.dual} kg): rueda ${Math.round(wet.roll)} m hasta parar (en seco ${Math.round(dry.roll)}: × ${f2(wet.roll / dry.roll)})`)
  // al final de la carrera el ala cae: los alerones dejan de mandar
  const ac = make(af, tune, ref.solo, false)
  ac.placeOnGround(0, 0, 0, 90)
  ac.wingHeld = true
  const p = new TestPilot()
  for (let i = 0; i < 3 / DT; i++) ac.step(DT, p.step(DT, ac, { stick: 0, roll: 0, yaw: 0 }), env)
  ac.wingHeld = false
  ac.vel.set(60 / 3.6, 0, 0)
  let drop = 0
  let level = true
  // (con una brisa de través de 5 km/h: en calma total un aparato simétrico se queda en equilibrio sobre la rueda)
  const breeze: Environment = { rho: RHO0, wind: new Vector3(0, 0, 5 / 3.6), ground: env.ground }
  for (let i = 0; i < 60 / DT && !ac.crash; i++) {
    ac.step(DT, p.step(DT, ac, { stick: 0.2, bank: 0, yaw: 0 }), breeze)
    const kmh = ac.groundSpeed * 3.6
    if (kmh > 35 && Math.abs(attitude(ac).roll) > 3 * DEG) level = false
    if (!drop && ac.tipOnGround) drop = kmh
    if (kmh < 0.5) break
  }
  check(!ac.crash && level && within(drop, 0.1, 30), `rodando sin frenar desde 60 km/h, los alerones llevan las alas niveladas hasta que no dan más: la punta apoya a ${f1(drop)} km/h`)
}

// ---------------------------------------------------------------------------
/** Planeo estabilizado con la palanca de flaps en `notch` y el tren recogido. */
const glide = (notch: number, kmh: number, mass = ref.solo, water = false, extra: { airbrake?: number; gearDown?: boolean } = {}) => steady(make(af, tune, mass, water), env, { kmh, flap: notch, ...extra }, 60, 15, kmh)

if (want('flaps') && af.flaps) {
  console.log('\n— Flaps de curvatura (posiciones de la palanca) —')
  const fl = af.flaps
  const KT = 1.852
  const FPM = 0.00508
  const name = (i: number): string => `${fl.notches[i].name} (${fl.notches[i].flap > 0 ? '+' : ''}${fl.notches[i].flap}°)`
  // polares medidas por Johnson con 344,3 kg, leídas de sus figuras: [nudos, pies por minuto] por posición
  const johnson: [number, [number, number][]][] = [
    [0, [[64, 172], [80, 280], [90, 370], [100, 470], [110, 610]]],
    [1, [[57, 138], [80, 290], [100, 485], [110, 640]]],
    [2, [[45, 125], [50, 122], [57, 138], [60, 150], [70, 215], [80, 310], [90, 450], [100, 620], [110, 840]]],
    [3, [[40, 110]]],
  ]
  let sum = 0
  let n = 0
  let worst = 0
  for (const [notch, pts] of johnson) {
    const rows: string[] = []
    for (const [kt, fpm] of pts) {
      const r = glide(notch, kt * KT)
      const e = r.sink / (fpm * FPM) - 1
      sum += e * e
      n++
      worst = Math.max(worst, Math.abs(e))
      rows.push(`${Math.round(kt * KT)}: ${f2(r.sink)} (${f2(fpm * FPM)})`)
    }
    console.log(`  flap ${name(notch)} · km/h: m/s (Johnson) → ${rows.join(' · ')}`)
  }
  const rms = Math.sqrt(sum / n)
  check(rms < 0.06 && worst < 0.12, `polares de Johnson con cada posición de flap (${ref.solo} kg, ${n} puntos): error medio ${f1(rms * 100)} %, el peor ${f1(worst * 100)} % (admitido: 6 % de media y 12 % en un punto; son lecturas de sus figuras)`)
  // fineza máxima con cada posición
  const best = (notch: number, lo: number, hi: number): { ld: number; kmh: number } => {
    const o = { ld: 0, kmh: 0 }
    for (let kmh = lo; kmh <= hi; kmh += 3) {
      const r = glide(notch, kmh)
      if (!r.crash && Math.abs(r.kmh - kmh) < 1 && r.ld > o.ld) (o.ld = r.ld), (o.kmh = kmh)
    }
    return o
  }
  const b0 = best(2, 90, 125)
  const bn = best(0, 100, 140)
  check(within(b0.ld, 40, 43.5) && within(bn.ld, 35.5, 39.5) && bn.kmh > b0.kmh, `fineza máxima: ${f1(b0.ld)} a ${b0.kmh} km/h con 0° (Johnson: 41,7 a 106) y ${f1(bn.ld)} a ${bn.kmh} km/h con −9° (Johnson: 37,6 a 119)`)
  // dónde se cruzan las polares de 0° y −9°: por encima, conviene la palanca delante
  let cross = 0
  for (let kmh = 110; kmh <= 180 && !cross; kmh += 2) if (glide(0, kmh).sink < glide(2, kmh).sink) cross = kmh
  check(within(cross, 122, 156), `las polares de 0° y −9° se cruzan a ${cross} km/h (Johnson: 76 nudos, 141 km/h; admitido 122-156): más deprisa, flap negativo`)
  // con +8° se sube mejor: menos caída a poca velocidad que con 0°
  const slow4 = glide(3, 76)
  const slow3 = glide(2, 76)
  check(slow4.sink < slow3.sink && within(slow4.sink, 0.5, 0.62), `virando en térmica a 76 km/h: con +8° cae ${f2(slow4.sink)} m/s y con 0°, ${f2(slow3.sink)} (Johnson: 0,56 m/s a 74 km/h con +8°)`)
  // pérdida con cada posición
  const stalls = fl.notches.map((_, i) => stallSpeed(ref.solo, false, 0, env, undefined, tune, i).kmh)
  console.log(`       pérdida con ${ref.solo} kg · ${fl.notches.map((_, i) => `${name(i)}: ${f1(stalls[i])} km/h`).join(' · ')}`)
  const land = fl.notches.length - 1
  check(stalls.every((s, i) => i === 0 || s < stalls[i - 1]) && Math.abs(stalls[land] - 61) <= 3, `cuanto más flap, antes vuela: de ${f1(stalls[0])} km/h con ${name(0)} a ${f1(stalls[land])} con ${name(land)} (Johnson: 33 nudos, 61 km/h, con el de aterrizaje; ±3)`)
  // aterrizaje: flap L y aerofrenos
  const kmh = Math.round(1.3 * stalls[land]) + 10
  const lOnly = glide(land, kmh, ref.solo, false, { gearDown: true })
  const lBrk = glide(land, kmh, ref.solo, false, { airbrake: 1, gearDown: true })
  const brk = glide(3, kmh, ref.solo, false, { airbrake: 1, gearDown: true })
  check(within(lBrk.ld, 3.2, 5) && lOnly.ld < 14 && brk.ld > lBrk.ld, `aproximación a ${kmh} km/h con el tren fuera: flap ${name(land)} y aerofrenos, fineza ${f1(lBrk.ld)} (Johnson: «unos 4:1»; admitido 3,2-5) · solo el flap, ${f1(lOnly.ld)} · solo aerofrenos con ${name(3)}, ${f1(brk.ld)}`)
  // alabeo: los flaps acompañan a los alerones
  {
    const v = 46 * KT
    const ac = make(af, tune, ref.solo, false)
    ac.placeInAir(0, 3000, 0, 90, v / 3.6)
    ac.setGear(false, true)
    ac.setFlap(3, true)
    const p = new TestPilot()
    for (let i = 0; i < 25 / DT; i++) ac.step(DT, p.step(DT, ac, { kmh: v, bank: -45 }), env)
    let t = 0
    while (t < 12 && attitude(ac).roll < 45 * DEG) {
      const c = p.step(DT, ac, { kmh: v, roll: 1, yaw: 1 })
      c.yaw = Math.max(0, Math.min(1, 1 + 6 * ac.beta))
      ac.step(DT, c, env)
      t += DT
    }
    check(within(t, 3.3, 5.8), `inversión de alabeo 45°→45° a ${Math.round(v)} km/h con ${name(3)}: ${f1(t)} s (Johnson: unos 5 s a 46 nudos; CS 22.147: ≤ ${f1(span / 3)} s)`)
  }
  // la palanca: lo que tarda y lo que pide de compensación
  {
    const ac = make(af, tune, ref.solo, false)
    ac.placeInAir(0, 3000, 0, 90, 100 / 3.6)
    ac.setGear(false, true)
    const p = new TestPilot()
    for (let i = 0; i < 20 / DT; i++) ac.step(DT, p.step(DT, ac, { kmh: 100 }), env)
    const s0 = p.ctl.pitch
    ac.setFlap(0)
    let t = 0
    let dip = 0
    const h0 = ac.pos.y
    const vs0 = ac.vs
    while (ac.flap !== 0 && t < 10) ac.step(DT, p.step(DT, ac, { stick: s0 }), env), (t += DT)
    for (let i = 0; i < 3 / DT; i++) ac.step(DT, p.step(DT, ac, { stick: s0 }), env), (dip = Math.min(dip, ac.pos.y - h0 - vs0 * (t + i * DT)))
    check(within(t, 1.5, 2.5) && dip < -1, `de 0° a −9° con la palanca de profundidad quieta: la de flaps tarda ${f1(t)} s y el velero se hunde ${f1(-dip)} m respecto a su senda (pierde sustentación: al pasar a negativo hay que dejarlo acelerar)`)
    const rows: string[] = []
    for (let i = 0; i < fl.notches.length - 1; i++) rows.push(`${name(i)}: ${f2(glide(i, 110).stick)}`)
    console.log(`       palanca de profundidad a 110 km/h con cada posición · ${rows.join(' · ')}`)
  }
}

// ---------------------------------------------------------------------------
if (want('water') && af.water) {
  console.log('\n— Lastre de agua —')
  const dry = make(af, tune)
  const wet = make(af, tune)
  wet.setWater(1e3)
  const k = Math.sqrt(wet.mass / dry.mass)
  check(Math.abs(wet.mass - af.mtow) < 0.5 && wet.water <= af.water.capacity && within(wet.cgAft, ...af.cgRange) && wet.cgAft < dry.cgAft, `con un piloto de 85 kg caben ${Math.round(wet.water)} l de los ${af.water.capacity}: ${Math.round(wet.mass)} kg (masa máxima ${af.mtow}) · el centrado pasa de ${Math.round(dry.cgAft * 1000)} a ${Math.round(wet.cgAft * 1000)} mm (el agua va por delante: manual del B, 14 mm con 80 kg)`)
  // la polar se va a más velocidad con la raíz del peso; la fineza, la misma
  const best = (water: boolean): { ld: number; kmh: number; min: number } => {
    const o = { ld: 0, kmh: 0, min: 9 }
    for (let kmh = 84; kmh <= 135; kmh += 3) {
      const ac = make(af, tune)
      if (water) ac.setWater(1e3)
      const r = steady(ac, env, { kmh, flap: 2 }, 60, 15, kmh)
      if (r.crash || Math.abs(r.kmh - kmh) > 1) continue
      if (r.ld > o.ld) (o.ld = r.ld), (o.kmh = kmh)
      o.min = Math.min(o.min, r.sink)
    }
    return o
  }
  const bd = best(false)
  const bw = best(true)
  check(Math.abs(bw.ld - bd.ld) < 1 && Math.abs(bw.kmh - bd.kmh * k) <= 6 && Math.abs(bw.min / bd.min - k) < 0.06, `fineza máxima ${f1(bd.ld)} a ${bd.kmh} km/h sin agua y ${f1(bw.ld)} a ${bw.kmh} con ella (× √(peso) = ${f2(k)}: ${Math.round(bd.kmh * k)} km/h) · caída mínima ${f2(bd.min)} y ${f2(bw.min)} m/s`)
  const fast = (water: boolean): number => {
    const ac = make(af, tune)
    if (water) ac.setWater(1e3)
    return steady(ac, env, { kmh: 180, flap: 0 }, 60, 15, 180).sink
  }
  const fd = fast(false)
  const fw = fast(true)
  check(fw < 0.9 * fd, `a 180 km/h con flap negativo: cae ${f2(fd)} m/s sin agua y ${f2(fw)} con ella (para eso se lleva: entre térmicas fuertes se llega antes)`)
  const sd = stallSpeed(dry.mass, false, 0).kmh
  const sw = stallSpeed(af.mtow, true, 0).kmh
  check(Math.abs(sw / sd - k) < 0.03, `pérdida: ${f1(sd)} km/h sin agua y ${f1(sw)} con ella (× ${f2(sw / sd)}; raíz del peso: ${f2(k)})`)
  // alabeo: el agua en las alas pesa
  const rollT = (water: boolean): number => {
    const ac = make(af, tune)
    if (water) ac.setWater(1e3)
    const v = 110
    ac.placeInAir(0, 3000, 0, 90, v / 3.6)
    ac.setGear(false, true)
    const p = new TestPilot()
    for (let i = 0; i < 20 / DT; i++) ac.step(DT, p.step(DT, ac, { kmh: v, bank: -30 }), env)
    let t = 0
    while (t < 12 && attitude(ac).roll < 30 * DEG) {
      const c = p.step(DT, ac, { kmh: v, roll: 1, yaw: 1 })
      c.yaw = Math.max(0, Math.min(1, 1 + 6 * ac.beta))
      ac.step(DT, c, env)
      t += DT
    }
    return t
  }
  const rd = rollT(false)
  const rw = rollT(true)
  check(rw > rd, `inversión de alabeo 30°→30° a 110 km/h: ${f2(rd)} s sin agua y ${f2(rw)} con ella (más inercia en las alas)`)
  // vaciado en vuelo
  {
    const ac = make(af, tune)
    ac.setWater(1e3)
    const w0 = ac.water
    const cg0 = ac.cgAft
    ac.placeInAir(0, 3000, 0, 90, 110 / 3.6)
    ac.setGear(false, true)
    const p = new TestPilot()
    for (let i = 0; i < 10 / DT; i++) ac.step(DT, p.step(DT, ac, { kmh: 110 }), env)
    ac.setDump(true)
    let t = 0
    let half = 0
    while (ac.water > 0 && t < 900 && !ac.crash) {
      ac.step(DT, p.step(DT, ac, { kmh: 110 }), env)
      t += DT
      if (!half && ac.water < w0 / 2) half = t
    }
    const notes = ac.takeNotices().map((x) => x.key)
    const after = steady(ac, env, { kmh: 100, flap: 2 }, 60, 15, 100)
    const never = steady(make(af, tune), env, { kmh: 100, flap: 2 }, 60, 15, 100)
    check(!ac.crash && Math.abs(t - (w0 / af.water.capacity) * af.water.dumpTime) < 3 && Math.abs(half - t / 2) < 3 && notes.includes('glider.water.empty') && Math.abs(ac.mass - dry.mass) < 0.01 && Math.abs(ac.cgAft - dry.cgAft) < 1e-6 && Math.abs(after.sink - never.sink) < 0.005, `llave abierta en vuelo: ${Math.round(w0)} l salen en ${f1(t / 60)} min (la mitad a los ${f1(half / 60)}), avisa al acabar y queda como si no hubiera cargado (${Math.round(ac.mass)} kg, centrado ${Math.round(ac.cgAft * 1000)} mm; al salir, ${Math.round(cg0 * 1000)})`)
    // con la llave cerrada a medias se queda con lo que lleve
    const b = make(af, tune)
    b.setWater(60)
    b.placeInAir(0, 3000, 0, 90, 110 / 3.6)
    const q = new TestPilot()
    b.setDump(true)
    for (let i = 0; i < 30 / DT; i++) b.step(DT, q.step(DT, b, { kmh: 110 }), env)
    b.setDump(false)
    const left = b.water
    for (let i = 0; i < 30 / DT; i++) b.step(DT, q.step(DT, b, { kmh: 110 }), env)
    check(within(left, 40, 50) && b.water === left && !b.setDump(false), `cargando 60 l y abriendo 30 s quedan ${f1(left)} l; cerrada, no sale más`)
  }
}

// ---------------------------------------------------------------------------
if (want('gear') && af.retractGear) {
  console.log('\n— Tren retráctil —')
  const up = glide(2, 105)
  const down = glide(2, 105, ref.solo, false, { gearDown: true })
  check(within(1 - down.ld / up.ld, 0.04, 0.16), `a 105 km/h: fineza ${f1(up.ld)} con el tren recogido y ${f1(down.ld)} con la rueda fuera (−${Math.round((1 - down.ld / up.ld) * 100)} %)`)
  // la palanca
  {
    const ac = make(af, tune, ref.solo, false)
    ac.placeInAir(0, 58, 0, 90, 95 / 3.6)
    ac.setGear(false, true)
    const p = new TestPilot()
    for (let i = 0; i < 3 / DT; i++) ac.step(DT, p.step(DT, ac, { kmh: 95, airbrake: 0.5 }), env)
    const warned = ac.warnings.length > 0 && ac.agl < 60
    ac.setGear(true)
    let t = 0
    while (ac.gearPos < 1 && t < 10) ac.step(DT, p.step(DT, ac, { kmh: 95, airbrake: 0.5 }), env), (t += DT)
    check(warned && Math.abs(t - af.retractGear.time) < 0.1 && ac.warnings.length === 0, `bajando por debajo de 60 m con el tren dentro, avisa; la palanca lo saca en ${f1(t)} s y el aviso se quita`)
  }
  // toma sobre la panza
  const belly = (vs: number): { crash: string; roll: number; told: boolean; ground: boolean } => {
    const ac = make(af, tune, ref.solo, false)
    ac.placeInAir(0, 1.2, 0, 90, 80 / 3.6)
    ac.setGear(false, true)
    ac.setFlap(3, true)
    ac.vel.y = -vs
    const p = new TestPilot()
    let x0: number | null = null
    let told = false
    for (let i = 0; i < 60 / DT && !ac.crash; i++) {
      ac.step(DT, p.step(DT, ac, { theta: 3 * DEG, bank: 0, airbrake: ac.onGround ? 1 : 0.4, yaw: 0 }), env)
      if (ac.onGround && x0 === null) x0 = ac.pos.x
      if (ac.takeNotices().some((n) => n.key === 'glider.belly')) told = true
      if (x0 !== null && ac.groundSpeed < 0.3) break
    }
    return { crash: ac.crash?.title ?? '', roll: x0 === null ? 0 : ac.pos.x - x0, told, ground: ac.onGround }
  }
  const soft = belly(0.4)
  const wheel = landing(ref.solo, false, 0)
  check(!soft.crash && soft.told && soft.ground && soft.roll < wheel.roll, `toma suave con el tren dentro: se posa sobre la panza, avisa y para en ${Math.round(soft.roll)} m (con la rueda y su freno, ${Math.round(wheel.roll)}): roza, pero no rompe`)
  const hard = belly(3.2)
  check(hard.crash !== '', `toma dura con el tren dentro (3,2 m/s): ${hard.crash || 'no rompe'} (la panza no tiene amortiguador; con la rueda fuera eso lo aguanta)`)
}

report('Planeador')
