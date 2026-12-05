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
//   school/       su escuela: el campo (Ocaña, field.ts), los ejercicios del curso de piloto de velero
//                 (exercises.ts), la nota de la toma de un velero (landing.ts) y sus textos
//
// Pendiente: liveries.ts (colores de catálogo) y ai/ (piloto simulado para el tráfico aéreo).
//
// Modelos 3D: public/models/glider/ (miniaturas del menú en thumbs/). Fuentes de Blender:
// blender/build_ask21.py y blender/build_dr400.py (la remolcadora).
// Bancos de pruebas: tools/glider-validate.ts, tools/glider-launch.ts y tools/glider-thermal.ts.

import type { Family } from '../../core/family.ts'
import { GLIDER_AIRCRAFT } from './catalog.ts'
import { createGliderGame, gliderMenu } from './game.ts'
import { GLIDER_EXERCISES } from './school/exercises.ts'
import { LEOC_FIELD } from './school/field.ts'
import { gradeGliderLanding } from './school/landing.ts'
import './school/text.ts'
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
  school: {
    exercises: GLIDER_EXERCISES,
    home: LEOC_FIELD,
    text: { intro: 'glider.school.intro', siteNote: 'glider.school.siteNote', hereNote: 'glider.school.hereNote', condNote: 'glider.school.condNote', condLine: 'glider.school.condLine' },
    // (en otra pista, el tramo de viento en cola a 300 m, como en Ocaña)
    circuitAgl: 300,
    gradeLanding: gradeGliderLanding,
  },
}
