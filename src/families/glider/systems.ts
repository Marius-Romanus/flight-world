// Flaps y lastre de agua de los veleros que los llevan (ASW 20): lo que hacen sus teclas, lo que añaden
// al panel, el agua con la que se sale (menú) y la estela al soltarla. game.ts lo llama desde sus
// ganchos (el tren que se recoge va por el mando común del juego, tecla del tren).

import type { Matrix4, Scene } from 'three'
import type { Settings } from '../../core/config.ts'
import type { HudData } from '../../core/hud/Hud.ts'
import type { SysButton } from '../../core/hud/SystemButtons.ts'
import { addStrings, t } from '../../core/i18n.ts'
import './guideAsw20.ts'
import { PILOT_MASS } from '../../core/sim/airframe.ts'
import type { WaterTrail } from './fx/WaterTrail.ts'
import { gliderAirframe, type FlapSpec, type GliderAirframe } from './sim/airframes.ts'
import type { Glider } from './sim/glider.ts'

addStrings('es', {
  'glider.flap.fast': 'Flaps {name} ({deg}°) · para volar deprisa',
  'glider.flap.neutral': 'Flaps {name} ({deg}°) · planeo',
  'glider.flap.climb': 'Flaps {name} ({deg}°) · térmica y aproximación',
  'glider.flap.landing': 'Flaps {name} ({deg}°) · aterrizaje: frena mucho, no los quites cerca del suelo',
  'glider.flap.none': 'Este velero no tiene flaps',
  'glider.water.open': 'Llave del lastre abierta: sale el agua ({l} l, unos {min} min)',
  'glider.water.closed': 'Llave del lastre cerrada: quedan {l} l',
  'glider.water.noWater': 'No queda agua en las alas',
  'glider.water.none': 'Este velero no lleva lastre de agua',
  'glider.menu.waterT': 'Lastre de agua',
  'glider.menu.waterNone': 'Sin agua',
  'glider.menu.waterV': '{l} l',
  'glider.menu.waterFull': '{l} l (lleno)',
  'sysBtn.flaps': 'Flaps',
  'sysBtn.flapsT': 'Palanca de flaps ({key:flapUp} adelante, {key:flapDown} atrás): negativos para correr, positivos para térmica y aterrizaje',
  'sysBtn.ballast': 'Lastre',
  'sysBtn.ballastT': 'Lastre de agua ({key:ballast}): abre o cierra la llave de vaciado; litros que quedan en las alas',
  'glider.menu.waterD': 'Agua en las alas: con más peso planea igual de lejos pero más deprisa, y a cambio sube peor y entra en pérdida antes. Rinde con térmicas fuertes. Se suelta en vuelo con {key:ballast} (tarda unos {min} min) y se aterriza sin ella.',
})
addStrings('en', {
  'glider.flap.fast': 'Flaps {name} ({deg}°) · for flying fast',
  'glider.flap.neutral': 'Flaps {name} ({deg}°) · glide',
  'glider.flap.climb': 'Flaps {name} ({deg}°) · thermalling and approach',
  'glider.flap.landing': 'Flaps {name} ({deg}°) · landing: a lot of drag, do not take them off near the ground',
  'glider.flap.none': 'This glider has no flaps',
  'glider.water.open': 'Dump valve open: the water is going ({l} l, about {min} min)',
  'glider.water.closed': 'Dump valve closed: {l} l left',
  'glider.water.noWater': 'No water left in the wings',
  'glider.water.none': 'This glider carries no water ballast',
  'glider.menu.waterT': 'Water ballast',
  'glider.menu.waterNone': 'No water',
  'glider.menu.waterV': '{l} l',
  'glider.menu.waterFull': '{l} l (full)',
  'sysBtn.flaps': 'Flaps',
  'sysBtn.flapsT': 'Flap lever ({key:flapUp} forward, {key:flapDown} back): negative to fly fast, positive for thermalling and landing',
  'sysBtn.ballast': 'Ballast',
  'sysBtn.ballastT': 'Water ballast ({key:ballast}): open or close the dump valve; litres left in the wings',
  'glider.menu.waterD': 'Water in the wings: heavier, it glides just as far but faster, and in exchange it climbs worse and stalls earlier. It pays in strong thermals. Dump it in flight with {key:ballast} (it takes about {min} min) and land without it.',
})

/** flap de aterrizaje: el que ya solo sirve para frenar */
const LANDING_DEG = 30
/** con cuánta agua se puede salir, en fracciones de lo que cabe */
const FILLS = [0, 0.25, 0.5, 0.75, 1]

const signed = (deg: number): string => {
  const r = Math.round(deg)
  return (r > 0 ? '+' : r < 0 ? '−' : '') + Math.abs(r)
}

const flapText = (f: FlapSpec, notch: number): string => {
  const n = f.notches[notch]
  const key = n.flap >= LANDING_DEG ? 'landing' : n.flap > 0 ? 'climb' : n.flap < 0 ? 'fast' : 'neutral'
  return t(`glider.flap.${key}`, { name: n.name, deg: signed(n.flap) })
}

/** Litros que caben con el piloto de referencia: lo que deja el peso máximo, hasta llenar los depósitos. */
export function waterRoom(af: GliderAirframe): number {
  if (!af.water) return 0
  return Math.max(0, Math.min(af.water.capacity, af.mtow - af.emptyMass - Math.max(PILOT_MASS, af.seatLoad.frontMin)))
}

