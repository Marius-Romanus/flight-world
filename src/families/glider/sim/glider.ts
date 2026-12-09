// Dinámica de vuelo de un planeador (velero) de ala fija: cuerpo rígido de 6 grados de libertad, ala
// por franjas (cada una con su viento, su ángulo de ataque, su alerón, su flap y su aerofreno), cola en
// T, fuselaje, tren de una rueda (fija o retráctil) con patines, lastre de agua en las alas y el cable
// del torno o la cuerda de remolque.
//
// Del núcleo toma el aire y el viento (`Environment`), el suelo y los apoyos (sim/contacts.ts), el agua
// (sim/hydro.ts), las superficies planas de la cola (sim/aero.ts) y el parte de accidente. Cumple el
// contrato común (`FlightModel`, src/core/sim/flight.ts): el juego lo lleva igual que a un autogiro.
//
// Por qué por franjas: con 17 m de envergadura, las dos alas no vuelan en el mismo aire. Al alabear,
// la que baja ve más ángulo de ataque (amortiguamiento de alabeo); al guiñar, la de fuera va más
// deprisa; el alerón que baja frena más que el que sube (guiñada adversa); en el borde de una térmica
// un ala sube más que la otra, y en la pérdida cada tramo se descuelga cuando le toca.
//
// Marco del mundo: X este, Y arriba, Z sur. Marco del cuerpo: x adelante, y arriba, z derecha; origen en el CG.

import { Matrix3, Matrix4, Quaternion, Vector3 } from 'three'
import { liftSlope, plate, smooth01 } from '../../../core/sim/aero.ts'
import { ISA_N, ISA_P0, ISA_T0 } from '../../../core/sim/airMass.ts'
import { PASSENGER_MASS, PILOT_MASS } from '../../../core/sim/airframe.ts'
import { makeContact, stepContacts, type Contact, type ContactRules } from '../../../core/sim/contacts.ts'
import type { Controls } from '../../../core/sim/controls.ts'
import type { CrashInfo, Environment, FlightModel, FlightNotice } from '../../../core/sim/flight.ts'
import { Hydro, waterCrashInfo } from '../../../core/sim/hydro.ts'
import { Powerplant } from '../../../core/sim/powerplant.ts'
import { structure } from '../../../core/sim/structure.ts'
import type { WreckSpec } from '../../../core/sim/wreck/parts.ts'
import { partLabel, t } from '../../../core/i18n.ts'
import { ASK21, chordAt, semispan, wingArea, type FlapSpec, type GliderAirframe } from './airframes.ts'
import type { Launch } from './launch.ts'
import './text.ts'

const DEG = Math.PI / 180
const G = 9.80665
/** franjas por semiala */
const STRIPS = 12
/** la palanca del compensador mueve el punto neutro de la de profundidad esta fracción de su recorrido */
const TRIM_AUTHORITY = 0.45
/** resistencia mínima del perfil de la cola (simétrico, laminar) */
const TAIL_CD0 = 0.008
/**
 * Cuánto crece la resistencia de los aerofrenos con la sustentación del tramo: la presión dinámica en
 * el extradós a media cuerda va con (1,2 + 0,25·cl)² en un perfil grueso, que entre cl 0,1 y 0,8 es
 * un 30 % más.
 */
const BRAKE_CL_GAIN = 0.45
/**
 * Retardos del variómetro (s): la toma de energía total con sus tubos, y la cápsula con la aguja. Los
 * de paleta tardan unos 3 s en llegar a la lectura y los eléctricos 1-2 s (estimación: no hay cifra del
 * instrumento del ASK 21).
 */
const VARIO_LINE = 0.3
const VARIO_NEEDLE = 1.7
const RHO0 = 1.225
/** segundos que tarda el ala en mojarse bajo la lluvia y en secarse al salir de ella */
const WET_TIME = 20
const DRY_TIME = 150
/**
 * Mosquitos: metros de vuelo en el aire templado de las capas bajas que dejan el borde de ataque con
 * unos 20 por metro («en una o dos horas de térmicas de verano», Johnson), y por debajo de qué altura
 * sobre el suelo y por encima de qué temperatura los hay.
 */
const BUG_RANGE = 150000
const BUG_CEILING = 1500
const BUG_MIN_TEMP = 12

const _v = new Vector3()
const _v2 = new Vector3()
const _v3 = new Vector3()
const _v4 = new Vector3()
const _f = new Vector3()
const _m = new Vector3()
const _r = new Vector3()
const _u = new Vector3()
const _F = new Vector3()
const _t = new Vector3()
const _n = new Vector3()
const _gB = new Vector3()
const _q = new Quaternion()
const _mat = new Matrix3()
const _matT = new Matrix3()
const _m4 = new Matrix4()
const X = new Vector3(1, 0, 0)
const Y = new Vector3(0, 1, 0)
const Z = new Vector3(0, 0, 1)
const _sec = { cl: 0, cd: 0 }
const _fx = { alpha: 0, clMax: 0, bucket: 0, cm: 0, cd: 0 }
const _pf = { x: 0, n: 0 }
const _ch = { chord: 0, sweep: 0 }

export class Glider implements FlightModel {
  // --- estado ---
  readonly pos = new Vector3()
  readonly vel = new Vector3()
  readonly quat = new Quaternion()
  readonly omega = new Vector3()
  mass = 445
  readonly inertia = new Vector3(2700, 3500, 1150)

  af: GliderAirframe = ASK21

  // --- lo que el contrato común pide del motor: un planeador puro no lo tiene ---
  engineOn = false
  enginePower = 0
  engineRpm = 0
  maxPower = 0
  readonly pp = new Powerplant()
  readonly hydro = new Hydro()

  // --- mandos tal como han quedado (para la vista) ---
  /** timón de dirección (rad, + a la derecha), de profundidad (rad, + borde de salida abajo) y alerones (−1..1) */
  rudder = 0
  elevator = 0
  aileron = 0
  /** aerofrenos: 0 dentro … 1 fuera del todo */
  airbrake = 0
  noseSteer = 0
  gearPos = 1
  gearDown = true
  /**
   * Palanca de flaps (en los veleros que los llevan): posición pedida (índice de `af.flaps.notches`),
   * dónde va ahora la palanca (entre dos posiciones mientras la mano la mueve) y los grados que eso da
   * al flap y a los alerones (+ abajo).
   */
  flapNotch = 0
  flap = 0
  flapDeg = 0
  flaperonDeg = 0
  /** palanca de flaps para la vista: 0 adelante (negativo) … 1 atrás (aterrizaje) */
  get flapLever(): number {
    const n = this.af.flaps?.notches.length ?? 0
    return n > 1 ? this.flap / (n - 1) : 0
  }
  /** viento junto al aparato en el último paso (mundo, m/s): lo que arrastra la estela del lastre */
  readonly airWind = new Vector3()
  /** lastre de agua a bordo (kg) y llave de vaciado abierta */
  water = 0
  dumping = false

