// Menú «Escenario» de la versión de tienda (store.ts, STORE_BUILD): solo las opciones que tienen
// sentido en la salida elegida.
//
// - Sin Esri: la opción desaparece; «Automática» es el mosaico de imagery/mosaic.ts (lo mejor que
//   haya en cada zona).
// - Fuera de España no hay nada que elegir: la foto y el relieve son automáticos (el PNOA y el MDT
//   del IGN solo existen en España) y el Catastro tampoco existe; esos controles se ocultan.
// En España se ve todo como siempre.
//
// La versión libre no se toca (sigue ofreciendo los tres selectores en todas partes).

import { STORE_BUILD } from '../../store.ts'
import { t } from '../../i18n.ts'
import { hasIgnTerrain } from '../HeightSource.ts'
import './imageryText.ts'

let prepared = false

function prepare(): void {
  prepared = true
  const sel = document.getElementById('imagery') as HTMLSelectElement | null
  if (!sel) return
  for (const o of [...sel.options]) {
    if (o.value === 'esri') o.remove()
    if (o.value === 'auto') {
      o.dataset.i18n = 'menu.imageryAuto'
      o.textContent = t('menu.imageryAuto')
    }
  }
  if (sel.value === 'esri' || sel.value === '') sel.value = 'auto'
}

/** Muestra u oculta los controles del escenario según la salida (lat, lon). */
export function syncSceneryMenu(lat: number, lon: number): void {
  if (!STORE_BUILD) return
  if (!prepared) prepare()
  const spain = hasIgnTerrain(lat, lon)
  const pair = document.getElementById('imagery')?.closest('.m-two') as HTMLElement | null
  if (pair) pair.hidden = !spain
  const cat = document.getElementById('catastro')?.closest('.m-row') as HTMLElement | null
  if (cat) cat.hidden = !spain
  const data = document.getElementById('catastro-data')
  if (data) data.hidden = !spain
}