export interface GliderSystems {
  spawn(ac: Glider, s: Settings): void
  frame(dt: number, ac: Glider, flying: boolean): void
  hud(ac: Glider, hd: HudData): void
  press(id: string, ac: Glider): string | undefined
  buttons(ac: Glider): SysButton[]
  rebase(m: Matrix4): void
  hide(): void
}

export function createGliderSystems(scene: Scene): GliderSystems {
  // (lo que se dibuja se carga aparte, como el resto de los efectos de la familia)
  let trail: WaterTrail | null = null
  void import('./fx/WaterTrail.ts').then((m) => {
    trail = new m.WaterTrail(scene)
  })
  return {
    spawn(ac: Glider, s: Settings): void {
      trail?.clear()
      // el agua del menú: lo que quepa con quien va a bordo (`Glider.setWater` ya lo limita)
      ac.setWater(ac.af.water ? Math.max(0, Math.min(1, s.waterBallast)) * ac.waterMax : 0)
    },
    frame(dt: number, ac: Glider, flying: boolean): void {
      trail?.update(dt, ac, flying && ac.dumping && ac.water > 0 && !ac.crash)
    },
    hud(ac: Glider, hd: HudData): void {
      const g = hd.glider
      if (!g) return
      const f = ac.af.flaps
      if (f) {
        // (la posición en la que está la palanca, no la pedida: la mano tarda en moverla)
        const n = f.notches[Math.max(0, Math.min(f.notches.length - 1, Math.round(ac.flap)))]
        g.flap = { name: n.name, deg: signed(n.flap), landing: n.flap >= LANDING_DEG }
      }
      if (ac.af.water) g.water = { l: Math.round(ac.water), dumping: ac.dumping }
    },
    press(id: string, ac: Glider): string | undefined {
      if (ac.crash) return undefined
      if (id === 'flapUp' || id === 'flapDown') {
        const f = ac.af.flaps
        if (!f) return t('glider.flap.none')
        return flapText(f, ac.setFlap(ac.flapNotch + (id === 'flapDown' ? 1 : -1)))
      }
      if (id === 'ballast') {
        const w = ac.af.water
        if (!w) return t('glider.water.none')
        if (ac.water <= 0) return t('glider.water.noWater')
        const open = ac.setDump(!ac.dumping)
        const l = Math.round(ac.water)
        return open ? t('glider.water.open', { l, min: Math.max(1, Math.round((ac.water / w.capacity) * w.dumpTime / 60)) }) : t('glider.water.closed', { l })
      }
      return undefined
    },
    buttons(ac: Glider): SysButton[] {
      // barra superior, junto a «Luces»: flaps (amarillo fuera de la posición neutra) y lastre (amarillo
      // con la llave de vaciado abierta), cada uno con lo que marca ahora
      const out: SysButton[] = []
      const f = ac.af.flaps
      if (f) {
        const n = f.notches[Math.max(0, Math.min(f.notches.length - 1, Math.round(ac.flap)))]
        out.push({ id: 'flaps', label: t('sysBtn.flaps'), keys: ['flapUp', 'flapDown'], press: ac.flapNotch < f.notches.length - 1 ? 'flapDown' : 'flapUp', on: Math.round(n.flap) !== 0, value: `${n.name} · ${signed(n.flap)}°`, title: t('sysBtn.flapsT') })
      }
      if (ac.af.water) out.push({ id: 'ballast', label: t('sysBtn.ballast'), keys: ['ballast'], on: ac.dumping && ac.water > 0, value: `${Math.round(ac.water)} l`, title: t('sysBtn.ballastT') })
      return out
    },
    rebase(m: Matrix4): void {
      trail?.rebase(m)
    },
    hide(): void {
      trail?.clear()
    },
  }
}

/** Opción «Lastre de agua» del menú (solo en los veleros con depósitos); cadena vacía si no los lleva. */
export function waterMenuHtml(s: Settings): string {
  const af = gliderAirframe(s.aircraft)
  const w = af.water
  if (!w) return ''
  const room = waterRoom(af)
  const cur = FILLS.reduce((best, f) => (Math.abs(f - s.waterBallast) < Math.abs(best - s.waterBallast) ? f : best), 0)
  const label = (f: number): string => (f === 0 ? t('glider.menu.waterNone') : t(f === 1 ? 'glider.menu.waterFull' : 'glider.menu.waterV', { l: Math.round(f * room) }))
  return `
    <div class="m-field">
      <label for="gl-water">${t('glider.menu.waterT')}</label>
      <select id="gl-water">${FILLS.map((f) => `<option value="${f}"${f === cur ? ' selected' : ''}>${label(f)}</option>`).join('')}</select>
      <small class="m-hint">${t('glider.menu.waterD', { min: Math.round(w.dumpTime / 60) })}</small>
    </div>`
}

/** Engancha el desplegable del lastre (si está en `slot`). */
export function bindWaterMenu(slot: HTMLElement, s: Settings, changed: () => void): void {
  slot.querySelector<HTMLSelectElement>('#gl-water')?.addEventListener('change', (e) => {
    s.waterBallast = Math.max(0, Math.min(1, Number((e.target as HTMLSelectElement).value) || 0))
    changed()
  })
}
