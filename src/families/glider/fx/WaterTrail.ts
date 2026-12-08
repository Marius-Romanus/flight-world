// Estela del lastre de agua (veleros con depósitos en las alas): con la llave abierta, el agua sale por
// debajo de cada ala, el aire la deshace en niebla nada más salir y queda una raya blanca detrás de
// cada semiala que se abre, cae despacio y se apaga. En tierra, parado, cae a chorro y se posa.
//
// Se dibuja como la niebla de la fumigación (families/gyro/fx/SprayFx.ts): los billboards del polvo de
// los accidentes (CrashFx), en dos pasadas según lo que haya detrás (albedo sobre el terreno, que la
// atmósfera ilumina después; color ya iluminado sobre el cielo y el aparato).

import {
  AddEquation,
  CanvasTexture,
  CustomBlending,
  DstAlphaFactor,
  Group,
  InstancedBufferAttribute,
  InstancedBufferGeometry,
  Mesh,
  OneFactor,
  OneMinusDstAlphaFactor,
  OneMinusSrcAlphaFactor,
  PlaneGeometry,
  Quaternion,
  ShaderMaterial,
  Vector3,
  ZeroFactor,
  type DirectionalLight,
  type LightProbe,
  type Matrix4,
  type Object3D,
} from 'three'
import { BILLBOARD_FS, BILLBOARD_VS } from '../../../core/fx/CrashFx.ts'
import { OVERLAY_LAYER } from '../../../core/render/Graphics.ts'
import { hideWhenEmpty } from '../../../core/render/emptyDraws.ts'
import type { Glider } from '../sim/glider.ts'

/** gotas a la vez como mucho y las que salen por segundo de cada ala */
const MAX = 2400
const RATE = 300
/** frenado del aire (1/s) y caída de la niebla (m/s) */
const DRAG = 3
const SETTLE = 1.4
const ALBEDO = [0.95, 0.96, 0.97]

/** Mancha de niebla: campana suave (muchas solapadas hacen la raya). */
function mistTexture(size: number): CanvasTexture {
  const c = document.createElement('canvas')
  c.width = c.height = size
  const g = c.getContext('2d')!
  const h = size / 2
  const rg = g.createRadialGradient(h, h, 0, h, h, h)
  for (let i = 0; i <= 8; i++) {
    const r = i / 8
    rg.addColorStop(r, `rgba(255,255,255,${(Math.exp(-4.5 * r * r) - Math.exp(-4.5)).toFixed(3)})`)
  }
  g.fillStyle = rg
  g.fillRect(0, 0, size, size)
  return new CanvasTexture(c)
}

const _v = new Vector3()
const _d = new Vector3()
const _o = new Vector3()
const _q = new Quaternion()

export class WaterTrail {
  private readonly root = new Group()
  /** radiancia por unidad de albedo (sol + cielo) para la pasada sobre lo ya iluminado */
  private readonly light = new Vector3(0.5, 0.5, 0.5)
  private readonly scene: Object3D
  private sun: DirectionalLight | null = null
  private sky: LightProbe | null = null
  private readonly acc = [0, 0]

  // gotas (anillo): posición, velocidad, suelo bajo ellas, edad, vida, tamaños, giro y opacidad
  private readonly p = new Float32Array(MAX * 3)
  private readonly v = new Float32Array(MAX * 3)
  private readonly g = new Float32Array(MAX)
  private readonly age = new Float32Array(MAX).fill(1)
  private readonly life = new Float32Array(MAX).fill(1)
  private readonly s0 = new Float32Array(MAX)
  private readonly s1 = new Float32Array(MAX)
  private readonly rot = new Float32Array(MAX)
  private readonly a = new Float32Array(MAX)
  private next = 0
  private alive = 0
  private readonly geo: InstancedBufferGeometry
  private readonly iPos = new Float32Array(MAX * 3)
  private readonly iCol = new Float32Array(MAX * 4)
  private readonly iSr = new Float32Array(MAX * 2)

