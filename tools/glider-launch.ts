// Banco de pruebas del lanzamiento del planeador: torno y remolque con avioneta, con un piloto de
// pruebas que hace lo que enseña el manual. Sin navegador.
//
//   node --experimental-strip-types tools/glider-launch.ts [af=ask21] [secciones] [-v]
//
// Secciones: winch wind break easy tow towbad (por defecto, todas).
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
import { Aerotow, TUG } from '../src/families/glider/sim/aerotow.ts'
import type { Glider } from '../src/families/glider/sim/glider.ts'
import { launchSpeeds, type LaunchSpeeds } from '../src/families/glider/sim/launch.ts'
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
  /** modo fácil: segundos tras la suelta a los que devuelve los mandos, y con qué velocidad y asiento */
  handT: number
  handKmh: number
  handPitch: number
  /** la mayor velocidad con el cable, también en los primeros metros (km/h) */
  vPeak: number
  /** velocidad mínima tras la suelta o la rotura (km/h) */
  vAfter: number
  used: boolean
  /** pérdida del velero con lo que pesa (km/h) y las velocidades del lanzamiento que salen de ella */
  vs: number
  sp: LaunchSpeeds
}

/**
 * Lanzamiento con torno. El piloto: palanca neutra en la carrera, deja que despegue solo, rota poco a
 * poco (no más de 12°/s) hasta ~40° mientras la velocidad pasa de 90 km/h, y arriba, cuando el torno
 * corta (el cable deja de tirar), afloja la palanca y suelta. `breakAt`: altura a la que se le rompe el cable. `hold`: no suelta
 * nunca (lo hace el gancho de seguridad). `easy`: modo fácil, no toca nada y lo vuela el piloto automático.
 */
