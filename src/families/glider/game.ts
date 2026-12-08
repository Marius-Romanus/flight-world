// Lo propio de los planeadores en la partida (src/core/family.ts, `FamilyGame`): el lanzamiento elegido
// en el menú (torno o remolque, y quién lo vuela), lo que se ve de él (fx/LaunchFx.ts), el variómetro
// acústico, lo que añaden al panel de instrumentos y el fin del vuelo: un velero que ha aterrizado no
// vuelve a despegar, así que al pararse sale la tarjeta con el resumen y la salida nueva
// (fx/FlightEnd.ts). Y sus opciones del menú: cómo despegar, quién vuela el lanzamiento, cuánto cable o
// a qué altura suelta la remolcadora, cuánto se ven las térmicas y el pitido del variómetro.

import { Vector3, type Matrix4, type Texture } from 'three'
import type { Settings } from '../../core/config.ts'
import type { FamilyGame, GameDeps, GameFrame } from '../../core/family.ts'
import type { HudData } from '../../core/hud/Hud.ts'
import type { SysButton } from '../../core/hud/SystemButtons.ts'
import { addStrings, t } from '../../core/i18n.ts'
import type { FlightModel } from '../../core/sim/flight.ts'
import type { FlightEnd } from './fx/FlightEnd.ts'
import type { LaunchFx } from './fx/LaunchFx.ts'
import './guideText.ts'
import { VarioAudio } from './fx/VarioAudio.ts'
import { Aerotow } from './sim/aerotow.ts'
import { Glider } from './sim/glider.ts'
import { handoverLabel, launchSpeeds } from './sim/launch.ts'
import { Winch } from './sim/winch.ts'
import { bindWaterMenu, createGliderSystems, waterMenuHtml } from './systems.ts'

