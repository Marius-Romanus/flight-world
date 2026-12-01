// Apoyos del aparato en el suelo: ruedas, patines, quillas de flotadores y los puntos de la célula
// que no deben tocarlo. Común a todas las familias (lo usan el autogiro y el planeador).
//
// Cada punto de contacto es un muelle con amortiguador a lo largo de la normal del terreno, más el
// rozamiento que le toca: una rueda rueda a lo largo y agarra de lado (modelo de cerdas, con
// rozamiento estático de verdad), un patín o la estructura rozan igual en todas direcciones.
//
// Marco del cuerpo: x adelante, y arriba, z derecha; origen en el CG.

import { Matrix3, Quaternion, Vector3 } from 'three'
import type { CrashInfo, Environment } from './flight.ts'

/** `keel`: quilla de un flotador (en tierra patina; un golpe fuerte rompe los montantes) */
export type ContactKind = 'wheel' | 'nose' | 'tailwheel' | 'skid' | 'crash' | 'keel'

export interface Contact {
  name: string
  kind: ContactKind
  /** respecto al CG */
  r: Vector3
  /** rueda anfibia o retráctil: lo que sube al recoger el tren (m); 0: fija */
  retract: number
  k: number
  c: number
  wasInContact: boolean
  force: number
  /** deformación del neumático (m) a lo largo de la rueda y de lado (adherencia) */
  sf: number
  sl: number
}

export function makeContact(name: string, kind: ContactKind, r: Vector3, k: number, c: number, retract = 0): Contact {
  return { name, kind, r, retract, k, c, wasInContact: false, force: 0, sf: 0, sl: 0 }
}

/** El aparato visto por sus apoyos. */
export interface ContactHost {
  readonly pos: Vector3
  readonly vel: Vector3
  readonly quat: Quaternion
  readonly omega: Vector3
  onGround: boolean
  /** fuerza máxima de impacto en el último paso */
  hardness: number
  /** velocidad de rodadura en suelo (m/s), para el sonido */
  wheelRolling: number
  /** tren que se recoge: 1 abajo … 0 recogido */
  gearPos: number
  /** giro de la rueda de morro (rad) */
  noseSteer: number
  crash: CrashInfo | null
}

export interface ContactRules {
  /** rueda de cola: grados de giro con los pedales a fondo (0 = loca: apenas sujeta de lado) */
  tailWheelSteer: number
  /** patín de cola en vez de rueda: no rueda, roza a lo largo y se clava de lado */
  tailSkid: boolean
  /** rozamiento que añaden los frenos a fondo (sobre 0.025 de rodadura) y freno pedido 0..1 */
  brakeMu: number
  brake: number
  /** primer contacto de un punto con el suelo: pone `host.crash` si algo se rompe */
  impact(c: Contact, impact: number, pv: Vector3): void
}

const _r = new Vector3()
const _n = new Vector3()
const _v2 = new Vector3()
const _v3 = new Vector3()
const _v4 = new Vector3()
const _tmpV = new Vector3()
const _skA = new Vector3()
const _skS = new Vector3()

/**
 * Fuerzas de los apoyos en un paso: suma la fuerza (mundo) a `F` y el momento (cuerpo, respecto al
 * CG) a `M`, y deja en el aparato si apoya, con qué dureza ha tocado y a cuánto ruedan las ruedas.
 * `matT`: mundo → cuerpo (la traspuesta de la matriz de giro de `host.quat`).
 * Devuelve true si un golpe ha roto algo (`host.crash` queda puesto): el paso se acaba ahí.
 */