function winchLaunch(mass: number, dual: boolean, cable: number, headwind: number, breakAt = Infinity, how: '' | 'hold' | 'easy' = ''): WinchResult {
  const ac = make(af, tune, mass, dual)
  const w = new Winch()
  w.cableLength = cable
  if (how === 'easy') w.mode = 'easy'
  ac.launch = w
  // rumbo este; viento de frente = sopla hacia el oeste (−X)
  const env: Environment = { rho: RHO0, wind: new Vector3(-headwind, 0, 0), ground: flat }
  ac.placeOnGround(0, 0, 0, 90)
  const p = new TestPilot()
  const r: WinchResult = { release: 0, how: '', maxT: 0, vMin: 999, vMax: 0, t100: 0, maxPitch: 0, maxG: 0, liftoff: 0, crash: '', secs: 0, handT: 0, handKmh: 0, handPitch: 0, vPeak: 0, vAfter: 0, used: false, vs: ac.stallKmh, sp: { ...launchSpeeds(ac) } }
  const sp = r.sp
  // (la velocidad con la que se mide el arranque: 100 km/h, o casi la del tornero si busca menos)
  const vStart = Math.min(100, 0.95 * sp.target)
  let theta = 0
  let pressed = false
  let broke = false
  let cutT = 0
  for (let i = 0; i < 120 / DT && !ac.crash; i++) {
    const t = i * DT
    let c
    if (w.phase !== 'pull' || how === 'easy') c = p.step(DT, ac, { stick: 0, roll: 0, yaw: 0 })
    else if (ac.onGround) {
      theta = attitude(ac).pitch
      // (con velocidad para volar, morro algo arriba: un velero de flaps rueda con poca incidencia)
      c = p.step(DT, ac, ac.ias * 3.6 > sp.unstick ? { theta: 7 * DEG, yaw: 0 } : { stick: 0.05, yaw: 0 })
    } else {
      // rotación progresiva: más asiento mientras sobre velocidad, menos si falta
      const kmh = ac.ias * 3.6
      const goal = kmh > sp.rotate ? 42 * DEG : kmh > sp.hold ? theta : 10 * DEG
      theta += Math.max(-12 * DEG * DT, Math.min(12 * DEG * DT, goal - theta))
      // muy abajo, poco asiento (si el cable se rompe hay que poder bajar el morro)
      if (ac.agl < 15) theta = Math.min(theta, (8 + 1.5 * ac.agl) * DEG)
      // el torno ha cortado: afloja (el cable ya no tira) y, a los 0,8 s, suelta
      if (w.cut && how !== 'hold') {
        cutT += DT
        theta += Math.max(-25 * DEG * DT, Math.min(25 * DEG * DT, 5 * DEG - theta))
      }
      c = p.step(DT, ac, { theta, yaw: 0 })
    }
    c.release = cutT > 0.8 && w.attached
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
      if (!r.t100 && ac.ias * 3.6 >= vStart) r.t100 = w.pullT
      if (!r.liftoff && !ac.onGround) r.liftoff = ac.ias * 3.6
      if (!ac.onGround) r.vPeak = Math.max(r.vPeak, ac.ias * 3.6)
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
  // tras la suelta (o la rotura): baja el morro y vuela 20 s a 95 km/h (en modo fácil, sin tocar nada
  // hasta que el piloto automático devuelve los mandos)
  if (!ac.crash) {
    let minV = 999
    for (let i = 0; i < 20 / DT && !ac.crash; i++) {
      const t = i * DT
      ac.step(DT, p.step(DT, ac, w.auto ? { stick: 0, roll: 0, yaw: 0 } : { kmh: sp.handover }), env)
      minV = Math.min(minV, ac.ias * 3.6)
      if (how === 'easy' && !w.auto && !r.handT) {
        r.handT = t
        r.handKmh = ac.ias * 3.6
        r.handPitch = attitude(ac).pitch / DEG
      }
    }
    r.vAfter = minV
    if (broke || how === 'easy') r.vMin = Math.min(r.vMin, minV)
    r.crash = ac.crash?.title ?? ''
  }
  r.used = w.used
  return r
}

if (want('winch')) {
  console.log('\n— Torno, sin viento —')
  const r = winchLaunch(510, false, 1000, 0)
  check(!r.crash && within(r.release, 0.85 * 439, 1.15 * 439), `suelta a ${Math.round(r.release)} m con 1000 m de cable y 510 kg (tesis de Santel: 439 m; ±15 %) · al cortar el torno, a los ${f1(r.secs)} s${r.crash ? ` · ${r.crash}` : ''}`)
  check(within(r.release / 1000, 1 / 3, 1 / 2), `eso es el ${Math.round(r.release / 10)} % del cable (regla de club: entre 1/3 y 1/2)`)
  const sp = r.sp
  const vTop = Math.min(130, af.vWinch)
  check(r.vMin >= sp.hold && r.vMax <= vTop && r.vPeak <= af.vWinch, `velocidad en la subida: de ${f1(r.vMin)} a ${f1(r.vMax)} km/h, y ${f1(r.vPeak)} como mucho en los primeros metros (el tornero busca ${Math.round(sp.target)}; máxima en torno ${af.vWinch}; admitido ${Math.round(sp.hold)}-${vTop})`)
  check(r.maxT < af.weakLinkWinch && r.maxT > 0.5 * af.weakLinkWinch, `tensión máxima ${Math.round(r.maxT / 10)} daN (fusible: ${af.weakLinkWinch / 10} daN; ley de la tesis: hasta 800)`)
  check(within(r.t100, 2, 5.5) && within(r.liftoff, 0.85 * r.vs, 1.35 * r.vs), `de parado a ${Math.round(Math.min(100, 0.95 * sp.target))} km/h en ${f1(r.t100)} s; despega a ${f1(r.liftoff)} km/h, con la pérdida a ${f1(r.vs)} (lo habitual: 3-4 s)`)
  check(within(r.maxPitch, 30, 50) && r.maxG < 3, `asiento máximo ${f1(r.maxPitch)}° y ${f1(r.maxG)} g (lo habitual: 35-45° y menos de 2,5 g)`)
  const dual = winchLaunch(600, true, 1000, 0)
  check(!dual.crash && within(dual.release, 330, 480), `con dos (600 kg): suelta a ${Math.round(dual.release)} m, tensión máxima ${Math.round(dual.maxT / 10)} daN`)
  const long = winchLaunch(510, false, 1500, 0)
  check(!long.crash && within(long.release / 1500, 0.36, 0.5), `con 1500 m de cable: ${Math.round(long.release)} m (${Math.round((100 * long.release) / 1500)} %; la tesis da el 43 % con 2000 m)`)
  const hold = winchLaunch(510, false, 1000, 0, Infinity, 'hold')
  check(!hold.crash && hold.release > 0 && hold.vMax < af.vWinch && hold.maxG < 3.5, `si el piloto no suelta, lo hace el gancho de seguridad: a ${Math.round(hold.release)} m, con ${f1(hold.vMax)} km/h y ${f1(hold.maxG)} g como mucho (máxima en torno: ${af.vWinch} km/h)`)
  check(r.used && hold.used, 'tras la suelta, el lanzamiento de este vuelo está hecho (no se puede pedir otro)')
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
    check(!r.crash && r.vMin > 1.02 * r.vs, `rotura a ${h} m: bajando el morro, la velocidad mínima es ${f1(r.vMin)} km/h (pérdida a ${f1(r.vs)})${r.crash ? ` · ${r.crash}` : ''}`)
  }
}

