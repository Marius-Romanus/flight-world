// Lo que se ve del lanzamiento de un planeador: el cable del torno y el torno al fondo de la pista, o
// la remolcadora (una Robin DR400/180R) con su cuerda. La física está en ../sim/winch.ts y
// ../sim/aerotow.ts; aquí solo se dibuja lo que dicen.
//
// Reglas de dibujo del proyecto (src/core/render/Graphics.ts): el cable y el torno son materiales sin
// iluminar que escriben albedo (los ilumina el posproceso, como al terreno); la remolcadora es un
// aparato más, con la misma vista que los de otros pilotos (`AircraftView`).

import { BoxGeometry, CylinderGeometry, Group, Mesh, MeshBasicMaterial, Quaternion, Vector3, type Camera, type Scene, type Texture } from 'three'
import { AircraftView } from '../../../core/aircraft/AircraftView.ts'
import type { GameFrame } from '../../../core/family.ts'
import { MODEL_CG, type AirframeBase } from '../../../core/sim/airframe.ts'
import { pixelScale } from '../../../core/world/powerMaterial.ts'
import { LYCOMING_IO540 } from '../../../core/sim/engines.ts'
import { Aerotow } from '../sim/aerotow.ts'
import type { Glider } from '../sim/glider.ts'
import { Winch } from '../sim/winch.ts'

const v = (x: number, y: number, z = 0) => new Vector3(x, y, z)

/**
 * Lo que la vista necesita de la remolcadora (medidas de public/models/glider/dr400.glb): hélice
 * bipala de 1,83 m con toma directa, tren triciclo. Solo se dibuja: su vuelo está en ../sim/aerotow.ts.
 */
const TUG_VIEW: AirframeBase = {
  id: 'dr400',
  cg: MODEL_CG.clone(),
  prop: v(1.926, 0.25),
  propRadius: 0.915,
  propBlades: 2,
  propSpin: 1,
  engine: LYCOMING_IO540,
  mainL: v(-0.25, -0.854, -1.3),
  mainR: v(-0.25, -0.854, 1.3),
  noseWheel: v(1.386, -0.854),
  tail: v(-4.45, -0.22),
  wheelRadius: 0.19,
  stab: v(-3.587, 0.338),
  stabArea: 2.93,
  fin: v(-3.915, 0.878),
  finArea: 0.84,
  emptyMass: 600,
  fuelMass: 60,
  mtow: 1000,
  crashPoints: [],
}

/** puntos del cable dibujado */
const CABLE_PTS = 14
/**
 * Grosor del cable: el de verdad (5 mm) no llenaría ni un píxel a diez metros, así que cada tramo se
 * engorda con la distancia a la cámara hasta ocupar este ancho en pantalla (píxeles). Con el tamaño
 * real del píxel (`pixelScale`, el de los tendidos eléctricos): mide lo mismo con cualquier
 * resolución y zoom (un factor fijo por la distancia daba 2 px a 1080p, 4 en 4K y más con zoom).
 */
const CABLE_MIN_PX = 1
/** radio de verdad (m): de cerca, el cable mide lo que mide */
const CABLE_R = 0.003
const UP = new Vector3(0, 1, 0)
const _m = new Vector3()
const _a = new Vector3()
const _b = new Vector3()
const _d = new Vector3()
const _p = new Vector3()

export class LaunchFx {
  private readonly group = new Group()
  private readonly cable = new Group()
  /** tramos del cable: cilindros entre punto y punto */
  private readonly segs: Mesh[] = []
  private readonly pts: Vector3[] = Array.from({ length: CABLE_PTS }, () => new Vector3())
  private readonly winch: Group
  private readonly tug = new AircraftView(false)
  private tugAsked = false
  private readonly pose = { pos: new Vector3(), quat: new Quaternion(), vel: new Vector3(), rudder: 0, noseSteer: 0, engineRpm: 0, onGround: true }
  private readonly tugCtl = { pitch: 0, roll: 0, yaw: 0, throttle: 0 }
  private readonly base: string
  private env: Texture | null = null

  constructor(scene: Scene, base: string) {
    this.base = base
    // cable: sintético claro, en tramos
    const geo = new CylinderGeometry(1, 1, 1, 5, 1, true)
    const mat = new MeshBasicMaterial({ color: 0xcfc9b6 })
    for (let i = 0; i < CABLE_PTS - 1; i++) {
      const m = new Mesh(geo, mat)
      m.frustumCulled = false
      this.segs.push(m)
      this.cable.add(m)
    }
    this.cable.visible = false
    this.group.add(this.cable)
    // torno: un camión con el tambor, de color bien visible desde el otro extremo de la pista
    this.winch = buildWinch()
    this.winch.visible = false
    this.group.add(this.winch)
    this.tug.root.visible = false
    this.group.add(this.tug.root)
    scene.add(this.group)
  }

  setEnvMap(tex: Texture | null): void {
    this.env = tex
    if (this.tug.loaded) this.tug.setEnvMap(tex)
  }

  hide(): void {
    this.cable.visible = false
    this.winch.visible = false
    this.tug.root.visible = false
  }

