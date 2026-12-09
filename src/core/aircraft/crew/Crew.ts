// Tripulación de un aparato: piloto y pasajero realistas (CrewFigure.ts) sentados donde el modelo trae su
// maniquí horneado (`pilot_front`, `pilot_rear`; blender/pilot.py), con las manos y los pies en los mandos.
//
//  · El maniquí del modelo sigue ahí: da las medidas del asiento (cadera, ojo, hombros, codos, rodillas,
//    muñecas, tobillos), se ve mientras la persona se descarga y de lejos (una figura articulada por
//    aparato es cara de dibujar), y se oculta entero (también sus brazos sueltos) cuando está la persona.
//  · Manos: cada una tiene su mando «de casa» (palanca, gas; si no hay, descansa en el muslo) y lo agarra de
//    verdad: se busca el mango en la geometría del mando, se prueba la mano alrededor y se elige la postura
//    más natural y más cercana a donde tenía la mano el maniquí. Cuando se mueve otra palanca de la cabina
//    (aerofrenos, compensador, freno del rotor, suelta…; los nodos con `extras.anim`) o cambia un
//    interruptor del panel, la mano que queda a su lado va hasta allí, lo acciona y vuelve.
//  · Pies: en los pedales (o en el reposapiés), con la suela de la bota donde la tenía el maniquí.
//  · En la vista de cabina la persona se queda sin cabeza: lo que se ve es el propio cuerpo.
//
// Un aparato nuevo no necesita nada más que su maniquí con `rig=True`; si una palanca no se agarra bien,
// se le puede decir cómo con `extras.grip` (ver `gripOf`).

import { Matrix4, Mesh, MeshStandardMaterial, Object3D, Quaternion, Raycaster, Vector3, type Camera } from 'three'
import { CrewFigure, SIDES, type FootGoal, type HandGoal, type Seat, type SeatSide, type Side } from './CrewFigure.ts'
import { loadCrew, makeOutfit, type CrewId, type CrewStyle } from './CrewLibrary.ts'

/** estado del aparato que hace mover una mano hasta el panel */
export interface CrewState {
  lights: boolean
  engine: boolean
  rotorBrake: boolean
  /** cable o cuerda de lanzamiento enganchados (planeadores): la mano izquierda, en el pomo de suelta */
  cable?: boolean
}
/** mando animado del modelo (AircraftView): nodo y fuentes que lo mueven */
export interface CrewControl {
  o: Object3D
  src: string[]
}

/** fuentes de `extras.anim` que son palancas que se accionan con la mano (lo demás son superficies o pedales) */
const HAND_SOURCES = /^(brake|pre|rbrake|airbrake|trim|flapLever|release|gear)$/
/** las que se sujetan mientras están accionadas (las demás se dejan donde quedan y la mano vuelve a lo suyo) */
const MOMENTARY = /^(pre|release|airbrake)$/
const SWITCHES: Record<'lights' | 'engine' | 'rotorBrake', string[]> = {
  lights: ['sw_light', 'sw_nav', 'sw_strobe', 'sw_land', 'sw_acl'],
  engine: ['key', 'sw_ign1'],
  rotorBrake: ['sw_rbrake', 'sw_flight'],
}
/** estilo de los aparatos que no se deduce del modelo */
const STYLE: Record<string, CrewStyle> = { sigilo: 'future', vencejo: 'future' }
/** cabinas estrechas: media anchura libre a la altura de los brazos (m). A quien no cabe de hombros se le sale el brazo por el costado. */
const ROOM: Record<string, number> = { cierva_c19: 0.24 }
/** apoyo del metatarso de la bota del maniquí respecto a su tobillo: a lo largo de la suela y bajo ella (pilot.py) */
const DUMMY_BALL = { f: 0.13, u: -0.085 }
/** de cerca, la persona; de lejos, el maniquí (m, con histéresis) */
const NEAR_IN = 45
const NEAR_OUT = 60
/** respaldo a partir del cual el ocupante va tumbado, no sentado (rad) */
const LYING = 55 * (Math.PI / 180)
/**
 * Para alcanzar algo lejano el tronco gira adelantando ese hombro (hasta MAX_TWIST) y, si no basta, se inclina
 * hacia delante: poco en la vista de cabina (la cámara no se mueve con la cabeza, y se vería el propio cuello) y
 * más visto desde fuera. SHOULDER_H y SHOULDER_W: altura del hombro sobre la cadera y distancia al eje del tronco.
 */
/** medio grueso de un dedo (m): el que roza el extremo de un pomo aún se apoya en él */
const FINGER_HALF = 0.008
/** la mano que descansa en el muslo, por fuera de su eje (m): encima, sin llegar al borde, donde la pierna ya
 * cae (los dedos quedaban en el aire), ni hacia dentro, junto a la mano de la palanca (parecía cogerla con las dos) */
const THIGH_OUT = 0.035
/** del extremo de la palanca al centro del agarre (m): el índice justo bajo la cabeza de la empuñadura */
const GRIP_TOP = 0.05
const MAX_TWIST = 32 * (Math.PI / 180)
const MAX_LEAN_IN = 4 * (Math.PI / 180)
const MAX_LEAN_OUT = 13 * (Math.PI / 180)
const SHOULDER_H = 0.44
const SHOULDER_W = 0.19