if (want('easy')) {
  console.log('\n— Modo fácil: el piloto automático —')
  for (const [mass, dual] of [
    [510, false],
    [600, true],
  ] as [number, boolean][]) {
    const r = winchLaunch(mass, dual, 1000, 0, Infinity, 'easy')
    check(!r.crash && within(r.release, 330, 505) && r.how === 'released', `torno, ${mass} kg: sube solo y suelta a ${Math.round(r.release)} m${r.crash ? ` · ${r.crash}` : ''}`)
    check(r.vMin >= Math.max(80, 1.08 * r.vs) && r.vMax <= Math.min(135, af.vWinch) && r.maxG < 2.5 && r.maxT < af.weakLinkWinch, `  entre ${f1(r.vMin)} y ${f1(r.vMax)} km/h (tras la suelta, ${f1(r.vAfter)} como mínimo; pérdida a ${f1(r.vs)}; máxima en torno ${af.vWinch}), ${f1(r.maxG)} g y ${Math.round(r.maxT / 10)} daN como mucho`)
    check(r.handT > 0 && r.handT < 13 && within(r.handKmh, r.sp.handover - 6, r.sp.handover + 10) && Math.abs(r.handPitch) < 12, `  devuelve los mandos a los ${f1(r.handT)} s de soltar, a ${f1(r.handKmh)} km/h y con ${f1(r.handPitch)}° de asiento`)
  }
  const w5 = winchLaunch(510, false, 1000, 5, Infinity, 'easy')
  check(!w5.crash && within(w5.release, 380, 560) && w5.handT > 0, `torno con 18 km/h de frente: ${Math.round(w5.release)} m y entrega a ${f1(w5.handKmh)} km/h`)
}

// ---------------------------------------------------------------------------
type TowHow = 'pilot' | 'easy' | 'late' | 'high' | 'side' | 'low' | 'brakes'

