// Lo propio de los planeadores en la partida (src/core/family.ts, `FamilyGame`): el lanzamiento elegido
// en el menú (torno o remolque), lo que se ve de él (fx/LaunchFx.ts), el variómetro acústico y lo que
// añaden al panel de instrumentos. Y sus opciones del menú: cómo despegar, cuánto cable o a qué altura
// suelta la remolcadora, y el pitido del variómetro.

import type { Matrix4, Texture } from 'three'
import type { Settings } from '../../core/config.ts'
import type { FamilyGame, GameDeps, GameFrame } from '../../core/family.ts'
import type { HudData } from '../../core/hud/Hud.ts'
import { addStrings, t } from '../../core/i18n.ts'
import type { FlightModel } from '../../core/sim/flight.ts'
import type { LaunchFx } from './fx/LaunchFx.ts'
import './guideText.ts'
import { VarioAudio } from './fx/VarioAudio.ts'
import { Aerotow } from './sim/aerotow.ts'
import { Glider } from './sim/glider.ts'
import { Winch } from './sim/winch.ts'

addStrings('es', {
  'glider.menu.launchT': 'Despegue',
  'glider.menu.winch': 'Torno',
  'glider.menu.aerotow': 'Remolque',
  'glider.menu.winchD': 'Un torno en la otra cabecera recoge el cable y te sube como a una cometa. En la salida, {key:release} engancha el cable; arriba, lo suelta.',
  'glider.menu.aerotowD': 'Una avioneta te remolca hasta la altura elegida y mueve las alas para que sueltes. En la salida, {key:release} engancha la cuerda; arriba, la suelta.',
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
  'glider.menu.aerotowD': 'A tug tows you to the chosen height and rocks its wings for you to release. At the launch point {key:release} hooks the rope on; at the top, it releases it.',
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
  if (s.launch === 'aerotow') {
    if (!(ac.launch instanceof Aerotow)) ac.launch = new Aerotow()
    ;(ac.launch as Aerotow).releaseHeight = s.towHeight
  } else {
    if (!(ac.launch instanceof Winch)) ac.launch = new Winch()
    ;(ac.launch as Winch).cableLength = s.winchCable
  }
}

export function createGliderGame(deps: GameDeps): FamilyGame {
  // (lo que se dibuja se carga aparte, al empezar la partida: así la familia se puede registrar sin
  // navegador, en un banco de pruebas, sin arrastrar los gráficos)
  let fx: LaunchFx | null = null
  let env: Texture | null = null
  void import('./fx/LaunchFx.ts').then((m) => {
    fx = new m.LaunchFx(deps.scene, deps.base)
    if (env) fx.setEnvMap(env)
  })
  const vario = new VarioAudio()
  let varioOn = true
  return {
    spawn(ac: FlightModel, s: Settings): void {
      if (!(ac instanceof Glider)) return
      applyLaunch(ac, s)
      varioOn = s.varioSound
    },
    frame(dt: number, ac: FlightModel, f: GameFrame): void {
      if (!(ac instanceof Glider)) {
        fx?.hide()
        return
      }
      fx?.update(dt, ac, f)
      vario.update(dt, ac.vario, varioOn && f.flying && !ac.onGround && !ac.crash, f.audio, f.cockpit)
    },
    hud(ac: FlightModel, hd: HudData): void {
      if (!(ac instanceof Glider)) return
      const l = ac.launch
      hd.glider = { vario: ac.vario, airbrake: ac.airbrake, cable: l?.attached ? (l.phase === 'pull' ? 'pull' : 'hooked') : 'none' }
    },
    guideId(_ac: FlightModel, s: Settings): string {
      return s.launch === 'aerotow' ? 'glider.aerotow' : 'glider.winch'
    },
    rebase(_m: Matrix4): void {
      // (el torno y la remolcadora van con el planeador: `Glider.rebase`)
    },
    setEnvMap(tex: Texture | null): void {
      env = tex
      fx?.setEnvMap(tex)
    },
    hide(): void {
      fx?.hide()
      vario.update(0, 0, false, null, false)
    },
  }
}

/** Opciones del menú de un planeador (pestaña «Aparato»). */
export function gliderMenu(slot: HTMLElement, s: Settings, changed: () => void): void {
  const tow = s.launch === 'aerotow'
  const opts = (list: number[], cur: number, key: string) => list.map((m) => `<option value="${m}"${m === cur ? ' selected' : ''}>${t(key, { m })}</option>`).join('')
  const html = `
    <div class="m-field">
      <span class="m-label">${t('glider.menu.launchT')}</span>
      <div class="m-seg" role="radiogroup" aria-label="${t('glider.menu.launchT')}">
        <label><input type="radio" name="gl-launch" value="winch"${tow ? '' : ' checked'} /><span>${t('glider.menu.winch')}</span></label>
        <label><input type="radio" name="gl-launch" value="aerotow"${tow ? ' checked' : ''} /><span>${t('glider.menu.aerotow')}</span></label>
      </div>
      <small class="m-hint">${t(tow ? 'glider.menu.aerotowD' : 'glider.menu.winchD')}</small>
    </div>
    <div class="m-field">
      <label for="gl-amount">${t(tow ? 'glider.menu.heightT' : 'glider.menu.cableT')}</label>
      <select id="gl-amount">${tow ? opts(HEIGHTS, s.towHeight, 'glider.menu.heightV') : opts(CABLES, s.winchCable, 'glider.menu.cableV')}</select>
    </div>
    <label class="m-row">
      <span><b>${t('glider.menu.varioT')}</b><small>${t('glider.menu.varioD')}</small></span>
      <span class="m-sw"><input id="gl-vario" type="checkbox"${s.varioSound ? ' checked' : ''} /><i></i></span>
    </label>`
  // (solo si cambia: repintar mientras se usa cerraría el desplegable)
  if (slot.dataset.html === html) return
  slot.dataset.html = html
  slot.innerHTML = html
  for (const r of slot.querySelectorAll<HTMLInputElement>('input[name=gl-launch]'))
    r.addEventListener('change', () => {
      if (!r.checked) return
      s.launch = r.value === 'aerotow' ? 'aerotow' : 'winch'
      changed()
    })
  slot.querySelector<HTMLSelectElement>('#gl-amount')!.addEventListener('change', (e) => {
    const m = Number((e.target as HTMLSelectElement).value)
    if (s.launch === 'aerotow') s.towHeight = m
    else s.winchCable = m
    changed()
  })
  slot.querySelector<HTMLInputElement>('#gl-vario')!.addEventListener('change', (e) => {
    s.varioSound = (e.target as HTMLInputElement).checked
    changed()
  })
}
