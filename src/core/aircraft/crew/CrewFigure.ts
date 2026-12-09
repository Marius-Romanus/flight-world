// Un tripulante sentado: la persona del GLB (CrewLibrary.ts) colocada en un asiento del aparato y movida
// por cinemática inversa. El asiento lo da el maniquí que cada modelo trae horneado (blender/pilot.py):
// cadera, ojo, hombros, codos, rodillas… El tronco se recuesta lo que haga falta para que los ojos queden
// EXACTAMENTE en el punto de vista del asiento, con la cabeza derecha; brazos y piernas son cadenas de dos
// huesos hacia la muñeca y el tobillo que se les piden, la mano se orienta sola y los dedos se cierran.
//
// Ejes (los de la escena del aparato y los del GLB de la persona): +X morro, +Y arriba, +Z derecha.

import { Bone, DoubleSide, Material, Matrix4, Mesh, MeshBasicMaterial, MeshStandardMaterial, Object3D, Quaternion, Vector3, type Texture } from 'three'
import { clone as cloneSkinned } from 'three/examples/jsm/utils/SkeletonUtils.js'
import { LIGHT_LAYER, OVERLAY_LAYER, keepAlpha } from '../../render/Graphics.ts'
import type { CrewAsset, Outfit } from './CrewLibrary.ts'

const DEG = Math.PI / 180
export type Side = 'l' | 'r'
export const SIDES: Side[] = ['l', 'r']
const FINGERS = ['index', 'middle', 'ring', 'pinky'] as const
/** cierre de cada falange en la postura del GLB (blender/build_crew.py, FINGER_CURL) */
const BIND_CURL = [22 * DEG, 26 * DEG, 18 * DEG]
/** el codo junto al cuerpo (`elbowOut`): cuánto hacia atrás del tronco y hacia la cadera, por cada uno afuera */
const ELBOW_BACK = 0.6
const ELBOW_DOWN = 0.2
const _p1 = new Vector3()
const _p2 = new Vector3()
const _z = new Vector3(0, 0, 1)
/** lo más que se dejan caer las falanges sobre lo que se apoyan (grados) */
const LIE_MAX = [25, 30, 20]
/** cierre de cada falange con la mano abierta (grados): el dedo recto, no doblado hacia atrás */
const OPEN = [8, 10, 5]
/** medio grueso de un dedo (m): lo que se queda la articulación fuera de lo que agarra */
const FINGER_R = 0.009
const _wc = new Vector3()
const _f = new Vector3()
const _g = new Vector3()
const _h = new Vector3()
/** nodos de la persona que se ocultan cuando se mira desde sus ojos */
const HEAD_PARTS = /^(head|hair|hair_flat|eyes|gear_\w+)$/
/** tocados que tapan el pelo, y los que lo aplastan (con ellos se ve `hair_flat` en vez de `hair`) */
const COVERS_HAIR = /^(helmet|leather|full)$/
const PRESSES_HAIR = /^(cap|sunhat)$/

/** Articulaciones del maniquí de un lado del asiento (escena del aparato); null = el modelo no la trae. */
export interface SeatSide {
  shoulder: Vector3 | null
  elbow: Vector3 | null
  wrist: Vector3 | null
  knee: Vector3 | null
  ankle: Vector3 | null
}
export interface Seat {
  /** punto medio de las caderas y punto de vista */
  hip: Vector3
  eye: Vector3
  /** inclinación del respaldo (rad, 0 = vertical) */
  back: number
  l: SeatSide
  r: SeatSide
}

/** Lo que se pide a una mano en un fotograma (escena del aparato). */
export interface HandGoal {
  /** muñeca */
  pos: Vector3
  /** hacia dónde apuntan los dedos y hacia dónde mira la palma */
  fwd: Vector3
  palm: Vector3
  /** cierre de los dedos (0 extendidos … 1 puño), del índice aparte y del pulgar */
  curl: number
  index: number
  thumb: number
  /** el mango que rodean los dedos (centro y eje en la escena del aparato, radio; r = 0: ninguno): cada falange
   * se cierra lo pedido o hasta tocarlo, no más (con un puño fijo, en los mangos gruesos atravesaban el mango) */
  wrap: { c: Vector3; axis: Vector3; r: number; h: number; lie?: boolean }
  /** el codo: 0 hacia donde lo tiene el maniquí del asiento (pensado para su mando), 1 junto al cuerpo, abajo,
   * atrás y afuera, como se lleva la mano a una palanca del costado */
  elbowOut: number
  /** separación de los dedos: 1 la del modelo (abiertos en abanico), 0 juntos */
  spread: number
}
/** Lo que se pide a un pie: tobillo, dirección de la suela (talón → punta) y su normal hacia arriba. */
export interface FootGoal {
  ankle: Vector3
  sole: Vector3
  up: Vector3
}