  // --- salidas ---
  ias = 0
  tas = 0
  aoa = 0
  beta = 0
  gLoad = 1
  vs = 0
  agl = 0
  onGround = false
  onWater = false
  groundSpeed = 0
  wheelRolling = 0
  hardness = 0
  crash: CrashInfo | null = null
  warnings: string[] = []
  readonly specificForceBody = new Vector3()
  /** variómetro de energía total (m/s): lo que sube o baja el aparato descontado lo que cambia de velocidad */
  vario = 0
  /** coeficiente de sustentación del ala y fracción de su superficie en pérdida (0..1) */
  wingCL = 0
  stallFraction = 0
  /** resistencia y sustentación totales del último paso (N), para los bancos de pruebas */
  lift = 0
  drag = 0

  /** torno o remolque enganchable en este vuelo (null: sin lanzamiento, salida en el aire) */
  launch: Launch | null = null
  /** cable o cuerda enganchados (para la vista: el piloto tira del pomo de suelta cuando cambia) */
  get cableOn(): boolean {
    return this.launch?.attached === true
  }
  /** fuerza del cable (mundo, N) y dónde tira (origen del modelo): las pone `launch` en cada paso */
  readonly towForce = new Vector3()
  readonly towPoint = new Vector3()
  /**
   * Aire revuelto que deja el lanzamiento en el planeador (la estela de la remolcadora, sim/aerotow.ts):
   * velocidad del aire que se suma al viento en el centro de gravedad (mundo, m/s) y su diferencia por
   * cada metro hacia el ala derecha (mundo). Las pone `launch` en cada paso; sin él, cero.
   */
  readonly towWash = new Vector3()
  readonly towWashSpan = new Vector3()
  /**
   * Un ayudante sujeta la punta del ala y la lleva nivelada: desde que se pide el lanzamiento hasta que
   * los alerones mandan. Sin él (parado en la salida antes de engancharse, o tras la toma), el planeador
   * descansa sobre una punta de ala.
   */
  wingHeld = false

  /** ajustes finos para los bancos de pruebas (lo demás, en la ficha) */
  readonly tune = { cd0: 0, cdK: 0, oswald: 0, bodyCdA: 0, clMax: 0, tailIncidence: 0, tailTau: 0, brakeCd: 0, brakeDcl: 0, crossCdA: 0, bugs: 0 }

  private contacts: Contact[] = []
  private contactPts: Vector3[] = []
  private tipContactL: Contact | null = null
  private tipContactR: Contact | null = null
  private readonly contactRules: ContactRules = {
    tailWheelSteer: 1,
    tailSkid: false,
    brakeMu: 0.45,
    brake: 0,
    impact: (c, impact, pv) => this.checkImpact(c, impact, pv),
  }
  /** carga de cada asiento (kg) y lastre de compensación en el morro para un piloto ligero */
  crewFront = PILOT_MASS
  crewRear = 0
  trimBallast = 0
  /**
   * Ala sucia (0 limpia … 1): mojada por la lluvia (se seca sola en unos minutos de vuelo) y con
   * mosquitos en el borde de ataque (se quedan hasta que se limpia en tierra). Quitan fineza y suben
   * la pérdida (`WingSpec.wet` y `bugs`).
   */
  wet = 0
  bugs = 0
  /**
   * Lo que marca el anemómetro (m/s): la indicada, salvo en un derrape grande, donde la toma estática
   * de un costado recibe el viento y la aguja cae (en el resbale a fondo, a cero).
   */
  asi = 0
  private sigma = 1
  private wetTold = false
  /** centro de gravedad con la carga actual (origen del modelo) y su desplazamiento respecto al de la ficha */
  readonly cg = new Vector3(0.08, 0.1, 0)
  readonly cgOff = new Vector3()
  private restHeight = 1
  private readonly notices: FlightNotice[] = []
  private overG = 0
  private teEnergy = 0
  private teRate = 0
  private teInit = false

  // --- ala por franjas (una semiala; la otra, simétrica) ---
  private stripY: number[] = []
  private stripX: number[] = []
  private stripArea: number[] = []
  private stripChord: number[] = []
  private stripTwist: number[] = []
  private stripAil: number[] = []
  private stripFlap: number[] = []
  private stripBrake: number[] = []
  /** lo que los flaps, como están, suben o bajan la sustentación máxima del ala entera */
  private flapClMax = 0
  private bellyTold = false
  private span = 17
  private area = 17.95
  private aspect = 16.1
  private slope = 5.5
  /** momento de la sustentación de cada semiala (izquierda, derecha) respecto al plano de simetría (N·m) */
  private readonly rootBend = [0, 0]
  private tailSlope = 4.2
  private finSlope = 2.7

  constructor(airframe: GliderAirframe = ASK21) {
    this.setAirframe(airframe)
  }

  setAirframe(af: GliderAirframe): void {
    this.af = af
    const w = af.wing
    const b2 = semispan(w)
    this.span = 2 * b2
    this.area = wingArea(w)
    this.aspect = (this.span * this.span) / this.area
    this.slope = liftSlope(this.aspect)
    this.tailSlope = liftSlope((af.tailplane.span * af.tailplane.span) / af.stabArea)
    this.finSlope = liftSlope(af.finSpec.aspect)
    this.tune.cd0 = w.cd0
    this.tune.cdK = w.cdK
    this.tune.oswald = w.oswald
    this.tune.bodyCdA = af.body.cdA
    this.tune.clMax = w.clMax
    this.tune.tailIncidence = af.tailplane.incidence
    this.tune.tailTau = af.tailplane.tau
    this.tune.crossCdA = af.body.crossCdA
    this.tune.brakeCd = w.airbrake.cd
    this.tune.brakeDcl = w.airbrake.dcl
    this.contactRules.brakeMu = af.brakeMu
    this.contactRules.tailWheelSteer = af.tailWheelSteer ?? 1
    // franjas
    this.stripY = []
    this.stripX = []
    this.stripArea = []
    this.stripChord = []
    this.stripTwist = []
    this.stripAil = []
    this.stripFlap = []
    this.stripBrake = []
    const overlap = (y0: number, y1: number, a: number, b: number) => Math.max(0, Math.min(y1, b) - Math.max(y0, a)) / (y1 - y0)
    for (let i = 0; i < STRIPS; i++) {
      const y0 = (b2 * i) / STRIPS
      const y1 = (b2 * (i + 1)) / STRIPS
      const yc = (y0 + y1) / 2
      chordAt(w, y0, _ch)
      const c0 = _ch.chord
      chordAt(w, y1, _ch)
      const c1 = _ch.chord
      chordAt(w, yc, _ch)
      this.stripY.push(yc)
      this.stripChord.push(_ch.chord)
      this.stripArea.push(((c0 + c1) / 2) * (y1 - y0))
      // centro aerodinámico de la franja: al 25 % de su cuerda
      this.stripX.push(w.rootLE.x - _ch.sweep - 0.25 * _ch.chord)
      this.stripTwist.push(w.twist * DEG * (yc / b2))
      this.stripAil.push(overlap(y0, y1, w.aileron.from * b2, w.aileron.to * b2))
      this.stripFlap.push(af.flaps ? overlap(y0, y1, af.flaps.from * b2, af.flaps.to * b2) : 0)
      this.stripBrake.push(overlap(y0, y1, w.airbrake.from * b2, w.airbrake.to * b2))
    }
    this.pp.setAirframe(af)
    this.hydro.setAirframe(af)
    // tren retráctil: recogida, la rueda no apoya y se toma sobre la panza (dura: sin amortiguador)
    const lift = af.retractGear?.lift ?? 0
    const belly = lift ? af.mainWheel.clone().setY(af.mainWheel.y + lift) : null
    this.contactPts = [af.mainWheel, ...(belly ? [belly] : []), ...(af.noseWheel ? [af.noseWheel] : []), ...(af.tailWheel ? [af.tailWheel] : []), af.tail, af.tipL, af.tipR, ...af.crashPoints.map((c) => c.p)]
    const c = (name: string, kind: Contact['kind'], p: Vector3, k: number, cDamp: number, retract = 0): Contact => makeContact(name, kind, p.clone(), k, cDamp, retract)
    this.contacts = [
      // rueda principal con amortiguador de goma; las de morro y cola, sin freno
      c('rueda principal', 'wheel', af.mainWheel, 120000, 7000, lift),
      ...(belly ? [c('panza', 'skid', belly, 250000, 9000)] : []),
      ...(af.noseWheel ? [c('rueda de morro', 'nose', af.noseWheel, 60000, 3500)] : []),
      ...(af.tailWheel ? [c('rueda de cola', 'tailwheel', af.tailWheel, 40000, 2500)] : []),
      c('patín de cola', 'skid', af.tail, 45000, 3000),
      // el ala flexa: la punta apoya blanda
      c('punta de ala izquierda', 'skid', af.tipL, 6000, 700),
      c('punta de ala derecha', 'skid', af.tipR, 6000, 700),
      ...af.crashPoints.map((cp) => c(cp.name, 'crash', cp.p, 80000, 5000)),
    ]
    this.tipContactL = this.contacts.find((k) => k.name === 'punta de ala izquierda') ?? null
    this.tipContactR = this.contacts.find((k) => k.name === 'punta de ala derecha') ?? null
    this.gearDown = true
    this.gearPos = 1
    this.water = 0
    this.dumping = false
    this.setFlap(af.flaps?.start ?? 0, true)
    this.setCrew(this.crewFront, this.crewRear)
  }

