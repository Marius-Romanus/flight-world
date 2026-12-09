// Banco de pruebas del despiece de un aparato de ala fija (sin navegador):
//   node --experimental-strip-types tools/crash-test-glider.ts [escenario] [af=asw20]
//
// Lanza el despiece del planeador (src/core/sim/wreck, `WingWreck`) con las formas de respaldo y comprueba
// que es coherente: nada se rompe en reposo, en una toma normal ni volando recto a 1 g; que un tirón
// por encima de la carga última rompe la raíz del ala (y no por debajo), hacia arriba y hacia abajo; que
// en un tirón con alabeo cede antes el ala que sube; que un ala que entra en la copa de un árbol o choca
// con un tronco se parte; que un ala suelta cae planeando, no como una piedra; y que la energía no crece.

import { Quaternion, Vector3 } from 'three'
import { loadRapier, Wreck, WRECK_DT, type WreckStart } from '../src/core/sim/wreck/Wreck.ts'
import { fallbackWingShapes } from '../src/core/sim/wreck/shapes.ts'
import { wingPanels, wingStrength, type WreckSpec } from '../src/core/sim/wreck/parts.ts'
import { MODEL_CG as CG } from '../src/core/sim/airframe.ts'
import { ASK21, GLIDER_AIRFRAMES } from '../src/families/glider/sim/airframes.ts'
import { calmEnv, make, DT } from './glider-lib.ts'
import { defaultControls } from '../src/core/sim/controls.ts'

const DEG = Math.PI / 180
const G = 9.80665
const RHO = 1.15

const afArg = process.argv.find((a) => a.startsWith('af='))?.slice(3)
const AF = (afArg && GLIDER_AIRFRAMES[afArg]) || ASK21
// en el caso del cálculo del larguero: las partes que no sustentan a su masa máxima y las alas en seco
const glider = make(AF, {}, undefined, true)
glider.mass = AF.mnlp + 2 * AF.partMass.wing
const SPEC: WreckSpec = glider.wreckSpec()
const W = SPEC.wing!
const MASS = glider.mass
const EXPOSED = 2 * wingPanels(W).reduce((s, p) => s + p.area, 0)

interface Scenario {
  name: string
  start: { pitch?: number; bank?: number; height?: number; vel?: Vector3; omegaBody?: Vector3; preBreak?: string[] }
  seconds: number
  tree?: [number, number, number, number]
  trunk?: [number, number, number]
  check: (w: Wreck, log: Log) => string[]
}

interface Log {
  vy: number[]
  /** velocidad vertical final del ala derecha y cuánto ha girado (rad) desde que se soltó */
  wingVy: number
  wingTurn: number
  first: string[]
  t: number
}

/** Ángulo de cabeceo (°) con el que las alas dan `n` veces el peso a `v` m/s en vuelo horizontal. */
function pitchFor(n: number, v: number): number {
  const cl = (n * MASS * G) / (0.5 * RHO * v * v * EXPOSED)
  return ((cl - W.wing.cl0) / W.wing.a) / DEG
}

function startFor(s: Scenario['start']): WreckStart {
  const quat = new Quaternion()
    .setFromAxisAngle(new Vector3(0, 0, 1), (s.pitch ?? 0) * DEG)
    .premultiply(new Quaternion().setFromAxisAngle(new Vector3(1, 0, 0), (s.bank ?? 0) * DEG))
  // la velocidad, horizontal (el cabeceo es el ángulo de ataque)
  return {
    pos: new Vector3(0, s.height ?? 1.0, 0),
    quat,
    vel: s.vel ?? new Vector3(),
    omegaBody: s.omegaBody ?? new Vector3(),
    rotorOmega: 0,
    propOmega: 0,
    propTorque: 0,
    mass: MASS,
    rho: RHO,
    wind: new Vector3(),
    shapes: fallbackWingShapes(W),
    preBreak: s.preBreak ?? [],
    seed: 4242,
    heightAt: () => 0,
    spec: SPEC,
  }
}

const st = wingStrength(W)
// apoyado en la rueda principal y la de cola (o el patín): cabeceo y altura del centro de gravedad del modelo
const REST = (() => {
  const p = glider.restAttitude().pitch
  const m = AF.mainWheel
  return { pitch: p / DEG, height: -((m.x - CG.x) * Math.sin(p) + (m.y - CG.y) * Math.cos(p)) + 0.01 }
})()
const VPULL = 85 // m/s: deprisa, para que el tirón no entre en pérdida
const nUlt = 1.5 * W.gPos
const nUltNeg = 1.5 * W.gNeg
/** giro de cabeceo de un tirón sostenido de `n` g a `v` m/s (la trayectoria se curva a n·g/v) */
const pullRate = (n: number, v: number) => new Vector3(0, 0, ((n - 1) * G) / v)
const wingBroken = (w: Wreck, id: string) => !w.isAttached(id) || !w.sameBody(id, 'pod')