interface TowResult {
  liftG: number
  liftT: number
  maxT: number
  climb: number
  vMean: number
  worstLat: number
  worstVert: number
  /** dónde va respecto a la senda de la remolcadora, de media (m por encima) */
  vertMean: number
  released: boolean
  phase: string
  releaseAgl: number
  dropped: string
  /** segundos desde que canta la altura hasta el balanceo de alas y hasta que se queda sin cuerda */
  rockT: number
  endT: number
  /** avisos que ha dado, en orden y sin repetir */
  said: string[]
  kmh: number
  crash: string
  /** lo más bajo que ha llegado a estar la remolcadora desde que el velero se salió de sitio (m sobre el campo) y su peor cabeceo (°) */
  tugLow: number
  tugUpset: number
  /** estela: cuánto llegó a meterse (0..1), y el alabeo y la velocidad de alabeo que le sacó (°, °/s) */
  wake: number
  wakeRoll: number
  wakeRate: number
  /** subida con los aerofrenos abiertos y, después, otra vez cerrados (m/s) */
  brakeClimb: number
  cleanClimb: number
  handT: number
  handKmh: number
  minAfter: number
  used: boolean
  /** una punta de ala ha tocado el suelo en la carrera; lo más cerca del suelo que ha pasado una punta, ya con velocidad (m); lo más lejos de la senda de la remolcadora (m) */
  tipHit: boolean
  tipLow: number
  worstTrack: number
}

/**
 * Remolque hasta `height` m. El piloto de pruebas se coloca detrás y un poco por encima de la
 * remolcadora y suelta 3 s después de que ella cante la altura. Con `how`:
 *  · 'easy'   no toca nada: lo vuela el piloto automático del modo fácil
 *  · 'late'   no suelta nunca
 *  · 'high'   a 150 m se pone a subir por encima de la remolcadora
 *  · 'side'   a 150 m se va de lado
 *  · 'low'    a 150 m baja a la estela y se queda en ella 20 s
 *  · 'brakes' a 150 m abre los aerofrenos 12 s (y se compara la subida con la de después, cerrados)
 */