interface Grip {
  /** mando al que va pegada la mano (null: un punto fijo del asiento) e inversa de su matriz de reposo */
  node: Object3D | null
  restInv: Matrix4
  pos: Vector3
  fwd: Vector3
  palm: Vector3
  curl: number
  index: number
  thumb: number
  /** el mango, en la escena del GLB en reposo: centro, eje y radio */
  wrap?: { c: Vector3; axis: Vector3; r: number; h: number; lie?: boolean }
  /** codo junto al cuerpo (palancas del costado) y dedos juntos (ver `HandGoal`) */
  elbowOut?: number
  spread?: number
  /** agarre que no es fijo: lo recoloca cada fotograma (la mano que descansa en el muslo sigue a la pierna) */
  live?: () => void
}
interface Lever {
  node: Object3D
  momentary: boolean
  restQ: Quaternion
  restP: Vector3
  lastQ: Quaternion
  lastP: Vector3
  hot: number
  side: Side | null
  grip: Grip | null
}
interface Hand {
  home: Grip
  cur: HandGoal
  from: HandGoal
  target: Grip
  t: number
  /** pulsación en curso en el panel */
  poke: Grip | null
  pokeTime: number
}
interface Foot {
  node: Object3D | null
  restInv: Matrix4
  ankle: Vector3
  sole: Vector3
  up: Vector3
}
interface Occupant {
  seat: Seat
  figure: CrewFigure
  hands: Record<Side, Hand>
  feet: Record<Side, Foot>
  levers: Lever[]
  lean: number
  twist: number
}

const _m = new Matrix4()
const _m2 = new Matrix4()
const _v = new Vector3()
const _v2 = new Vector3()
const _goal: FootGoal = { ankle: new Vector3(), sole: new Vector3(), up: new Vector3() }
const XAXIS = new Vector3(1, 0, 0)
const YAXIS = new Vector3(0, 1, 0)
const ZAXIS = new Vector3(0, 0, 1)

const newGoal = (): HandGoal => ({ pos: new Vector3(), fwd: new Vector3(1, 0, 0), palm: new Vector3(0, -1, 0), curl: 0.3, index: 0.3, thumb: 0.3, wrap: { c: new Vector3(), axis: new Vector3(0, 1, 0), r: 0, h: Infinity }, elbowOut: 0, spread: 1 })
function copyGoal(a: HandGoal, b: HandGoal): void {
  a.pos.copy(b.pos)
  a.fwd.copy(b.fwd)
  a.palm.copy(b.palm)
  a.curl = b.curl
  a.index = b.index
  a.thumb = b.thumb
  a.elbowOut = b.elbowOut
  a.spread = b.spread
  copyWrap(a, b)
}
function copyWrap(a: HandGoal, b: HandGoal): void {
  a.wrap.c.copy(b.wrap.c)
  a.wrap.axis.copy(b.wrap.axis)
  a.wrap.r = b.wrap.r
  a.wrap.h = b.wrap.h
  a.wrap.lie = b.wrap.lie
}

export class Crew {
  private scene: Object3D | null = null
  private token = 0
  private occupants: (Occupant | null)[] = [null, null]
  /** maniquíes del modelo: [delantero, trasero], cada uno con sus tramos sueltos */
  private baked: Object3D[][] = [[], []]
  private cockpit = false
  private passenger = false
  private near = false
  private camDist = Infinity
  private state: CrewState | null = null
  /** semilla de las personas y su ropa (null: al azar en cada carga, así cambian de un vuelo a otro) */
  seed: number | null = null

  private readonly player: boolean

  constructor(player: boolean) {
    this.player = player
  }

  /** La persona del asiento delantero está puesta y a la vista (el maniquí del modelo, oculto). */
  get active(): boolean {
    return this.occupants[0] !== null && (this.player || this.near)
  }
  /** Las personas ya están cargadas (para las capturas del laboratorio). */
  get ready(): boolean {
    return this.scene === null || this.occupants[0] !== null || this.baked[0].length === 0
  }

  /**
   * Sienta a la tripulación en el modelo recién cargado. `scene`: la escena del GLB, con todos sus nodos en
   * reposo; `controls`: sus mandos animados; `glider`: aparato sin motor ni rotor.
   */
  attach(scene: Object3D, modelKey: string, controls: CrewControl[], glass: readonly Mesh[], glider: boolean): void {
    this.detach()
    this.scene = scene
    const token = ++this.token
    const front = scene.getObjectByName('pilot_front')
    if (!front) return
    scene.traverse((o) => {
      if (o.name.startsWith('pilot_front')) this.baked[0].push(o)
      else if (o.name.startsWith('pilot_rear')) this.baked[1].push(o)
    })
    const seat = frontSeat(scene, front)
    const rear = scene.getObjectByName('pilot_rear')
    let back: Seat | null = rear ? rearSeat(scene, front, rear, seat) : null
    // (quien va tumbado no es un tripulante: el paciente en la camilla del C-44 se queda como lo trae el modelo)
    if (back && Math.abs(back.back) > LYING) back = null
    const seats = [seat, back]
    const style = STYLE[modelKey] ?? styleOf(front, glass, seat, glider, scene)
    const seed = this.seed ?? Math.floor(Math.random() * 0x7fffffff)
    const room = ROOM[modelKey]
    const first = makeOutfit(style, seed, undefined, room)
    const outfits = [first, makeOutfit(style, seed + 7919, first.person, room)]
    // (sonda de distancia: mientras se ve el maniquí, es él quien dice a qué distancia está la cámara)
    this.probe(front)
    seats.forEach((st, i) => {
      if (!st) return
      void loadCrew(outfits[i].person as CrewId)
        .then((asset) => {
          if (token !== this.token || this.scene !== scene) return
          const figure = new CrewFigure(asset, outfits[i], st)
          scene.add(figure.root)
          const env = envOf(scene)
          if (env) figure.setEnvMap(env)
          this.probe(figure.root)
          this.occupants[i] = this.seatOccupant(scene, figure, st, i === 0 ? controls : [], i === 0)
          this.apply()
        })
        .catch((err) => console.warn('No se pudo cargar al tripulante; se queda el maniquí del modelo.', err))
    })
    this.apply()
  }

