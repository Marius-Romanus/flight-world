// Aves en el cielo (ajuste `birds`, en todos los juegos). Las que importan a un piloto son las planeadoras:
// buitres, águilas, milanos y cigüeñas que giran en las térmicas y recorren las laderas con ascendencia.
// Son la pista más fiable de que ahí sube el aire, y aquí lo son de verdad: suben con el aire que calcula
// WindField (el mismo que mueve al aparato) menos su propia caída, así que solo ganan altura donde sube
// más de lo que ellas caen.
//
// Especies por región (las comunes de cada zona, con sus medidas): buitre leonado, milano negro, cigüeña
// blanca y águila real en la península; ratonero y milano real en el resto de Europa; zopilote aura en
// América; águila audaz en Australia; el milano negro, la rapaz más extendida del mundo, en todas partes.
// Medidas y vuelo de Pennycuick («Modelling the Flying Bird», 2008, y sus medidas de buitres africanos y
// cigüeñas de 1971–72): envergadura, velocidad de planeo, caída mínima y radio de viraje en las térmicas
// (r = V²/(g·tan φ), con la inclinación que miden en vuelo). Migración: el milano negro está en Europa de
// marzo a septiembre; la cigüeña, todo el año en la península y en verano más al norte.
//
// Comportamiento:
//  - en una térmica: giran alrededor de su eje con su radio y su velocidad (derivan con ella), suben lo
//    que sube el aire en su círculo menos su caída en viraje; la dejan cuando ya no sube (arriba, cerca de
//    la base de las nubes, o cuando muere) y planean hacia otra que alcancen con su planeo;
//  - en una ladera con ascendencia: van y vienen a lo largo, por la cara de barlovento;
//  - sin ascendencias (mañana, cielo cubierto): pocas, bajas y aleteando.
// Solo de día y sin lluvia; ni nacen sobre el agua ni pasan de la base de las nubes. Esquivan al aparato
// (se dejan caer, como hacen las de verdad) y, si aun así hay choque, se avisa (ver `update`).
//
// Dibujo: un solo InstancedMesh de ~40 triángulos (cuerpo, alas en dos tramos con cobertoras y remeras de
// distinto color, cola recta o ahorquillada); las alas se mueven en el sombreador al aletear y quedan
// quietas, con su diedro, al planear. Iluminado como los coches del tráfico (alfa 0, fuera del pase de
// normales). Más lejos de lo que se distingue, no se dibujan; de lejos se engordan un poco para seguir
// siendo un punto (como ve el ojo un ave a un kilómetro).

import {
  BufferAttribute,
  BufferGeometry,
  Color,
  DoubleSide,
  Euler,
  Group,
  InstancedBufferAttribute,
  InstancedMesh,
  Matrix4,
  MeshStandardMaterial,
  Quaternion,
  Vector3,
  type PerspectiveCamera,
  type Scene,
} from 'three'
import { hideWhenEmpty } from '../render/emptyDraws.ts'
import { allenProfile } from '../sim/wind/thermals.ts'
import type { ThermalView, WindField } from '../world/WindField.ts'
import type { World } from '../world/World.ts'
import { pixelScale } from '../world/powerMaterial.ts'
import { addStrings, t } from '../i18n.ts'

addStrings('es', { 'birds.strike': 'Choque con un ave ({name})' })
addStrings('en', {
  'birds.strike': 'Bird strike ({name})',
  // (el interruptor de Ajustes: en español, el texto de index.html)
  'menu.birdsT': 'Birds',
  'menu.birdsD': 'Vultures, eagles, kites and storks circling in thermals and working the slopes: where they climb, the air rises. The ones of each region, by day and without rain',
})

const G = 9.80665
const DEG = Math.PI / 180
const MAX_BIRDS = 72
/** dónde viven (m de la cámara) y dónde nacen */
const KEEP = 4200
const SPAWN_MIN = 1300
const SPAWN_MAX = 3600
/** más lejos no se distinguen: no se dibujan */
const DRAW_DIST = 3800

interface Species {
  id: string
  name: { es: string; en: string }
  /** envergadura (m) */
  span: number
  /** planeo: velocidad (m/s) y caída a esa velocidad (m/s) */
  vGlide: number
  sinkGlide: number
  /** en térmica: velocidad (m/s), caída en recto a esa velocidad e inclinación (°) */
  vCircle: number
  sinkMin: number
  bank: number
  /** aleteo (Hz) */
  flapHz: number
  /** diedro al planear (rad) */
  dihedral: number
  /** colores (sRGB): cuerpo, cobertoras, remeras */
  body: string
  covert: string
  flight: string
  /** cola ahorquillada (0..1) */
  fork: number
  /** grupo típico en una térmica */
  flock: [number, number]
}