const scenarios: Scenario[] = [
  {
    name: 'reposo en el suelo',
    start: { height: REST.height, pitch: REST.pitch },
    seconds: 3,
    check: (w) => {
      const e: string[] = []
      const br = w.brokenSummary()
      if (br.length) e.push(`se rompe algo en reposo: ${br.join(', ')}`)
      if (w.podMotion().v > 0.05) e.push(`no se queda quieto: ${w.podMotion().v.toFixed(3)} m/s`)
      return e
    },
  },
  {
    name: 'toma normal a 1,5 m/s y 80 km/h',
    start: { height: REST.height + 0.05, vel: new Vector3(22, -1.5, 0), pitch: REST.pitch },
    seconds: 3,
    check: (w) => {
      const br = w.brokenSummary()
      return br.length ? [`una toma normal rompe: ${br.join(', ')}`] : []
    },
  },
  {
    name: 'vuelo recto a 1 g y 100 km/h',
    start: { height: 300, vel: new Vector3(27.8, 0, 0), pitch: pitchFor(1, 27.8) },
    seconds: 1.5,
    check: (w, log) => {
      const e: string[] = []
      const br = w.brokenSummary()
      if (br.length) e.push(`volando recto se rompe: ${br.join(', ')}`)
      const vy = log.vy[log.vy.length - 1]
      if (vy < -6) e.push(`las alas no sostienen: cae a ${vy.toFixed(1)} m/s en 1,5 s`)
      return e
    },
  },
  {
    name: `tirón por debajo de la carga última (${(0.8 * nUlt).toFixed(1)} g)`,
    start: { height: 300, vel: new Vector3(VPULL, 0, 0), pitch: pitchFor(0.8 * nUlt, VPULL), omegaBody: pullRate(0.8 * nUlt, VPULL) },
    seconds: 0.3,
    check: (w) => {
      const br = w.brokenSummary()
      return br.some((b) => /ala/.test(b)) ? [`el ala cede por debajo de la carga última: ${br.join(', ')}`] : []
    },
  },
  {
    name: `tirón por encima de la carga última (${(1.15 * nUlt).toFixed(1)} g)`,
    start: { height: 300, vel: new Vector3(VPULL, 0, 0), pitch: pitchFor(1.15 * nUlt, VPULL), omegaBody: pullRate(1.15 * nUlt, VPULL) },
    seconds: 1.5,
    check: (w, log) => {
      const e: string[] = []
      if (!wingBroken(w, 'wingL0') && !wingBroken(w, 'wingR0') && !wingBroken(w, 'wingL1') && !wingBroken(w, 'wingR1'))
        e.push(`ningún ala cede por encima de la carga última (roto: ${w.brokenSummary().join(', ') || 'nada'})`)
      if (log.first.length && !/^wing/.test(log.first[0])) e.push(`lo primero que cede no es un ala: ${log.first[0]}`)
      return e
    },
  },
  {
    name: `negativo por debajo del último (${(0.8 * nUltNeg).toFixed(1)} g)`,
    start: { height: 300, vel: new Vector3(VPULL, 0, 0), pitch: pitchFor(0.8 * nUltNeg, VPULL), omegaBody: pullRate(0.8 * nUltNeg, VPULL) },
    seconds: 0.3,
    check: (w) => {
      const br = w.brokenSummary()
      return br.some((b) => /ala/.test(b)) ? [`el ala cede en negativo por debajo de la carga última: ${br.join(', ')}`] : []
    },
  },
  {
    name: `negativo por encima del último (${(1.15 * nUltNeg).toFixed(1)} g)`,
    start: { height: 300, vel: new Vector3(VPULL, 0, 0), pitch: pitchFor(1.15 * nUltNeg, VPULL), omegaBody: pullRate(1.15 * nUltNeg, VPULL) },
    seconds: 1.5,
    check: (w, log) => {
      const e: string[] = []
      if (!log.first.some((id) => /^wing/.test(id))) e.push(`ningún ala cede en negativo (roto: ${w.brokenSummary().join(', ') || 'nada'})`)
      return e
    },
  },
  {
    name: 'toma muy dura a 5 m/s: algo cede (el tren, el botalón o la cúpula)',
    start: { height: REST.height + 0.05, vel: new Vector3(20, -5, 0), pitch: REST.pitch },
    seconds: 2,
    check: (w) => (w.brokenSummary().length ? [] : ['una toma de 5 m/s no rompe nada']),
  },
  {
    name: 'rotura en vuelo: el ala suelta cae planeando y girando',
    start: { height: 400, vel: new Vector3(VPULL, 0, 0), pitch: pitchFor(1.2 * nUlt, VPULL), omegaBody: pullRate(1.2 * nUlt, VPULL), preBreak: ['wingR0'] },
    seconds: 4,
    check: (w, log) => {
      const e: string[] = []
      // un sólido de 95 kg sin aire caería a 39 m/s en 4 s; un ala suelta revolotea y baja mucho más despacio
      if (log.wingVy < -25) e.push(`el ala suelta cae como una piedra: ${log.wingVy.toFixed(1)} m/s`)
      if (log.wingTurn < 1) e.push(`el ala suelta no se revuelve: gira ${log.wingTurn.toFixed(2)} rad en total`)
      return e
    },
  },
  {
    name: 'ala izquierda contra la copa de un árbol a 25 m/s',
    start: { height: 4, vel: new Vector3(25, -0.5, 0), pitch: pitchFor(1, 25) },
    seconds: 2,
    tree: [6, 4.5, -5.5, 3],
    check: (w) => (wingBroken(w, 'wingL0') || wingBroken(w, 'wingL1') ? [] : [`el ala atraviesa la copa sin romperse (roto: ${w.brokenSummary().join(', ') || 'nada'})`]),
  },
  {
    name: 'ala izquierda contra un tronco a 20 m/s',
    start: { height: 2.5, vel: new Vector3(20, 0, 0), pitch: pitchFor(1, 20) },
    seconds: 2,
    trunk: [6, -3.5, 0.3],
    check: (w) => (wingBroken(w, 'wingL0') || wingBroken(w, 'wingL1') ? [] : [`el ala pasa el tronco sin romperse (roto: ${w.brokenSummary().join(', ') || 'nada'})`]),
  },
  {
    name: 'morro contra el suelo a 30 m/s (picado 40°)',
    start: { pitch: -40, vel: new Vector3(30 * Math.cos(40 * DEG), -30 * Math.sin(40 * DEG), 0), height: 3.2 },
    seconds: 4,
    check: (w) => {
      const e: string[] = []
      const br = w.brokenSummary()
      if (br.length < 2) e.push(`un picado de 30 m/s apenas rompe nada: ${br.join(', ') || 'nada'}`)
      if (w.peakSeatG < 15) e.push(`deceleración en cabina sospechosamente baja: ${w.peakSeatG.toFixed(0)} g`)
      return e
    },
  },
]

