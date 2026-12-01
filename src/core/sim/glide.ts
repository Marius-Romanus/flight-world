// Planeo sin motor de un aparato, tal como lo necesitan la guía de emergencias y la nota de la toma.
// Cada familia saca las cifras de su propio modelo de vuelo (las del autogiro: families/gyro/sim/glideData.ts).
//   best, ratio, sink: mejor planeo con el motor al ralentí (km/h de IAS, fineza, m/s)
//   minSink, minSinkV: mínimo descenso (m/s) y a qué IAS (km/h)
//   bestOff, ratioOff, sinkOff, stickOff: lo mismo con el motor parado y la palanca con que se vuela
//   flare: altura de recogida (m) que mejor sale con el teclado, motor parado

export interface GlideData {
  best: number
  ratio: number
  sink: number
  minSink: number
  minSinkV: number
  bestOff: number
  ratioOff: number
  sinkOff: number
  stickOff: number
  flare: number
}

/** Si el aparato no da las suyas: cifras de un biplaza tipo MTOsport. */
export const DEFAULT_GLIDE: GlideData = { best: 85, ratio: 4.7, sink: -5, minSink: -4.4, minSinkV: 55, bestOff: 85, ratioOff: 4.5, sinkOff: -5.3, stickOff: 0.2, flare: 6 }