// Pennycuick 2008 (tablas de medidas) y 1971–72 (Gyps, Ciconia): velocidades y caídas en vuelo
const SPECIES: Record<string, Species> = {
  griffon: { id: 'griffon', name: { es: 'buitre leonado', en: 'griffon vulture' }, span: 2.6, vGlide: 16, sinkGlide: 1.3, vCircle: 11.5, sinkMin: 0.85, bank: 24, flapHz: 2.2, dihedral: 0.06, body: '#8a6a48', covert: '#94806a', flight: '#2a221c', fork: 0, flock: [3, 9] },
  blackKite: { id: 'blackKite', name: { es: 'milano negro', en: 'black kite' }, span: 1.5, vGlide: 12, sinkGlide: 1.0, vCircle: 8.5, sinkMin: 0.7, bank: 30, flapHz: 3.2, dihedral: -0.04, body: '#5b4434', covert: '#6e5440', flight: '#2f2620', fork: 0.35, flock: [1, 4] },
  redKite: { id: 'redKite', name: { es: 'milano real', en: 'red kite' }, span: 1.65, vGlide: 12, sinkGlide: 0.95, vCircle: 8.5, sinkMin: 0.7, bank: 30, flapHz: 3, dihedral: -0.03, body: '#8c4a2c', covert: '#9a5a36', flight: '#2b2422', fork: 1, flock: [1, 3] },
  stork: { id: 'stork', name: { es: 'cigüeña blanca', en: 'white stork' }, span: 2.0, vGlide: 14, sinkGlide: 1.2, vCircle: 10.5, sinkMin: 0.9, bank: 26, flapHz: 2.0, dihedral: 0.02, body: '#e9e7e2', covert: '#ecebe6', flight: '#1c1a1a', fork: 0, flock: [4, 16] },
  goldenEagle: { id: 'goldenEagle', name: { es: 'águila real', en: 'golden eagle' }, span: 2.1, vGlide: 17, sinkGlide: 1.3, vCircle: 12, sinkMin: 0.85, bank: 25, flapHz: 2.6, dihedral: 0.09, body: '#4a3626', covert: '#6b5032', flight: '#2a2019', fork: 0, flock: [1, 2] },
  buzzard: { id: 'buzzard', name: { es: 'ratonero', en: 'common buzzard' }, span: 1.2, vGlide: 11, sinkGlide: 1.0, vCircle: 8, sinkMin: 0.8, bank: 30, flapHz: 3.5, dihedral: 0.1, body: '#6a5240', covert: '#7d6249', flight: '#3a3029', fork: 0, flock: [1, 3] },
  turkeyVulture: { id: 'turkeyVulture', name: { es: 'zopilote aura', en: 'turkey vulture' }, span: 1.75, vGlide: 13, sinkGlide: 1.0, vCircle: 9.5, sinkMin: 0.75, bank: 25, flapHz: 2.6, dihedral: 0.28, body: '#2c2522', covert: '#2f2825', flight: '#77706a', fork: 0, flock: [2, 8] },
  wedgeTail: { id: 'wedgeTail', name: { es: 'águila audaz', en: 'wedge-tailed eagle' }, span: 2.3, vGlide: 17, sinkGlide: 1.3, vCircle: 12, sinkMin: 0.85, bank: 25, flapHz: 2.4, dihedral: 0.1, body: '#2e241e', covert: '#4a3a2c', flight: '#1f1915', fork: 0, flock: [1, 2] },
}

for (const lang of ['es', 'en'] as const) addStrings(lang, Object.fromEntries(Object.values(SPECIES).map((sp) => [`birds.sp.${sp.id}`, sp.name[lang]])))

/** Qué aves hay en (lat°, lon°) el día del año, con su peso. */
function speciesAt(lat: number, lon: number, day: number): Array<[Species, number]> {
  const S = SPECIES
  const europeSummer = day > 70 && day < 265
  // península ibérica
  if (lat > 35.8 && lat < 44 && lon > -9.8 && lon < 3.4) {
    const l: Array<[Species, number]> = [[S.griffon, 5], [S.stork, 2], [S.goldenEagle, 0.6]]
    // (el milano real vive aquí todo el año y en invierno llegan más del norte)
    if (europeSummer) l.push([S.blackKite, 3], [S.redKite, 0.6])
    else l.push([S.redKite, 1.5])
    return l
  }
  // resto de Europa
  if (lat >= 44 && lat < 62 && lon > -11 && lon < 40) {
    const l: Array<[Species, number]> = [[S.buzzard, 5], [S.redKite, 2]]
    if (europeSummer) l.push([S.stork, 1.5], [S.blackKite, 1.5])
    return l
  }
  // Mediterráneo, Oriente Próximo y Asia central
  if (lat > 28 && lat < 46 && lon >= 3.4 && lon < 75) return [[S.griffon, 3], [S.buzzard, 2], [S.blackKite, 2], [S.stork, day > 70 && day < 280 ? 1 : 0.1]]
  // África
  if (lat > -35 && lat <= 28 && lon > -20 && lon < 52) return [[S.griffon, 3], [S.blackKite, 3], [S.stork, day < 70 || day > 280 ? 1.5 : 0.2]]
  // América
  if (lon <= -30 && lon > -170) return [[S.turkeyVulture, 5], [S.buzzard, 2]]
  // Australia
  if (lat < -10 && lon > 110 && lon < 156) return [[S.wedgeTail, 2], [S.blackKite, 3]]
  // el resto (Asia): milano negro, buitres y águilas
  return [[S.blackKite, 4], [S.griffon, 1.5], [S.goldenEagle, 0.6]]
}

function pick(list: Array<[Species, number]>): Species {
  let sum = 0
  for (const [, w] of list) sum += w
  let r = Math.random() * sum
  for (const [s, w] of list) {
    r -= w
    if (r <= 0) return s
  }
  return list[0][0]
}

type Mode = 'thermal' | 'glide' | 'ridge' | 'flap' | 'leave'