addStrings('es', {
  'glider.menu.launchT': 'Despegue',
  'glider.menu.winch': 'Torno',
  'glider.menu.aerotow': 'Remolque',
  'glider.menu.winchD': 'Un torno en la otra cabecera recoge el cable y te sube como a una cometa. En la salida, {key:release} engancha el cable; arriba, lo suelta.',
  'glider.menu.aerotowD': 'Una avioneta te remolca hasta la altura elegida. En la salida, {key:release} engancha la cuerda; arriba, la suelta.',
  'glider.menu.modeT': 'Quién vuela el lanzamiento',
  'glider.menu.modeEasy': 'Fácil',
  'glider.menu.modeNormal': 'Normal',
  'glider.menu.modeEasyD': 'El piloto automático lo hace todo: despega, sube, suelta a su altura y te devuelve los mandos ya en planeo. Tú solo pides el lanzamiento con {key:release}.',
  'glider.menu.modeWinchD': 'Lo vuelas tú, como en un club: alas niveladas, rotar poco a poco y soltar con {key:release} cuando el torno corte. Si tiras pronto o te pasas de velocidad, salta el fusible.',
  'glider.menu.modeTowD': 'Lo vuelas tú, detrás de la remolcadora y un poco por encima. A la altura te lo dice por radio y sueltas con {key:release}; si te sales de sitio, la que suelta es ella.',
  'glider.menu.thermalT': 'Térmicas a la vista',
  'glider.menu.thermalLearner': 'Aprendiz',
  'glider.menu.thermalHints': 'Pistas',
  'glider.menu.thermalOff': 'Normal',
  'glider.menu.thermalLearnerD': 'El aire, dibujado: cada térmica lleva una hélice de color que sube girando, del amarillo al rojo cuanto más sube y azul donde baja; con viento se ven también las laderas, cálidas donde el aire sube y frías a sotavento. Para aprender dónde están y cómo son.',
  'glider.menu.thermalHintsD': 'Sin dibujo del aire. Solo una marca señala la térmica que te señalaría un instructor: a qué distancia está y cuánto subirías virando en ella.',
  'glider.menu.thermalOffD': 'Como de verdad: te buscas la vida con las nubes, las aves, el variómetro y el ala que se levanta sola.',
  'glider.hint.autoWinch': 'PILOTO AUTOMÁTICO · suelta solo arriba · {key:release} suelta ya',
  'glider.hint.autoTow': 'PILOTO AUTOMÁTICO · suelta solo a {m} m · {key:release} suelta ya',
  'glider.hint.autoFree': 'PILOTO AUTOMÁTICO · ahora te devuelve los mandos',
  'glider.hint.height': 'A LA ALTURA: suelta la cuerda ({key:release})',
  'glider.hint.rock': '¡SUELTA YA! La remolcadora balancea las alas ({key:release})',
  'glider.hint.cut': 'EL TORNO HA CORTADO: morro abajo y suelta ({key:release})',
  'glider.menu.cableT': 'Cable del torno',
  'glider.menu.cableV': '{m} m',
  'glider.menu.heightT': 'Altura de suelta',
  'glider.menu.heightV': '{m} m sobre el campo',
  'glider.menu.varioT': 'Variómetro acústico',
  'glider.menu.varioD': 'Pita al subir, más agudo y seguido cuanto más sube: para virar en una térmica mirando fuera',
})
addStrings('en', {
  'glider.menu.launchT': 'Launch',
  'glider.menu.winch': 'Winch',
  'glider.menu.aerotow': 'Aerotow',
  'glider.menu.winchD': 'A winch at the far end reels the cable in and takes you up like a kite. At the launch point {key:release} hooks the cable on; at the top, it releases it.',
  'glider.menu.aerotowD': 'A tug tows you to the chosen height. At the launch point {key:release} hooks the rope on; at the top, it releases it.',
  'glider.menu.modeT': 'Who flies the launch',
  'glider.menu.modeEasy': 'Easy',
  'glider.menu.modeNormal': 'Normal',
  'glider.menu.modeEasyD': 'The autopilot does it all: takes off, climbs, releases at height and hands you the controls in a steady glide. You only ask for the launch with {key:release}.',
  'glider.menu.modeWinchD': 'You fly it, as at a club: wings level, rotate gradually and release with {key:release} when the winch cuts. Pull early or go too fast and the weak link breaks.',
  'glider.menu.modeTowD': 'You fly it, behind the tug and slightly above. At height the tug calls it on the radio and you release with {key:release}; get out of position and the tug drops the rope.',
  'glider.menu.thermalT': 'Thermals on view',
  'glider.menu.thermalLearner': 'Learner',
  'glider.menu.thermalHints': 'Hints',
  'glider.menu.thermalOff': 'Normal',
  'glider.menu.thermalLearnerD': 'The air, drawn: each thermal carries a coloured helix spiralling up, yellow to red the faster it rises and blue where it sinks; with wind you also see the ridges, warm where the air climbs and cold in the lee. To learn where they are and what they look like.',
  'glider.menu.thermalHintsD': 'No drawing of the air. Just a marker on the thermal an instructor would point out: how far it is and how fast you would climb circling in it.',
  'glider.menu.thermalOffD': 'Like the real thing: you fend for yourself with the clouds, the birds, the variometer and the wing that lifts by itself.',
  'glider.hint.autoWinch': 'AUTOPILOT · releases by itself at the top · {key:release} releases now',
  'glider.hint.autoTow': 'AUTOPILOT · releases by itself at {m} m · {key:release} releases now',
  'glider.hint.autoFree': 'AUTOPILOT · handing you the controls',
  'glider.hint.height': 'AT HEIGHT: release the rope ({key:release})',
  'glider.hint.rock': 'RELEASE NOW! The tug is rocking its wings ({key:release})',
  'glider.hint.cut': 'THE WINCH HAS CUT: nose down and release ({key:release})',
  'glider.menu.cableT': 'Winch cable',
  'glider.menu.cableV': '{m} m',
  'glider.menu.heightT': 'Release height',
  'glider.menu.heightV': '{m} m above the field',
  'glider.menu.varioT': 'Audio variometer',
  'glider.menu.varioD': 'Beeps in lift, higher and faster the stronger the climb: to circle in a thermal with your eyes outside',
})

const CABLES = [800, 1000, 1200, 1500]
const HEIGHTS = [400, 600, 800, 1000, 1500]