interface Limb {
  up: Bone
  lo: Bone
  end: Bone
  l1: number
  l2: number
  d1: Vector3
  d2: Vector3
  hinge: Vector3
  upQ: Quaternion
  loQ: Quaternion
  endQ: Quaternion
}
interface HandRig {
  /** dedos hacia delante, pulgar hacia arriba y signo de la palma en la postura del GLB */
  f0: Vector3
  a0: Vector3
  sgn: number
  /** dónde pasa el eje de lo que se agarra, respecto a la muñeca: a lo largo de los dedos y hacia el pulgar */
  gripF: number
  gripA: number
  fingers: { bone: Bone; rest: Quaternion; axis: Vector3 }[][]
  /** por dedo: eje (en el nudillo) y ángulo con que se abre respecto al corazón */
  splay: { axis: Vector3; angle: number }[]
  thumb: { bone: Bone; rest: Quaternion; axis: Vector3 }[]
  clav: Bone
  clavQ: Quaternion
}

const _m = new Matrix4()
const _m2 = new Matrix4()
const _q = new Quaternion()
const _q2 = new Quaternion()
const _q3 = new Quaternion()
const _lq = new Quaternion()
const _a = new Vector3()
const _b = new Vector3()
const _c = new Vector3()
const _d = new Vector3()
const _e = new Vector3()
const _j = new Vector3()
const _w = new Vector3()
const _s = new Vector3()
const _bx = new Vector3()
const _by = new Vector3()
const _bz = new Vector3()
const ZAXIS = new Vector3(0, 0, 1)

/** Giro cuya X es `d` e Y es `n` (hecha perpendicular a `d`). */
function basis(d: Vector3, n: Vector3, out: Quaternion): Quaternion {
  // (vectores propios: `d` y `n` pueden ser los temporales de quien llama)
  const x = _bx.copy(d).normalize()
  const y = _by.copy(n).addScaledVector(x, -n.dot(x))
  if (y.lengthSq() < 1e-12) y.set(0, 1, 0).addScaledVector(x, -x.y)
  y.normalize()
  const z = _bz.crossVectors(x, y)
  return out.setFromRotationMatrix(_m2.makeBasis(x, y, z))
}

/** Giro que lleva la terna (d0, n0) a la (d1, n1). */
function fromTo(d0: Vector3, n0: Vector3, d1: Vector3, n1: Vector3, out: Quaternion): Quaternion {
  basis(d0, n0, _q3).invert()
  return basis(d1, n1, out).multiply(_q3)
}

export class CrewFigure {
  /** raíz de la figura: se cuelga de la escena del aparato, en la cadera del asiento */
  readonly root: Object3D
  readonly woman: boolean
  private readonly bones = new Map<string, Bone>()
  private readonly parts = new Map<string, Object3D>()
  private readonly mats: Material[] = []
  private first = false
  private shirtColor: number | null = null
  private readonly offset = new Vector3()
  /** tronco y cuello tal como quedaron al sentarse, para inclinarlos después (`setLean`) */
  private torso: { pelvis: Bone; neck: Bone; head: Bone; pelvisQ: Quaternion; neckQ: Quaternion; headQ: Quaternion; leanA: number; neckA: number; extra: number; twist: number; spine: { bone: Bone; rest: Quaternion }[]; spineLean: number } | null = null
  /** hombros con el tronco sin inclinar, en la escena del aparato */
  readonly shoulderRest: Record<Side, Vector3> = { l: new Vector3(), r: new Vector3() }
  private readonly arm: Record<Side, Limb>
  private readonly leg: Record<Side, Limb>
  private readonly hand: Record<Side, HandRig>
  /** hueso que retuerce el antebrazo hacia la muñeca (`lowerarm_twist_<lado>`) y su eje, el del antebrazo */
  private readonly twist: Record<Side, { bone: Bone; rest: Quaternion; axis: Vector3 } | null>
  private readonly soleDir: Record<Side, Vector3>
  private readonly soleUp: Record<Side, Vector3>
  /** apoyo del metatarso respecto al tobillo, a lo largo de la suela y de su normal */
  readonly ball: Record<Side, { f: number; u: number }>
  /** lo que sobresale el muslo vestido por encima de la línea de la cadera a la rodilla, a medio muslo */
  readonly thighTop: Record<Side, number>
  /** grosor de la palma (de la articulación de la muñeca a la piel de la palma) */
  readonly palmDepth = 0.014
  /** de la muñeca a la yema del índice extendido */
  readonly fingerReach: number