interface Bird {
  sp: Species
  mode: Mode
  x: number
  y: number
  z: number
  /** rumbo (rad, desde el norte, horario), inclinación y cabeceo */
  psi: number
  bank: number
  gamma: number
  v: number
  vy: number
  /** aire muestreado: viento (mundo) y vertical */
  ax: number
  az: number
  up: number
  /** suelo bajo el ave (mundo) y cuándo volver a mirar */
  groundY: number
  sense: number
  ground: number
  // térmica
  thId: number
  theta: number
  rho: number
  rhoT: number
  dir: number
  weak: number
  // planeo / ladera
  tx: number
  tz: number
  legT: number
  // aleteo
  phase: number
  flap: number
  flapT: number
  /** 0..1: entra y sale (escala) */
  vis: number
  dead: boolean
}

/** Lo que las aves necesitan de cada fotograma (main.ts). */
export interface BirdsFrame {
  enabled: boolean
  world: World | null
  field: WindField | null
  camera: PerspectiveCamera
  simMs: number
  dayOfYear: number
  /** elevación del sol (seno) y precipitación (mm/h) */
  sunY: number
  precip: number
  /** base de las nubes sobre el suelo (m), si hay nubes */
  cloudBaseAgl: number | null
  /** viento del menú (mundo) cuando el del terreno está apagado */
  wind: Vector3
  /** el aparato, para esquivarlo y para el choque; null si no vuela */
  player: { pos: Vector3; vel: Vector3; radius: number } | null
}

const _m = new Matrix4()
const _q = new Quaternion()
const _e = new Euler(0, 0, 0, 'YZX')
const _p = new Vector3()
const _s = new Vector3()
const _gs = { y: 0, normal: new Vector3() }

export class Birds {
  private readonly group = new Group()
  private readonly mesh: InstancedMesh
  private readonly flapAttr: InstancedBufferAttribute
  private readonly colAttr: InstancedBufferAttribute
  private readonly col2Attr: InstancedBufferAttribute
  private readonly flapArr = new Float32Array(MAX_BIRDS * 4)
  private readonly colArr = new Float32Array(MAX_BIRDS * 3)
  private readonly col2Arr = new Float32Array(MAX_BIRDS * 3)
  private birds: Bird[] = []
  private readonly views: ThermalView[] = []
  private nViews = 0
  private viewsAt = 0
  private clock = 0
  private spawnT = 0
  private ridgeProbe = 0
  private readonly color = new Color()
  /** muestras del aire por fotograma (WindField.sampleAt) */
  private budget = 0

  constructor(scene: Scene) {
    this.group.name = 'birds'
    // ya iluminado (alfa 0): fuera del pase de normales (render/Graphics.ts)
    this.group.userData.litOnly = true
    const geo = birdGeometry()
    this.flapAttr = new InstancedBufferAttribute(this.flapArr, 4)
    this.colAttr = new InstancedBufferAttribute(this.colArr, 3)
    this.col2Attr = new InstancedBufferAttribute(this.col2Arr, 3)
    geo.setAttribute('iFlap', this.flapAttr)
    geo.setAttribute('iCol', this.colAttr)
    geo.setAttribute('iCol2', this.col2Attr)
    const mat = birdMaterial()
    this.mesh = hideWhenEmpty(new InstancedMesh(geo, mat, MAX_BIRDS))
    this.mesh.count = 0
    this.mesh.frustumCulled = false
    this.mesh.setColorAt(0, this.color.set('#ffffff'))
    this.group.add(this.mesh)
    scene.add(this.group)
  }

  /**
   * Cada fotograma. Devuelve el texto del aviso si el aparato acaba de chocar con un ave (null si no).
   * El choque no cambia el vuelo: un ave de 1–8 kg contra un planeador o un autogiro puede romper la
   * cúpula o dañar una pala, pero el modelo de daños de los aparatos no tiene eso todavía (DESARROLLO.md,
   * «Aves»); se avisa y el ave cae.
   */
  update(dt: number, f: BirdsFrame): string | null {
    this.clock += dt
    this.budget = 3
    const world = f.world
    // de día (sol a más de ~5°) y sin lluvia
    const ok = f.enabled && Boolean(world) && f.sunY > 0.09 && f.precip <= 0
    const cam = f.camera.position
    let strike: string | null = null
    // térmicas alrededor (cada 2 s)
    const tf = f.field?.thermals ?? null
    if (ok && tf && f.field && this.clock - this.viewsAt > 2) {
      this.viewsAt = this.clock
      this.nViews = f.field.thermalsNear(cam, SPAWN_MAX + 1500, f.simMs, this.views, 64)
      this.viewsSimS = f.simMs / 1000
    } else if (!tf) this.nViews = 0
    // nacen fuera de la vista
    this.spawnT -= dt
    if (ok && world && this.spawnT <= 0) {
      this.spawnT = 0.5
      this.spawn(f, world)
    }
    for (const b of this.birds) {
      if (!ok && b.mode !== 'leave') b.mode = 'leave'
      this.step(b, dt, f)
      const dx = b.x - cam.x
      const dz = b.z - cam.z
      const d2 = dx * dx + dz * dz
      // se van lejos o cuando nadie las ve
      if (d2 > KEEP * KEEP) b.dead = true
      if (b.mode === 'leave' && (d2 > 1200 * 1200 || !inView(f.camera, b))) b.vis -= dt / 2
      else b.vis = Math.min(1, b.vis + dt / 2)
      if (b.vis <= 0 && b.mode === 'leave') b.dead = true
      // el aparato
      if (f.player && !b.dead) {
        const p = f.player
        _p.set(b.x - p.pos.x, b.y - p.pos.y, b.z - p.pos.z)
        const d = _p.length()
        const hit = p.radius + b.sp.span * 0.4
        if (d < hit) {
          strike = t('birds.strike', { name: t(`birds.sp.${b.sp.id}`) })
          b.dead = true
        } else if (d < 90) {
          // se acerca: se deja caer y se aparta (lo que hacen las de verdad)
          _s.set(p.vel.x - b.v * Math.sin(b.psi), p.vel.y - b.vy, p.vel.z + b.v * Math.cos(b.psi))
          const closing = -_p.dot(_s) / Math.max(d, 1)
          if (closing > 2 && d / closing < 4) {
            b.vy -= 6 * dt
            b.flapT = 1
            const away = Math.atan2(_p.x, -_p.z)
            b.psi += Math.sign(angDiff(away, b.psi)) * 0.8 * dt
          }
        }
      }
    }
    this.birds = this.birds.filter((b) => !b.dead)
    this.draw(f)
    return strike
  }