  detach(): void {
    this.token++
    for (const o of this.occupants) o?.figure.dispose()
    this.occupants = [null, null]
    this.baked = [[], []]
    this.scene = null
    this.state = null
    this.camDist = Infinity
    this.near = false
  }

  setCockpitView(cockpit: boolean): void {
    this.cockpit = cockpit
    this.apply()
  }

  setPassenger(p: boolean): void {
    this.passenger = p
    this.apply()
  }

  /** Quién se ve en cada asiento: la persona (de cerca) o el maniquí del modelo. */
  private apply(): void {
    const near = this.player || this.near
    this.occupants.forEach((o, i) => {
      const wanted = i === 0 || this.passenger
      const person = o !== null && near && wanted
      if (o) {
        o.figure.root.visible = person
        o.figure.setFirstPerson(i === 0 && this.cockpit)
      }
      const dummy = wanted && !person && !(i === 0 && this.cockpit)
      for (const n of this.baked[i]) n.visible = dummy
    })
  }

  private probe(root: Object3D): void {
    let done = false
    // (una malla que siempre se dibuje: el mono de la persona o el propio maniquí)
    ;(root.getObjectByName('suit') ?? root).traverse((o) => {
      const m = o as Mesh
      if (done || !m.isMesh) return
      done = true
      m.onBeforeRender = (_r, _s, camera: Camera) => {
        if (this.scene) this.camDist = _v.setFromMatrixPosition(camera.matrixWorld).distanceTo(_v2.setFromMatrixPosition(this.scene.matrixWorld))
      }
    })
  }

  // -------------------------------------------------------------------------
  // Sentar a una persona: mandos de casa, pies, palancas a su alcance
  // -------------------------------------------------------------------------
  private seatOccupant(scene: Object3D, figure: CrewFigure, seat: Seat, controls: CrewControl[], pilot: boolean): Occupant {
    // pies: en su pedal (o en el reposapiés), donde los tenía el maniquí
    const feet = {} as Record<Side, Foot>
    for (const s of SIDES) {
      const side = seat[s]
      const node = pilot ? (scene.getObjectByName(s === 'l' ? 'pedal_L' : 'pedal_R') ?? scene.getObjectByName('foot_bar') ?? null) : null
      const ankle = side.ankle?.clone() ?? new Vector3(seat.hip.x + 0.62, seat.hip.y - 0.13, seat.hip.z + (s === 'l' ? -0.16 : 0.16))
      const knee = side.knee ?? _v.set(seat.hip.x + 0.42, seat.hip.y + 0.12, ankle.z)
      // bota del maniquí: suela a escuadra con la espinilla y 9° de punta arriba (blender/pilot.py)
      const down = ankle.clone().sub(knee).normalize()
      const fwd = XAXIS.clone().addScaledVector(down, -down.x).normalize()
      const sole = fwd.multiplyScalar(0.95).addScaledVector(YAXIS, 0.15).normalize()
      const up = new Vector3().crossVectors(ZAXIS, sole).normalize()
      // (la planta de la bota de la persona, donde estaba la del maniquí)
      const b = figure.ball[s]
      ankle.addScaledVector(sole, DUMMY_BALL.f - b.f).addScaledVector(up, DUMMY_BALL.u - b.u)
      feet[s] = { node, restInv: node ? sceneMatrix(node, scene, new Matrix4()).invert() : new Matrix4(), ankle, sole, up }
      this.foot(figure, s, feet[s], scene)
    }
    // manos: el mando que el maniquí tenía en esa mano; si no tenía ninguno, sobre el muslo
    const hands = {} as Record<Side, Hand>
    const homes = pilot ? ['stick', 'throttle'].map((n) => scene.getObjectByName(n)).filter((o): o is Object3D => !!o) : []
    for (const s of SIDES) {
      const hint = seat[s].wrist
      let home: Grip | null = null
      let best = 0.13
      for (const node of homes) {
        if (!hint && (node.name === 'stick') !== (s === 'r')) continue
        const g = gripOf(figure, s, node, scene, hint)
        if (!g) continue
        const d = hint ? g.pos.distanceTo(hint) : 0
        // (un mando, una mano: si la otra mano del maniquí también lo tiene a mano y es el suyo, la palanca de la
        // derecha y el gas de la izquierda, se queda con él; en el ASW 20 la palanca entre las rodillas queda
        // junto a la izquierda, apoyada en el muslo)
        const os: Side = s === 'l' ? 'r' : 'l'
        const other = (node.name === 'stick') === (os === 'r') ? hint && seat[os].wrist : null
        const og = other ? gripOf(figure, os, node, scene, other) : null
        if (og && other && og.pos.distanceTo(other) < 0.13) continue
        if (d < best) {
          best = d
          home = g
        }
      }
      // (el maniquí no la tenía en ningún mando, pero el suyo está a mano: el gas no se mueve solo)
      if (!home && hint) {
        for (const node of homes) {
          if ((node.name === 'stick') !== (s === 'r')) continue
          const g = gripOf(figure, s, node, scene, null)
          if (g && g.pos.distanceTo(figure.shoulder(s, _v)) < figure.armLength) home = g
        }
      }
      home ??= thighRest(figure, s)
      const cur = newGoal()
      evalGrip(home, scene, cur)
      const from = newGoal()
      copyGoal(from, cur)
      hands[s] = { home, cur, from, target: home, t: 1, poke: null, pokeTime: 0 }
      figure.setHand(s, cur)
    }
    // palancas de la cabina que se accionan con la mano y quedan a su alcance
    const levers: Lever[] = []
    const mounted = (o: Object3D) => {
      for (let p = o.parent; p && p !== scene; p = p.parent) if (homes.includes(p)) return true
      return false
    }
    const add = (node: Object3D, momentary: boolean) => {
      if (homes.includes(node) || mounted(node) || levers.some((l) => l.node === node)) return
      const lever: Lever = { node, momentary, restQ: node.quaternion.clone(), restP: node.position.clone(), lastQ: node.quaternion.clone(), lastP: node.position.clone(), hot: 0, side: null, grip: null }
      // la mano de su lado (la izquierda si queda en medio: la derecha no suelta la palanca); si no llega, la otra
      const c = sceneMatrix(node, scene, _m).elements
      const order: Side[] = c[14] <= seat.hip.z + 0.06 ? ['l', 'r'] : ['r', 'l']
      for (const s of order) {
        const g = gripOf(figure, s, node, scene, null)
        // (con lo que añade el tronco al inclinarse un poco: ver `pose`)
        if (g && g.pos.distanceTo(figure.shoulder(s, _v)) < figure.armLength + 0.04 + SHOULDER_H * MAX_LEAN_IN) {
          lever.side = s
          lever.grip = g
          g.elbowOut = 1
          break
        }
      }
      if (lever.grip) levers.push(lever)
    }
    for (const c of controls) if (c.src.some((x) => HAND_SOURCES.test(x))) add(c.o, c.src.some((x) => MOMENTARY.test(x)))
    for (const n of ['brake_lever', 'starter_lever']) {
      const o = scene.getObjectByName(n)
      if (o && pilot) add(o, n === 'starter_lever')
    }
    return { seat, figure, hands, feet, levers, lean: 0, twist: 0 }
  }