  /** Piloto solo (delante) o con acompañante, con los pesos de referencia del simulador. */
  setLoad(passenger: boolean): void {
    this.setCrew(PILOT_MASS, passenger ? PASSENGER_MASS : 0)
  }

  /**
   * Pesos y centrado: aparato vacío más lo que pesa quien va en cada asiento (kg, con paracaídas).
   * El piloto va muy por delante del ala y el acompañante casi debajo de ella: un piloto ligero deja
   * el centro de gravedad atrás (palanca más ligera, menos margen, entra en barrena) y dos a bordo lo
   * adelantan. Si el de delante no llega a la carga mínima del asiento se le pone lastre en el morro
   * hasta igualarla, como manda el manual.
   */
  setCrew(front: number, rear: number): void {
    const af = this.af
    this.crewFront = front
    this.crewRear = (af.seats ?? 2) > 1 ? rear : 0
    this.trimBallast = Math.max(0, af.seatLoad.frontMin - front)
    // (el agua que ya no cabe con esta tripulación se queda en tierra)
    if (af.water) this.water = Math.min(this.water, this.waterMax)
    this.updateMass()
  }

  /** Masa, centro de gravedad e inercias con lo que lleva ahora: tripulación, lastre de compensación y agua. */
  private updateMass(): void {
    const af = this.af
    const mE = af.emptyMass
    const mF = this.crewFront + this.trimBallast
    const mR = this.crewRear
    const mW = af.water ? this.water : 0
    this.mass = mE + mF + mR + mW
    const cg = this.cg
    cg.set(0, 0, 0).addScaledVector(af.emptyCg, mE).addScaledVector(af.seatFront, mF).addScaledVector(af.seatRear, mR)
    if (af.water) cg.addScaledVector(af.water.pos, mW)
    cg.multiplyScalar(1 / this.mass)
    this.cgOff.copy(cg).sub(af.cg)
    for (let i = 0; i < this.contacts.length; i++) this.contacts[i].r.copy(this.contactPts[i]).sub(cg)
    // inercias: las del aparato vacío, llevadas al centro de gravedad del conjunto, más cada ocupante
    // como masa puntual en su asiento
    const [ix, iy, iz] = af.inertia
    this.inertia.set(ix, iy, iz)
    for (const [m, p] of [
      [mE, af.emptyCg],
      [mF, af.seatFront],
      [mR, af.seatRear],
      ...(af.water ? [[mW, af.water.pos]] : []),
    ] as [number, Vector3][]) {
      const dx = p.x - cg.x
      const dy = p.y - cg.y
      this.inertia.x += m * dy * dy
      this.inertia.y += m * dx * dx
      this.inertia.z += m * (dx * dx + dy * dy)
    }
    // el agua va repartida a lo largo de las dos alas: pesa en el alabeo y en la guiñada
    if (af.water) {
      const [a, b] = af.water.span
      const y2 = (a * a + a * b + b * b) / 3
      this.inertia.x += mW * y2
      this.inertia.y += mW * y2
    }
    this.restHeight = this.restAttitude().height
  }

  /** agua que cabe con la tripulación que lleva: la de los depósitos o la que deja la masa máxima (kg) */
  get waterMax(): number {
    const af = this.af
    if (!af.water) return 0
    return Math.max(0, Math.min(af.water.capacity, af.mtow - (af.emptyMass + this.crewFront + this.trimBallast + this.crewRear)))
  }

  /** Carga lastre de agua (kg; en tierra, antes de salir): hasta lo que cabe. Cierra la llave. */
  setWater(kg: number): void {
    this.water = Math.max(0, Math.min(kg, this.waterMax))
    this.dumping = false
    this.updateMass()
  }

  /** Abre o cierra la llave de vaciado del lastre (sin agua no hay nada que abrir). Devuelve cómo queda. */
  setDump(open: boolean): boolean {
    this.dumping = open && this.water > 0
    return this.dumping
  }

  /**
   * Palanca de flaps a una posición (índice de `af.flaps.notches`; se queda en la última si se pasa).
   * `instant`: ya está ahí. Devuelve la posición en la que queda.
   */
  setFlap(notch: number, instant = false): number {
    const f = this.af.flaps
    if (!f) {
      this.flapNotch = this.flap = this.flapDeg = this.flaperonDeg = this.flapClMax = 0
      return 0
    }
    this.flapNotch = Math.max(0, Math.min(f.notches.length - 1, Math.round(notch)))
    if (instant) {
      this.flap = this.flapNotch
      this.updateFlap(f)
    }
    return this.flapNotch
  }