  constructor(scene: Object3D) {
    this.scene = scene
    this.root.name = 'water-trail'
    const base = new PlaneGeometry(1, 1)
    const geo = new InstancedBufferGeometry()
    geo.index = base.index
    geo.setAttribute('position', base.getAttribute('position'))
    geo.setAttribute('uv', base.getAttribute('uv'))
    geo.setAttribute('iPos', new InstancedBufferAttribute(this.iPos, 3))
    geo.setAttribute('iCol', new InstancedBufferAttribute(this.iCol, 4))
    geo.setAttribute('iSizeRot', new InstancedBufferAttribute(this.iSr, 2))
    geo.instanceCount = 0
    this.geo = geo
    const tex = mistTexture(64)
    const mk = (lit: boolean) => {
      const m = new ShaderMaterial({
        uniforms: { map: { value: tex }, emissive: { value: 0 }, light: { value: lit ? this.light : new Vector3(1, 1, 1) }, premultiply: { value: 1 } },
        vertexShader: BILLBOARD_VS,
        fragmentShader: BILLBOARD_FS,
        transparent: true,
        depthWrite: false,
      })
      // (las dos pasadas de SprayFx: atenúa y suma albedo sobre el terreno; suma radiancia sobre lo ya iluminado)
      m.blending = CustomBlending
      m.blendEquation = AddEquation
      m.blendSrc = lit ? OneMinusDstAlphaFactor : DstAlphaFactor
      m.blendDst = lit ? OneFactor : OneMinusSrcAlphaFactor
      m.blendEquationAlpha = AddEquation
      m.blendSrcAlpha = ZeroFactor
      m.blendDstAlpha = OneFactor
      return m
    }
    for (const [i, lit] of [false, true].entries()) {
      // (sin gotas no se dibuja: render/emptyDraws.ts)
      const mesh = hideWhenEmpty(new Mesh(geo, mk(lit)))
      mesh.frustumCulled = false
      mesh.renderOrder = 4 + i
      mesh.layers.set(OVERLAY_LAYER)
      this.root.add(mesh)
    }
    scene.add(this.root)
  }

  /** Fuera las gotas (salida nueva, otro aparato). */
  clear(): void {
    if (this.alive === 0 && this.geo.instanceCount === 0) return
    this.age.fill(1)
    this.life.fill(1)
    this.alive = 0
    this.geo.instanceCount = 0
  }

  /**
   * Un fotograma. `emit`: la física avanza y la llave está abierta con agua dentro (si no, no sale
   * más, pero la que ya está en el aire sigue su camino).
   */
  update(dt: number, ac: Glider, emit: boolean): void {
    const w = ac.af.water
    if (emit && w && dt > 0) {
      const groundY = ac.pos.y - ac.agl
      const down = _d.set(0, -1, 0).applyQuaternion(ac.quat)
      // parado en tierra sale a chorro, sin niebla: gotas más pequeñas, que caen y se posan
      const still = Math.min(1, ac.tas / 15)
      for (let side = 0; side < 2; side++) {
        this.acc[side] += RATE * dt
        _o.set(w.outlet.x, w.outlet.y, side === 0 ? w.outlet.z : -w.outlet.z)
        while (this.acc[side] >= 1) {
          this.acc[side] -= 1
          const j = this.next
          this.next = (this.next + 1) % MAX
          // repartidas a lo largo del camino de este fotograma (sin grumos a poca tasa de fotogramas)
          const back = Math.random() * dt
          ac.pointToWorld(_o, _v).addScaledVector(ac.vel, -back)
          this.p[j * 3] = _v.x
          this.p[j * 3 + 1] = _v.y
          this.p[j * 3 + 2] = _v.z
          const out = 1.2 + Math.random() * 1.2
          this.v[j * 3] = ac.vel.x * 0.92 + down.x * out + (Math.random() - 0.5) * 1.2
          this.v[j * 3 + 1] = ac.vel.y * 0.92 + down.y * out + (Math.random() - 0.5) * 0.8
          this.v[j * 3 + 2] = ac.vel.z * 0.92 + down.z * out + (Math.random() - 0.5) * 1.2
          this.g[j] = groundY
          this.age[j] = back
          this.life[j] = 1 + Math.random() * 1.1
          this.s0[j] = 0.08 + Math.random() * 0.06
          this.s1[j] = (0.4 + still * 0.8) * (0.7 + Math.random() * 0.6)
          this.rot[j] = Math.random() * 6.28
          this.a[j] = 0.1 + Math.random() * 0.08
        }
      }
      this.alive = 1
    }
    if (this.alive) this.step(dt, ac.airWind)
  }