  private foot(figure: CrewFigure, s: Side, f: Foot, scene: Object3D): void {
    if (f.node) _m.multiplyMatrices(sceneMatrix(f.node, scene, _m2), f.restInv)
    else _m.identity()
    _goal.ankle.copy(f.ankle).applyMatrix4(_m)
    _goal.sole.copy(f.sole).transformDirection(_m)
    _goal.up.copy(f.up).transformDirection(_m)
    figure.setFoot(s, _goal)
  }

  // -------------------------------------------------------------------------
  // Cada fotograma (después de mover los mandos del aparato)
  // -------------------------------------------------------------------------
  /** Devuelve true si la persona del asiento delantero está a la vista (el maniquí no hace falta moverlo). */
  update(dt: number, st: CrewState): boolean {
    const scene = this.scene
    if (!scene) return false
    const near = this.player || (this.near ? this.camDist < NEAR_OUT : this.camDist < NEAR_IN)
    if (near !== this.near) {
      this.near = near
      this.apply()
    }
    const pilot = this.occupants[0]
    if (!pilot || !(this.player || this.near)) {
      this.state = { ...st }
      return false
    }
    // interruptores del panel: al cambiar su estado, un dedo va a pulsarlo
    if (this.state) {
      for (const k of Object.keys(SWITCHES) as (keyof typeof SWITCHES)[]) {
        if (st[k] === this.state[k]) continue
        const node = SWITCHES[k].map((n) => scene.getObjectByName(n)).find((o) => o)
        if (node) this.poke(pilot, node, scene)
      }
    }
    this.state = { ...st }
    // palancas que se están moviendo (o que se sujetan accionadas)
    for (const l of pilot.levers) {
      const moved = l.node.quaternion.angleTo(l.lastQ) > 5e-4 || l.node.position.distanceToSquared(l.lastP) > 1e-9
      l.lastQ.copy(l.node.quaternion)
      l.lastP.copy(l.node.position)
      const held = l.momentary && (l.node.quaternion.angleTo(l.restQ) > 0.02 || l.node.position.distanceToSquared(l.restP) > 4e-6)
      l.hot = moved ? 1.1 : held ? Math.max(l.hot, 0.3) : Math.max(0, l.hot - dt)
    }
    for (const s of SIDES) {
      const h = pilot.hands[s]
      let target = h.home
      let speed = 3.4
      if (h.poke) {
        h.pokeTime -= dt
        if (h.pokeTime <= 0) h.poke = null
        else {
          target = h.poke
          speed = 4.2
        }
      }
      if (!h.poke) {
        let hot = 0
        for (const l of pilot.levers)
          if (l.side === s && l.grip && l.hot > hot) {
            hot = l.hot
            target = l.grip
          }
        // (en el lanzamiento, la mano en la suelta: lista para soltar si algo va mal)
        if (!hot && st.cable)
          for (const l of pilot.levers) if (l.side === s && l.grip && l.node.name === 'release_knob') target = l.grip
      }
      if (target !== h.target) {
        copyGoal(h.from, h.cur)
        h.target = target
        h.t = 0
      }
      h.t = Math.min(1, h.t + dt * speed)
      const g = evalGrip(target, scene, _hg)
      const e = h.t * h.t * (3 - 2 * h.t)
      const far = Math.min(1, h.from.pos.distanceTo(g.pos) / 0.1)
      h.cur.pos.lerpVectors(h.from.pos, g.pos, e)
      // (de un mando a otro la mano se levanta, más cuanto más lejos va: no pasa a través del muslo)
      h.cur.pos.y += Math.min(0.13, 0.04 + 0.3 * Math.max(0, h.from.pos.distanceTo(g.pos) - 0.1)) * Math.sin(Math.PI * e) * far
      h.cur.fwd.lerpVectors(h.from.fwd, g.fwd, e).normalize()
      h.cur.palm.lerpVectors(h.from.palm, g.palm, e).normalize()
      h.cur.curl = h.from.curl + (g.curl - h.from.curl) * e
      h.cur.index = h.from.index + (g.index - h.from.index) * e
      h.cur.thumb = h.from.thumb + (g.thumb - h.from.thumb) * e
      h.cur.elbowOut = h.from.elbowOut + (g.elbowOut - h.from.elbowOut) * e
      h.cur.spread = h.from.spread + (g.spread - h.from.spread) * e
      // (los dedos rodean el mango al que va: el que deja ya no los detiene)
      copyWrap(h.cur, g)
    }
    this.pose(pilot, dt, scene)
    return true
  }