  /** Grados del flap y de los alerones con la palanca donde va, y lo que eso cambia la sustentación máxima del ala. */
  private updateFlap(f: FlapSpec): void {
    const i = Math.min(f.notches.length - 2, Math.max(0, Math.floor(this.flap)))
    const k = this.flap - i
    const a = f.notches[i]
    const b = f.notches[i + 1]
    this.flapDeg = a.flap + (b.flap - a.flap) * k
    this.flaperonDeg = a.aileron + (b.aileron - a.aileron) * k
    let s = 0
    for (let j = 0; j < STRIPS; j++) {
      flapEffect(f, this.stripFlap[j] * this.flapDeg + this.stripAil[j] * this.flaperonDeg, _fx)
      s += _fx.clMax * this.stripArea[j]
    }
    this.flapClMax = (2 * s) / this.area
  }

  /** centrado en vuelo: metros por detrás del borde de ataque del ala en la raíz (la referencia del manual) */
  get cgAft(): number {
    return this.af.wing.rootLE.x - this.cg.x
  }

  /** (no gasta combustible) */
  setFuel(_kg: number): void {}

  /**
   * Tren: fijo, o retráctil con su palanca (`af.retractGear`). Con el cable enganchado no se recoge:
   * el gancho va en la pata.
   */
  setGear(down: boolean, instant = false): void {
    if (!this.af.retractGear) {
      this.gearDown = down
      this.gearPos = 1
      return
    }
    if (!down && this.launch?.attached) return
    this.gearDown = down
    if (instant) this.gearPos = down ? 1 : 0
  }

  /**
   * Postura en tierra con tripulación: descansa sobre la rueda principal y la de morro (el centro de
   * gravedad queda por delante de la principal). Cabeceo (rad, morro arriba) y altura del CG.
   */
  restAttitude(): { pitch: number; height: number } {
    const af = this.af
    const m = af.mainWheel
    const nw = af.noseWheel ?? af.tailWheel ?? af.tail
    // (ángulo de la línea que une los dos apoyos respecto a la horizontal del modelo)
    const p = Math.atan((nw.y - m.y) / (m.x - nw.x))
    const rx = m.x - this.cg.x
    const ry = m.y - this.cg.y
    return { pitch: p, height: -(rx * Math.sin(p) + ry * Math.cos(p)) }
  }

  /** Cuerpo → mundo para un vector local. */
  /**
   * Despiece para la física de los restos (src/core/sim/wreck/parts.ts): las zonas del modelo y las masas
   * de la ficha, el agua que lleva ahora cada ala y el perfil del ala en ejes del fuselaje (el calado y la
   * torsión media dentro de su sustentación con ángulo nulo).
   */
  wreckSpec(): WreckSpec {
    const af = this.af
    const w = af.wing
    const b2 = semispan(w)
    const ch = { chord: 0, sweep: 0 }
    const tailAspect = (af.tailplane.span * af.tailplane.span) / af.stabArea
    return {
      rotorR: 0,
      blades: 0,
      bladeMass: 0,
      rotorInertia: 0,
      rotorOmega0: 0,
      propBlades: 0,
      propR: 0,
      propCp0: 0,
      wing: {
        zones: af.wingWreck!,
        semispan: b2,
        chord: (y) => {
          chordAt(w, y, ch)
          return ch.chord
        },
        le: (y) => {
          chordAt(w, y, ch)
          return w.rootLE.x - ch.sweep
        },
        wingMass: af.partMass.wing,
        water: this.water / 2,
        waterSpan: af.water?.span ?? [0, 0],
        boomMass: af.partMass.boom,
        finMass: af.partMass.fin,
        stabMass: af.partMass.stab,
        canopyMass: af.partMass.canopy,
        mtow: af.mtow,
        mnlp: af.mnlp,
        gPos: af.gPos,
        gNeg: af.gNeg,
        wing: {
          a: this.slope,
          cl0: w.cl0 + this.slope * (w.incidence + w.twist / 2) * DEG,
          clMax: this.tune.clMax,
          clMin: w.clMin,
          cd0: this.tune.cd0,
          aspect: this.aspect,
        },
        // (el estabilizador recibe la estela del ala: con ella, cada grado de ángulo de ataque le llega menos)
        stab: { area: af.stabArea, a: this.tailSlope * (1 - (af.tailplane.downwash * 2 * this.slope) / (Math.PI * this.aspect)), aspect: tailAspect },
        fin: { area: af.finArea, a: liftSlope(af.finSpec.aspect), aspect: af.finSpec.aspect },
        seat: af.seatFront.clone(),
        wheel: af.mainWheel.clone(),
      },
    }
  }

  toWorld(v: Vector3, out: Vector3): Vector3 {
    return out.copy(v).applyQuaternion(this.quat)
  }

  /** Punto del modelo (origen del modelo) → mundo. */
  pointToWorld(p: Vector3, out: Vector3): Vector3 {
    return out.copy(p).sub(this.cg).applyQuaternion(this.quat).add(this.pos)
  }

  private resetState(): void {
    this.crash = null
    this.hydro.reset()
    this.omega.set(0, 0, 0)
    this.towForce.set(0, 0, 0)
    this.airbrake = 0
    this.setFlap(this.af.flaps?.start ?? 0, true)
    this.dumping = false
    this.bellyTold = false
    // sale limpio y seco (si llueve, se moja en unos segundos)
    this.wet = 0
    this.bugs = this.tune.bugs
    this.wetTold = false
    this.overG = 0
    this.teInit = false
    this.teRate = 0
    this.vario = 0
    this.notices.length = 0
    this.warnings.length = 0
    for (const c of this.contacts) {
      c.wasInContact = false
      c.sf = c.sl = 0
    }
  }

  /**
   * Coloca el planeador parado en el suelo con rumbo `headingDeg` (verdadero), como espera un velero en
   * la cabecera: descansando sobre la rueda y la punta del ala izquierda. El ayudante la levanta cuando
   * se pide el lanzamiento (`wingHeld`).
   */
  placeOnGround(x: number, z: number, groundY: number, headingDeg: number): void {
    this.resetState()
    this.hydro.settleWet()
    const h = headingDeg * DEG
    this.quat.setFromAxisAngle(Y, -h + Math.PI / 2)
    const rest = this.restAttitude()
    if (rest.pitch) this.quat.multiply(_q.setFromAxisAngle(Z, rest.pitch))
    // ala izquierda abajo: lo que se inclina hasta que la punta toca, girando sobre la rueda
    const af = this.af
    const lean = Math.atan2(af.tipL.y - af.mainWheel.y, Math.abs(af.tipL.z))
    this.quat.multiply(_q.setFromAxisAngle(X, -lean))
    this.pos.set(x, groundY + rest.height - 0.03, z)
    this.vel.set(0, 0, 0)
    for (const c of this.contacts) c.wasInContact = true
    this.wingHeld = false
    this.onGround = true
    this.launch?.reset(this, headingDeg, true)
  }

  /** Punta de ala apoyada en el suelo: −1 la izquierda, 1 la derecha, 0 ninguna. */
  get tipOnGround(): number {
    if (this.tipContactL?.wasInContact) return -1
    return this.tipContactR?.wasInContact ? 1 : 0
  }

