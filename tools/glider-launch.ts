// Banco de pruebas del lanzamiento del planeador: torno y remolque con avioneta, con un piloto de
// pruebas que hace lo que enseña el manual. Sin navegador.
//
//   node --experimental-strip-types tools/glider-launch.ts [af=ask21] [secciones] [-v]
//
// Secciones: winch wind break tow (por defecto, todas).
//
// Con qué se contrasta (enlaces en DESARROLLO.md, «Planeadores»):
//   · Torno: tesis de C. Santel (RWTH Aachen, 2008), ASK 21 de 510 kg con la misma ley de tensión que
//     lleva el torno del simulador: 439 m de altura de suelta con 1000 m de cable, sin viento. Manual de
//     vuelo: velocidad más favorable en torno 90-110 km/h, máxima 150; fusible de 1000 daN.
//     Regla de club (Gliding Australia): se suelta entre 1/3 y 1/2 de la longitud del cable.
//   · Remolque: manual de vuelo, 90-140 km/h, despegue a unos 75 km/h, fusible de 600 daN. Una
//     DR400/180R con un biplaza detrás sube a 2-3,5 m/s.

import { Vector3 } from 'three'
import { attitude, calmEnv, check, DEG, DT, f1, flat, make, parseArgs, report, RHO0, TestPilot, within } from './glider-lib.ts'
import type { Environment } from '../src/core/sim/flight.ts'
import { Aerotow } from '../src/families/glider/sim/aerotow.ts'
import type { Glider } from '../src/families/glider/sim/glider.ts'
import { Winch } from '../src/families/glider/sim/winch.ts'

const { af, tune, want, verbose } = parseArgs()
console.log(`Planeador: ${af.id}`)

interface WinchResult {
  release: number
  how: string
  maxT: number
  vMin: number
  vMax: number
  t100: number
  maxPitch: number
  maxG: number
  liftoff: number
  crash: string
  secs: number
}

/**
 * Lanzamiento con torno. El piloto: palanca neutra en la carrera, deja que despegue solo, rota poco a
 * poco (no más de 12°/s) hasta ~40° mientras la velocidad pasa de 90 km/h, y arriba deja que el cable le
 * baje el morro; suelta cuando el torno corta. `breakAt`: altura a la que se le rompe el cable.
 */
function winchLaunch(mass: number, dual: boolean, cable: number, headwind: number, breakAt = Infinity): WinchResult {
  const ac = make(af, tune, mass, dual)
  const w = new Winch()
  w.cableLength = cable
  ac.launch = w
  // rumbo este; viento de frente = sopla hacia el oeste (−X)
  const env: Environment = { rho: RHO0, wind: new Vector3(-headwind, 0, 0), ground: flat }
  ac.placeOnGround(0, 0, 0, 90)
  const p = new TestPilot()
  const r: WinchResult = { release: 0, how: '', maxT: 0, vMin: 999, vMax: 0, t100: 0, maxPitch: 0, maxG: 0, liftoff: 0, crash: '', secs: 0 }
  let theta = 0
  let pressed = false
  let broke = false
  for (let i = 0; i < 120 / DT && !ac.crash; i++) {
    const t = i * DT
    let c
    if (w.phase !== 'pull') c = p.step(DT, ac, { stick: 0, roll: 0, yaw: 0 })
    else if (ac.onGround) {
      theta = attitude(ac).pitch
      c = p.step(DT, ac, { stick: 0.05, yaw: 0 })
    } else {
      // rotación progresiva: más asiento mientras sobre velocidad, menos si falta
      const kmh = ac.ias * 3.6
      const goal = kmh > 92 ? 42 * DEG : kmh > 85 ? theta : 10 * DEG
      theta += Math.max(-12 * DEG * DT, Math.min(12 * DEG * DT, goal - theta))
      // muy abajo, poco asiento (si el cable se rompe hay que poder bajar el morro)
      if (ac.agl < 15) theta = Math.min(theta, (8 + 1.5 * ac.agl) * DEG)
      c = p.step(DT, ac, { theta, yaw: 0 })
    }
    c.release = false
    if (!pressed && t > 1) {
      c.release = true
      pressed = true
    }
    // rotura de cable simulada: se suelta desde fuera, sin que el piloto lo espere
    if (!broke && ac.agl > breakAt && w.attached) {
      broke = true
      c.release = true
    }
    ac.step(DT, c, env)
    if (w.phase === 'pull') {
      r.maxT = Math.max(r.maxT, w.tension)
      if (!r.t100 && ac.ias * 3.6 >= 100) r.t100 = w.pullT
      if (!r.liftoff && !ac.onGround) r.liftoff = ac.ias * 3.6
      if (!ac.onGround && ac.agl > 30) {
        r.vMin = Math.min(r.vMin, ac.ias * 3.6)
        r.vMax = Math.max(r.vMax, ac.ias * 3.6)
        r.maxPitch = Math.max(r.maxPitch, attitude(ac).pitch / DEG)
        r.maxG = Math.max(r.maxG, ac.gLoad)
      }
      if (verbose && i % 240 === 0)
        console.log(`   t ${f1(w.pullT)} s · ${f1(ac.ias * 3.6)} km/h · ${Math.round(ac.agl)} m · asiento ${f1(attitude(ac).pitch / DEG)}° · tensión ${Math.round(w.tension)} N · tambor ${f1(w.drum * 3.6)} km/h · ${f1(ac.gLoad)} g`)
    }
    if (pressed && !w.attached && w.phase !== 'idle') {
      r.release = w.releaseAgl
      r.how = w.phase
      r.secs = w.pullT
      break
    }
  }
  r.crash = ac.crash?.title ?? ''
  // tras la suelta (o la rotura): baja el morro y vuela 20 s a 95 km/h
  if (!ac.crash) {
    let minV = 999
    for (let i = 0; i < 20 / DT && !ac.crash; i++) {
      ac.step(DT, p.step(DT, ac, { kmh: 95 }), env)
      minV = Math.min(minV, ac.ias * 3.6)
    }
    if (broke) r.vMin = minV
    r.crash = ac.crash?.title ?? ''
  }
  return r
}