function towLaunch(how: TowHow, height = 500, gusty = false): TowResult {
  const ac: Glider = make(af, tune, undefined, true)
  const tow = new Aerotow()
  tow.releaseHeight = height
  if (how === 'easy') tow.mode = 'easy'
  ac.launch = tow
  const env = calmEnv()
  // día revuelto (`gusty`): 4 m/s a 40° de la pista (rumbo este: viene del nordeste), con rachas de
  // ±1 m/s que cambian cada pocos segundos y aire que sube más en un ala que en la otra (térmicas)
  const span = new Vector3()
  const air = (t: number): void => {
    if (!gusty) return
    env.wind.set(-3.1 + 0.6 * Math.sin(0.9 * t) + 0.4 * Math.sin(2.3 * t + 1), 0.5 * Math.sin(0.7 * t + 2) + 0.3 * Math.sin(1.9 * t), 2.6 + 0.6 * Math.sin(1.1 * t + 0.5) + 0.4 * Math.sin(2.9 * t))
    span.set(0, 0.03 * Math.sin(0.8 * t + 1.2) + 0.02 * Math.sin(2.1 * t), 0)
    env.windSpan = span
  }
  ac.placeOnGround(0, 0, 0, 90)
  const p = new TestPilot()
  const r: TowResult = { liftG: 0, liftT: 0, maxT: 0, climb: 0, vMean: 0, worstLat: 0, worstVert: 0, vertMean: 0, released: false, phase: '', releaseAgl: 0, dropped: '', rockT: -1, endT: -1, said: [], kmh: 0, crash: '', tugLow: Infinity, tugUpset: 0, wake: 0, wakeRoll: 0, wakeRate: 0, brakeClimb: 0, cleanClimb: 0, handT: 0, handKmh: 0, minAfter: 999, used: false, tipHit: false, tipLow: Infinity, worstTrack: 0 }
  let pressed = false
  let t500 = 0
  let t150 = 0
  let h150 = 0
  let vSum = 0
  let vN = 0
  let vertSum = 0
  let t0 = -1
  let signalT = -1
  let badT = -1
  let endT = -1
  let brakeH = 0
  let cleanH = 0
  let lowInt = 0
  const hookT = new Vector3()
  const hookG = new Vector3()
  const d = new Vector3()
  let latPrev = 0
  let latRate = 0
  const top = height - 50
  for (let i = 0; i < 480 / DT && !ac.crash; i++) {
    const t = i * DT
    air(t)
    let c
    const towing = tow.phase === 'pull' && tow.attached
    // dónde está la remolcadora vista desde el planeador
    tow.hookWorld(hookT)
    ac.pointToWorld(ac.af.hookNose, hookG)
    d.copy(hookT).sub(hookG)
    const at = attitude(ac)
    const ahead = d.x * Math.sin(at.heading) - d.z * Math.cos(at.heading)
    const side = d.x * Math.cos(at.heading) + d.z * Math.sin(at.heading) // + = a la derecha
    const elev = Math.atan2(d.y, Math.max(5, ahead))
    const lat = Math.atan2(side, Math.max(5, ahead))
    if (how === 'easy') c = p.step(DT, ac, { stick: 0, roll: 0, yaw: 0 })
    else if (!towing) c = p.step(DT, ac, r.released ? { kmh: 95 } : { stick: 0, roll: 0, yaw: 0 })
    else if (ac.onGround && ac.ias < 17) c = p.step(DT, ac, { stick: 0, bank: 0, yaw: Math.max(-1, Math.min(1, 4 * lat)) })
    else {
      {
        const bad = badT >= 0 ? t - badT : -1
        // se coloca detrás y un poco por encima de la remolcadora (ella, 2° bajo el horizonte del planeador)
        let theta = tow.gamma + 2.5 * DEG + 1.4 * (elev + 2 * DEG)
        if (how === 'low' && bad >= 0 && bad < 20) {
          // baja a la estela: su eje va por la senda de la remolcadora y baja con los torbellinos (la misma
          // cuenta que aerotow.ts). Se busca por altura, con algo de integral: cada velero vuela remolcado con
          // su asiento y a ojo no se acierta con una franja de dos metros
          const bv = (Math.PI / 4) * TUG.span
          const sink = (TUG.mass * 9.80665) / (env.rho * Math.max(15, tow.tas) * bv) / (2 * Math.PI * bv)
          const err = tow.vert + (sink * Math.max(0, ahead + 8)) / Math.max(15, tow.tas)
          lowInt = Math.max(-60, Math.min(60, lowInt + err * DT))
          theta = tow.gamma + 2.5 * DEG - 0.025 * err - 0.004 * lowInt
        }
        // de lado: alabeo como el suyo, más lo que haga falta para volver detrás (el desvío pide una velocidad
        // de vuelta y lo que falta de ella, un alabeo). El desvío es el que hay respecto a la senda de la
        // remolcadora (`tow.lat`), no por dónde se la ve desde la cabina: la guiñada del propio velero no es
        // un desvío, y un velero con mucha guiñada adversa se quedaba resbalando con ella a un lado del morro
        latRate += ((tow.lat - latPrev) / DT - latRate) * Math.min(1, DT / 0.3)
        latPrev = tow.lat
        let bank = Math.max(-35, Math.min(35, (tow.bank + (-tow.lat / 6 - latRate) / (9.80665 * 2.2)) / DEG))
        // lo que hace mal: tira hacia arriba, o se va de lado
        if (how === 'high' && bad >= 0) theta = tow.gamma + 14 * DEG
        if (how === 'side' && bad >= 0) bank = 22
        c = p.step(DT, ac, { theta: Math.max(-0.2, Math.min(0.42, theta)), bank })
        if (how === 'brakes' && bad >= 0 && bad < 12) c.airbrake = 1
      }
    }
    if (towing) {
      if (!ac.onGround && ac.agl > 20 && badT < 0) {
        if (verbose && Math.floor(Math.abs(tow.lat)) > Math.floor(r.worstLat)) console.log(`   [${f1(t - t0)} s] a ${f1(tow.lat)} m de su senda (a ${Math.round(ac.agl)} m, alabeo ${f1(at.roll / DEG)}°, resbale ${f1(ac.beta / DEG)}°; desde la cabina se la ve a ${f1(side)} m del morro)`)
        r.worstLat = Math.max(r.worstLat, Math.abs(tow.lat))
        r.worstVert = Math.max(r.worstVert, Math.abs(d.y + 2))
      }
      if (t0 < 0) t0 = t
      if (ac.tipOnGround !== 0 && ac.groundSpeed > 3) r.tipHit = true
      if (ac.groundSpeed > 8) r.tipLow = Math.min(r.tipLow, ac.pointToWorld(ac.af.tipL, hookG).y, ac.pointToWorld(ac.af.tipR, hookG).y)
      if (!ac.onGround && ac.agl > 20) r.worstTrack = Math.max(r.worstTrack, Math.abs(tow.lat))
      if (!r.liftG && !ac.onGround) r.liftG = ac.ias * 3.6
      if (!r.liftT && !tow.onGround) r.liftT = tow.tas * 3.6
      r.maxT = Math.max(r.maxT, tow.tension)
      if (!t150 && ac.agl > 150) {
        t150 = t
        h150 = ac.agl
        if (how !== 'pilot' && how !== 'easy' && how !== 'late') badT = t
      }
      if (t150 && !t500 && ac.agl > top) t500 = t
      if (t150 && !t500) {
        vSum += ac.ias * 3.6
        vertSum += tow.vert
        vN++
      }
      if (badT >= 0) {
        r.wake = Math.max(r.wake, tow.wake)
        if (how === 'low' && tow.wake > 0.3) {
          r.wakeRoll = Math.max(r.wakeRoll, Math.abs(attitude(ac).roll - tow.bank) / DEG)
          r.wakeRate = Math.max(r.wakeRate, Math.abs(ac.omega.x) / DEG)
        }
        if (how === 'brakes') {
          if (t - badT > 4 && !brakeH) brakeH = ac.agl
          if (t - badT > 11.9 && brakeH > 0) {
            r.brakeClimb = (ac.agl - brakeH) / (t - badT - 4)
            brakeH = -1
          }
          // (cerrados otra vez: de los 18 a los 26 s)
          if (t - badT > 18 && !cleanH) cleanH = ac.agl
          if (t - badT > 26 && cleanH > 0) {
            r.cleanClimb = (ac.agl - cleanH) / (t - badT - 18)
            cleanH = -1
          }
        }
      }
      if (verbose && i % 1200 === 0)
        console.log(`   t ${f1(t - t0)} s · planeador ${f1(ac.ias * 3.6)} km/h a ${Math.round(ac.agl)} m · remolcadora ${f1(tow.tas * 3.6)} km/h, senda ${f1(tow.gamma / DEG)}°, alabeo ${f1(tow.bank / DEG)}° · cuerda ${Math.round(tow.tension)} N · lado ${f1(tow.lat)} m, sobre su senda ${f1(tow.vert)} m · estela ${f1(tow.wake)}`)
    }
    c.release = false
    if (!pressed && t > 1) {
      c.release = true
      pressed = true
    }
    // la remolcadora canta la altura: suelta a los 3 s
    if (tow.signal === 'height' && signalT < 0) signalT = t
    if (tow.signal === 'rock' && r.rockT < 0) r.rockT = t - signalT
    if (how !== 'late' && how !== 'easy' && signalT > 0 && t > signalT + 3 && tow.attached) c.release = true
    if (badT >= 0 && tow.present && (endT < 0 || t < endT + 4)) {
      r.tugLow = Math.min(r.tugLow, tow.pos.y)
      r.tugUpset = Math.max(r.tugUpset, tow.upset / DEG)
    }
    ac.step(DT, c, env)
    for (const n of ac.takeNotices()) {
      if (!r.said.includes(n.key)) r.said.push(n.key)
      if (verbose) console.log(`   [${f1(t - Math.max(0, t0))} s] ${n.key}`)
    }
    if (pressed && t > 5 && !tow.attached && !r.released) {
      r.released = true
      endT = t
      r.endT = signalT > 0 ? t - signalT : -1
      r.releaseAgl = tow.releaseAgl
      if (verbose) console.log(`   sin cuerda a ${Math.round(tow.releaseAgl)} m (${tow.phase}${tow.dropped ? `, la suelta ella: ${tow.dropped}` : ''}) a los ${f1(t - t0)} s`)
    }
    if (r.released) {
      r.minAfter = Math.min(r.minAfter, ac.ias * 3.6)
      if (how === 'easy' && !tow.auto && !r.handT) {
        r.handT = t - endT
        r.handKmh = ac.ias * 3.6
      }
      if (t > endT + 25) break
    }
  }
  r.climb = t500 && t150 ? (top - h150) / (t500 - t150) : 0
  r.vMean = vN ? vSum / vN : 0
  r.vertMean = vN ? vertSum / vN : 0
  r.phase = tow.phase
  r.dropped = tow.dropped
  r.kmh = ac.ias * 3.6
  r.crash = ac.crash?.title ?? ''
  r.used = tow.used
  return r
}