export function stepContacts(host: ContactHost, contacts: Contact[], env: Environment, rules: ContactRules, matT: Matrix3, dt: number, F: Vector3, M: Vector3): boolean {
  const q = host.quat
  for (const c of contacts) {
    _r.copy(c.r)
    // (rueda anfibia a medio recoger: más arriba; recogida del todo, dentro del flotador)
    if (c.retract > 0) {
      if (host.gearPos < 0.05) {
        c.wasInContact = false
        c.force = 0
        c.sf = c.sl = 0
        continue
      }
      _r.y += c.retract * (1 - host.gearPos)
    }
    const rw = _r.applyQuaternion(q)
    const px = host.pos.x + rw.x
    const py = host.pos.y + rw.y
    const pz = host.pos.z + rw.z
    // (en el agua se apoya en el fondo, la profundidad por debajo de la superficie)
    const wd = env.ground.waterDepth ? env.ground.waterDepth(px, pz) : 0
    const gy = env.ground.heightAt(px, pz, _n) - (wd > 0 ? wd : 0)
    // penetración a lo largo de la normal
    const depth = (gy - py) * _n.y
    if (depth <= 0) {
      c.wasInContact = false
      c.force = 0
      c.sf = c.sl = 0
      continue
    }
    // velocidad del punto (mundo)
    const pv = _tmpV.copy(host.omega).cross(c.r).applyQuaternion(q).add(host.vel)
    const vn = pv.dot(_n)
    if (!c.wasInContact) {
      const impact = -vn
      host.hardness = Math.max(host.hardness, impact)
      rules.impact(c, impact, pv)
      if (host.crash) return true
    }
    c.wasInContact = true
    let Fn = c.k * Math.min(depth, 0.4) - c.c * vn
    if (Fn < 0) Fn = 0
    c.force = Fn
    // fricción
    const fx = _v2.set(0, 0, 0)
    // patín de cola en vez de rueda (Cierva C.19): el apoyo trasero no rueda, roza en todas direcciones
    const skidTail = c.kind === 'tailwheel' && rules.tailSkid === true
    if ((c.kind === 'wheel' || c.kind === 'nose' || c.kind === 'tailwheel') && !skidTail) {
      host.onGround = true
      // la rueda de cola gira al revés que los pedales (para llevar el morro a la derecha
      // la cola va a la izquierda); si es loca, apenas sujeta de lado
      const tw = c.kind === 'tailwheel'
      const twSteer = rules.tailWheelSteer
      const steer = c.kind === 'nose' ? host.noseSteer : tw ? (-host.noseSteer * twSteer) / 22 : 0
      const dir = _v3.set(Math.cos(steer), 0, Math.sin(steer)).applyQuaternion(q)
      dir.addScaledVector(_n, -dir.dot(_n)).normalize()
      const lat = _v4.crossVectors(_n, dir)
      const vf = pv.dot(dir)
      const vl = pv.dot(lat)
      // rodadura (y freno en las principales) a lo largo de la rueda; agarre de lado
      // (pista mojada o con nieve: `env.grip` < 1 baja la frenada y el agarre lateral)
      const wet = env.grip ?? 1
      const muF = c.kind === 'nose' || tw ? 0.025 : 0.025 + rules.brakeMu * wet * Math.max(0, Math.min(1, rules.brake))
      const muL = (tw && twSteer === 0 ? 0.12 : 0.75) * wet
      const Ff = grip(c.sf, vf, muF * Fn, Fn, dt)
      c.sf = _grip.s
      const Fl = grip(c.sl, vl, muL * Fn, Fn, dt)
      c.sl = _grip.s
      fx.addScaledVector(dir, Ff).addScaledVector(lat, Fl)
      host.wheelRolling = Math.max(host.wheelRolling, Math.abs(vf))
    } else {
      // patín / estructura: fricción isotrópica
      const tang = _v3.copy(pv).addScaledVector(_n, -vn)
      const vt = tang.length()
      // (quilla de aluminio de un flotador sobre el suelo: patina como un trineo)
      const mu = c.kind === 'skid' ? 0.45 : c.kind === 'keel' ? 0.4 : 0.6
      if (skidTail) {
        // patín de cola: a lo largo resbala (más en mojado o con nieve), de lado se clava como una quilla
        const along = _skA.set(1, 0, 0).applyQuaternion(q)
        along.addScaledVector(_n, -along.dot(_n)).normalize()
        const va = tang.dot(along)
        const side = _skS.copy(tang).addScaledVector(along, -va)
        const vs = side.length()
        fx.addScaledVector(along, -0.35 * (env.grip ?? 1) * Fn * Math.tanh(va / 0.2))
        if (vs > 1e-4) fx.addScaledVector(side, (-0.6 * Fn * Math.tanh(vs / 0.2)) / vs)
      } else if (vt > 1e-4) fx.addScaledVector(tang, (-mu * Fn * Math.tanh(vt / 0.2)) / vt)
      if (c.kind === 'skid' || c.kind === 'keel' || skidTail) host.onGround = true
    }
    fx.addScaledVector(_n, Fn)
    F.add(fx)
    _v3.copy(fx).applyMatrix3(matT)
    M.add(_v4.crossVectors(c.r, _v3))
  }
  return false
}

// Adherencia de las ruedas (modelo de cerdas): mientras la fuerza no pasa de μ·N, el neumático
// se queda pegado al suelo y solo se deforma unos milímetros (rigidez y amortiguación
// proporcionales a la carga); al pasar de μ·N desliza con μ·N. Así el freno y el agarre de
// lado sujetan de verdad: con un rozamiento que solo depende de la velocidad (el de antes,
// μ·N·tanh(v/v₀)) no hay rozamiento estático y el aparato parado se arrastraba y giraba poco
// a poco con el viento, el empuje al ralentí o la reacción del prerrotador, aun frenado.
const GRIP_K = 60 // 1/m: con μ = 0.75 desliza a 1.25 cm de deformación
const GRIP_C = 4 // s/m
const _grip = { s: 0 }

/** Fuerza de rozamiento en un eje de la rueda (deja la nueva deformación en `_grip.s`). */
function grip(s: number, v: number, cap: number, fn: number, dt: number): number {
  if (fn <= 0) {
    _grip.s = 0
    return 0
  }
  s += v * dt
  let f = -GRIP_K * fn * s - GRIP_C * fn * v
  if (Math.abs(f) > cap) {
    // desliza: el neumático se queda en la deformación que da justo μ·N
    f = Math.sign(f) * cap
    s = -f / (GRIP_K * fn)
  }
  _grip.s = s
  return f
}