  /** Coloca el planeador en vuelo nivelado (suelto: sin cable). */
  placeInAir(x: number, y: number, z: number, headingDeg: number, speed: number): void {
    this.resetState()
    const h = headingDeg * DEG
    this.quat.setFromAxisAngle(Y, -h + Math.PI / 2)
    this.pos.set(x, y, z)
    this.vel.copy(_v.set(1, 0, 0).applyQuaternion(this.quat)).multiplyScalar(speed)
    this.wingHeld = false
    this.onGround = false
    this.launch?.reset(this, headingDeg, false)
  }

  /** El origen del mundo se ha movido: el torno o la remolcadora van con él. */
  rebase(m: Matrix4, q: Quaternion): void {
    this.towForce.applyQuaternion(q)
    this.launch?.rebase(m, q)
  }

  /** Aviso para el piloto (lo enseña el juego). */
  notify(key: string, vars?: Record<string, string | number>, secs?: number): void {
    this.notices.push({ key, vars, secs })
  }

  takeNotices(): FlightNotice[] {
    return this.notices.splice(0)
  }

  /** velocidad de pérdida con la masa actual y el ala como esté (limpia, mojada…), en km/h indicados (sin aerofrenos) */
  get stallKmh(): number {
    return Math.sqrt((2 * this.mass * G) / (RHO0 * this.area * this.clMaxAircraft)) * 3.6
  }

  /** sustentación máxima del aparato entero (algo menos que la del ala: la cola empuja hacia abajo al tirar) */
  get clMaxAircraft(): number {
    const w = this.af.wing
    return (this.tune.clMax + this.flapClMax) * (1 - this.wet * w.wet.clMax - this.bugs * w.bugs.clMax) * 0.975
  }

  /**
   * Velocidad de nunca exceder que se lee ahora en el anemómetro (km/h): la del manual hasta la altura
   * donde alcanza la verdadera de bataneo; más arriba baja con la densidad.
   */
  get vneKmh(): number {
    return Math.min(this.af.vne, this.af.vneTas * this.sigma)
  }

