// Campo de la escuela de planeadores: el aeródromo de Ocaña (LEOC, Toledo), el de la escuela nacional de
// vuelo sin motor y el campo de vuelo a vela de referencia en España.
//
// De dónde sale cada cifra:
//  · Pista 11/29 asfaltada: los extremos son los del mapa (OpenStreetMap, vía «aeroway=runway»,
//    ref 11/29, 1260 m): 39,938043 N 3,5073778 W y 39,9366068 N 3,493677 W, unos 1180 m de punta a
//    punta y 98° verdaderos. El ancho no consta: se supone el de una pista de ese largo (30 m).
//    La 17/35 de hierba (solo tomas de veleros) no se usa en la escuela.
//  · Elevación: 733 m (2405 ft), de la Guía VFR de ENAIRE (guiavfr.enaire.es, LE_guiaVFR_LEOC.pdf).
//  · Circuito: «Procedimientos locales de vuelo. Aeródromo de Ocaña» (Aviación Deportiva):
//    los veleros hacen su circuito SIEMPRE AL SUR de la pista 29/11 (29 a izquierdas, 11 a derechas),
//    el tramo de viento en cola sobre la autopista R-4 y a no más de 330 m (1100 ft) sobre el campo.
//    La R-4 pasa a 1450 m al sur del eje (medido en el mapa): esa es la separación del circuito.
//    El folleto no da alturas de cada tramo: las del ejercicio (school/exercises.ts) son las de manual
//    de un velero (entrar en viento en cola por debajo de 330 m, viraje a final por encima de 90 m).

import type { HomeField, Site } from '../../../core/school/site.ts'

const W = { lat: 39.938043, lon: -3.5073778 }
const E = { lat: 39.9366068, lon: -3.493677 }

/** separación del tramo de viento en cola: la autopista R-4 (m) */
export const LEOC_CIRCUIT_WIDTH = 1450
/** entrada en el tramo de viento en cola (m sobre el campo; el máximo del circuito es 330) */
export const LEOC_CIRCUIT_AGL = 300

function leocSite(rwy: '11' | '29'): Site {
  const east = rwy === '11'
  return {
    id: `leoc${rwy}`,
    name: `Ocaña (LEOC) · ${rwy}`,
    a: east ? W : E,
    b: east ? E : W,
    hw: 15,
    displaced: 0,
    // (al sur: a derechas en la 11, que va hacia el este; a izquierdas en la 29)
    side: east ? 1 : -1,
    circuitAgl: LEOC_CIRCUIT_AGL,
    circuitWidth: LEOC_CIRCUIT_WIDTH,
  }
}

export const LEOC_FIELD: HomeField = {
  id: 'leoc',
  label: 'Ocaña (LEOC)',
  rwys: ['11', '29'],
  site: (dir) => leocSite(dir === 0 ? '11' : '29'),
  // (con viento flojo del oeste, el más frecuente en la meseta, la 29)
  exDir: 1,
}