  readonly outfit: Outfit
  readonly seat: Seat

  constructor(asset: CrewAsset, outfit: Outfit, seat: Seat) {
    this.outfit = outfit
    this.seat = seat
    this.root = cloneSkinned(asset.scene)
    this.root.name = 'crew_figure'
    this.woman = asset.measures.woman
    this.root.updateMatrixWorld(true)
    this.root.traverse((o) => {
      if ((o as Bone).isBone) this.bones.set(/^head_\d+$/.test(o.name) ? 'head' : o.name, o as Bone)
    })
    const rig = this.bone('Root').parent ?? this.root
    for (const o of [...rig.children, ...this.root.children]) {
      if ((o as Bone).isBone || o === rig) continue
      this.parts.set(o.name.replace(/^(head)_\d+$/, '$1'), o)
    }
    this.dress()
    const M = asset.measures
    const v = (a: [number, number, number]) => new Vector3(a[0], a[1], a[2])
    // --- brazos, piernas y manos, medidos en la postura del GLB
    const limb = (up: string, lo: string, end: string): Limb => {
      const [bu, bl, be] = [this.bone(up), this.bone(lo), this.bone(end)]
      const [p0, p1, p2] = [this.pos(bu, new Vector3()), this.pos(bl, new Vector3()), this.pos(be, new Vector3())]
      const d1 = p1.clone().sub(p0)
      const d2 = p2.clone().sub(p1)
      return {
        up: bu,
        lo: bl,
        end: be,
        l1: d1.length(),
        l2: d2.length(),
        hinge: new Vector3().crossVectors(d1, d2).normalize(),
        d1: d1.normalize(),
        d2: d2.normalize(),
        upQ: this.quat(bu, new Quaternion()),
        loQ: this.quat(bl, new Quaternion()),
        endQ: this.quat(be, new Quaternion()),
      }
    }
    this.arm = { l: limb('upperarm_l', 'lowerarm_l', 'hand_l'), r: limb('upperarm_r', 'lowerarm_r', 'hand_r') }
    this.leg = { l: limb('thigh_l', 'calf_l', 'foot_l'), r: limb('thigh_r', 'calf_r', 'foot_r') }
    const twist = (s: Side) => {
      const bone = this.bones.get(`lowerarm_twist_${s}`)
      return bone ? { bone, rest: bone.quaternion.clone(), axis: this.arm[s].d2.clone().applyQuaternion(this.quat(bone, new Quaternion()).invert()).normalize() } : null
    }
    this.twist = { l: twist('l'), r: twist('r') }
    this.soleDir = { l: v(M.sole.l.dir), r: v(M.sole.r.dir) }
    this.soleUp = { l: v(M.sole.l.up), r: v(M.sole.r.up) }
    const hands = {} as Record<Side, HandRig>
    const ball = {} as Record<Side, { f: number; u: number }>
    for (const s of SIDES) {
      const wr = this.pos(this.bone(`hand_${s}`), new Vector3())
      const idx = this.pos(this.bone(`index_01_${s}`), new Vector3())
      const pky = this.pos(this.bone(`pinky_01_${s}`), new Vector3())
      const mid = this.pos(this.bone(`middle_01_${s}`), new Vector3())
      const f0 = mid.clone().sub(wr).normalize()
      const a0 = idx.clone().sub(pky)
      a0.addScaledVector(f0, -a0.dot(f0)).normalize()
      const palm = v(M.palm[s])
      const sgn = Math.sign(new Vector3().crossVectors(f0, a0).dot(palm)) || 1
      const joint = (name: string, axis: Vector3) => {
        const bone = this.bone(name)
        return { bone, rest: bone.quaternion.clone(), axis: axis.clone().applyQuaternion(this.quat(bone, _q).invert()).normalize() }
      }
      const dirs = FINGERS.map((f) => {
        const d = this.pos(this.bone(`${f}_02_${s}`), new Vector3()).sub(this.pos(this.bone(`${f}_01_${s}`), _e))
        return d.addScaledVector(palm, -d.dot(palm)).normalize()
      })
      const fingers = FINGERS.map((f, i) => {
        const k = new Vector3().crossVectors(dirs[i], palm).normalize()
        return [1, 2, 3].map((n) => joint(`${f}_0${n}_${s}`, k))
      })
      const dm = dirs[FINGERS.indexOf('middle')]
      const splay = FINGERS.map((f, i) => {
        const angle = Math.atan2(new Vector3().crossVectors(dm, dirs[i]).dot(palm), dm.dot(dirs[i]))
        return { axis: palm.clone().applyQuaternion(this.quat(this.bone(`${f}_01_${s}`), _q).invert()).normalize(), angle }
      })
      // el pulgar se cierra hacia delante de la palma, por el lado del meñique
      const td = this.pos(this.bone(`thumb_02_${s}`), new Vector3()).sub(this.pos(this.bone(`thumb_01_${s}`), _e))
      const tg = palm.clone().multiplyScalar(0.6).addScaledVector(a0, -0.8).normalize()
      const tk = new Vector3().crossVectors(td, tg).normalize()
      const clav = this.bone(`clavicle_${s}`)
      hands[s] = {
        f0,
        a0,
        sgn,
        gripF: mid.clone().sub(wr).dot(f0) * 0.95,
        gripA: idx.clone().add(pky).multiplyScalar(0.5).sub(wr).dot(a0),
        fingers,
        splay,
        thumb: [1, 2, 3].map((n) => joint(`thumb_0${n}_${s}`, tk)),
        clav,
        clavQ: clav.quaternion.clone(),
      }
      const ank = this.pos(this.bone(`foot_${s}`), new Vector3())
      const b = v(M.sole[s].ball).sub(ank)
      ball[s] = { f: b.dot(this.soleDir[s]), u: b.dot(this.soleUp[s]) }
    }
    this.hand = hands
    this.ball = ball
    this.thighTop = { l: M.thigh?.l ?? 0.09, r: M.thigh?.r ?? 0.09 }
    const chainLen = ['hand_r', 'index_01_r', 'index_02_r', 'index_03_r'].map((n) => this.pos(this.bone(n), new Vector3()))
    this.fingerReach = chainLen[0].distanceTo(chainLen[1]) + chainLen[1].distanceTo(chainLen[2]) + chainLen[2].distanceTo(chainLen[3]) + 0.022
    this.root.position.copy(seat.hip)
    this.sit(v(M.eye))
    for (const s of SIDES) this.shoulder(s, this.shoulderRest[s])
  }