  // ---------------------------------------------------------------------------

  private spawn(f: BirdsFrame, world: World): void {
    const cam = f.camera.position
    const geo = world.frame.worldToGeo(cam)
    const list = speciesAt(geo.lat, geo.lon, f.dayOfYear)
    const tf = f.field?.thermals ?? null
    const ceiling = (groundY: number) => groundY + Math.max(150, Math.min(tf ? 0.86 * tf.zi : 3000, (f.cloudBaseAgl ?? 1e9) - 60))
    const count = (m: Mode) => this.birds.reduce((n, b) => n + (b.mode === m || (m === 'thermal' && b.mode === 'glide') ? 1 : 0), 0)
    // en las térmicas: unas 4 bandadas a la vista
    if (tf && this.nViews > 0 && count('thermal') < 26 && this.birds.length < MAX_BIRDS - 16) {
      const occupied = new Set(this.birds.map((b) => b.thId))
      for (let tries = 0; tries < 6; tries++) {
        const th = this.views[Math.floor(Math.random() * this.nViews)]
        const d = Math.hypot(th.wx - cam.x, th.wz - cam.z)
        if (occupied.has(th.id) || d < SPAWN_MIN || d > SPAWN_MAX) continue
        const s = th.strength * th.q
        if (s < 0.55) continue
        // en una de cada dos térmicas buenas
        if (hash01(th.id, 3) < 0.45) continue
        const sp = pick(list)
        const n = sp.flock[0] + Math.floor(Math.random() * (sp.flock[1] - sp.flock[0] + 1))
        const zTop = ceiling(th.groundY) - th.groundY
        const z0 = 0.25 * zTop + Math.random() * 0.5 * zTop
        const dir = Math.random() < 0.5 ? 1 : -1
        for (let k = 0; k < n && this.birds.length < MAX_BIRDS; k++) {
          const b = this.newBird(sp, 'thermal', th.wx, th.groundY + z0 + (k - n / 2) * 25 + Math.random() * 15, th.wz)
          b.thId = th.id
          b.dir = dir
          b.theta = Math.random() * Math.PI * 2
          b.rhoT = (sp.vCircle * sp.vCircle) / (G * Math.tan(sp.bank * DEG))
          b.rho = b.rhoT * (0.9 + 0.3 * Math.random())
          b.groundY = th.groundY
          this.birds.push(b)
        }
        break
      }
    }
    // en las laderas: se busca ascendencia de ladera a 60 m del suelo (unas muestras cada vez)
    if (f.field && count('ridge') < 8 && this.birds.length < MAX_BIRDS - 3 && this.budget > 0) {
      this.ridgeProbe++
      const a = Math.random() * Math.PI * 2
      const r = SPAWN_MIN + Math.random() * (SPAWN_MAX - SPAWN_MIN)
      const x = cam.x + Math.cos(a) * r
      const z = cam.z + Math.sin(a) * r
      if (world.sampleGround(x, z, cam.y, _gs)) {
        this.budget--
        _p.set(x, _gs.y + 60, z)
        const s = f.field.sampleAt(_p, 60, f.simMs)
        if (s && s.lift > 1.2 && (world.waterAtGeo(...geoOf(world, _p)) ?? 0) < 0.5) {
          const sp = pick(list)
          const n = 1 + Math.floor(Math.random() * 3)
          // a lo largo de la ladera: perpendicular al viento
          const along = Math.atan2(s.e, s.n) + (Math.random() < 0.5 ? 1 : -1) * (Math.PI / 2)
          for (let k = 0; k < n; k++) {
            const b = this.newBird(sp, 'ridge', x + k * 40 * Math.sin(along), _gs.y + 50 + k * 12, z - k * 40 * Math.cos(along))
            b.psi = along
            b.groundY = _gs.y
            b.legT = 0
            this.birds.push(b)
          }
        }
      }
    }
    // sin ascendencias: unas pocas aleteando bajo
    const noLift = !tf || this.nViews === 0
    if (noLift && count('flap') < 4 && this.birds.length < MAX_BIRDS - 1 && Math.random() < 0.15) {
      const a = Math.random() * Math.PI * 2
      const r = SPAWN_MIN + Math.random() * (SPAWN_MAX - SPAWN_MIN)
      const x = cam.x + Math.cos(a) * r
      const z = cam.z + Math.sin(a) * r
      if (world.sampleGround(x, z, cam.y, _gs) && (world.waterAtGeo(...geoOf(world, _p.set(x, _gs.y, z))) ?? 0) < 0.5) {
        const sp = pick(list)
        const b = this.newBird(sp, 'flap', x, _gs.y + 40 + Math.random() * 100, z)
        b.psi = Math.random() * Math.PI * 2
        b.groundY = _gs.y
        this.birds.push(b)
      }
    }
  }