/** Pone en el planeador el lanzamiento elegido en el menú (o ajusta el que ya lleva). */
function applyLaunch(ac: Glider, s: Settings): void {
  // (con el cable enganchado no se cambia de lanzamiento)
  if (ac.launch?.attached) return
  const prev = ac.launch
  if (s.launch === 'aerotow') {
    if (!(prev instanceof Aerotow)) ac.launch = new Aerotow()
    ;(ac.launch as Aerotow).releaseHeight = s.towHeight
  } else {
    if (!(prev instanceof Winch)) ac.launch = new Winch()
    ;(ac.launch as Winch).cableLength = s.winchCable
  }
  const l = ac.launch!
  // (cambiar de torno a remolque en el menú no da otro lanzamiento a un velero que ya ha volado)
  if (prev && prev !== l) {
    l.used = prev.used
    l.serial = prev.serial
  }
  l.mode = s.launchMode
}

/** quieto del todo este tiempo tras la toma, el vuelo ha terminado (s) */
const END_AFTER = 2.5

export function createGliderGame(deps: GameDeps): FamilyGame {
  // (lo que se dibuja se carga aparte, al empezar la partida: así la familia se puede registrar sin
  // navegador, en un banco de pruebas, sin arrastrar los gráficos)
  let fx: LaunchFx | null = null
  let end: FlightEnd | null = null
  let env: Texture | null = null
  void import('./fx/LaunchFx.ts').then((m) => {
    fx = new m.LaunchFx(deps.scene, deps.base)
    if (env) fx.setEnvMap(env)
  })
  void import('./fx/FlightEnd.ts').then((m) => {
    end = new m.FlightEnd(deps)
  })
  const vario = new VarioAudio()
  let varioOn = true
  // flaps, lastre de agua y su estela (systems.ts)
  const sys = createGliderSystems(deps.scene)
  /** cifras del velero para los pasos de la guía (`guideVars`): la subida del torno, su máxima en torno y la velocidad de entrega */
  const guideNums = { wLo: 90, wHi: 110, wMax: 150, hand: 95 }
  // --- el vuelo en curso: lo que enseña la tarjeta del final ---
  const flight = {
    serial: -1,
    /** se salió ya en el aire */
    airStart: false,
    airS: 0,
    trackM: 0,
    /** altura sobre el punto de salida (m): suma de lo subido y bajado en cada fotograma (así no depende del marco del mundo, que se recentra) */
    h: 0,
    maxH: 0,
    /** altura de la suelta sobre el campo (m) y lo más que se ha subido después de ella (m) */
    releaseM: null as number | null,
    hRelease: 0,
    gain: 0,
    start: new Vector3(),
    last: new Vector3(),
    stillT: 0,
    over: false,
  }
  const track = (dt: number, ac: Glider, f: GameFrame): void => {
    const l = ac.launch
    if (!l) return
    if (l.serial !== flight.serial) {
      // salida nueva
      flight.serial = l.serial
      flight.airStart = !ac.onGround
      flight.airS = flight.trackM = flight.h = flight.maxH = flight.hRelease = flight.gain = flight.stillT = 0
      flight.releaseM = null
      flight.over = false
      flight.start.copy(ac.pos)
      flight.last.copy(ac.pos)
    }
    const dx = ac.pos.x - flight.last.x
    const dy = ac.pos.y - flight.last.y
    const dz = ac.pos.z - flight.last.z
    flight.last.copy(ac.pos)
    if (!f.flying) return
    if (!ac.onGround) {
      flight.airS += dt
      flight.trackM += Math.hypot(dx, dz)
    }
    flight.h += dy
    flight.maxH = Math.max(flight.maxH, flight.h)
    const free = l.used && !l.attached
    if (free && flight.releaseM === null && !flight.airStart) {
      flight.releaseM = l.releaseAgl
      flight.hRelease = flight.h
    }
    if (free) flight.gain = Math.max(flight.gain, flight.h - flight.hRelease)
    // parado tras la toma: el vuelo ha terminado
    const still = free && ac.onGround && ac.groundSpeed < 0.3 && flight.airS > 0
    flight.stillT = still ? flight.stillT + dt : 0
    if (flight.stillT > END_AFTER) flight.over = true
  }
  return {
    spawn(ac: FlightModel, s: Settings): void {
      if (!(ac instanceof Glider)) return
      applyLaunch(ac, s)
      sys.spawn(ac, s)
      varioOn = s.varioSound
    },
    frame(dt: number, ac: FlightModel, f: GameFrame): void {
      if (!(ac instanceof Glider)) {
        fx?.hide()
        end?.hide()
        sys.hide()
        return
      }
      fx?.update(dt, ac, f)
      sys.frame(dt, ac, f.flying)
      vario.update(dt, ac.vario, varioOn && f.flying && !ac.onGround && !ac.crash, f.audio, f.cockpit)
      track(dt, ac, f)
      // la tarjeta del final (en la escuela, la nota del ejercicio va por delante)
      if (end) {
        const show = flight.over && f.flying && !f.school && !ac.crash
        if (!show) end.hide()
        else if (!end.shown) {
          const dx = ac.pos.x - flight.start.x
          const dz = ac.pos.z - flight.start.z
          end.show({
            airS: flight.airS,
            releaseM: flight.releaseM,
            maxM: flight.maxH,
            gainM: flight.gain,
            trackKm: flight.trackM / 1000,
            awayM: flight.airStart ? null : Math.hypot(dx, dz),
          })
        }
      }
    },
    hud(ac: FlightModel, hd: HudData): void {
      if (!(ac instanceof Glider)) return
      const l = ac.launch
      hd.glider = { vario: ac.vario, airbrake: ac.airbrake, cable: l?.attached ? (l.phase === 'pull' ? 'pull' : 'hooked') : 'none' }
      sys.hud(ac, hd)
      // qué pasa con el lanzamiento, en el aviso fijo del panel: el piloto automático, o la señal de soltar
      if (hd.hint || !l) return
      if (l.auto) hd.hint = !l.attached ? t('glider.hint.autoFree') : l instanceof Aerotow ? t('glider.hint.autoTow', { m: Math.round(l.releaseHeight) }) : t('glider.hint.autoWinch')
      else if (l.attached && l.phase === 'pull') {
        if (l instanceof Aerotow && l.signal !== 'none') hd.hint = t(l.signal === 'rock' ? 'glider.hint.rock' : 'glider.hint.height')
        else if (l instanceof Winch && l.cut && !ac.onGround) hd.hint = t('glider.hint.cut')
      }
    },
    press(id: string, ac: FlightModel): string | undefined {
      return ac instanceof Glider ? sys.press(id, ac) : undefined
    },
    buttons(ac: FlightModel): SysButton[] {
      return ac instanceof Glider ? sys.buttons(ac) : []
    },
    guideId(ac: FlightModel, s: Settings): string {
      // (ya aterrizado: no hay más despegues en este vuelo)
      if (ac instanceof Glider && ac.onGround && ac.launch?.used && !ac.launch.attached) return 'glider.over'
      const easy = s.launchMode === 'easy' ? 'Easy' : ''
      return (s.launch === 'aerotow' ? 'glider.aerotow' : 'glider.winch') + easy
    },
    guideVars(ac: FlightModel): Record<string, string | number> | undefined {
      if (!(ac instanceof Glider)) return undefined
      // Las velocidades del lanzamiento de este velero con lo que pesa (sim/launch.ts), a múltiplos de 5.
      // Solo se rehacen en tierra, que es cuando se leen: en vuelo la pérdida va y viene con el flap.
      if (ac.onGround) {
        const sp = launchSpeeds(ac)
        const r5 = (v: number) => Math.round(v / 5) * 5
        guideNums.wHi = Math.min(110, r5(0.92 * sp.max))
        guideNums.wLo = Math.min(guideNums.wHi - 5, r5(sp.hold + 5))
        guideNums.wMax = Math.round(sp.max)
        guideNums.hand = handoverLabel(ac)
      }
      return guideNums
    },
    rebase(m: Matrix4): void {
      // (el torno y la remolcadora van con el planeador: `Glider.rebase`)
      flight.start.applyMatrix4(m)
      flight.last.applyMatrix4(m)
      sys.rebase(m)
    },
    setEnvMap(tex: Texture | null): void {
      env = tex
      fx?.setEnvMap(tex)
    },
    hide(): void {
      fx?.hide()
      end?.hide()
      sys.hide()
      vario.update(0, 0, false, null, false)
    },
  }
}

