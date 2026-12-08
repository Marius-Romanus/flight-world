// Piloto y utilidades de los bancos de pruebas del planeador (tools/glider-validate.ts,
// tools/glider-launch.ts, tools/glider-thermal.ts). Sin navegador: aire en calma o el que ponga cada banco.

import { Vector3 } from 'three'
import { defaultControls, type Controls } from '../src/core/sim/controls.ts'
import type { Environment } from '../src/core/sim/flight.ts'
import { Glider } from '../src/families/glider/sim/glider.ts'
import { GLIDER_AIRFRAMES, type GliderAirframe } from '../src/families/glider/sim/airframes.ts'

export const DT = 1 / 240
export const DEG = Math.PI / 180
export const G = 9.80665
export const RHO0 = 1.225

export const flat = { heightAt: (_x: number, _z: number, n: Vector3) => (n.set(0, 1, 0), 0) }

export function calmEnv(rho = RHO0): Environment {
  return { rho, wind: new Vector3(), ground: flat }
}

/** Argumentos: af=<id>, clave=valor (ajustes de `Glider.tune`) y nombres de sección. */
export function parseArgs(): { af: GliderAirframe; tune: Record<string, number>; want: (s: string) => boolean; verbose: boolean } {
  const tune: Record<string, number> = {}
  const sections = new Set<string>()
  let af = GLIDER_AIRFRAMES.ask21
  let verbose = false
  for (const a of process.argv.slice(2)) {
    const f = a.match(/^af=(\w+)$/)
    const m = a.match(/^(\w+)=(-?[\d.]+)$/)
    if (f) {
      if (!(f[1] in GLIDER_AIRFRAMES)) throw new Error(`planeador desconocido: ${f[1]} (${Object.keys(GLIDER_AIRFRAMES).join(', ')})`)
      af = GLIDER_AIRFRAMES[f[1]]
    } else if (m) tune[m[1]] = Number(m[2])
    else if (a === '-v') verbose = true
    else sections.add(a)
  }
  return { af, tune, want: (s) => sections.size === 0 || sections.has(s), verbose }
}

/**
 * Planeador con la masa pedida (kg): el piloto solo o los dos (`dual`), y el resto como lastre en el
 * centro de gravedad. En un velero con lastre de agua, `dual` es «con agua»: lo que falta hasta la
 * masa pedida va en los depósitos de las alas (lo que quepa).
 */
export function make(af: GliderAirframe, tune: Record<string, number>, massKg?: number, dual = false): Glider {
  const ac = new Glider(af)
  ac.setLoad(dual)
  // un velero que no llega a la masa pedida (las del banco del lanzamiento son las del ASK 21) vuela con
  // la suya: el piloto solo o, en el caso «con dos», con el agua que quepa hasta su masa máxima
  if (massKg !== undefined && massKg > af.mtow) {
    if (!overMtowTold.has(massKg)) console.log(`       (${af.id}: ${massKg} kg pasan de su masa máxima; vuela con ${dual ? af.mtow : Math.round(ac.mass)} kg${dual && af.water ? ', con agua' : ''})`)
    overMtowTold.add(massKg)
    massKg = dual ? af.mtow : undefined
  }
  if (dual && af.water && massKg !== undefined) ac.setWater(massKg - ac.mass)
  for (const [k, v] of Object.entries(tune)) {
    if (k in ac.tune) (ac.tune as Record<string, number>)[k] = v
    else throw new Error(`clave desconocida: ${k} (${Object.keys(ac.tune).join(', ')})`)
  }
  if (massKg !== undefined) ac.mass = massKg
  return ac
}

const overMtowTold = new Set<number>()
const _e = new Vector3()

/** Actitud: cabeceo, alabeo (+ a la derecha) y rumbo (rad). */
export function attitude(ac: Glider): { pitch: number; roll: number; heading: number } {
  const fwd = _e.set(1, 0, 0).applyQuaternion(ac.quat)
  const pitch = Math.asin(Math.max(-1, Math.min(1, fwd.y)))
  const heading = Math.atan2(fwd.x, -fwd.z)
  const ry = _e.set(0, 0, 1).applyQuaternion(ac.quat).y
  const uy = _e.set(0, 1, 0).applyQuaternion(ac.quat).y
  return { pitch, roll: Math.atan2(-ry, uy), heading }
}

export interface PilotTarget {
  /** velocidad indicada (km/h) que se busca con la palanca; o palanca fija si se da `stick`; o un asiento (rad) si se da `theta` */
  kmh?: number
  stick?: number
  theta?: number
  /** alabeo (°) que se mantiene con los alerones; o alabeo libre si `roll` se da */
  bank?: number
  roll?: number
  airbrake?: number
  /** pedales fijos; si falta, el piloto centra la bola */
  yaw?: number
  /** cede la palanca en cuanto parte del ala entra en pérdida (lo que hace un piloto al notar el bataneo) */
  ease?: boolean
  /** posición de la palanca de flaps (índice); si falta, la que lleve */
  flap?: number
  /** en `steady`, con tren retráctil: lo deja fuera (si falta, lo recoge) */
  gearDown?: boolean
}

/**
 * Piloto de pruebas: lleva la velocidad con la palanca (PI sobre la velocidad con amortiguación de
 * cabeceo), el alabeo con los alerones y la bola con los pedales.
 */