  /**
   * Coloca el cuerpo para lo que piden las manos: si alguna tiene que ir más lejos de lo que da el brazo, el
   * tronco se inclina hacia delante lo justo (como quien se estira hasta el panel), y después pies y manos.
   */
  private pose(o: Occupant, dt: number, scene: Object3D): void {
    const f = o.figure
    // lo que le falta a cada brazo para llegar a lo suyo (solo cuenta lo que queda por delante del hombro)
    const need = { l: 0, r: 0 }
    for (const s of SIDES) {
      const p = o.hands[s].cur.pos
      const sh = f.shoulderRest[s]
      if (p.x > sh.x) need[s] = p.distanceTo(sh) - f.armLength * 0.965
    }
    // girar adelanta un hombro y atrasa el otro: hasta donde el otro brazo siga llegando a su mando
    const far: Side = need.l >= need.r ? 'l' : 'r'
    const other: Side = far === 'l' ? 'r' : 'l'
    let twist = 0
    let lean = 0
    if (need[far] > 0) {
      const spare = Math.max(0, -need[other] - 0.01)
      const turn = Math.min(need[far], spare, SHOULDER_W * Math.sin(MAX_TWIST))
      twist = Math.asin(turn / SHOULDER_W) * (far === 'l' ? 1 : -1)
      lean = Math.min(this.cockpit && this.player ? MAX_LEAN_IN : MAX_LEAN_OUT, (need[far] - turn) / SHOULDER_H)
    }
    const k = Math.min(1, dt * 9)
    o.lean += (lean - o.lean) * k
    o.twist += (twist - o.twist) * k
    f.setLean(o.lean, o.twist)
    for (const s of SIDES) this.foot(f, s, o.feet[s], scene)
    for (const s of SIDES) f.setHand(s, o.hands[s].cur)
  }

  /** Posición actual de la muñeca del piloto, en el mundo (para las vistas del laboratorio de cabinas). */
  handWorld(s: Side, out: Vector3): Vector3 | null {
    const o = this.occupants[0]
    return o && this.scene ? out.copy(o.hands[s].cur.pos).applyMatrix4(this.scene.matrixWorld) : null
  }

  /**
   * Un dedo al interruptor. Va la mano izquierda siempre que llegue (la derecha no suelta la palanca en vuelo);
   * si no llega ni estirándose, la derecha; y si tampoco, nadie: el interruptor se mueve solo.
   */
  private poke(o: Occupant, node: Object3D, scene: Object3D): void {
    const p = new Vector3().setFromMatrixPosition(sceneMatrix(node, scene, _m))
    // (lo que da el brazo con el dedo extendido, más lo que añaden el hombro y el tronco al inclinarse)
    const stretch = 0.05 + SHOULDER_W * Math.sin(MAX_TWIST) + SHOULDER_H * MAX_LEAN_IN
    for (const s of SIDES) {
      const sh = o.figure.shoulderRest[s]
      const reach = o.figure.armLength + o.figure.fingerReach - 0.03
      if (p.distanceTo(sh) > reach + stretch) continue
      const fwd = p.clone().sub(sh).normalize()
      const palm = new Vector3(0, -1, 0).addScaledVector(fwd, fwd.y).normalize()
      const pos = p.clone().addScaledVector(fwd, -o.figure.fingerReach).addScaledVector(palm, -0.012)
      const h = o.hands[s]
      h.poke = { node: null, restInv: new Matrix4(), pos, fwd, palm, curl: 0.95, index: 0, thumb: 0.7 }
      h.pokeTime = 0.9
      return
    }
  }
}

const _hg = newGoal()

/** Postura de la mano en un agarre, con el mando donde esté ahora. */
function evalGrip(g: Grip, scene: Object3D, out: HandGoal): HandGoal {
  g.live?.()
  if (g.node) _m.multiplyMatrices(sceneMatrix(g.node, scene, _m2), g.restInv)
  else _m.identity()
  out.pos.copy(g.pos).applyMatrix4(_m)
  out.fwd.copy(g.fwd).transformDirection(_m)
  out.palm.copy(g.palm).transformDirection(_m)
  out.curl = g.curl
  out.index = g.index
  out.thumb = g.thumb
  out.elbowOut = g.elbowOut ?? 0
  out.spread = g.spread ?? 1
  if (g.wrap) {
    out.wrap.c.copy(g.wrap.c).applyMatrix4(_m)
    out.wrap.axis.copy(g.wrap.axis).transformDirection(_m)
    out.wrap.r = g.wrap.r
    out.wrap.h = g.wrap.h
    out.wrap.lie = g.wrap.lie
  } else out.wrap.r = 0
  return out
}