  private newBird(sp: Species, mode: Mode, x: number, y: number, z: number): Bird {
    return {
      sp,
      mode,
      x,
      y,
      z,
      psi: Math.random() * Math.PI * 2,
      bank: 0,
      gamma: 0,
      v: mode === 'thermal' ? sp.vCircle : sp.vGlide,
      vy: 0,
      ax: 0,
      az: 0,
      up: 0,
      groundY: y - 100,
      sense: Math.random() * 0.5,
      ground: Math.random(),
      thId: -1,
      theta: 0,
      rho: 30,
      rhoT: 30,
      dir: 1,
      weak: 0,
      tx: x,
      tz: z,
      legT: 0,
      phase: Math.random() * 6.28,
      flap: mode === 'flap' ? 1 : 0,
      flapT: 0,
      vis: 0,
      dead: false,
    }
  }

  /** Un paso de vuelo. */
  private step(b: Bird, dt: number, f: BirdsFrame): void {
    const sp = b.sp
    const world = f.world
    // aire en el ave (cada ~0,6 s; repartido entre fotogramas)
    b.sense -= dt
    if (b.sense <= 0 && this.budget > 0 && world) {
      b.sense = 0.5 + 0.3 * Math.random()
      b.ground -= 0.6
      if (b.ground <= 0) {
        b.ground = 1.2
        if (world.sampleGround(b.x, b.z, b.y, _gs)) b.groundY = _gs.y
      }
      _p.set(b.x, b.y, b.z)
      const s = f.field?.sampleAt(_p, Math.max(1, b.y - b.groundY), f.simMs) ?? null
      this.budget--
      if (s) {
        b.ax = s.e
        b.az = -s.n
        b.up = s.up
      } else {
        b.ax = f.wind.x
        b.az = f.wind.z
        b.up = 0
      }
    }
    const tf = f.field?.thermals ?? null
    const agl = b.y - b.groundY
    const ceil = b.groundY + Math.max(150, Math.min(tf ? 0.86 * tf.zi : 3000, (f.cloudBaseAgl ?? 1e9) - 60))
    // caída propia: en viraje crece con 1/cos^1,5 de la inclinación
    const sinkAt = (v: number, bank: number) => {
      const base = v <= sp.vCircle ? sp.sinkMin : sp.sinkMin + ((sp.sinkGlide - sp.sinkMin) * (v - sp.vCircle) ** 2) / Math.max(1, (sp.vGlide - sp.vCircle) ** 2)
      return base / Math.pow(Math.cos(bank), 1.5)
    }
    let air = b.up
    if (b.mode === 'thermal') {
      const th = this.findView(b.thId)
      if (!th || !tf) {
        this.toGlide(b, f)
      } else {
        // el radio del ave, despacio, con un vaivén; centrada en el eje (que deriva con el viento)
        b.rho += (b.rhoT * (1 + 0.12 * Math.sin(this.clock * 0.13 + b.phase)) - b.rho) * Math.min(1, dt * 0.3)
        b.v += (sp.vCircle - b.v) * Math.min(1, dt)
        b.theta += (b.dir * b.v * dt) / b.rho
        const t = f.simMs / 1000 - this.viewsSimS
        b.x = th.wx + tf.vE * t + b.rho * Math.sin(b.theta)
        b.z = th.wz - tf.vN * t - b.rho * Math.cos(b.theta)
        b.psi = b.theta + (b.dir * Math.PI) / 2
        b.bank = b.dir * Math.atan((b.v * b.v) / (G * b.rho))
        // ¿sube? si no, se va (arriba o con la térmica muerta)
        b.vy = air - sinkAt(b.v, b.bank)
        b.weak = b.vy < 0.15 ? b.weak + dt : Math.max(0, b.weak - dt)
        if (b.y > ceil) b.vy = Math.min(b.vy, -0.2)
        if (b.weak > 18 || (b.y > ceil - 40 && b.weak > 6)) this.toGlide(b, f)
      }
    } else if (b.mode === 'glide' || b.mode === 'leave') {
      b.v += ((b.mode === 'leave' ? sp.vGlide * 0.9 : sp.vGlide) - b.v) * Math.min(1, dt * 0.5)
      // hacia la térmica elegida (o hacia fuera)
      const want = Math.atan2(b.tx - b.x, -(b.tz - b.z))
      this.turnTo(b, want, dt, 28 * DEG)
      b.x += (b.v * Math.sin(b.psi) + b.ax) * dt
      b.z += (-b.v * Math.cos(b.psi) + b.az) * dt
      b.vy = air - sinkAt(b.v, b.bank)
      if (b.mode === 'glide') {
        const th = this.findView(b.thId)
        if (th && tf) {
          const t = f.simMs / 1000 - this.viewsSimS
          const cx = th.wx + tf.vE * t
          const cz = th.wz - tf.vN * t
          b.tx = cx
          b.tz = cz
          const r2 = allenProfile(tf.zi, tf.wstar, Math.max(30, b.y - th.groundY)).r2 * th.rk
          if (Math.hypot(b.x - cx, b.z - cz) < Math.max(r2, 60)) {
            b.mode = 'thermal'
            b.theta = Math.atan2(b.x - cx, -(b.z - cz))
            b.rho = Math.max(b.rhoT, Math.hypot(b.x - cx, b.z - cz))
            b.weak = 0
          }
        } else this.toGlide(b, f)
        // bajo y sin nada: aletea
        if (agl < 120) b.mode = 'flap'
      } else if (agl < 40) b.vy = Math.max(b.vy, 0)
    } else if (b.mode === 'ridge') {
      b.v += (sp.vCircle * 1.15 - b.v) * Math.min(1, dt)
      b.legT += dt
      // va y viene a lo largo de la ladera; si deja de subir o lleva mucho en un sentido, da la vuelta
      const lift = air - sinkAt(b.v, 0)
      b.weak = lift < 0 ? b.weak + dt : Math.max(0, b.weak - dt)
      if ((b.weak > 4 && b.legT > 8) || b.legT > 70) {
        b.tx = b.psi + Math.PI
        b.legT = 0
        b.weak = 0
        b.flapT = 0
      }
      if (b.legT < 6 && b.tx !== 0) this.turnTo(b, b.tx, dt, 35 * DEG)
      else b.bank *= 1 - Math.min(1, dt * 2)
      // demasiado cerca del suelo: un poco hacia fuera (a sotavento)
      if (agl < 25) b.psi += 0.2 * dt * Math.sign(angDiff(Math.atan2(b.ax, -b.az), b.psi))
      b.x += (b.v * Math.sin(b.psi) + b.ax) * dt
      b.z += (-b.v * Math.cos(b.psi) + b.az) * dt
      b.vy = Math.min(lift, b.y > ceil ? 0 : 3)
      if (b.weak > 25) this.toGlide(b, f)
    } else {
      // aleteando: recto con giros suaves, sin perder altura
      b.v += (sp.vCircle * 1.2 - b.v) * Math.min(1, dt)
      b.flapT = 1
      b.legT += dt
      if (b.legT > 20) {
        b.tx = b.psi + (Math.random() - 0.5) * 1.5
        b.legT = 0
      }
      this.turnTo(b, b.tx || b.psi, dt, 20 * DEG)
      b.x += (b.v * Math.sin(b.psi) + b.ax) * dt
      b.z += (-b.v * Math.cos(b.psi) + b.az) * dt
      b.vy = (b.groundY + 70 - b.y) * 0.1
      // si encuentra una térmica, la aprovecha
      if (tf && this.nViews && Math.random() < dt * 0.05) this.toGlide(b, f)
    }
    b.y += b.vy * dt
    if (b.y < b.groundY + 8) {
      b.y = b.groundY + 8
      if (b.mode === 'glide') b.mode = 'flap'
    }
    b.gamma = Math.atan2(b.vy, b.v) * 0.5
    // aleteo: en 'flap' siempre; al cambiar de térmica, unos golpes; si no, quieta
    b.flapT = Math.max(0, b.flapT - dt * 0.4)
    const flapOn = b.mode === 'flap' || b.flapT > 0.5
    b.flap += ((flapOn ? 1 : 0) - b.flap) * Math.min(1, dt * 3)
    b.phase += dt * Math.PI * 2 * sp.flapHz
  }