  private bone(name: string): Bone {
    const b = this.bones.get(name)
    if (!b) throw new Error(`Tripulante: falta el hueso ${name}`)
    return b
  }

  /** Matriz de `o` en el espacio de la figura (su raíz). */
  private local(o: Object3D): Matrix4 {
    _m.identity()
    for (let p: Object3D | null = o; p && p !== this.root; p = p.parent) {
      p.updateMatrix()
      _m.premultiply(p.matrix)
    }
    return _m
  }
  private pos(o: Object3D, out: Vector3): Vector3 {
    return out.setFromMatrixPosition(this.local(o))
  }
  private quat(o: Object3D, out: Quaternion): Quaternion {
    return out.setFromRotationMatrix(this.local(o))
  }
  /** Orienta el hueso con el giro `q` dado en el espacio de la figura. */
  private aim(b: Bone, q: Quaternion): void {
    b.quaternion.copy(this.quat(b.parent!, _q2).invert()).multiply(q)
  }

  // -------------------------------------------------------------------------
  // Vestuario y visibilidad
  // -------------------------------------------------------------------------
  private dress(): void {
    const clones = new Map<Material, Material>()
    this.root.traverse((o) => {
      const m = o as Mesh
      if (!m.isMesh) return
      m.layers.set(LIGHT_LAYER)
      m.castShadow = true
      m.receiveShadow = true
      // (los huesos mueven la malla lejos de la caja de su postura de reposo)
      m.frustumCulled = false
      if (!Array.isArray(m.material) && m.material.name === 'Crew_Shield') {
        // la visera de los cascos es un vidrio, y va como los parabrisas del aparato (AircraftView.ts)
        const glass = keepAlpha(new MeshBasicMaterial({ color: 0x1c2833, transparent: true, opacity: 0.24, depthWrite: false, side: DoubleSide }))
        glass.name = m.material.name
        m.material = glass
        m.renderOrder = 2
        m.layers.set(OVERLAY_LAYER)
        m.castShadow = false
        m.receiveShadow = false
        this.mats.push(glass)
        return
      }
      // (casco liso: la franja es del color del casco y sobra su relieve)
      const c = this.outfit.colors
      if (!Array.isArray(m.material) && m.material.name === 'Crew_Stripe' && c.Stripe !== undefined && c.Stripe === c.Helmet) m.visible = false
      const swap = (mat: Material): Material => {
        let c = clones.get(mat)
        if (!c) {
          c = mat.clone()
          c.name = mat.name
          const hex = this.outfit.colors[mat.name.replace(/^Crew_/, '')]
          if (hex !== undefined) (c as MeshStandardMaterial).color.setHex(hex)
          // alfa = 0 → «este píxel ya está iluminado» (máscara de iluminación de Graphics.ts), como el aparato
          c.onBeforeCompile = (shader) => {
            shader.fragmentShader = shader.fragmentShader.replace('#include <dithering_fragment>', '#include <dithering_fragment>\n\tgl_FragColor.a = 0.0;')
          }
          c.customProgramCacheKey = () => 'lit-alpha0'
          clones.set(mat, c)
          this.mats.push(c)
        }
        return c
      }
      m.material = Array.isArray(m.material) ? m.material.map(swap) : swap(m.material)
    })
    this.show()
  }