if (want('tow')) {
  console.log('\n— Remolque con avioneta —')
  const r = towLaunch('pilot')
  check(!r.crash && within(r.liftG, 65, 90) && r.liftT > r.liftG, `el planeador despega a ${f1(r.liftG)} km/h, antes que la remolcadora (${f1(r.liftT)} km/h) (manual: a unos 75 km/h)${r.crash ? ` · ${r.crash}` : ''}`)
  check(within(r.climb, 2, 3.5) && within(r.vMean, 105, 125), `subida remolcado: ${f1(r.climb)} m/s a ${f1(r.vMean)} km/h (una DR400/180R con un biplaza: 2-3,5 m/s; manual: 90-140 km/h)`)
  check(r.maxT < af.weakLinkTow && r.maxT > 500, `tensión máxima de la cuerda ${Math.round(r.maxT / 10)} daN (fusible: ${af.weakLinkTow / 10} daN)`)
  check(r.worstLat < 8 && r.worstVert < 6, `en su sitio detrás de la remolcadora: se desvía como mucho ${f1(r.worstLat)} m de lado y ${f1(r.worstVert)} m en altura`)
  check(within(r.vertMean, 2, 9) && !r.said.some((k) => k.startsWith('glider.tow.warn') || k === 'glider.tow.brakes'), `va ${f1(r.vertMean)} m por encima de la senda de la remolcadora, fuera de su estela, y ella no tiene nada que decirle`)
  check(r.said.includes('glider.tow.height') && r.released && r.phase === 'released' && !r.dropped && within(r.releaseAgl, 480, 600), `ella canta la altura y el piloto suelta: ${Math.round(r.releaseAgl)} m sobre el campo (pedidos 500)`)
  check(!r.crash && within(r.kmh, 85, 105) && r.used, `y sigue volando solo a ${f1(r.kmh)} km/h, con el lanzamiento de este vuelo ya hecho`)

  const late = towLaunch('late', 300)
  check(within(late.rockT, 14, 16) && late.said.includes('glider.tow.signal'), `si no suelta, a los ${f1(late.rockT)} s balancea las alas («suelta ya»)`)
  check(late.dropped === 'time' && within(late.endT, 29, 31) && !late.crash && late.minAfter > 75, `y a los ${f1(late.endT)} s suelta ella su extremo; el velero sigue volando (mínima ${f1(late.minAfter)} km/h)`)
}