  private turnTo(b: Bird, want: number, dt: number, maxBank: number): void {
    const err = angDiff(want, b.psi)
    const bankT = Math.max(-maxBank, Math.min(maxBank, err * 1.2))
    b.bank += (bankT - b.bank) * Math.min(1, dt * 1.5)
    b.psi += ((G * Math.tan(b.bank)) / Math.max(b.v, 5)) * dt
  }

  /** Deja lo que hacía y planea hacia otra térmica que alcance (o se va). */
  private toGlide(b: Bird, f: BirdsFrame): void {
    const tf = f.field?.thermals ?? null
    const L = b.sp.vGlide / b.sp.sinkGlide
    let best: ThermalView | null = null
    let bestScore = 0
    if (tf) {
      for (let k = 0; k < this.nViews; k++) {
        const th = this.views[k]
        if (th.id === b.thId) continue
        const t = f.simMs / 1000 - this.viewsSimS
        const cx = th.wx + tf.vE * t
        const cz = th.wz - tf.vN * t
        const d = Math.hypot(cx - b.x, cz - b.z)
        // llega con 150 m sobre su suelo
        const reach = (b.y - th.groundY - 150) * L
        if (d > reach || d < 100) continue
        const score = (th.strength * th.q) / (1 + d / 1500)
        if (score > bestScore) {
          bestScore = score
          best = th
        }
      }
    }
    b.weak = 0
    b.flapT = 1
    if (best) {
      b.mode = 'glide'
      b.thId = best.id
      b.tx = best.wx
      b.tz = best.wz
    } else {
      b.mode = 'leave'
      b.thId = -1
      // lejos de la cámara
      const cam = f.camera.position
      const a = Math.atan2(b.x - cam.x, -(b.z - cam.z))
      b.tx = b.x + Math.sin(a) * 5000
      b.tz = b.z - Math.cos(a) * 5000
    }
  }

  private findView(id: number): ThermalView | null {
    if (id < 0) return null
    for (let k = 0; k < this.nViews; k++) if (this.views[k].id === id) return this.views[k]
    return null
  }
  /** instante (s) de la última consulta de térmicas: las posiciones de `views` son de entonces */
  private viewsSimS = 0

  // ---------------------------------------------------------------------------