/** Opciones del menú de un planeador (pestaña «Aparato»). */
export function gliderMenu(slot: HTMLElement, s: Settings, changed: () => void): void {
  const tow = s.launch === 'aerotow'
  const easy = s.launchMode === 'easy'
  const opts = (list: number[], cur: number, key: string) => list.map((m) => `<option value="${m}"${m === cur ? ' selected' : ''}>${t(key, { m })}</option>`).join('')
  const seg = (name: string, cur: string, items: [string, string][]) =>
    items.map(([v, key]) => `<label><input type="radio" name="${name}" value="${v}"${v === cur ? ' checked' : ''} /><span>${t(key)}</span></label>`).join('')
  const html = `
    <div class="m-field">
      <span class="m-label">${t('glider.menu.launchT')}</span>
      <div class="m-seg" role="radiogroup" aria-label="${t('glider.menu.launchT')}">
        ${seg('gl-launch', s.launch, [['winch', 'glider.menu.winch'], ['aerotow', 'glider.menu.aerotow']])}
      </div>
      <small class="m-hint">${t(tow ? 'glider.menu.aerotowD' : 'glider.menu.winchD')}</small>
    </div>
    <div class="m-field">
      <span class="m-label">${t('glider.menu.modeT')}</span>
      <div class="m-seg" role="radiogroup" aria-label="${t('glider.menu.modeT')}">
        ${seg('gl-mode', s.launchMode, [['easy', 'glider.menu.modeEasy'], ['normal', 'glider.menu.modeNormal']])}
      </div>
      <small class="m-hint">${t(easy ? 'glider.menu.modeEasyD' : tow ? 'glider.menu.modeTowD' : 'glider.menu.modeWinchD')}</small>
    </div>
    <div class="m-field">
      <label for="gl-amount">${t(tow ? 'glider.menu.heightT' : 'glider.menu.cableT')}</label>
      <select id="gl-amount">${tow ? opts(HEIGHTS, s.towHeight, 'glider.menu.heightV') : opts(CABLES, s.winchCable, 'glider.menu.cableV')}</select>
    </div>
    <div class="m-field">
      <span class="m-label">${t('glider.menu.thermalT')}</span>
      <div class="m-seg" role="radiogroup" aria-label="${t('glider.menu.thermalT')}">
        ${seg('gl-thermal', s.thermalAid, [['learner', 'glider.menu.thermalLearner'], ['hints', 'glider.menu.thermalHints'], ['off', 'glider.menu.thermalOff']])}
      </div>
      <small class="m-hint">${t(s.thermalAid === 'learner' ? 'glider.menu.thermalLearnerD' : s.thermalAid === 'hints' ? 'glider.menu.thermalHintsD' : 'glider.menu.thermalOffD')}</small>
    </div>
    ${waterMenuHtml(s)}
    <label class="m-row">
      <span><b>${t('glider.menu.varioT')}</b><small>${t('glider.menu.varioD')}</small></span>
      <span class="m-sw"><input id="gl-vario" type="checkbox"${s.varioSound ? ' checked' : ''} /><i></i></span>
    </label>`
  // (solo si cambia: repintar mientras se usa cerraría el desplegable)
  if (slot.dataset.html === html) return
  slot.dataset.html = html
  slot.innerHTML = html
  const onSeg = (name: string, set: (v: string) => void) => {
    for (const r of slot.querySelectorAll<HTMLInputElement>(`input[name=${name}]`))
      r.addEventListener('change', () => {
        if (!r.checked) return
        set(r.value)
        changed()
      })
  }
  onSeg('gl-launch', (v) => (s.launch = v === 'aerotow' ? 'aerotow' : 'winch'))
  onSeg('gl-mode', (v) => (s.launchMode = v === 'normal' ? 'normal' : 'easy'))
  onSeg('gl-thermal', (v) => (s.thermalAid = v === 'hints' ? 'hints' : v === 'off' ? 'off' : 'learner'))
  slot.querySelector<HTMLSelectElement>('#gl-amount')!.addEventListener('change', (e) => {
    const m = Number((e.target as HTMLSelectElement).value)
    if (s.launch === 'aerotow') s.towHeight = m
    else s.winchCable = m
    changed()
  })
  bindWaterMenu(slot, s, changed)
  slot.querySelector<HTMLInputElement>('#gl-vario')!.addEventListener('change', (e) => {
    s.varioSound = (e.target as HTMLInputElement).checked
    changed()
  })
}