/** Matriz de `o` en la escena del GLB. */
function sceneMatrix(o: Object3D, scene: Object3D, out: Matrix4): Matrix4 {
  out.identity()
  for (let p: Object3D | null = o; p && p !== scene; p = p.parent) {
    p.updateMatrix()
    out.premultiply(p.matrix)
  }
  return out
}

function envOf(scene: Object3D) {
  let env = null as MeshStandardMaterial['envMap']
  scene.traverse((o) => {
    const m = (o as Mesh).material as MeshStandardMaterial | MeshStandardMaterial[] | undefined
    if (env || !m) return
    for (const x of Array.isArray(m) ? m : [m]) if (x.envMap) env = x.envMap
  })
  return env
}

// ---------------------------------------------------------------------------
// Asientos: lo que dice el maniquí del modelo
// ---------------------------------------------------------------------------
function frontSeat(scene: Object3D, pilot: Object3D): Seat {
  const at = (n: string): Vector3 | null => {
    const o = scene.getObjectByName(`pilot_front_${n}`)
    return o ? new Vector3().setFromMatrixPosition(sceneMatrix(o, scene, _m)) : null
  }
  const side = (S: 'L' | 'R'): SeatSide => ({ shoulder: at(`arm${S}_up`), elbow: at(`arm${S}_lo`), wrist: at(`hand${S}`), knee: at(`leg${S}_lo`), ankle: at(`foot${S}`) })
  const hip = pilot.position.clone()
  const l = side('L')
  const r = side('R')
  const eyeNode = scene.getObjectByName('eye_front')
  let back = 14 * (Math.PI / 180)
  if (l.shoulder && r.shoulder) {
    const mid = l.shoulder.clone().add(r.shoulder).multiplyScalar(0.5).sub(hip)
    back = Math.atan2(-mid.x, mid.y)
  }
  // (sin punto de vista: el del maniquí, 63 cm de espalda y la cabeza encima)
  const eye = eyeNode ? eyeNode.position.clone() : hip.clone().add(new Vector3(-Math.sin(back) * 0.63 + 0.112, Math.cos(back) * 0.63 + 0.079, 0))
  return { hip, eye, back, l, r }
}

/**
 * El maniquí trasero viene en una sola pieza: su postura se saca de su malla, que lleva materiales aparte
 * para el casco y las botas. Los ojos, donde los del delantero respecto a su casco.
 */
function rearSeat(scene: Object3D, front: Object3D, rear: Object3D, fs: Seat): Seat {
  const hip = rear.position.clone()
  const centre = (root: Object3D, mat: RegExp, z: number): Vector3 | null => {
    let n = 0
    const acc = new Vector3()
    root.traverse((o) => {
      const m = o as Mesh
      if (!m.isMesh || !mat.test((m.material as MeshStandardMaterial).name ?? '')) return
      const p = m.geometry.getAttribute('position')
      sceneMatrix(m, scene, _m)
      for (let i = 0; i < p.count; i++) {
        _v.fromBufferAttribute(p, i).applyMatrix4(_m)
        if (z !== 0 && Math.sign(_v.z - hip.z) !== z) continue
        acc.add(_v)
        n++
      }
    })
    return n ? acc.divideScalar(n) : null
  }
  const hf = centre(front, /^Helmet$|^Leather$/, 0)
  const hr = centre(rear, /^Helmet$|^Leather$/, 0)
  let eye = hip.clone().add(fs.eye).sub(fs.hip)
  let back = fs.back
  if (hf && hr) {
    eye = hr.clone().add(fs.eye).sub(hf)
    const a = (h: Vector3, p: Vector3) => Math.atan2(-(h.x - p.x), h.y - p.y)
    back = fs.back + a(hr, hip) - a(hf, fs.hip)
  }
  const side = (z: number): SeatSide => {
    const boot = centre(rear, /^Boot$/, z)
    // (el tobillo, algo detrás y encima del centro de la bota)
    return { shoulder: null, elbow: null, wrist: null, knee: null, ankle: boot ? boot.add(_v.set(-0.07, 0.035, 0)) : null }
  }
  return { hip, eye, back, l: side(-1), r: side(1) }
}

function styleOf(front: Object3D, glass: readonly Mesh[], seat: Seat, glider: boolean, scene: Object3D): CrewStyle {
  let leather = false
  let visor = false
  front.traverse((o) => {
    const name = ((o as Mesh).material as MeshStandardMaterial | undefined)?.name ?? ''
    if (name === 'Leather') leather = true
    if (name === 'Visor') visor = true
  })
  if (leather) return 'vintage'
  if (visor) return 'future'
  if (glider) return 'glider'
  // cabina cerrada: hay vidrio justo encima de la cabeza (un parabrisas queda delante)
  const ray = new Raycaster(seat.eye.clone().applyMatrix4(scene.matrixWorld), YAXIS.clone().transformDirection(scene.matrixWorld), 0.05, 1.2)
  ray.layers.enableAll()
  if (ray.intersectObjects(glass as Mesh[], false).length) return 'enclosed'
  return 'open'
}