/** Prisma de ocho caras de radio r en (x, z), de 0 a 8 m (como CrashSystem.withTrunks). */
function trunkTris(x: number, z: number, r: number): Float32Array {
  const out: number[] = []
  for (let i = 0; i < 8; i++) {
    const a0 = (i / 8) * 2 * Math.PI
    const a1 = ((i + 1) / 8) * 2 * Math.PI
    const xa = x + Math.cos(a0) * r
    const za = z + Math.sin(a0) * r
    const xb = x + Math.cos(a1) * r
    const zb = z + Math.sin(a1) * r
    out.push(xa, -0.5, za, xb, -0.5, zb, xb, 8, zb, xa, -0.5, za, xb, 8, zb, xa, 8, za)
  }
  return new Float32Array(out)
}

async function main(): Promise<void> {
  await loadRapier()
  const only = process.argv.slice(2).find((a) => !a.includes('='))
  console.log(
    `${AF.id}: ${MASS.toFixed(0)} kg, ala expuesta ${EXPOSED.toFixed(1)} m², rotura en la raíz ${(st.root[0] / 1000).toFixed(1)} kN·m arriba / ${(st.root[1] / 1000).toFixed(1)} abajo, ` +
      `en el corte ${(st.cut[0] / 1000).toFixed(1)} / ${(st.cut[1] / 1000).toFixed(1)}`,
  )
  let fails = 0
  for (const sc of scenarios) {
    if (only && !sc.name.includes(only)) continue
    const w = new Wreck(startFor(sc.start))
    w.setGround(() => 0, 0, 0)
    if (sc.tree) {
      const [tx, ty, tz, tr] = sc.tree
      w.foliage = (p) => (p.x - tx) ** 2 + (p.y - ty) ** 2 + (p.z - tz) ** 2 < tr * tr
    }
    if (sc.trunk) w.setObstacles(trunkTris(sc.trunk[0], sc.trunk[1], sc.trunk[2]), 0, 0)
    const log: Log = { vy: [], first: [], t: 0, wingVy: 0, wingTurn: 0 }
    const wv = new Vector3()
    const wo = new Vector3()
    const ke0 = w.kinetic()
    const pe0 = MASS * G * (startFor(sc.start).pos.y + 5)
    const n = Math.round(sc.seconds / WRECK_DT)
    const v = new Vector3()
    let energyErr = ''
    let kePrev = ke0
    let jump = { dE: 0, t: 0 }
    for (let i = 0; i < n; i++) {
      w.step()
      w.impacts.length = 0
      for (const b of w.breaks) { log.first.push(b.id); if (process.env.VERBOSE) console.log(`      t=${(i * WRECK_DT).toFixed(3)} ${b.id} ×${b.ratio.toFixed(2)}`) }
      w.breaks.length = 0
      const ke = w.kinetic()
      if (ke - kePrev > jump.dE) jump = { dE: ke - kePrev, t: i * WRECK_DT }
      kePrev = ke
      if (!w.sameBody('wingR0', 'pod')) {
        w.partVelocity('wingR0', wv, wo)
        log.wingVy = wv.y
        log.wingTurn += wo.length() * WRECK_DT
      }
      if (i % 24 === 0) {
        w.partVelocity('pod', v)
        log.vy.push(v.y)
        if (ke > ke0 + pe0 + 3000 && !energyErr) energyErr = `la energía crece: ${(ke / 1000).toFixed(1)} kJ (inicial ${(ke0 / 1000).toFixed(1)} kJ) en t=${(i * WRECK_DT).toFixed(2)} s`
      }
    }
    const errs = sc.check(w, log)
    if (energyErr) errs.push(energyErr)
    if (jump.dE > 6000) errs.push(`salto de energía de ${(jump.dE / 1000).toFixed(1)} kJ en un paso (t=${jump.t.toFixed(3)} s)`)
    console.log(`${errs.length ? '✗' : '✓'} ${sc.name}`)
    console.log(`    roto: ${w.brokenSummary().join(', ') || 'nada'}${log.first.length ? ` · orden: ${log.first.join(' → ')}` : ''}`)
    console.log(`    pico en asiento ${w.peakSeatG.toFixed(1)} g · sólidos ${w.bodyCount()} · vy final ${log.vy[log.vy.length - 1].toFixed(2)} m/s`)
    for (const e of errs) console.log(`    ✗ ${e}`)
    if (errs.length) fails++
    w.dispose()
  }
  // el modelo de vuelo decide qué ala cede primero: al meter alabeo a la derecha en un tirón, la izquierda
  // (alerón abajo) es la que más flexa mientras el alabeo arranca (en un alabeo ya establecido el
  // amortiguamiento iguala las dos: el caso de la norma es el del arranque)
  if (!only || 'alabeo'.includes(only)) {
    for (const roll of [1, -1]) {
      const ac = make(AF, {}, AF.mtow, true)
      ac.placeInAir(0, 500, 0, 0, 160 / 3.6)
      const ctl = defaultControls()
      ctl.pitch = 0.6
      ctl.roll = roll
      const env = calmEnv(RHO)
      ctl.roll = 0
      for (let i = 0; i < Math.round(0.4 / DT); i++) ac.step(DT, ctl, env)
      ctl.roll = roll
      for (let i = 0; i < Math.round(0.12 / DT); i++) ac.step(DT, ctl, env)
      const [l, r] = (ac as unknown as { rootBend: number[] }).rootBend
      const want = roll > 0 ? l > r : r > l
      console.log(`${want ? '✓' : '✗'} tirón con alabeo a la ${roll > 0 ? 'derecha' : 'izquierda'}: flexión izquierda ${(l / 1000).toFixed(1)} kN·m, derecha ${(r / 1000).toFixed(1)}`)
      if (!want) fails++
    }
  }
  console.log(fails ? `\n${fails} escenario(s) con problemas` : '\nTodo correcto')
  process.exitCode = fails ? 1 : 0
}

void main()