  step(dt: number, ctl: Controls, env: Environment): void {
    if (this.crash) return
    const af = this.af
    const w = af.wing
    const rho = env.rho
    const q = this.quat
    _mat.setFromMatrix4(_m4.makeRotationFromQuaternion(q))
    _matT.copy(_mat).transpose()

    // lanzamiento en modo fácil: el piloto automático pone los mandos (sim/launchPilot.ts)
    this.launch?.pilot(dt, this, ctl, env)

    // ---------------- Mandos ----------------
    const pitchCmd = Math.max(-1, Math.min(1, ctl.pitch + ctl.trim * TRIM_AUTHORITY))
    const rollCmd = Math.max(-1, Math.min(1, ctl.roll))
    // profundidad: palanca atrás → borde de salida arriba (ángulo negativo)
    const tp = af.tailplane
    this.elevator = (pitchCmd >= 0 ? -tp.up * pitchCmd : -tp.down * pitchCmd) * DEG
    this.aileron = rollCmd
    this.rudder = Math.max(-1, Math.min(1, ctl.yaw)) * af.finSpec.travel * DEG
    // aerofrenos: varillaje rígido, siguen a la palanca casi al instante
    const brakeCmd = Math.max(0, Math.min(1, ctl.airbrake))
    this.airbrake += (brakeCmd - this.airbrake) * Math.min(1, dt / 0.12)
    if (Math.abs(this.airbrake - brakeCmd) < 1e-4) this.airbrake = brakeCmd
    const brake = this.airbrake
    // flaps: la mano lleva la palanca de una posición a la siguiente
    const fl = af.flaps
    if (fl && this.flap !== this.flapNotch) {
      const d = this.flapNotch - this.flap
      this.flap += Math.sign(d) * Math.min(Math.abs(d), dt / fl.time)
      this.updateFlap(fl)
    }
    // tren retráctil
    const rg = af.retractGear
    if (rg) this.gearPos = Math.max(0, Math.min(1, this.gearPos + (this.gearDown ? dt : -dt) / rg.time))
    // lastre de agua: con la llave abierta sale a caudal constante; el velero se aligera y el centrado se mueve
    if (this.dumping && af.water) {
      this.water = Math.max(0, this.water - (af.water.capacity / af.water.dumpTime) * dt)
      if (this.water <= 0) {
        this.dumping = false
        this.notify('glider.water.empty')
      }
      this.updateMass()
    }

    // ---------------- Ala mojada y mosquitos ----------------
    {
      const rain = env.rain ?? 0
      // llovizna: el ala se moja a medias; desde lluvia moderada (2,5 mm/h), del todo
      const level = rain <= 0 ? 0 : rain < 0.2 ? 2 * rain : Math.min(1, 0.4 + 0.547 * Math.log10(rain / 0.2))
      this.wet += (level - this.wet) * Math.min(1, dt / (level > this.wet ? WET_TIME : DRY_TIME))
      if (this.wet < 1e-3 && level === 0) this.wet = 0
      if (!this.wetTold && this.wet > 0.5) {
        this.wetTold = true
        // la pérdida que se anuncia es la del ala mojada del todo, que es a la que va
        const now = this.wet
        this.wet = 1
        const kmh = Math.round(this.stallKmh)
        this.wet = now
        this.notify('glider.wet', { kmh }, 9)
      } else if (this.wetTold && this.wet < 0.1) {
        this.wetTold = false
        this.notify('glider.dry')
      }
      if (!this.onGround && this.bugs < 1 && this.agl < BUG_CEILING && (env.oatC ?? 15) > BUG_MIN_TEMP) this.bugs = Math.min(1, this.bugs + (this.tas * dt) / BUG_RANGE)
    }
    const dirtCd = 1 + this.wet * w.wet.cd0 + this.bugs * w.bugs.cd0
    const dirtCl = 1 - this.wet * w.wet.clMax - this.bugs * w.bugs.clMax
    const dirtAlpha = (this.wet * w.wet.alpha0 + this.bugs * w.bugs.alpha0) * DEG
    // ---------------- Cable del torno o cuerda de remolque ----------------
    this.towForce.set(0, 0, 0)
    this.towWash.set(0, 0, 0)
    this.towWashSpan.set(0, 0, 0)
    this.launch?.step(dt, this, ctl, env)

    _f.set(0, 0, 0) // fuerza total (mundo)
    _m.set(0, 0, 0) // momento total (cuerpo)

    this.airWind.copy(env.wind)
    // velocidad respecto al aire en el CG (cuerpo); el aire es el viento más la estela de la remolcadora
    const vRel = _v.copy(this.vel).sub(env.wind).sub(this.towWash).applyMatrix3(_matT)
    const vx = vRel.x
    const vy = vRel.y
    const vz = vRel.z
    const V = vRel.length()
    this.tas = V
    this.aoa = Math.atan2(-vy, Math.max(Math.abs(vx), 0.1))
    this.beta = Math.atan2(vz, Math.max(Math.abs(vx), 0.1))

    // ---------------- Ala ----------------
    const cg = this.cg
    const gam = w.dihedral * DEG
    const cG = Math.cos(gam)
    const sG = Math.sin(gam)
    const tG = Math.tan(gam)
    // efecto suelo: cerca del suelo la estela no puede bajar y la resistencia inducida cae (McCormick)
    const hw = Math.max(0.3, this.agl + this.restHeight + (w.rootLE.y - cg.y))
    const ge = (16 * hw) / this.span
    const kInd = (1 / (Math.PI * this.aspect * this.tune.oswald)) * ((ge * ge) / (1 + ge * ge))
    // el viento cambia a lo ancho del aparato (térmicas): diferencia por metro hacia el ala derecha, en ejes del cuerpo
    let grad: Vector3 | null = null
    if (env.windSpan || this.towWashSpan.lengthSq() > 0) {
      grad = _gB.copy(this.towWashSpan)
      if (env.windSpan) grad.add(env.windSpan)
      grad.applyMatrix3(_matT)
    }
    const inc = w.incidence * DEG
    const ail = w.aileron
    const brakeDcl = this.tune.brakeDcl
    const brakeCd = this.tune.brakeCd
    let lift = 0
    let drag = 0
    let qS = 0
    let stalled = 0
    this.rootBend[0] = this.rootBend[1] = 0
    for (let side = -1; side <= 1; side += 2) {
      for (let i = 0; i < STRIPS; i++) {
        const yc = this.stripY[i]
        _r.set(this.stripX[i] - cg.x, w.rootLE.y + tG * yc - cg.y, side * yc - cg.z)
        _u.copy(this.omega).cross(_r).add(vRel)
        if (grad) _u.addScaledVector(grad, -side * yc)
        // normal de la franja: (0, cosΓ, −lado·sinΓ)
        const nz = -side * sG
        const ux = _u.x
        const un = _u.y * cG + _u.z * nz
        // alerón: palanca a la derecha → el derecho sube (menos ángulo) y el izquierdo baja; sube más de lo que baja
        let dAil = 0
        if (this.stripAil[i] > 0) {
          const down = -side * rollCmd // > 0: este alerón baja
          dAil = ail.tau * (down > 0 ? ail.down : ail.up) * down * DEG * this.stripAil[i]
        }
        let alpha = Math.atan2(-un, ux) + inc + this.stripTwist[i] + dAil - dirtAlpha
        let clTop = this.tune.clMax
        let clLow = w.clMin
        let bucket = w.clBucket
        let cm = w.cm0
        let cdFlap = 0
        if (fl) {
          // flaps de curvatura: el tramo de flap con sus grados (y lo que acompaña a los alerones con la
          // palanca de alabeo) y el de alerón con los suyos
          flapEffect(fl, this.stripFlap[i] * (this.flapDeg - side * rollCmd * fl.roll) + this.stripAil[i] * this.flaperonDeg, _fx)
          alpha += _fx.alpha
          clTop += _fx.clMax
          clLow += _fx.clMax
          bucket += _fx.bucket
          cm += _fx.cm
          cdFlap = _fx.cd
        }
        const st = wingSection(alpha, w.cl0, clTop * dirtCl, clLow, bucket, this.slope, this.tune.cd0 * dirtCd, this.tune.cdK, _sec)
        let cl = _sec.cl
        let cd = _sec.cd + cdFlap
        const area = this.stripArea[i]
        stalled += st * area
        // aerofreno: quita sustentación en su tramo y frena
        const bk = brake * this.stripBrake[i]
        if (bk > 0) {
          // las paletas salen por el extradós, donde el aire corre más cuanta más sustentación lleva
          // el perfil: frenan más despacio y cargado (aproximación) que deprisa y descargado (picado)
          cd += brakeCd * bk * (1 + BRAKE_CL_GAIN * Math.max(0, cl))
          cl *= 1 - brakeDcl * bk
        }
        cd += kInd * cl * cl
        const v = Math.sqrt(ux * ux + un * un)
        const k = 0.5 * rho * area
        const fx = k * v * (-un * cl - ux * cd)
        const fn = k * v * (ux * cl - un * cd)
        _F.set(fx, fn * cG, fn * nz)
        // (flexión de cada semiala en su raíz, para saber cuál cede primero en un tirón)
        this.rootBend[side < 0 ? 0 : 1] += fn * yc
        _m.add(_t.crossVectors(_r, _F))
        // momento de cabeceo del perfil (con el flujo de frente y sin pérdida)
        if (ux > 0) _m.z += k * ux * ux * this.stripChord[i] * cm * (1 - st)
        _f.add(_t.copy(_F).applyQuaternion(q))
        lift += _F.y
        drag -= _F.x
        qS += k * ux * Math.abs(ux)
      }
    }
    this.wingCL = qS > 1 ? lift / qS : 0
    this.stallFraction = stalled / this.area

    // ---------------- Estabilizador horizontal y timón de profundidad ----------------
    {
      _r.copy(af.stab).sub(cg)
      const u = _u.copy(this.omega).cross(_r).add(vRel)
      // estela del ala: en lo alto de la deriva llega poca
      const eps = tp.downwash * ((2 * this.wingCL) / (Math.PI * this.aspect)) * smooth01(vx / 8)
      plate(u.x, u.y, (this.tune.tailIncidence + this.tune.tailTau * (this.elevator / DEG)) * DEG - eps, this.tailSlope, 1.2, _pf, TAIL_CD0)
      const k = 0.5 * rho * af.stabArea
      _F.set(k * _pf.x, k * _pf.n, 0)
      _f.add(_t.copy(_F).applyQuaternion(q))
      _m.add(_t.crossVectors(_r, _F))
      lift += _F.y
      drag -= _F.x
    }

    // ---------------- Deriva y timón de dirección ----------------
    {
      _r.copy(af.fin).sub(cg)
      const u = _u.copy(this.omega).cross(_r).add(vRel)
      // eje normal = −z (fuerza positiva hacia la izquierda); timón a la derecha = más «incidencia»
      plate(u.x, -u.z, af.finSpec.tau * this.rudder, this.finSlope, 1.2, _pf, TAIL_CD0)
      const k = 0.5 * rho * af.finArea
      _F.set(k * _pf.x, 0, -k * _pf.n)
      _f.add(_t.copy(_F).applyQuaternion(q))
      _m.add(_t.crossVectors(_r, _F))
      drag -= _F.x
    }

    // ---------------- Fuselaje ----------------
    {
      const qd = 0.5 * rho * V
      const b = af.body
      // (con el tren recogido, sin la resistencia de la rueda y su hueco)
      const cdA = this.tune.bodyCdA - (rg ? rg.dragSave * (1 - this.gearPos) : 0)
      _F.set(-qd * cdA * vx, -qd * b.vertCdA * vy, 0)
      _f.add(_t.copy(_F).applyQuaternion(q))
      drag -= _F.x
      // de lado: el morro largo por delante del CG tira de él hacia el viento (desestabiliza algo)
      _F.set(0, 0, -qd * b.sideCdA * vz)
      _f.add(_t.copy(_F).applyQuaternion(q))
      _r.copy(b.sideCP).sub(cg)
      _m.add(_t.crossVectors(_r, _F))
      // y, con derrape de verdad (un resbale), el aire que cruza el fuselaje se desprende: una fuerza
      // que crece con el cuadrado del derrape y que es casi toda resistencia. Es lo que hace bajar en
      // un resbale.
      _F.set(0, 0, -0.5 * rho * this.tune.crossCdA * vz * Math.abs(vz))
      _f.add(_t.copy(_F).applyQuaternion(q))
      _r.copy(b.crossCP).sub(cg)
      _m.add(_t.crossVectors(_r, _F))
      // en cabeceo, el fuselaje es un cuerpo esbelto con ángulo de ataque: no sustenta, pero el morro
      // tira hacia arriba y la cola hacia abajo (momento de Munk), lo que resta algo de estabilidad
      if (vx > 0) _m.z += 0.5 * rho * b.munk * vx * -vy
    }
    this.lift = lift
    this.drag = drag

    // ---------------- Cable ----------------
    if (this.towForce.lengthSq() > 0) {
      _f.add(this.towForce)
      _r.copy(this.towPoint).sub(cg)
      _m.add(_t.crossVectors(_r, _v2.copy(this.towForce).applyMatrix3(_matT)))
    }

    // ---------------- Gravedad ----------------
    _f.y -= this.mass * G

    // ---------------- Ayudante de ala ----------------
    // Parado en la salida alguien sujeta la punta; corre con ella los primeros metros y la suelta
    // cuando los alerones ya mandan. Tras una toma no hay nadie: el ala cae cuando se acaba la velocidad.
    if (this.wingHeld) {
      if (this.groundSpeed > 7 || !this.onGround) this.wingHeld = false
      else {
        const right = _v2.copy(Z).applyQuaternion(q)
        _m.x += Math.max(-900, Math.min(900, 9000 * right.y - 2500 * this.omega.x))
      }
    }

    // ---------------- Tren y contactos ----------------
    this.onGround = false
    this.hardness = 0
    this.wheelRolling = 0
    // el freno de la rueda va al final del recorrido de la palanca de aerofrenos (y con el de parking del juego)
    this.contactRules.brake = Math.max(ctl.wheelBrake, smooth01((brakeCmd - 0.85) / 0.15))
    if (stepContacts(this, this.contacts, env, this.contactRules, _matT, dt, _f, _m)) return

    // ---------------- Agua ----------------
    if (env.ground.waterDepth) {
      this.hydro.step(this, env.ground, dt, _f, _m)
      this.onWater = this.hydro.wet
      if (this.hydro.buoyancy > 0.25 * this.mass * G) this.onGround = true
      if (this.hydro.failure) {
        this.crash = waterCrashInfo(this.hydro.failure)
        return
      }
    } else this.onWater = false

    // ---------------- Integración ----------------
    this.specificForceBody.set(_f.x, _f.y + this.mass * G, _f.z).multiplyScalar(1 / (this.mass * G)).applyMatrix3(_matT)
    this.gLoad = this.specificForceBody.y
    this.vel.addScaledVector(_f, dt / this.mass)
    this.pos.addScaledVector(this.vel, dt)
    // Euler: I ω̇ = M − ω × Iω
    const I = this.inertia
    const om = this.omega
    const Iw = _v2.set(I.x * om.x, I.y * om.y, I.z * om.z)
    const gyro = _v3.crossVectors(om, Iw)
    om.x += ((_m.x - gyro.x) / I.x) * dt
    om.y += ((_m.y - gyro.y) / I.y) * dt
    om.z += ((_m.z - gyro.z) / I.z) * dt
    const ang = om.length() * dt
    if (ang > 1e-12) {
      _q.setFromAxisAngle(_v4.copy(om).normalize(), ang)
      q.multiply(_q).normalize()
    }

    // ---------------- Salidas ----------------
    this.sigma = Math.sqrt(rho / RHO0)
    this.ias = Math.max(0, vx) * this.sigma
    {
      // anemómetro: en derrape la toma estática recibe presión de frente y la aguja cae
      const t0 = af.asiSlipZero ? Math.tan(af.asiSlipZero * DEG) : 0
      this.asi = t0 ? Math.sqrt(Math.max(0, vx * Math.abs(vx) - (vz * vz) / (t0 * t0))) * this.sigma : this.ias
    }
    this.vs = this.vel.y
    this.groundSpeed = Math.hypot(this.vel.x, this.vel.z)
    this.agl = this.pos.y - env.ground.heightAt(this.pos.x, this.pos.z, _n) - this.restHeight
    // variómetro de energía total: d/dt (h + V²/2g), con dos retardos: el de la toma y sus tubos
    // (VARIO_LINE) y el de la cápsula y la aguja (VARIO_NEEDLE); unos 2 s entre los dos. Con uno solo y
    // corto, cada racha de frente (que cambia V de golpe) hacía saltar la aguja. Mide cómo cambia la
    // presión y está tarado para la atmósfera tipo: con calor marca algo menos de lo que se sube, igual
    // que el altímetro (× T tipo a esa presión / T real).
    const e = this.pos.y + (V * V) / (2 * G)
    if (!this.teInit) {
      this.teInit = true
      this.teEnergy = e
    }
    const cal = env.oatC !== undefined && env.pressure !== undefined ? (ISA_T0 * Math.pow(env.pressure / ISA_P0, 1 / ISA_N)) / (env.oatC + 273.15) : 1
    const rate = ((e - this.teEnergy) / dt) * cal
    this.teEnergy = e
    this.teRate += (rate - this.teRate) * Math.min(1, dt / VARIO_LINE)
    this.vario += (this.teRate - this.vario) * Math.min(1, dt / VARIO_NEEDLE)

    this.updateWarnings(dt)
  }