  private line(from: Vector3, to: Vector3, sag: number, camera: Camera): void {
    const pts = this.pts
    for (let i = 0; i < CABLE_PTS; i++) {
      const t = i / (CABLE_PTS - 1)
      // comba: una parábola (lo que cuelga un cable flojo)
      pts[i].lerpVectors(from, to, t).y -= sag * 4 * t * (1 - t)
    }
    for (let i = 0; i < CABLE_PTS - 1; i++) {
      const m = this.segs[i]
      _p.subVectors(pts[i + 1], pts[i])
      const len = _p.length()
      _m.addVectors(pts[i], pts[i + 1]).multiplyScalar(0.5)
      const r = Math.max(CABLE_R, 0.5 * CABLE_MIN_PX * pixelScale.value * _m.distanceTo(camera.position))
      m.position.copy(_m)
      m.scale.set(r, Math.max(len, 1e-3), r)
      if (len > 1e-6) m.quaternion.setFromUnitVectors(UP, _p.multiplyScalar(1 / len))
    }
    this.cable.visible = true
  }

  update(dt: number, ac: Glider, f: GameFrame): void {
    const l = ac.launch
    if (l instanceof Winch) {
      this.tug.root.visible = false
      this.winch.visible = l.placed
      if (l.placed) {
        this.winch.position.copy(l.pos)
        this.winch.position.y -= 1
        // el torno mira al planeador
        _d.copy(ac.pos).sub(l.pos)
        this.winch.rotation.y = Math.atan2(_d.x, _d.z)
      }
      if (l.attached) {
        ac.pointToWorld(ac.af.hookCg, _a)
        // flojo mientras se tensa: descansa en el suelo
        const slack = Math.max(0, l.paid - _a.distanceTo(l.pos))
        this.line(_a, l.pos, l.phase === 'pull' ? 0 : Math.min(0.4, 0.5 * slack), f.camera)
      } else this.cable.visible = false
      return
    }
    if (l instanceof Aerotow) {
      this.winch.visible = false
      this.tug.root.visible = l.present && this.tug.loaded
      if (l.present && !this.tugAsked) {
        this.tugAsked = true
        void this.tug.load(`${this.base}models/glider/dr400.glb`, TUG_VIEW).then(() => {
          if (this.env) this.tug.setEnvMap(this.env)
        })
      }
      if (!l.present) {
        this.cable.visible = false
        return
      }
      const pose = this.pose
      pose.pos.copy(l.pos)
      pose.quat.copy(l.quat)
      pose.vel.copy(l.vel)
      pose.engineRpm = l.engineRpm
      pose.onGround = l.onGround
      this.tugCtl.throttle = l.throttle
      this.tug.update(pose, dt, this.tugCtl)
      this.tug.lights.on = !l.onGround || l.throttle > 0.5
      this.tug.lights.update(dt, f.camera, f.exposure, f.sunY)
      l.hookWorld(_b)
      if (l.attached) {
        ac.pointToWorld(ac.af.hookNose, _a)
        const d = _a.distanceTo(_b)
        const slack = Math.max(0, l.ropeLength - d)
        // floja cuelga; en el suelo, hasta el suelo y no más
        const sag = Math.min(Math.sqrt(slack * (slack + 2 * d)) * 0.35, l.onGround ? 0.9 : 8)
        this.line(_a, _b, sag, f.camera)
      } else {
        // suelta: la cuerda se va con la remolcadora, tendida hacia atrás y algo caída
        const speed = l.vel.length()
        if (speed > 5) {
          _d.copy(l.vel).multiplyScalar(-1 / speed)
          _a.copy(_b).addScaledVector(_d, l.ropeLength * 0.96)
          _a.y -= 0.18 * l.ropeLength
          this.line(_b, _a, -3, f.camera)
        } else this.cable.visible = false
      }
      return
    }
    this.hide()
  }
}

/** Camión de torno sencillo: caja, cabina, tambor y una baliza. Origen en el suelo, mirando a +Z. */
function buildWinch(): Group {
  const g = new Group()
  const yellow = new MeshBasicMaterial({ color: 0xd9a400 })
  const dark = new MeshBasicMaterial({ color: 0x25272b })
  const grey = new MeshBasicMaterial({ color: 0x8b8f94 })
  const body = new Mesh(new BoxGeometry(2.3, 1.2, 5.2), yellow)
  body.position.set(0, 1.3, -0.6)
  const cab = new Mesh(new BoxGeometry(2.1, 1.5, 1.6), yellow)
  cab.position.set(0, 2.2, -2.2)
  const glass = new Mesh(new BoxGeometry(1.9, 0.7, 0.05), dark)
  glass.position.set(0, 2.45, -1.38)
  const drum = new Mesh(new CylinderGeometry(0.55, 0.55, 1.4, 20), grey)
  drum.rotation.z = Math.PI / 2
  drum.position.set(0, 2.0, 1.2)
  const guard = new Mesh(new BoxGeometry(2.2, 1.3, 0.08), dark)
  guard.position.set(0, 2.3, 0.2)
  g.add(body, cab, glass, drum, guard)
  for (const x of [-1.05, 1.05])
    for (const z of [-2.2, 1.0]) {
      const w = new Mesh(new CylinderGeometry(0.5, 0.5, 0.3, 16), dark)
      w.rotation.z = Math.PI / 2
      w.position.set(x, 0.5, z)
      g.add(w)
    }
  return g
}