export class TestPilot {
  readonly ctl: Controls = defaultControls()
  private vInt = 0
  private thInt = 0
  private rInt = 0
  step(dt: number, ac: Glider, tg: PilotTarget): Controls {
    const c = this.ctl
    const at = attitude(ac)
    if (tg.flap !== undefined && ac.flapNotch !== tg.flap) ac.setFlap(tg.flap)
    if (tg.stick !== undefined) c.pitch = tg.stick
    else if (tg.theta !== undefined) {
      const te = tg.theta - at.pitch
      this.thInt = Math.max(-1.5, Math.min(1.5, this.thInt + te * dt))
      c.pitch = Math.max(-1, Math.min(1, 4 * te + 1.5 * this.thInt - 1.2 * ac.omega.z))
    } else if (tg.kmh !== undefined) {
      // lazo exterior: la velocidad pide un asiento (va deprisa → morro arriba); interior: la palanca lo da
      const err = ac.ias - tg.kmh / 3.6
      this.vInt = Math.max(-80, Math.min(80, this.vInt + err * dt))
      const thetaCmd = Math.max(-0.7, Math.min(0.5, 0.03 * err + 0.006 * this.vInt))
      const te = thetaCmd - at.pitch
      this.thInt = Math.max(-1.5, Math.min(1.5, this.thInt + te * dt))
      c.pitch = Math.max(-1, Math.min(1, 4 * te + 1.5 * this.thInt - 1.2 * ac.omega.z))
      if (tg.ease && ac.stallFraction > 0.03) {
        c.pitch -= 4 * (ac.stallFraction - 0.03)
        this.vInt = Math.min(this.vInt, 0)
      }
    }
    if (tg.roll !== undefined) c.roll = tg.roll
    else {
      // (con integral: en viraje el ala de fuera vuela más deprisa y hay que sujetar el alabeo con alerón contrario)
      const be = (tg.bank ?? 0) * DEG - at.roll
      // (el integrador solo trabaja cerca del alabeo pedido: metiendo el viraje se cargaba y se pasaba)
      if (Math.abs(be) < 8 * DEG) this.rInt = Math.max(-0.6, Math.min(0.6, this.rInt + 0.8 * be * dt))
      c.roll = Math.max(-1, Math.min(1, 2.5 * be + this.rInt - 1.2 * ac.omega.x))
    }
    if (tg.yaw !== undefined) c.yaw = tg.yaw
    else c.yaw = Math.max(-1, Math.min(1, 3.5 * ac.beta + 0.6 * ac.omega.y))
    c.airbrake = tg.airbrake ?? 0
    c.wheelBrake = 0
    return c
  }
}

export interface Steady {
  kmh: number
  sink: number
  ld: number
  pitch: number
  stick: number
  cl: number
  g: number
  bank: number
  crash: string
}

/** Planeo estabilizado a una velocidad (o con una palanca fija): medias de los últimos `win` segundos. */
export function steady(ac: Glider, env: Environment, tg: PilotTarget, secs = 70, win = 20, v0?: number): Steady {
  ac.placeInAir(0, 3000, 0, 90, (v0 ?? tg.kmh ?? 95) / 3.6)
  if (ac.af.retractGear) ac.setGear(tg.gearDown === true, true)
  if (tg.flap !== undefined) ac.setFlap(tg.flap, true)
  const p = new TestPilot()
  let n = 0
  const acc = { kmh: 0, sink: 0, pitch: 0, stick: 0, cl: 0, g: 0, bank: 0, gs: 0 }
  const steps = Math.round(secs / DT)
  // el viraje se mete poco a poco (10° por segundo), como lo hace un piloto: de golpe, con el centrado
  // retrasado, se pasa de alabeo y acaba con medio ala en pérdida
  const ramp: PilotTarget = { ...tg }
  for (let i = 0; i < steps && !ac.crash; i++) {
    if (tg.bank !== undefined) {
      ramp.bank = Math.sign(tg.bank) * Math.min(Math.abs(tg.bank), 10 * i * DT)
      ramp.ease = true
    }
    ac.step(DT, p.step(DT, ac, ramp), env)
    if (i * DT >= secs - win) {
      const at = attitude(ac)
      acc.kmh += ac.ias * 3.6
      acc.sink += -ac.vs
      acc.pitch += at.pitch / DEG
      acc.stick += p.ctl.pitch
      acc.cl += ac.wingCL
      acc.g += ac.gLoad
      acc.bank += at.roll / DEG
      acc.gs += ac.tas
      n++
    }
  }
  n = Math.max(1, n)
  const tas = acc.gs / n
  const sink = acc.sink / n
  return { kmh: acc.kmh / n, sink, ld: Math.sqrt(Math.max(0, tas * tas - sink * sink)) / Math.max(sink, 1e-3), pitch: acc.pitch / n, stick: acc.stick / n, cl: acc.cl / n, g: acc.g / n, bank: acc.bank / n, crash: ac.crash?.title ?? '' }
}

let fails = 0
export function check(ok: boolean, text: string): void {
  if (!ok) fails++
  console.log(`${ok ? ' OK  ' : 'FALLA'} ${text}`)
}
export function report(name: string): void {
  console.log(fails ? `\n${name}: ${fails} comprobación(es) fuera de margen.` : `\n${name}: todo dentro de margen.`)
  process.exitCode = fails ? 1 : 0
}
export const within = (x: number, lo: number, hi: number): boolean => x >= lo && x <= hi
export const f1 = (x: number): string => x.toFixed(1)
export const f2 = (x: number): string => x.toFixed(2)