if (want('winch')) {
  console.log('\n— Torno, sin viento —')
  const r = winchLaunch(510, false, 1000, 0)
  check(!r.crash && within(r.release, 0.85 * 439, 1.15 * 439), `suelta a ${Math.round(r.release)} m con 1000 m de cable y 510 kg (tesis de Santel: 439 m; ±15 %) · ${r.how === 'released' ? 'gancho' : r.how} a los ${f1(r.secs)} s${r.crash ? ` · ${r.crash}` : ''}`)
  check(within(r.release / 1000, 1 / 3, 1 / 2), `eso es el ${Math.round(r.release / 10)} % del cable (regla de club: entre 1/3 y 1/2)`)
  check(r.vMin >= 85 && r.vMax <= 130, `velocidad en la subida: de ${f1(r.vMin)} a ${f1(r.vMax)} km/h (manual: 90-110 la más favorable, 150 máxima; admitido 85-130)`)
  check(r.maxT < af.weakLinkWinch && r.maxT > 0.5 * af.weakLinkWinch, `tensión máxima ${Math.round(r.maxT / 10)} daN (fusible: ${af.weakLinkWinch / 10} daN; ley de la tesis: hasta 800)`)
  check(within(r.t100, 2, 5.5) && within(r.liftoff, 55, 95), `de parado a 100 km/h en ${f1(r.t100)} s; despega a ${f1(r.liftoff)} km/h (lo habitual: 3-4 s)`)
  check(within(r.maxPitch, 30, 50) && r.maxG < 3, `asiento máximo ${f1(r.maxPitch)}° y ${f1(r.maxG)} g (lo habitual: 35-45° y menos de 2,5 g)`)
  const dual = winchLaunch(600, true, 1000, 0)
  check(!dual.crash && within(dual.release, 330, 480), `con dos (600 kg): suelta a ${Math.round(dual.release)} m, tensión máxima ${Math.round(dual.maxT / 10)} daN`)
  const long = winchLaunch(510, false, 1500, 0)
  check(!long.crash && within(long.release / 1500, 0.36, 0.5), `con 1500 m de cable: ${Math.round(long.release)} m (${Math.round((100 * long.release) / 1500)} %; la tesis da el 43 % con 2000 m)`)
}

if (want('wind')) {
  console.log('\n— Torno, con viento de frente —')
  const calm = winchLaunch(510, false, 1000, 0)
  const w5 = winchLaunch(510, false, 1000, 5)
  check(!w5.crash && w5.release > calm.release + 20, `con 18 km/h de frente sube más: ${Math.round(w5.release)} m frente a ${Math.round(calm.release)} m en calma`)
}

if (want('break')) {
  console.log('\n— Torno: rotura de cable —')
  for (const h of [40, 120]) {
    const r = winchLaunch(510, false, 1000, 0, h)
    check(!r.crash && r.vMin > 1.02 * 65, `rotura a ${h} m: bajando el morro, la velocidad mínima es ${f1(r.vMin)} km/h (pérdida a ~66)${r.crash ? ` · ${r.crash}` : ''}`)
  }
}