  private draw(f: BirdsFrame): void {
    const cam = f.camera.position
    let n = 0
    for (const b of this.birds) {
      const d = Math.hypot(b.x - cam.x, b.y - cam.y, b.z - cam.z)
      if (d > DRAW_DIST || b.vis <= 0) continue
      // de lejos, nunca menos de ~1,3 píxeles de envergadura (como un punto que se ve)
      const minSpan = 1.3 * pixelScale.value * d
      const s = Math.max(b.sp.span, Math.min(b.sp.span * 2.5, minSpan)) * Math.min(1, b.vis * 1.5)
      // (Euler YZX: primero el alabeo sobre x, luego el cabeceo sobre z, luego el rumbo sobre y)
      _e.set(b.bank, Math.PI / 2 - b.psi, b.gamma)
      _q.setFromEuler(_e)
      _m.compose(_p.set(b.x, b.y, b.z), _q, _s.set(s, s, s))
      this.mesh.setMatrixAt(n, _m)
      const o = n * 4
      this.flapArr[o] = b.phase
      this.flapArr[o + 1] = 0.55 * b.flap
      this.flapArr[o + 2] = b.sp.dihedral * (1 - b.flap)
      this.flapArr[o + 3] = b.sp.fork
      // colores en lineal, calculados una vez por especie
      const lc = linearColors(b.sp)
      this.color.setRGB(lc[0], lc[1], lc[2])
      this.mesh.setColorAt(n, this.color)
      const c = n * 3
      this.colArr[c] = lc[3]
      this.colArr[c + 1] = lc[4]
      this.colArr[c + 2] = lc[5]
      this.col2Arr[c] = lc[6]
      this.col2Arr[c + 1] = lc[7]
      this.col2Arr[c + 2] = lc[8]
      n++
    }
    this.mesh.count = n
    this.mesh.instanceMatrix.needsUpdate = true
    if (this.mesh.instanceColor) this.mesh.instanceColor.needsUpdate = true
    this.flapAttr.needsUpdate = true
    this.colAttr.needsUpdate = true
    this.col2Attr.needsUpdate = true
  }

  /** Cuántas hay y qué hacen (pruebas y telemetría). */
  describe(): string {
    const m: Record<string, number> = {}
    for (const b of this.birds) m[b.mode] = (m[b.mode] ?? 0) + 1
    return `${this.birds.length} aves ${JSON.stringify(m)}`
  }

  /** Re-centrado del mundo. */
  rebase(mm: Matrix4): void {
    for (const b of this.birds) {
      _p.set(b.x, b.y, b.z).applyMatrix4(mm)
      b.x = _p.x
      b.y = _p.y
      b.z = _p.z
      b.groundY = _p.y - (b.y - b.groundY)
    }
    // (las térmicas se vuelven a pedir)
    this.nViews = 0
    this.viewsAt = -1e9
  }

  dispose(): void {
    this.group.removeFromParent()
    this.mesh.geometry.dispose()
  }
}

function geoOf(world: World, p: Vector3): [number, number] {
  const g = world.frame.worldToGeo(p)
  return [g.lat, g.lon]
}

function inView(cam: PerspectiveCamera, b: Bird): boolean {
  _p.set(b.x, b.y, b.z).applyMatrix4(cam.matrixWorldInverse)
  if (_p.z > 0) return false
  const k = Math.tan((cam.fov * DEG) / 2) * -_p.z
  return Math.abs(_p.y) < k * 1.1 && Math.abs(_p.x) < k * cam.aspect * 1.1
}

function angDiff(a: number, b: number): number {
  let d = (a - b) % (Math.PI * 2)
  if (d > Math.PI) d -= Math.PI * 2
  if (d < -Math.PI) d += Math.PI * 2
  return d
}

function hash01(a: number, b: number): number {
  let h = Math.imul(a | 0, 0x9e3779b1) ^ Math.imul(b + 1, 0x85ebca6b)
  h ^= h >>> 15
  h = Math.imul(h, 0x2c1b3c6d)
  h ^= h >>> 12
  return (h >>> 0) / 4294967296
}

const _linear = new Map<string, number[]>()
const _lc = new Color()
/** cuerpo, cobertoras y remeras de la especie en lineal (r, g, b ×3) */
function linearColors(sp: Species): number[] {
  let v = _linear.get(sp.id)
  if (!v) {
    v = []
    for (const h of [sp.body, sp.covert, sp.flight]) {
      _lc.set(h).convertSRGBToLinear()
      v.push(_lc.r, _lc.g, _lc.b)
    }
    _linear.set(sp.id, v)
  }
  return v
}

// ---------------------------------------------------------------------------
// Modelo: envergadura 1 (x adelante, y arriba, z a la derecha)
// ---------------------------------------------------------------------------

/**
 * part: 0 cuerpo, 1 cobertoras (mitad delantera del ala), 2 remeras (mitad trasera y la punta), 3 cola.
 */