  private show(): void {
    const gear = this.outfit.gear
    for (const [name, o] of this.parts) {
      let on = true
      if (name.startsWith('gear_')) on = gear.includes(name.slice(5))
      else if (name === 'hands') on = !this.outfit.gloves
      else if (name === 'gloves') on = this.outfit.gloves
      else if (name === 'hair') on = !gear.some((g) => COVERS_HAIR.test(g) || PRESSES_HAIR.test(g))
      else if (name === 'hair_flat') on = !gear.some((g) => COVERS_HAIR.test(g)) && gear.some((g) => PRESSES_HAIR.test(g))
      if (this.first && HEAD_PARTS.test(name)) on = false
      o.visible = on
    }
  }

  /** Visto desde sus propios ojos: sin cabeza ni lo que lleva en ella. */
  setFirstPerson(first: boolean): void {
    if (first === this.first) return
    this.first = first
    this.show()
    // mirando hacia abajo se ve el hueco del cuello: que la camiseta que lo tapa sea del color de la ropa
    const shirt = this.mats.find((m) => m.name === 'Crew_Shirt') as MeshStandardMaterial | undefined
    const suit = this.mats.find((m) => m.name === 'Crew_Suit') as MeshStandardMaterial | undefined
    if (shirt && suit) {
      this.shirtColor ??= shirt.color.getHex()
      if (first) shirt.color.copy(suit.color)
      else shirt.color.setHex(this.shirtColor)
    }
  }

  setEnvMap(tex: Texture | null): void {
    for (const m of this.mats) {
      const s = m as MeshStandardMaterial
      if (!s.isMeshStandardMaterial) continue
      s.envMapIntensity = 0.85
      if (s.envMap !== tex) {
        s.envMap = tex
        s.needsUpdate = true
      }
    }
  }

  dispose(): void {
    this.root.removeFromParent()
    for (const m of this.mats) m.dispose()
  }

  // -------------------------------------------------------------------------
  // Postura
  // -------------------------------------------------------------------------
  /**
   * Tronco y cuello: cadena de dos tramos (pelvis → base del cuello → cabeza) en el plano vertical, de modo
   * que los ojos caigan en el punto de vista del asiento con la cabeza derecha.
   */
  private sit(eyeBind: Vector3): void {
    const pelvis = this.bone('pelvis')
    const neck = this.bone('neck_01')
    const head = this.bone('head')
    const P = this.pos(pelvis, new Vector3())
    const N = this.pos(neck, new Vector3())
    const H = this.pos(head, new Vector3())
    const pelvisQ = this.quat(pelvis, new Quaternion())
    const neckQ = this.quat(neck, new Quaternion())
    const headQ = this.quat(head, new Quaternion())
    const l1 = Math.hypot(N.x - P.x, N.y - P.y)
    const l2 = Math.hypot(H.x - N.x, H.y - N.y)
    const lean0 = Math.atan2(-(N.x - P.x), N.y - P.y)
    const neck0 = Math.atan2(-(H.x - N.x), H.y - N.y)
    // dónde tiene que quedar la articulación de la cabeza
    const tx = this.seat.eye.x - this.seat.hip.x - (eyeBind.x - H.x)
    const ty = this.seat.eye.y - this.seat.hip.y - (eyeBind.y - H.y)
    let dx = tx - P.x
    let dy = ty - P.y
    let dist = Math.hypot(dx, dy)
    const reach = (l1 + l2) * 0.999
    if (dist > reach) {
      // asiento más alto que la persona: se la sube lo que falta (queda sentada algo más arriba)
      const k = (dist - reach) / dist
      this.offset.set(dx * k, dy * k, 0)
      dx -= this.offset.x
      dy -= this.offset.y
      dist = reach
    }
    this.root.position.copy(this.seat.hip).add(this.offset)
    const line = Math.atan2(-dx, dy)
    const bend = Math.acos(Math.max(-1, Math.min(1, (l1 * l1 + dist * dist - l2 * l2) / (2 * l1 * dist))))
    // de las dos soluciones, la del respaldo del asiento
    const lean = Math.abs(line + bend - this.seat.back) <= Math.abs(line - bend - this.seat.back) ? line + bend : line - bend
    const nx = P.x - l1 * Math.sin(lean)
    const ny = P.y + l1 * Math.cos(lean)
    const neckLean = Math.atan2(-(P.x + dx - nx), P.y + dy - ny)
    const spine = ['spine_01', 'spine_02', 'spine_03'].map((n) => this.bones.get(n)).filter((b): b is Bone => !!b).map((bone) => ({ bone, rest: bone.quaternion.clone() }))
    // (el eje del tronco en la postura del GLB está recostado `lean0`; al sentarse gira con la pelvis)
    this.torso = { pelvis, neck, head, pelvisQ, neckQ, headQ, leanA: lean - lean0, neckA: neckLean - neck0, extra: 0, twist: 0, spine, spineLean: lean0 }
    this.aim(pelvis, _q.setFromAxisAngle(ZAXIS, lean - lean0).multiply(pelvisQ))
    this.aim(neck, _q.setFromAxisAngle(ZAXIS, neckLean - neck0).multiply(neckQ))
    this.aim(head, headQ)
  }

