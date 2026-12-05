// Familia de los autogiros.
//
//   catalog.ts    fichas del menú de cada aparato
//   liveries.ts   colores de catálogo de cada fabricante
//   sim/          modelo de vuelo: rotor, célula y fichas de cada aparato (airframes.ts), compuesto de
//                 rotor frenado, juegos de flotadores, datos de planeo y ayuda de teclado
//   ai/           piloto simulado del tráfico aéreo y los aparatos que sabe llevar
//   school/       ejercicios de la escuela
//   fx/           efectos propios (fumigación del Gyro Tractor)
//
// Modelos 3D: public/models/gyro/ (miniaturas del menú en thumbs/). Fuentes de Blender: blender/.

import type { Family } from '../../core/family.ts'
import { GYRO_AIRCRAFT } from './catalog.ts'
import { GYRO_LIVERIES } from './liveries.ts'
import { EXERCISES } from './school/exercises.ts'
import { LEMT_FIELD } from '../../core/school/site.ts'
import { airframeById } from './sim/airframes.ts'
import { PilotAssist } from './sim/assist.ts'
import { Autogyro } from './sim/autogyro.ts'
import { FLOAT_KITS } from './sim/floatKit.ts'

export const GYRO: Family = {
  id: 'gyro',
  name: { es: 'Autogiros', en: 'Gyroplanes' },
  noun: { es: { one: 'un autogiro', many: 'autogiros' }, en: { one: 'a gyrocopter', many: 'gyrocopters' } },
  aircraft: GYRO_AIRCRAFT,
  liveries: GYRO_LIVERIES,
  airframe: airframeById,
  createFlight: () => new Autogyro(),
  createAssist: () => new PilotAssist(),
  // (la escuela en Casarrubios, con la nota de la toma general, que es la de un autogiro)
  school: { exercises: EXERCISES, home: LEMT_FIELD },
  floatKit: (id) => FLOAT_KITS[id],
}