// ---------------------------------------------------------------------------
// Agarres
// ---------------------------------------------------------------------------
/**
 * Mano descansando sobre el muslo de su lado: la palma plana encima (lo que el muslo sobresale lo dice el GLB
 * de la persona), a la altura a la que el brazo queda cómodamente doblado, los dedos hacia la rodilla y
 * cayendo sobre él hasta tocarlo, sin atravesarlo (el muslo, como el mango de una palanca: `wrap`). Sigue a la
 * pierna (los pedales la mueven).
 */
function thighRest(figure: CrewFigure, s: Side): Grip {
  const wrap = { c: new Vector3(), axis: new Vector3(), r: 0, h: Infinity, lie: true }
  const g: Grip = { node: null, restInv: new Matrix4(), pos: new Vector3(), fwd: new Vector3(), palm: new Vector3(), curl: 0.15, index: 0.12, thumb: 0.55, wrap, spread: 0.3 }
  const hip = new Vector3()
  const knee = new Vector3()
  const sh = new Vector3()
  const a = new Vector3()
  const up = new Vector3()
  const inward = s === 'l' ? 1 : -1
  g.live = () => {
    figure.hipJoint(s, hip)
    figure.knee(s, knee)
    figure.shoulder(s, sh)
    a.subVectors(knee, hip)
    const len = a.length()
    a.divideScalar(len)
    up.copy(YAXIS).addScaledVector(a, -a.y).normalize()
    // (por fuera del eje del muslo la superficie baja: la palma se apoya donde va, no flota encima)
    const r = figure.thighTop[s]
    const lift = Math.sqrt(Math.max(0, r * r - THIGH_OUT * THIGH_OUT)) + 0.015
    // algo antes de la mitad del muslo (lo más adelante que deje el brazo doblado) y por fuera: con las rodillas
    // juntas y la palanca entre ellas, más cerca de la rodilla o más adentro la mano izquierda toca la derecha
    let t = 0.44
    for (; t > 0.3; t -= 0.04) {
      g.pos.copy(hip).addScaledVector(a, len * t).addScaledVector(up, lift)
      if (g.pos.distanceTo(sh) < figure.armLength * 0.86) break
    }
    g.pos.copy(hip).addScaledVector(a, len * t).addScaledVector(up, lift).addScaledVector(ZAXIS, -THIGH_OUT * inward)
    g.fwd.copy(a)
    g.fwd.addScaledVector(up, -g.fwd.dot(up)).normalize()
    g.palm.copy(up).negate()
    wrap.c.copy(hip)
    wrap.axis.copy(a)
    // (el muslo se afina hacia la rodilla, donde caen los dedos)
    wrap.r = r * 0.92
  }
  g.live()
  return g
}

/**
 * Cómo agarra la mano `s` el mando `node`. El mango es la parte del mando junto a donde tenía la muñeca el
 * maniquí (`hint`) o, si no la tenía en él, su extremo más alejado del eje; de él se saca un cilindro
 * (centro, eje, radio) y se prueba la mano alrededor en las dos direcciones y cada 15°: gana la postura
 * más cercana a la del maniquí y más natural (muñeca recta, palma ni hacia arriba ni hacia fuera, pulgar
 * no hacia abajo). `extras.grip` del nodo (JSON, ejes de Blender, metros, respecto al nodo) lo fija a mano:
 * {"p":[x,y,z],"axis":[x,y,z],"r":0.016}.
 */