  /**
   * Mueve el tronco respecto a como quedó sentado, para alcanzar un mando lejano o un interruptor del panel:
   * lo inclina `lean` rad hacia delante y lo gira `twist` rad adelantando el hombro izquierdo (negativo, el
   * derecho), como quien se estira con un brazo. El giro se reparte por la columna, el cuello cede la mitad
   * de la inclinación y la cabeza sigue derecha y al frente. Después hay que volver a colocar manos y pies
   * (`setHand`, `setFoot`): hombros y caderas se han movido.
   */
  setLean(lean: number, twist = 0): void {
    const t = this.torso
    if (!t || (Math.abs(lean - t.extra) < 1e-4 && Math.abs(twist - t.twist) < 1e-4)) return
    t.extra = lean
    t.twist = twist
    this.aim(t.pelvis, _q.setFromAxisAngle(ZAXIS, t.leanA - lean).multiply(t.pelvisQ))
    // columna: cada vértebra añade su parte del giro sobre el eje del tronco
    const base = this.quat(t.pelvis, _lq)
    const axis = _c.set(0, 1, 0).applyAxisAngle(ZAXIS, t.leanA - lean + t.spineLean)
    t.spine.forEach((b, i) => {
      base.multiply(b.rest)
      // (adelantar el hombro izquierdo, que está en −Z, es girar en negativo sobre el eje hacia arriba)
      this.aim(b.bone, _q.setFromAxisAngle(axis, (-twist * (i + 1)) / t.spine.length).multiply(base))
    })
    this.aim(t.neck, _q.setFromAxisAngle(ZAXIS, t.neckA - lean * 0.5).multiply(t.neckQ))
    this.aim(t.head, t.headQ)
  }

  /** Hombro (izquierdo o derecho) tal como ha quedado sentado, en la escena del aparato. */
  shoulder(s: Side, out: Vector3): Vector3 {
    return this.pos(this.arm[s].up, out).add(this.root.position)
  }
  /** Articulación de la cadera de un lado, en la escena del aparato. */
  hipJoint(s: Side, out: Vector3): Vector3 {
    return this.pos(this.leg[s].up, out).add(this.root.position)
  }
  /** Rodilla de un lado (después de colocar el pie), en la escena del aparato. */
  knee(s: Side, out: Vector3): Vector3 {
    return this.pos(this.leg[s].lo, out).add(this.root.position)
  }
  get armLength(): number {
    return this.arm.l.l1 + this.arm.l.l2
  }
  /** del eje de lo que agarra la mano a la muñeca: a lo largo de los dedos y hacia el pulgar */
  gripOffset(s: Side): { f: number; a: number } {
    return { f: this.hand[s].gripF, a: this.hand[s].gripA }
  }
  /** Lado del pulgar para una mano que apunta `fwd` con la palma hacia `palm`. */
  thumbSide(s: Side, fwd: Vector3, palm: Vector3, out: Vector3): Vector3 {
    return out.crossVectors(palm, fwd).multiplyScalar(this.hand[s].sgn).normalize()
  }