function birdGeometry(): BufferGeometry {
  const pos: number[] = []
  const part: number[] = []
  const tri = (a: number[], b: number[], c: number[], p: number) => {
    pos.push(...a, ...b, ...c)
    part.push(p, p, p)
  }
  // cuerpo: huso de rombo
  const nose = [0.27, 0.0, 0]
  const tail = [-0.2, 0.005, 0]
  const top = [0.02, 0.045, 0]
  const bot = [0.02, -0.05, 0]
  const L = [0.02, -0.005, -0.045]
  const R = [0.02, -0.005, 0.045]
  for (const [a, b] of [
    [top, R],
    [R, bot],
    [bot, L],
    [L, top],
  ]) {
    tri(nose, a, b, 0)
    tri(tail, b, a, 0)
  }
  // alas (las dos: s = ±1)
  for (const s of [1, -1]) {
    const z = (v: number) => s * v
    // borde de ataque y de salida en la raíz, el codo y la punta; la línea que separa cobertoras y remeras
    const rootLE = [0.09, 0, z(0.04)]
    const rootMid = [0.0, 0, z(0.04)]
    const rootTE = [-0.12, 0, z(0.04)]
    const elbLE = [0.085, 0, z(0.25)]
    const elbMid = [0.0, 0, z(0.25)]
    const elbTE = [-0.13, 0, z(0.25)]
    // la mano apenas se estrecha y acaba roma: de ahí salen los «dedos» (las primarias separadas de
    // las planeadoras de ala ancha: buitres, águilas, cigüeñas, ratoneros)
    const tipLE = [0.05, 0, z(0.44)]
    const tipTE = [-0.1, 0, z(0.44)]
    const tipMid = [-0.02, 0, z(0.44)]
    // tramo interior
    tri(rootLE, elbLE, elbMid, 1)
    tri(rootLE, elbMid, rootMid, 1)
    tri(rootMid, elbMid, elbTE, 2)
    tri(rootMid, elbTE, rootTE, 2)
    // tramo exterior (mano): cobertoras delante, primarias detrás
    tri(elbLE, tipLE, tipMid, 1)
    tri(elbLE, tipMid, elbMid, 1)
    tri(elbMid, tipMid, tipTE, 2)
    tri(elbMid, tipTE, elbTE, 2)
    // cinco dedos en abanico, el del medio el más largo
    for (let k = 0; k < 5; k++) {
      const x0 = 0.05 - k * 0.03
      const len = [0.07, 0.095, 0.1, 0.085, 0.06][k]
      const sweep = (k - 1.5) * 0.012
      tri([x0, 0, z(0.44)], [x0 - 0.012 - sweep, 0, z(0.44 + len)], [x0 - 0.026, 0, z(0.44)], 2)
    }
  }
  // cola (abanico; la horquilla la abre el sombreador)
  tri([-0.17, 0, -0.03], [-0.36, 0, -0.07], [-0.36, 0, 0], 3)
  tri([-0.17, 0, -0.03], [-0.36, 0, 0], [-0.17, 0, 0.03], 3)
  tri([-0.17, 0, 0.03], [-0.36, 0, 0], [-0.36, 0, 0.07], 3)
  const g = new BufferGeometry()
  g.setAttribute('position', new BufferAttribute(new Float32Array(pos), 3))
  g.setAttribute('part', new BufferAttribute(new Float32Array(part), 1))
  g.computeVertexNormals()
  return g
}

function birdMaterial(): MeshStandardMaterial {
  const m = new MeshStandardMaterial({ roughness: 0.85, metalness: 0, side: DoubleSide })
  m.onBeforeCompile = (shader) => {
    shader.vertexShader = shader.vertexShader
      .replace(
        '#include <common>',
        /* glsl */ `#include <common>
        attribute float part;
        attribute vec4 iFlap;   // fase, amplitud, diedro, horquilla de la cola
        attribute vec3 iCol;    // cobertoras
        attribute vec3 iCol2;   // remeras
        varying vec3 vBirdCol;
        // ala: gira sobre el hombro (z = ±0,04) y la mano sobre el codo (z = ±0,25)
        vec3 birdWing(vec3 p, out float th) {
          float az = abs(p.z);
          float sg = p.z < 0.0 ? -1.0 : 1.0;
          float a1 = iFlap.z + iFlap.y * sin(iFlap.x);
          float a2 = a1 + 0.6 * iFlap.y * sin(iFlap.x - 0.8) + 0.5 * iFlap.z;
          th = az > 0.25 ? a2 : a1;
          if (az <= 0.041) return p;
          float s1 = min(az, 0.25) - 0.04;
          float s2 = max(az - 0.25, 0.0);
          vec2 q = vec2(0.04, 0.0) + s1 * vec2(cos(a1), sin(a1)) + s2 * vec2(cos(a2), sin(a2));
          // (al bajar el ala, la mano se recoge un poco)
          return vec3(p.x, p.y + q.y, sg * q.x);
        }`,
      )
      .replace(
        '#include <beginnormal_vertex>',
        /* glsl */ `#include <beginnormal_vertex>
        float birdTh = 0.0;
        vec3 birdP = position;
        if (part > 0.5 && part < 2.5) {
          birdP = birdWing(position, birdTh);
          float sg = position.z < 0.0 ? -1.0 : 1.0;
          objectNormal = vec3(0.0, cos(birdTh), -sg * sin(birdTh)) * sign(objectNormal.y + 1e-4);
        }`,
      )
      .replace(
        '#include <begin_vertex>',
        /* glsl */ `vec3 transformed = birdP;
        if (part > 2.5 && abs(position.z) < 0.001 && position.x < -0.3) transformed.x += 0.09 * iFlap.w;
        vBirdCol = part < 0.5 || part > 2.5 ? vec3(1.0) : (part < 1.5 ? iCol : iCol2);`,
      )
      .replace(
        '#include <color_vertex>',
        /* glsl */ `#include <color_vertex>`,
      )
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', '#include <common>\nvarying vec3 vBirdCol;')
      .replace(
        '#include <color_fragment>',
        /* glsl */ `#include <color_fragment>
        // cuerpo y cola: el color de la instancia; alas: cobertoras y remeras
        if (vBirdCol.r < 0.999 || vBirdCol.g < 0.999 || vBirdCol.b < 0.999) diffuseColor.rgb = vBirdCol;`,
      )
      .replace('#include <dithering_fragment>', '#include <dithering_fragment>\n\tgl_FragColor.a = 0.0;')
  }
  m.customProgramCacheKey = () => 'birds-v1'
  return m
}