  private updateWarnings(dt: number): void {
    const af = this.af
    const kmh = this.ias * 3.6
    const wn = this.warnings
    wn.length = 0
    const vne = this.vneKmh
    if (kmh > vne) wn.push(t('warn.vne'))
    if (!this.onGround && this.stallFraction > 0.35 && this.tas > 5) wn.push(t('warn.stall'))
    if (af.retractGear && !this.onGround && this.agl < 60 && this.vs < -0.3 && this.gearPos < 0.95) wn.push(t('warn.gearUp'))
    const launching = this.launch?.attached === true
    if (launching && this.airbrake > 0.08) wn.push(t('warn.brakesOpen'))
    if (launching && this.launch!.kind === 'winch' && kmh > af.vWinch) wn.push(t('warn.winchFast'))
    if (launching && this.launch!.kind === 'aerotow' && kmh > af.vTow) wn.push(t('warn.towFast'))
    // rotura en vuelo: bataneo bien pasada la VNE, o más carga de la que aguanta el ala (límite × 1,5,
    // sostenida unas décimas: un pico de un paso de cálculo no rompe un larguero)
    // (sin «Roturas en vuelo» en el menú, solo los avisos)
    if (structure.breakup && !this.onGround && kmh > vne * 1.18) {
      // bataneo: en una cola en T el estabilizador (deriva que flexa y tuerce con todo el peso del
      // estabilizador arriba) y el alerón, al final del ala; los restos se rompen después solos
      const breaks = ['hstab']
      if (Math.random() < 0.5 || kmh > vne * 1.3) breaks.push(Math.random() < 0.5 ? 'wingL1' : 'wingR1')
      this.crash = { cause: 'structure', title: t('crash.flutter.title'), detail: t('crash.flutter.detail', { kmh: Math.round(kmh), vne: Math.round(vne) }), breaks }
      return
    }
    const g = this.gLoad
    if (structure.breakup && !this.onGround && (g > af.gPos * 1.5 || g < af.gNeg * 1.5)) {
      this.overG += dt
      if (this.overG > 0.15) {
        // cede la raíz del ala que más carga lleva (en un tirón con alabeo, la que sube), hacia arriba
        // con g positivas y hacia abajo con negativas; la otra, si llega, en los restos
        const [l, r] = this.rootBend
        const left = g > 0 ? l >= r : l <= r
        this.crash = { cause: 'structure', title: t('crash.overload.title'), detail: t('crash.overload.detail', { g: g.toFixed(1), kmh: Math.round(kmh) }), breaks: [left ? 'wingL0' : 'wingR0'] }
      }
    } else this.overG = 0
    if (!this.onGround && (g > af.gPos || g < af.gNeg)) wn.push(t('warn.gLimit'))
  }