function gripOf(figure: CrewFigure, s: Side, node: Object3D, scene: Object3D, hint: Vector3 | null): Grip | null {
  const M = sceneMatrix(node, scene, new Matrix4())
  const origin = new Vector3().setFromMatrixPosition(M)
  let c: Vector3
  let axis: Vector3
  let r: number
  // medio largo del mango (lo que los dedos pueden tocar a lo largo del eje)
  let h = Infinity
  const raw = node.userData?.grip
  let spec: { p: number[]; axis: number[]; r?: number } | null = null
  if (typeof raw === 'string') {
    try {
      spec = JSON.parse(raw)
    } catch {
      spec = null
    }
  }
  if (spec) {
    // Blender (x, y, z) → three (x, z, −y)
    c = new Vector3(spec.p[0], spec.p[2], -spec.p[1]).applyMatrix4(M)
    axis = new Vector3(spec.axis[0], spec.axis[2], -spec.axis[1]).transformDirection(M)
    r = spec.r ?? 0.016
  } else {
    const pts = vertices(node, scene)
    if (pts.length < 4) return null
    let near = hint ? pts.filter((p) => p.distanceToSquared(hint) < 0.13 * 0.13) : []
    if (near.length < 8) {
      if (hint) return null
      let tip = pts[0]
      for (const p of pts) if (p.distanceToSquared(origin) > tip.distanceToSquared(origin)) tip = p
      near = pts.filter((p) => p.distanceToSquared(tip) < 0.07 * 0.07)
    }
    c = new Vector3()
    for (const p of near) c.add(p)
    c.divideScalar(near.length)
    // dirección principal del mango (iteración de potencias sobre su covarianza)
    const cov = [0, 0, 0, 0, 0, 0]
    for (const p of near) {
      const [x, y, z] = [p.x - c.x, p.y - c.y, p.z - c.z]
      cov[0] += x * x
      cov[1] += x * y
      cov[2] += x * z
      cov[3] += y * y
      cov[4] += y * z
      cov[5] += z * z
    }
    axis = new Vector3(0.3, 1, 0.2).normalize()
    let lam = 0
    for (let i = 0; i < 24; i++) {
      const { x, y, z } = axis
      axis.set(cov[0] * x + cov[1] * y + cov[2] * z, cov[1] * x + cov[3] * y + cov[4] * z, cov[2] * x + cov[4] * y + cov[5] * z)
      lam = axis.length()
      if (lam < 1e-12) break
      axis.divideScalar(lam)
    }
    const rest = cov[0] + cov[3] + cov[5] - lam
    if (lam < 1e-12 || lam < 2.2 * rest * 0.5) {
      // un pomo, no un mango alargado: se agarra a lo largo de la palanca
      axis.copy(c).sub(origin)
      if (axis.length() < 0.05) axis.set(0, 1, 0)
      axis.normalize()
    }
    // la palanca se coge por la empuñadura, no donde la dejó el maniquí (en algunos modelos, abajo en el tubo):
    // la mano se sube o se baja por el eje hasta quedar a GRIP_TOP del extremo, y el radio se mide allí
    if (node.name === 'stick') {
      const dir = _v.copy(c).sub(origin).dot(axis) >= 0 ? 1 : -1
      const along = (p: Vector3) => _v.copy(p).sub(c).dot(axis) * dir
      const apart = (p: Vector3) => {
        _v.copy(p).sub(c)
        return _v.addScaledVector(axis, -_v.dot(axis)).length()
      }
      let end = -Infinity
      for (const p of pts) if (apart(p) < 0.05) end = Math.max(end, along(p))
      if (isFinite(end)) {
        c.addScaledVector(axis, dir * (end - GRIP_TOP))
        const grip = pts.filter((p) => Math.abs(along(p)) < 0.05 && apart(p) < 0.05)
        if (grip.length >= 8) near = grip
      }
    }
    // un tirador corto que apunta al piloto (la suelta del cable): la mano lo coge desde atrás, de través
    if (Math.abs(axis.x) > 0.8 && pts.every((p) => p.distanceToSquared(origin) < 0.09 * 0.09)) axis.set(0, 0, 1)
    const d = near.map((p) => _v.copy(p).sub(c).addScaledVector(axis, -_v.copy(p).sub(c).dot(axis)).length()).sort((a, b) => a - b)
    r = Math.min(0.03, Math.max(0.009, d[Math.floor(d.length * 0.6)]))
    h = 0
    for (const p of near) h = Math.max(h, Math.abs(_v.copy(p).sub(c).dot(axis)))
    h += FINGER_HALF
  }
  // probar la mano alrededor del mango
  const off = figure.gripOffset(s)
  const sh = figure.shoulder(s, new Vector3())
  const elbow = sh.clone().add(new Vector3(-0.03, -0.27, s === 'l' ? -0.07 : 0.07))
  const outward = s === 'l' ? -1 : 1
  const u = new Vector3().crossVectors(axis, Math.abs(axis.y) < 0.9 ? YAXIS : XAXIS).normalize()
  const w = new Vector3().crossVectors(axis, u)
  let bestCost = Infinity
  const best = { pos: new Vector3(), fwd: new Vector3(), palm: new Vector3() }
  const A = new Vector3()
  const n = new Vector3()
  const palm = new Vector3()
  const fwd = new Vector3()
  const pos = new Vector3()
  const t = new Vector3()
  for (const sign of [1, -1]) {
    A.copy(axis).multiplyScalar(sign)
    for (let k = 0; k < 24; k++) {
      const a = (k * Math.PI) / 12
      n.copy(u).multiplyScalar(Math.cos(a)).addScaledVector(w, Math.sin(a))
      palm.copy(n).negate()
      // dedos: perpendiculares al mango y a la palma, del lado que deja el pulgar hacia `A`
      fwd.crossVectors(A, palm)
      if (figure.thumbSide(s, fwd, palm, t).dot(A) < 0) fwd.negate()
      pos.copy(c).addScaledVector(n, r + figure.palmDepth).addScaledVector(fwd, -off.f).addScaledVector(A, -off.a)
      let cost = hint ? 8 * pos.distanceTo(hint) : 0
      cost += 0.6 * (1 - fwd.dot(t.copy(pos).sub(elbow).normalize()))
      cost += 0.5 * Math.max(0, palm.y) + 0.4 * Math.max(0, palm.z * outward) + 0.3 * Math.max(0, -A.y)
      cost += 5 * Math.max(0, pos.distanceTo(sh) - figure.armLength)
      if (cost < bestCost) {
        bestCost = cost
        best.pos.copy(pos)
        best.fwd.copy(fwd)
        best.palm.copy(palm)
      }
    }
  }
  const curl = Math.min(1.08, Math.max(0.8, 1.08 - (r - 0.016) * 16))
  return { node, restInv: M.invert(), pos: best.pos, fwd: best.fwd, palm: best.palm, curl, index: curl, thumb: 0.95, wrap: { c: c.clone(), axis: axis.clone(), r, h } }
}

/** Vértices (hasta unos 1500) de las mallas de `node`, en la escena del GLB. */
function vertices(node: Object3D, scene: Object3D): Vector3[] {
  const out: Vector3[] = []
  node.traverse((o) => {
    const m = o as Mesh
    if (!m.isMesh) return
    const p = m.geometry.getAttribute('position')
    if (!p) return
    sceneMatrix(m, scene, _m)
    const step = Math.max(1, Math.floor(p.count / 500))
    for (let i = 0; i < p.count; i += step) out.push(new Vector3().fromBufferAttribute(p, i).applyMatrix4(_m))
  })
  return out
}