  /** Luz de las gotas a partir del sol y del cielo de la escena (como el polvo de CrashFx). */
  private updateLight(): void {
    if (!this.sun || !this.sky) {
      // (las luces del render cuelgan de la escena: render/Graphics.ts)
      for (const o of this.scene.children) {
        if ((o as DirectionalLight).isDirectionalLight && !this.sun) this.sun = o as DirectionalLight
        if ((o as LightProbe).isLightProbe && !this.sky) this.sky = o as LightProbe
      }
      if (!this.sun || !this.sky) return
    }
    const sunDir = _v.copy(this.sun.position).sub(this.sun.target.position).normalize()
    const k = this.sun.intensity * Math.max(0, 0.35 + 0.65 * sunDir.y) * 0.6
    this.sky.sh.getIrradianceAt(_d.set(0, 1, 0), _v)
    this.light
      .set(this.sun.color.r * k, this.sun.color.g * k, this.sun.color.b * k)
      .addScaledVector(_v, this.sky.intensity)
      .multiplyScalar(1 / Math.PI)
  }

  private step(dt: number, wind: Vector3): void {
    this.updateLight()
    const k = Math.min(1, DRAG * dt)
    let n = 0
    for (let j = 0; j < MAX; j++) {
      const age = (this.age[j] += dt)
      const life = this.life[j]
      if (age >= life) continue
      const o = j * 3
      let vx = this.v[o]
      let vy = this.v[o + 1]
      let vz = this.v[o + 2]
      vx += (wind.x - vx) * k
      vz += (wind.z - vz) * k
      vy += (wind.y - SETTLE - vy) * k
      let y = this.p[o + 1] + vy * dt
      const x = this.p[o] + vx * dt
      const z = this.p[o + 2] + vz * dt
      const t = age / life
      let size = this.s0[j] + (this.s1[j] - this.s0[j]) * (1 - (1 - t) * (1 - t))
      // posada: se queda a ras del suelo, se abre y se apaga antes
      const floor = this.g[j] + 0.3 * size
      if (y < floor) {
        y = floor
        vy = 0
        if (life - age > 0.6) this.life[j] = age + 0.6
        size *= 1.25
      }
      this.p[o] = x
      this.p[o + 1] = y
      this.p[o + 2] = z
      this.v[o] = vx
      this.v[o + 1] = vy
      this.v[o + 2] = vz
      const fadeIn = Math.min(1, age / 0.06)
      const fade = 1 - t
      this.iPos[n * 3] = x
      this.iPos[n * 3 + 1] = y
      this.iPos[n * 3 + 2] = z
      this.iCol[n * 4] = ALBEDO[0]
      this.iCol[n * 4 + 1] = ALBEDO[1]
      this.iCol[n * 4 + 2] = ALBEDO[2]
      this.iCol[n * 4 + 3] = this.a[j] * fadeIn * fade * Math.sqrt(fade)
      this.iSr[n * 2] = size
      this.iSr[n * 2 + 1] = this.rot[j] + age * 0.2
      n++
    }
    this.geo.instanceCount = n
    this.alive = n
    if (n === 0) return
    for (const name of ['iPos', 'iCol', 'iSizeRot']) {
      const a = this.geo.getAttribute(name) as InstancedBufferAttribute
      a.needsUpdate = true
      a.clearUpdateRanges()
      a.addUpdateRange(0, n * a.itemSize)
    }
  }

  /** Re-centrado del mundo: las gotas que hay en el aire se mueven con él. */
  rebase(m: Matrix4): void {
    if (!this.alive) return
    _q.setFromRotationMatrix(m)
    for (let j = 0; j < MAX; j++) {
      if (this.age[j] >= this.life[j]) continue
      const o = j * 3
      _v.set(this.p[o], this.g[j], this.p[o + 2]).applyMatrix4(m)
      this.g[j] = _v.y
      _v.fromArray(this.p, o).applyMatrix4(m).toArray(this.p, o)
      _v.fromArray(this.v, o).applyQuaternion(_q).toArray(this.v, o)
    }
  }
}
