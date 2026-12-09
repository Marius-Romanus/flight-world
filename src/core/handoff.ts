// Lo que se lleva un juego de GitHub al pasar a otro desde la portada «elige tu juego»
// (src/core/menu/gamesUi.ts, src-tauri/src/games.rs).
//
// Cada juego es una app aparte y guarda lo suyo por separado. Al cambiar de juego, el que se cierra
// junta aquí lo que es del jugador y no del juego (idioma, mandos, radio, realidad virtual, nombre de
// piloto y los ajustes generales: escenario, gráficos, sonido, tráfico…) y el que se abre lo pone en
// su almacenamiento antes de que nada lo lea. Lo propio de cada juego (aparato, sitio de salida,
// lanzamiento, combustible, colores) se queda en cada uno.
//
// Se importa lo primero de todo en src/main.ts: el idioma y los ajustes se leen al cargar sus módulos.
// Por eso no importa nada (ni siquiera la edición: la lee de la etiqueta `<meta name="edition">` que
// pone vite.config.ts en la página).

/** Se llevan enteros. */
const WHOLE = ['autogiro.lang', 'autogiro.controls.v1', 'autogiro.radio.v1', 'autogiro.vr.v1', 'autogiro.mp.v1']

/** De los ajustes (src/core/config.ts), solo los generales. */
const SETTINGS = 'autogiro.settings.v4'
const GENERAL = [
  'scenery',
  'googleKey',
  'imagery',
  'elevation',
  'buildings',
  'catastro',
  'trees',
  'traffic',
  'airTraffic',
  'airTrafficDensity',
  'airTrafficVoice',
  'power',
  'birds',
  'quality',
  'exposure',
  'volume',
  'volEngine',
  'volRotor',
  'volAmbient',
  'volTraffic',
  'invertPitch',
  'mouseStick',
  'axisPitch',
  'axisRoll',
  'axisYaw',
  'axisThrottle',
  'invertThrottle',
  'telemetry',
  'hudCockpit',
  'hudOutside',
]

export type Shared = Record<string, string>

interface Handoff {
  /** edición a la que va (la app no la conoce: la comprueba la página) */
  to: string | null
  shared: Shared | null
}

const app = (): { handoff?: Handoff | null } | undefined =>
  typeof window === 'undefined' ? undefined : (window as { __AUTOGIRO_APP__?: { handoff?: Handoff | null } }).__AUTOGIRO_APP__

/** Lo que se lleva este juego al otro. */
export function collectShared(): Shared {
  const out: Shared = {}
  try {
    for (const k of WHOLE) {
      const v = localStorage.getItem(k)
      if (v !== null) out[k] = v
    }
    const raw = localStorage.getItem(SETTINGS)
    if (raw) {
      const all = JSON.parse(raw) as Record<string, unknown>
      const part: Record<string, unknown> = {}
      for (const k of GENERAL) if (k in all) part[k] = all[k]
      out[SETTINGS] = JSON.stringify(part)
    }
  } catch {
    /* sin almacenamiento: no se lleva nada */
  }
  return out
}

function apply(shared: Shared): void {
  try {
    for (const k of WHOLE) if (typeof shared[k] === 'string') localStorage.setItem(k, shared[k])
    const part = shared[SETTINGS]
    if (typeof part === 'string') {
      const mine = JSON.parse(localStorage.getItem(SETTINGS) ?? '{}') as Record<string, unknown>
      const theirs = JSON.parse(part) as Record<string, unknown>
      for (const k of GENERAL) if (k in theirs) mine[k] = theirs[k]
      localStorage.setItem(SETTINGS, JSON.stringify(mine))
    }
  } catch {
    /* almacenamiento lleno o datos rotos: se queda con lo suyo */
  }
}

/** ¿Lo ha abierto la portada de otro juego? (entonces no vuelve a sacar la portada) */
export const openedFromGame = !!app()?.handoff

{
  const h = app()?.handoff
  const me = typeof document === 'undefined' ? null : document.querySelector<HTMLMetaElement>('meta[name="edition"]')?.content
  if (h && h.to === me && h.shared && typeof h.shared === 'object') apply(h.shared)
}