if (want('easy')) {
  const r = towLaunch('easy')
  check(!r.crash && within(r.liftG, 65, 90) && within(r.climb, 2, 3.5), `remolque: despega solo a ${f1(r.liftG)} km/h y sube a ${f1(r.climb)} m/s${r.crash ? ` · ${r.crash}` : ''}`)
  check(r.worstLat < 8 && r.worstVert < 6 && r.maxT < af.weakLinkTow && !r.said.some((k) => k.startsWith('glider.tow.warn')), `  en su sitio: como mucho ${f1(r.worstLat)} m de lado y ${f1(r.worstVert)} m en altura; cuerda, ${Math.round(r.maxT / 10)} daN`)
  check(r.released && r.phase === 'released' && !r.dropped && within(r.releaseAgl, 490, 560), `  suelta solo a ${Math.round(r.releaseAgl)} m (pedidos 500)`)
  check(r.handT > 0 && r.handT < 17 && within(r.handKmh, 85, 105) && r.minAfter > 80, `  devuelve los mandos a los ${f1(r.handT)} s de soltar, a ${f1(r.handKmh)} km/h (mínima tras la suelta: ${f1(r.minAfter)} km/h)`)
  const g = towLaunch('easy', 300, true)
  check(!g.crash && !g.tipHit && g.tipLow > 0.25, `remolque con 4 m/s cruzados y rachas: ninguna punta toca el suelo (la que más se acerca pasa a ${f1(g.tipLow)} m)${g.crash ? ` · ${g.crash}` : ''}`)
  check(g.worstTrack < 9 && !g.said.some((k) => k.startsWith('glider.tow.warn')) && g.maxT < af.weakLinkTow, `  se queda detrás de la remolcadora: a ${f1(g.worstTrack)} m de su senda como mucho; cuerda, ${Math.round(g.maxT / 10)} daN`)
  check(g.released && g.phase === 'released' && !g.dropped && within(g.releaseAgl, 290, 360) && g.handT > 0 && g.minAfter > 75, `  suelta solo a ${Math.round(g.releaseAgl)} m y entrega a ${f1(g.handKmh)} km/h`)
}

