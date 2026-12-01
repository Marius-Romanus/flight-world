// Familia de los planeadores (veleros), con el mismo reparto que la de los autogiros (src/families/gyro):
//
//   catalog.ts    fichas del menú de cada aparato
//   sim/          modelo de vuelo (glider.ts: ala por franjas, aerofrenos, tren de una rueda), fichas de
//                 cada aparato (airframes.ts), lanzamiento con torno (winch.ts) y remolcado por una
//                 avioneta (aerotow.ts), ayuda al pilotaje con teclado (assist.ts) y sus textos (text.ts)
//   fx/           efectos propios: el cable, el torno y la remolcadora (LaunchFx.ts) y el variómetro
//                 acústico (VarioAudio.ts). Pendiente: estelas de colores que enseñen las térmicas y la
//                 ladera a los principiantes (el campo de viento ya existe: src/core/sim/wind)
//   game.ts       su enganche con la partida y sus opciones del menú (`FamilyGame`, src/core/family.ts)
//
// Pendiente: liveries.ts (colores de catálogo), ai/ (piloto simulado para el tráfico aéreo) y school/
// (ejercicios: térmicas, ladera, circuito sin motor).
//
// Modelos 3D: public/models/glider/ (miniaturas del menú en thumbs/). Fuentes de Blender:
// blender/build_ask21.py y blender/build_dr400.py (la remolcadora).
// Bancos de pruebas: tools/glider-validate.ts, tools/glider-launch.ts y tools/glider-thermal.ts.

import type { Family } from '../../core/family.ts'
import { GLIDER_AIRCRAFT } from './catalog.ts'
import { createGliderGame, gliderMenu } from './game.ts'
import { gliderAirframe } from './sim/airframes.ts'
import { GliderAssist } from './sim/assist.ts'
import { Glider } from './sim/glider.ts'

export const GLIDER: Family = {
  id: 'glider',
  name: { es: 'Planeadores', en: 'Gliders' },
  noun: { es: { one: 'un planeador', many: 'planeadores' }, en: { one: 'a glider', many: 'gliders' } },
  aircraft: GLIDER_AIRCRAFT,
  airframe: (aircraftId) => gliderAirframe(aircraftId),
  createFlight: () => new Glider(),
  createAssist: () => new GliderAssist(),
  createGame: createGliderGame,
  menu: gliderMenu,
}