  /** Cadena de dos huesos de `root` a `target`; deja el codo o la rodilla en `_j` y el extremo alcanzado en `_w`. */
  private chain(L: Limb, root: Vector3, target: Vector3, pole: Vector3): void {
    _d.subVectors(target, root)
    const len = _d.length()
    const dist = Math.min(Math.max(len, Math.abs(L.l1 - L.l2) + 1e-3), (L.l1 + L.l2) * 0.999)
    _d.divideScalar(Math.max(len, 1e-6))
    const ca = Math.max(-1, Math.min(1, (L.l1 * L.l1 + dist * dist - L.l2 * L.l2) / (2 * L.l1 * dist)))
    const sa = Math.sqrt(1 - ca * ca)
    _e.copy(pole).addScaledVector(_d, -pole.dot(_d))
    if (_e.lengthSq() < 1e-10) _e.set(0, -1, 0).addScaledVector(_d, _d.y)
    _e.normalize()
    _j.copy(root).addScaledVector(_d, L.l1 * ca).addScaledVector(_e, L.l1 * sa)
    _w.copy(root).addScaledVector(_d, dist)
    // bisagra del codo / de la rodilla (la misma regla que en la postura del GLB: brazo × antebrazo)
    _s.crossVectors(_e, _d).normalize()
  }

  private bend(L: Limb, root: Vector3): void {
    _a.subVectors(_j, root)
    this.aim(L.up, fromTo(L.d1, L.hinge, _a, _s, _q).multiply(L.upQ))
    _a.subVectors(_w, _j)
    fromTo(L.d2, L.hinge, _a, _s, _q).multiply(L.loQ)
  }

  /** Brazo hacia la postura de mano pedida y dedos. */
  setHand(s: Side, g: HandGoal): void {
    const L = this.arm[s]
    const H = this.hand[s]
    const side = this.seat[s]
    H.clav.quaternion.copy(H.clavQ)
    const target = _c.copy(g.pos).sub(this.root.position).clone()
    const root = this.pos(L.up, new Vector3())
    // si no llega, el hombro se adelanta un poco (clavícula), como haría cualquiera
    const need = target.distanceTo(root) - (L.l1 + L.l2) * 0.985
    if (need > 0) {
      const C = this.pos(H.clav, new Vector3())
      const to = _b.subVectors(target, root).normalize().multiplyScalar(Math.min(need + 0.004, 0.055)).add(root).sub(C).normalize()
      const from = _a.subVectors(root, C).normalize()
      const qc = new Quaternion().setFromUnitVectors(from, to).multiply(this.quat(H.clav, _q))
      this.aim(H.clav, qc)
      this.pos(L.up, root)
    }
    // el codo, hacia donde lo tiene el maniquí del asiento; si no lo trae, abajo y algo afuera
    // (sin el codo del maniquí, el del pasajero: pegado al cuerpo, que las cabinas traseras son estrechas)
    const pole = new Vector3(-0.3, -1, s === 'l' ? -0.16 : 0.16)
    if (side.elbow && side.shoulder) pole.subVectors(side.elbow, side.shoulder)
    if (g.elbowOut > 0) {
      // (junto al cuerpo: hacia la cadera, hacia atrás del tronco y afuera; con el del maniquí, a una palanca del
      // costado el codo se iba por delante del pecho, por encima de la mano)
      const down = _p1.copy(this.pos(this.leg[s].up, _p1)).sub(root).normalize()
      const back = _p2.crossVectors(down, _z).normalize()
      back.multiplyScalar(ELBOW_BACK).addScaledVector(down, ELBOW_DOWN)
      back.z += s === 'l' ? -1 : 1
      pole.normalize().multiplyScalar(1 - g.elbowOut).addScaledVector(back.normalize(), g.elbowOut)
    }
    this.chain(L, root, target, pole)
    this.bend(L, root)
    const lo = _q.clone()
    // mano: dedos hacia `fwd`, palma hacia `palm`
    const fwd = new Vector3().copy(g.fwd).normalize()
    const thumb = this.thumbSide(s, fwd, g.palm, new Vector3())
    const hq = fromTo(H.f0, H.a0, fwd, thumb, new Quaternion()).multiply(L.endQ)
    // el antebrazo gira sobre sí mismo lo que gira la mano, cada vez más hacia la muñeca (si no, la muñeca se
    // retuerce dentro del puño de la manga): parte todo el antebrazo y el resto su hueso de torsión
    const axis = _a.subVectors(_w, _j).normalize()
    const rel = _q.copy(L.loQ).invert().multiply(L.endQ)
    const untwisted = _q2.copy(lo).multiply(rel)
    const qd = _q3.copy(hq).multiply(untwisted.invert())
    let twist = 2 * Math.atan2(qd.x * axis.x + qd.y * axis.y + qd.z * axis.z, qd.w)
    if (twist > Math.PI) twist -= 2 * Math.PI
    if (twist < -Math.PI) twist += 2 * Math.PI
    twist = Math.max(-2.2, Math.min(2.2, twist))
    const T = this.twist[s]
    const share = T ? 0.4 : 0.6
    lo.premultiply(_q.setFromAxisAngle(axis, twist * share))
    this.aim(L.lo, lo)
    if (T) T.bone.quaternion.copy(T.rest).multiply(_q.setFromAxisAngle(T.axis, twist * (1 - share)))
    this.aim(L.end, hq)
    // dedos
    const w = g.wrap
    if (w.r > 0) _wc.copy(w.c).sub(this.root.position)
    for (let f = 0; f < H.fingers.length; f++) {
      const c = f === 0 ? g.index : g.curl
      const want = [(OPEN[0] + 72 * c) * DEG, (OPEN[1] + 85 * c) * DEG, (OPEN[2] + 55 * c) * DEG]
      const J = H.fingers[f]
      const sp = H.splay[f]
      const set = (k: number, a: number) => {
        J[k].bone.quaternion.copy(J[k].rest)
        if (k === 0 && g.spread < 1) J[0].bone.quaternion.multiply(_q.setFromAxisAngle(sp.axis, -sp.angle * (1 - g.spread)))
        J[k].bone.quaternion.multiply(_q.setFromAxisAngle(J[k].axis, a - BIND_CURL[k]))
      }
      J.forEach((_, k) => set(k, want[k]))
      if (w.r <= 0) continue
      // de los nudillos a la punta: cada falange, lo pedido o hasta que la siguiente articulación (la punta en la
      // última) y la mitad de la falange queden a un dedo de grueso del mango
      for (let k = 0; k < 3; k++) {
        if (this.clear(J, k, w)) continue
        // (si ya toca abierta, se queda abierta: nunca doblada hacia atrás)
        let lo = OPEN[k] * DEG
        let hi = want[k]
        for (let i = 0; i < 6; i++) {
          const mid = (lo + hi) / 2
          set(k, mid)
          if (this.clear(J, k, w)) lo = mid
          else hi = mid
        }
        set(k, lo)
      }
      // (lo que se apoya, no agarra: los dedos caen hasta tocarlo, como una mano relajada sobre el muslo)
      if (w.lie)
        for (let k = 0; k < 3; k++) {
          let lo = want[k]
          let hi = want[k] + LIE_MAX[k] * DEG
          set(k, hi)
          if (this.clear(J, k, w)) continue
          set(k, lo)
          if (!this.clear(J, k, w)) continue
          for (let i = 0; i < 6; i++) {
            const mid = (lo + hi) / 2
            set(k, mid)
            if (this.clear(J, k, w)) lo = mid
            else hi = mid
          }
          set(k, lo)
        }
    }
    const t = g.thumb - 0.25
    const flex = [40 * DEG * t, 35 * DEG * t, 30 * DEG * t]
    H.thumb.forEach((j, k) => j.bone.quaternion.copy(j.rest).multiply(_q.setFromAxisAngle(j.axis, flex[k])))
  }

