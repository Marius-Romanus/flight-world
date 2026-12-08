// Textos de los tendidos que cambian en la versión de tienda: allí solo hay tendidos en España
// (powerSources.ts no le pide nada a OpenInfraMap), y el menú no puede prometer los del mundo.
// Se sobrescribe la descripción del interruptor «Tendidos eléctricos» (menu.powerD, en index.html).

import { STORE_BUILD } from '../store.ts'
import { addStrings } from '../i18n.ts'

if (STORE_BUILD) {
  addStrings('es', { 'menu.powerD': 'Torres y cables de alta, media y baja tensión de OpenStreetMap, por ahora solo en España; se choca con ellos' })
  addStrings('en', { 'menu.powerD': 'High, medium and low voltage pylons and wires from OpenStreetMap, for now only in Spain; you can hit them' })
  addStrings('pt', { 'menu.powerD': 'Postes e cabos de alta, média e baixa tensão do OpenStreetMap, por agora só em Espanha; podes bater neles' })
  addStrings('it', { 'menu.powerD': 'Tralicci e cavi di alta, media e bassa tensione da OpenStreetMap, per ora solo in Spagna; ci si può schiantare contro' })
  addStrings('fr', { 'menu.powerD': "Pylônes et câbles haute, moyenne et basse tension d'OpenStreetMap, pour l'instant seulement en Espagne ; on peut les percuter" })
  addStrings('de', { 'menu.powerD': 'Masten und Leitungen für Hoch-, Mittel- und Niederspannung aus OpenStreetMap, vorerst nur in Spanien; du kannst sie treffen' })
}