// ---------------------------------------------------------------------------
if (want('tow')) {
  console.log('\n— Remolque con avioneta —')
  const ac: Glider = make(af, tune, undefined, true)
  const tow = new Aerotow()
  tow.releaseHeight = 500
  ac.launch = tow
  const env = calmEnv()
  ac.placeOnGround(0, 0, 0, 90)
  const p = new TestPilot()
  let pressed = false
  let liftG = 0
  let liftT = 0
  let maxT = 0
  let t500 = 0
  let t150 = 0
  let h150 = 0
  let vSum = 0
  let vN = 0
  let worstLat = 0
  let worstVert = 0
  let t0 = -1
  let signalT = -1
  const hookT = new Vector3()
  const hookG = new Vector3()
  const d = new Vector3()
  let released = false
  let latPrev = 0
  let latRate = 0
  for (let i = 0; i < 420 / DT && !ac.crash; i++) {
    const t = i * DT
    let c
    if (tow.phase !== 'pull' || !tow.attached) c = p.step(DT, ac, released ? { kmh: 95 } : { stick: 0, roll: 0, yaw: 0 })
    else {
      if (t0 < 0) t0 = t
      // dónde está la remolcadora vista desde el planeador
      tow.hookWorld(hookT)
      ac.pointToWorld(ac.af.hookNose, hookG)
      d.copy(hookT).sub(hookG)
      const at = attitude(ac)
      const ahead = d.x * Math.sin(at.heading) - d.z * Math.cos(at.heading)
      const side = d.x * Math.cos(at.heading) + d.z * Math.sin(at.heading) // + = a la derecha
      const elev = Math.atan2(d.y, Math.max(5, ahead))
      const lat = Math.atan2(side, Math.max(5, ahead))
      if (ac.onGround && ac.ias < 17) c = p.step(DT, ac, { stick: 0, bank: 0, yaw: Math.max(-1, Math.min(1, 4 * lat)) })
      else {
        // se coloca detrás y un poco por encima de la remolcadora (ella, 2° bajo el horizonte del planeador)
        // (de lado: alabeo como el suyo, más lo que haga falta para volver detrás, con amortiguación)
        const theta = tow.gamma + 2.5 * DEG + 1.4 * (elev + 2 * DEG)
        latRate += ((lat - latPrev) / DT - latRate) * Math.min(1, DT / 0.3)
        latPrev = lat
        const bank = Math.max(-35, Math.min(35, (tow.bank + 1.3 * lat + 2.6 * latRate) / DEG))
        c = p.step(DT, ac, { theta: Math.max(-0.2, Math.min(0.35, theta)), bank })
        if (!ac.onGround && ac.agl > 20) {
          worstLat = Math.max(worstLat, Math.abs(side))
          worstVert = Math.max(worstVert, Math.abs(d.y + 2))
        }
      }
      if (!liftG && !ac.onGround) liftG = ac.ias * 3.6
      if (!liftT && !tow.onGround) liftT = tow.tas * 3.6
      maxT = Math.max(maxT, tow.tension)
      if (!t150 && ac.agl > 150) {
        t150 = t
        h150 = ac.agl
      }
      if (t150 && !t500 && ac.agl > 450) t500 = t
      if (t150 && !t500) {
        vSum += ac.ias * 3.6
        vN++
      }
      if (verbose && i % 1200 === 0)
        console.log(`   t ${f1(t - t0)} s · planeador ${f1(ac.ias * 3.6)} km/h a ${Math.round(ac.agl)} m · remolcadora ${f1(tow.tas * 3.6)} km/h, senda ${f1(tow.gamma / DEG)}°, alabeo ${f1(tow.bank / DEG)}° · cuerda ${Math.round(tow.tension)} N · lado ${f1(side)} m, alto ${f1(-d.y)} m`)
    }
    c.release = false
    if (!pressed && t > 1) {
      c.release = true
      pressed = true
    }
    // a la señal de la remolcadora (mueve las alas a la altura pedida), suelta a los 3 s
    if (tow.attached && tow.phase === 'pull' && tow.pos.y > tow.releaseHeight + 5 && signalT < 0) signalT = t
    if (signalT > 0 && t > signalT + 3 && tow.attached) c.release = true
    if (pressed && t > 5 && !tow.attached && !released) {
      released = true
      if (verbose) console.log(`   suelta a ${Math.round(tow.releaseAgl)} m (${tow.phase}) a los ${f1(t - t0)} s`)
    }
    ac.step(DT, c, env)
    if (released && t > signalT + 25) break
  }
  const climb = t500 && t150 ? (450 - h150) / (t500 - t150) : 0
  const vMean = vN ? vSum / vN : 0
  check(!ac.crash && within(liftG, 65, 90) && liftT > liftG, `el planeador despega a ${f1(liftG)} km/h, antes que la remolcadora (${f1(liftT)} km/h) (manual: a unos 75 km/h)${ac.crash ? ` · ${ac.crash.title}` : ''}`)
  check(within(climb, 2, 3.5) && within(vMean, 105, 125), `subida remolcado: ${f1(climb)} m/s a ${f1(vMean)} km/h (una DR400/180R con un biplaza: 2-3,5 m/s; manual: 90-140 km/h)`)
  check(maxT < af.weakLinkTow && maxT > 500, `tensión máxima de la cuerda ${Math.round(maxT / 10)} daN (fusible: ${af.weakLinkTow / 10} daN)`)
  check(worstLat < 8 && worstVert < 6, `en su sitio detrás de la remolcadora: se desvía como mucho ${f1(worstLat)} m de lado y ${f1(worstVert)} m en altura`)
  check(released && tow.phase === 'released' && within(tow.releaseAgl, 480, 600), `suelta a la señal: ${Math.round(tow.releaseAgl)} m sobre el campo (pedidos 500)`)
  check(!ac.crash && within(ac.ias * 3.6, 85, 105), `y sigue volando solo a ${f1(ac.ias * 3.6)} km/h`)
}

report('Lanzamiento')