  /** La falange `k` del dedo `J` (su punta y su mitad) queda fuera del mango `w`, con un dedo de grueso. */
  private clear(J: { bone: Bone }[], k: number, w: HandGoal['wrap']): boolean {
    const a = this.pos(J[k].bone, _e)
    // (la punta del último hueso: lo que mide la falange anterior, a lo largo de este)
    const b = k < 2 ? this.pos(J[k + 1].bone, _f) : _f.copy(J[2].bone.position).multiplyScalar(0.85).applyMatrix4(this.local(J[2].bone))
    const min = w.r + FINGER_R
    const out = (p: Vector3) => {
      _g.subVectors(p, _wc)
      // (más allá del extremo del pomo el dedo no tiene nada que tocar: se cierra lo pedido)
      if (Math.abs(_g.dot(w.axis)) > w.h) return true
      return _g.addScaledVector(w.axis, -_g.dot(w.axis)).lengthSq() >= min * min
    }
    return out(b) && out(_h.addVectors(a, b).multiplyScalar(0.5))
  }

  /** Pierna hacia el tobillo pedido, con la suela orientada. */
  setFoot(s: Side, g: FootGoal): void {
    const L = this.leg[s]
    const side = this.seat[s]
    const root = this.pos(L.up, new Vector3())
    const target = new Vector3().copy(g.ankle).sub(this.root.position)
    const pole = new Vector3(0.3, 1, s === 'l' ? -0.25 : 0.25)
    if (side.knee) pole.copy(side.knee).sub(this.root.position).sub(root)
    this.chain(L, root, target, pole)
    this.bend(L, root)
    this.aim(L.lo, _q.clone())
    this.aim(L.end, fromTo(this.soleDir[s], this.soleUp[s], g.sole, g.up, new Quaternion()).multiply(L.endQ))
  }
}