if (want('towbad')) {
  console.log('\n— Remolque mal volado —')
  const hi = towLaunch('high')
  check(hi.said.includes('glider.tow.warnHigh') && hi.dropped === 'high' && hi.said.indexOf('glider.tow.warnHigh') < hi.said.indexOf('glider.tow.dropHigh'), `por encima de la remolcadora: avisa y, si sigue, suelta ella la cuerda${hi.dropped ? '' : ` (acabó en «${hi.phase}»)`}`)
  check(!hi.crash && hi.tugLow > 100 && hi.tugUpset < 12 && hi.minAfter > 70, `  ella suelta a tiempo: el morro no se le va más de ${f1(hi.tugUpset)}° y no baja de ${Math.round(hi.tugLow)} m; el velero sigue volando (mínima ${f1(hi.minAfter)} km/h)`)
  const sd = towLaunch('side')
  check((sd.dropped === 'side' || sd.phase === 'broken') && sd.said.includes('glider.tow.warnSide'), `de lado: avisa y, si sigue, ${sd.dropped === 'side' ? 'suelta ella la cuerda' : sd.phase === 'broken' ? 'salta el fusible' : `acaba en «${sd.phase}»`}`)
  check(!sd.crash && sd.minAfter > 70, `  el velero sigue volando (mínima ${f1(sd.minAfter)} km/h)`)
  const lo = towLaunch('low')
  check(lo.wake > 0.6 && lo.said.includes('glider.tow.warnWake'), `por debajo, en su estela (${f1(lo.wake)}): la remolcadora se lo dice`)
  check(!lo.crash && lo.wakeRate > 3 && lo.wakeRate < 45 && lo.wakeRoll < 25 && lo.released && !lo.dropped, `  el aire revuelto lo mueve (hasta ${f1(lo.wakeRate)} °/s y ${f1(lo.wakeRoll)}° de alabeo) pero se puede volar: sale de ella y suelta a su altura`)
  const br = towLaunch('brakes')
  check(br.said.includes('glider.tow.brakes') && br.cleanClimb > 1.5 && br.brakeClimb < 0.6 * br.cleanClimb, `con los aerofrenos abiertos se sube mucho menos (${f1(br.brakeClimb)} m/s; cerrados, ${f1(br.cleanClimb)}) y la remolcadora colea con el timón`)
  check(!br.crash && br.released && !br.dropped && within(br.releaseAgl, 480, 600), `  cerrados, el remolque sigue y suelta a ${Math.round(br.releaseAgl)} m`)
}

report('Lanzamiento')