  private checkImpact(c: Contact, impact: number, pv: Vector3): void {
    const speed = pv.length()
    if (c.kind === 'crash' && (impact > 1.5 || speed > 6)) {
      this.crash = {
        cause: 'structure',
        part: c.name,
        title: t('crash.part.title', { part: partLabel(c.name) }),
        detail: t('crash.part.detail', { part: partLabel(c.name), kmh: (speed * 3.6).toFixed(0) }),
      }
    } else if ((c.kind === 'wheel' && impact > 3.4) || ((c.kind === 'nose' || c.kind === 'tailwheel') && impact > 3.2)) {
      this.crash = {
        cause: c.kind === 'nose' ? 'nose' : c.kind === 'tailwheel' ? 'tail' : 'gear',
        part: c.name,
        breaks: c.kind === 'wheel' ? ['gear'] : undefined,
        title: t('crash.gear.title'),
        detail: t('crash.gear.detail', { fpm: (impact * 196.85).toFixed(0), ms: impact.toFixed(1) }),
      }
    } else if (c.kind === 'skid' && c.name === 'panza') {
      // toma con el tren recogido: la panza no tiene amortiguador y aguanta mucho menos que la rueda
      if (impact > 2) {
        this.crash = { cause: 'gear', part: c.name, title: t('crash.belly.title'), detail: t('crash.belly.detail', { ms: impact.toFixed(1) }) }
      } else if (!this.bellyTold) {
        this.bellyTold = true
        this.notify('glider.belly', undefined, 8)
      }
    } else if (c.kind === 'skid' && c.name === 'patín de cola' && impact > 3) {
      this.crash = { cause: 'tail', part: c.name, title: t('crash.tail.title'), detail: t('crash.tail.detail') }
    } else if (c.kind === 'skid' && c.name !== 'patín de cola' && (impact > 3.5 || speed > 28)) {
      // punta de ala contra el suelo con fuerza o a mucha velocidad: caballito
      this.crash = { cause: 'structure', part: c.name, title: t('crash.wingtip.title'), detail: t('crash.wingtip.detail', { kmh: (speed * 3.6).toFixed(0) }) }
    }
  }
}

/** fracción de la sustentación máxima donde la curva empieza a redondearse */
const ROUND = 0.78

/**
 * Coeficientes de una sección del ala a cualquier ángulo: recta, entrada en pérdida redondeada (los
 * Wortmann gruesos se descuelgan con suavidad) y placa plana más allá. `cd` es solo la resistencia del
 * perfil (la inducida la pone quien llama). Devuelve cuánto está en pérdida (0..1).
 */
function wingSection(alpha: number, cl0: number, clMax: number, clMin: number, clBucket: number, a: number, cd0: number, cdK: number, out: { cl: number; cd: number }): number {
  if (alpha > Math.PI) alpha -= 2 * Math.PI
  else if (alpha < -Math.PI) alpha += 2 * Math.PI
  // la recta llega a (2 − ROUND)·CLmáx donde la curva redondeada alcanza el máximo con pendiente nula
  const aP = ((2 - ROUND) * clMax - cl0) / a
  const aN = ((2 - ROUND) * clMin - cl0) / a
  const s = Math.sin(alpha)
  if (alpha >= aN && alpha <= aP) {
    const lin = cl0 + a * alpha
    const lim = lin >= 0 ? clMax : -clMin
    const x = Math.abs(lin)
    let cl = x
    let near = 0
    // redondeo desde ROUND·máximo: k + (lim − k)(e − e²/4), e = (x − k)/(lim − k), que llega a 2 en el borde
    if (x > ROUND * lim) {
      const e = (x - ROUND * lim) / ((1 - ROUND) * lim)
      cl = ROUND * lim + (1 - ROUND) * lim * (e - 0.25 * e * e)
      near = Math.min(1, e / 2)
    }
    cl *= Math.sign(lin)
    out.cl = cl
    const d = cl - clBucket
    // fuera del cubo laminar la resistencia del perfil sube; cerca de la pérdida, bastante más
    out.cd = cd0 + cdK * d * d + 0.02 * near * near * near
    return 0
  }
  const pos = alpha > aP
  const edge = pos ? aP : aN
  const wgt = Math.min(1, Math.abs(alpha - edge) / 0.25)
  const sm = wgt * wgt * (3 - 2 * wgt)
  const clFlat = 1.05 * Math.sin(2 * alpha)
  const cdFlat = 0.03 + 1.25 * s * s
  const top = pos ? clMax : clMin
  const clStall = top * (1 - 0.22 * wgt)
  const d = top - clBucket
  const cdStall = cd0 + cdK * d * d + 0.02 + 0.14 * wgt
  out.cl = clStall * (1 - sm) + clFlat * sm
  out.cd = cdStall * (1 - sm) + cdFlat * sm
  return Math.min(1, 0.3 + wgt)
}

/**
 * Lo que hace al perfil un flap de curvatura (o un alerón que baja con él) con `deg` grados (+ abajo):
 * ángulo de ataque que equivale (rad), sustentación máxima, corrimiento del cubo laminar, momento de
 * cabeceo y resistencia añadida (`FlapSpec`).
 */
function flapEffect(f: FlapSpec, deg: number, out: { alpha: number; clMax: number; bucket: number; cm: number; cd: number }): void {
  const a = Math.abs(deg)
  const s = deg < 0 ? -1 : 1
  const lo = Math.min(a, f.knee)
  const hi = a - lo
  const eff = f.tau * lo + f.tauHigh * hi
  out.alpha = s * eff * DEG
  out.clMax = s * (f.clMax * lo + f.clMaxHigh * hi)
  out.bucket = s * f.bucket * lo
  // (el momento va con la sustentación que da el flap: pasada la rodilla, también crece menos)
  out.cm = (s * f.cm * eff) / f.tau
  out.cd = f.cd * hi * hi
}
