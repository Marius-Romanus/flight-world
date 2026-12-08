// Planeadores del catálogo (modelos 3D) que se pueden elegir en el menú.
//
// Contrato de nodos de sus GLB (blender/build_ask21.py): `stick`, `stick_rear`, `pedal_L/R`, `rudder_fin`,
// `elevator`, `aileron_L/R` y `airbrake_L/R` (estos con `extras.anim`: fuentes pitch, roll y airbrake),
// ruedas con la propiedad `wheel_r` (radio), `pilot_front`, `pilot_rear`, `eye_front`, paneles
// `panel_face…` y los vacíos `hook_nose`, `hook_cg`, `tip_L` y `tip_R`. Sin nodos `lamp_*`: no llevan luces.
// El ASW 20 (blender/build_asw20.py) añade `flap_L/R` (fuentes flap y roll), alerones que bajan con el
// flap (fuente flaperon), la palanca `flap_lever` (flapLever), el tren `gear` (lo recoge la vista con
// `retractGear.parts` de la ficha) y los vacíos `water_L/R` por donde sale el lastre.
// El centro de gravedad cae en (0,08 · 0,10), como en todos los modelos del simulador.
//
// La posición de ruedas, ganchos, ala y cola de cada uno, y su peso y aerodinámica, están en
// ./sim/airframes.ts (misma `id`): si se redibuja un modelo hay que volver a medirlo, actualizar esa
// ficha y pasar los bancos (tools/glider-validate.ts, glider-launch.ts y glider-thermal.ts).

import type { AircraftSpec } from '../../core/aircraft/catalog.ts'

export const GLIDER_AIRCRAFT: AircraftSpec[] = [
  {
    id: 'asw20',
    name: 'Schleicher ASW 20',
    url: 'models/glider/asw20.glb',
    year: 1977,
    note: 'Alexander Schleicher (Poppenhausen, Alemania) · monoplaza de competición de 15 m con flaps de curvatura, tren retráctil y lastre de agua, fineza 42 · despega con torno o remolcado por una avioneta',
    tag: 'Competición',
    short: 'Monoplaza de 15 m con flaps y lastre de agua · fineza 42',
    maker: 'Alexander Schleicher · Poppenhausen',
    en: {
      name: 'Schleicher ASW 20',
      note: 'Alexander Schleicher (Poppenhausen, Germany) · 15 m racing single-seater with camber flaps, retractable gear and water ballast, 42:1 glide ratio · launched by winch or aerotow',
      tag: 'Racing',
      short: '15 m single-seater with flaps and water ballast · 42:1 glide',
      maker: 'Alexander Schleicher · Poppenhausen',
    },
  },
  {
    id: 'ask21',
    name: 'Schleicher ASK 21',
    url: 'models/glider/ask21.glb',
    year: 1979,
    // (el de escuela: con él se empieza, aunque el ASW 20 sea más antiguo y vaya delante en el menú)
    starter: true,
    note: 'Alexander Schleicher (Poppenhausen, Alemania) · biplaza de escuela en tándem, 17 m de envergadura, cola en T y fineza 34 · despega con torno o remolcado por una avioneta',
    tag: 'Escuela',
    short: 'Biplaza de escuela de 17 m · fineza 34',
    maker: 'Alexander Schleicher · Poppenhausen',
    en: {
      name: 'Schleicher ASK 21',
      note: 'Alexander Schleicher (Poppenhausen, Germany) · tandem two-seat trainer, 17 m span, T-tail and a 34:1 glide ratio · launched by winch or aerotow',
      tag: 'Trainer',
      short: 'Two-seat 17 m trainer · 34:1 glide',
      maker: 'Alexander Schleicher · Poppenhausen',
    },
  },
]
