// Pasos de la guía de pilotaje (src/core/hud/Guide.ts) para un planeador, según cómo despegue: los
// textos `guide.glider.winch.*` y `guide.glider.aerotow.*` sustituyen a los generales (los del autogiro).
// Las teclas salen de las asignaciones del jugador (`{key:<mando>}`).

import { addStrings } from '../../core/i18n.ts'

const OUT = '<kbd>{key:airbrakeOut}</kbd>'
const IN = '<kbd>{key:airbrakeIn}</kbd>'
const REL = '<kbd>{key:release}</kbd>'

/** lo que es igual con torno y con remolque: el vuelo y la toma */
const COMMON_ES: Record<string, string> = {
  'flight.title': 'En vuelo',
  'flight.tips': `
    <li>La <b>velocidad</b> se lleva con la palanca: ~90 km/h para llegar lejos (fineza 34), ~75 para caer lo mínimo. Nunca por debajo de 70: la pérdida está en 65-74.</li>
    <li>No hay motor: la altura es tu combustible. Busca <b>térmicas</b> bajo los cúmulos y sobre los campos secos.</li>
    <li>Cuando el variómetro pite, <b>vira</b> con 30-45° de alabeo a 80-85 km/h. El ala que se levanta sola te dice de qué lado está la térmica: vira hacia ella.</li>
    <li>Manos y pies a la vez: el <b>hilo de lana</b> de la cúpula, siempre al centro.</li>`,
  'flight.landTitle': 'Para aterrizar',
  'flight.land': `
    <li>Vuelve al campo con <b>200 m</b> de sobra: viento en cola a esa altura, base y final a <b>90 km/h</b> (más con viento).</li>
    <li>La senda se lleva con los <b>aerofrenos</b>: ${OUT} los saca, ${IN} los mete. Sácalos a medias y corrige; con todo fuera baja como una piedra (senda 1:5).</li>
    <li>A un metro del suelo <b>recoge</b> poco a poco y posa la rueda principal con el morro algo alto.</li>`,
  'landing.title': 'En tierra',
  'landing.choose': 'Sin motor no hay toma y despegue: se rueda hasta parar.',
  'landing.stopTitle': 'Para parar',
  'landing.stop': `
    <li>Alas <b>niveladas</b> con la palanca hasta el final: sin velocidad, un ala acabará apoyando.</li>
    <li>Aerofrenos <b>a fondo</b> (${OUT}): el final de su recorrido frena la rueda.</li>
    <li>Recto con los pedales; la palanca, atrás al ir parando.</li>`,
  'landing.goTitle': 'Para volver a volar',
  'landing.go': `<li>Párate del todo, mete los aerofrenos (${IN}) y pide otro lanzamiento con ${REL}.</li>`,
}
const COMMON_EN: Record<string, string> = {
  'flight.title': 'In flight',
  'flight.tips': `
    <li><b>Speed</b> is flown with the stick: ~90 km/h to go far (34:1), ~75 for minimum sink. Never below 70: the stall is at 65-74.</li>
    <li>There is no engine: height is your fuel. Look for <b>thermals</b> under the cumulus and over dry fields.</li>
    <li>When the variometer beeps, <b>circle</b> with 30-45° of bank at 80-85 km/h. The wing that lifts by itself tells you which side the thermal is on: turn towards it.</li>
    <li>Hands and feet together: keep the <b>yaw string</b> on the canopy centred.</li>`,
  'flight.landTitle': 'To land',
  'flight.land': `
    <li>Come back to the field with <b>200 m</b> to spare: downwind at that height, base and final at <b>90 km/h</b> (more in wind).</li>
    <li>The glide path is flown with the <b>airbrakes</b>: ${OUT} opens them, ${IN} closes them. Open them halfway and adjust; fully out it comes down like a stone (1:5).</li>
    <li>A metre above the ground <b>round out</b> gently and put the main wheel down with the nose slightly high.</li>`,
  'landing.title': 'On the ground',
  'landing.choose': 'With no engine there is no touch-and-go: roll to a stop.',
  'landing.stopTitle': 'To stop',
  'landing.stop': `
    <li>Wings <b>level</b> with the stick to the very end: with no speed left a wing will finally go down.</li>
    <li>Airbrakes <b>fully out</b> (${OUT}): the end of their travel brakes the wheel.</li>
    <li>Straight with the pedals; stick back as it stops.</li>`,
  'landing.goTitle': 'To fly again',
  'landing.go': `<li>Stop completely, close the airbrakes (${IN}) and ask for another launch with ${REL}.</li>`,
}

const WINCH_ES: Record<string, string> = {
  'ground.title': 'Despegue con torno',
  'ground.steps': `
    <li>Aerofrenos <b>dentro</b> (${IN} hasta el tope) y compensador a medias.</li>
    <li>Pulsa ${REL}: el ayudante engancha el cable y nivela las alas; el torno tensa.</li>
    <li><b>«¡Fuera!»</b>: acelera a 100 km/h en tres o cuatro segundos. Palanca casi neutra y alas niveladas; despega solo.</li>
    <li>Los primeros 50 m, <b>poco asiento</b>. Después tira <b>poco a poco</b> hasta unos 40° manteniendo 90-110 km/h (nunca más de 150).</li>
    <li>Arriba el cable tira del morro hacia abajo y el torno corta: <b>baja el morro</b> y suelta con ${REL} (si no, el gancho suelta solo).</li>`,
  'ground.note': 'Con 1000 m de cable se sube a unos 400 m: lo justo para un circuito o para buscar la primera térmica.',
  'ground.warn': 'Si el cable se rompe o el torno falla: <b>morro abajo enseguida</b>, suelta y aterriza recto o con un viraje suave. Por eso no se tira fuerte cerca del suelo.',
}
const WINCH_EN: Record<string, string> = {
  'ground.title': 'Winch launch',
  'ground.steps': `
    <li>Airbrakes <b>closed</b> (${IN} to the stop) and trim in the middle.</li>
    <li>Press ${REL}: the helper hooks the cable on and levels the wings; the winch takes up slack.</li>
    <li><b>“All out!”</b>: it reaches 100 km/h in three or four seconds. Stick almost neutral and wings level; it lifts off by itself.</li>
    <li>For the first 50 m, <b>a shallow climb</b>. Then pull back <b>gradually</b> to about 40°, holding 90-110 km/h (never above 150).</li>
    <li>At the top the cable pulls the nose down and the winch cuts: <b>lower the nose</b> and release with ${REL} (otherwise the hook back-releases).</li>`,
  'ground.note': 'With 1000 m of cable you get about 400 m: just enough for a circuit or to look for the first thermal.',
  'ground.warn': 'If the cable breaks or the winch fails: <b>nose down at once</b>, release and land ahead or with a gentle turn. That is why you never pull hard near the ground.',
}

const TOW_ES: Record<string, string> = {
  'ground.title': 'Despegue remolcado',
  'ground.steps': `
    <li>Aerofrenos <b>dentro</b> (${IN} hasta el tope) y compensador a medias.</li>
    <li>Pulsa ${REL}: el ayudante engancha la cuerda y nivela las alas; la remolcadora tensa.</li>
    <li>En la carrera, alas niveladas y <b>recto detrás</b> de la avioneta con los pedales. El planeador despega antes que ella (~75 km/h): quédate a <b>uno o dos metros</b> del suelo hasta que despegue.</li>
    <li>Remolcado: la remolcadora <b>justo sobre el horizonte</b> y sus alas paralelas a las tuyas. En los virajes, el mismo alabeo que ella.</li>
    <li>A la altura de suelta <b>mueve las alas</b>: suelta con ${REL} y vira a la derecha; ella se va a la izquierda.</li>`,
  'ground.note': 'Se remolca a unos 115 km/h y se sube a 2-3 m/s: a 600 m se tarda unos cuatro minutos.',
  'ground.warn': 'No subas por encima de la remolcadora: le levantas la cola y no puede hacer nada. Si te sales mucho de sitio, <b>suelta</b>.',
}
const TOW_EN: Record<string, string> = {
  'ground.title': 'Aerotow launch',
  'ground.steps': `
    <li>Airbrakes <b>closed</b> (${IN} to the stop) and trim in the middle.</li>
    <li>Press ${REL}: the helper hooks the rope on and levels the wings; the tug takes up slack.</li>
    <li>On the run, wings level and <b>straight behind</b> the tug with the pedals. The glider lifts off first (~75 km/h): stay <b>one or two metres</b> above the ground until the tug is airborne.</li>
    <li>On tow: keep the tug <b>just above the horizon</b> and its wings parallel to yours. In turns, use the same bank.</li>
    <li>At release height it <b>rocks its wings</b>: release with ${REL} and turn right; the tug goes left.</li>`,
  'ground.note': 'The tow is flown at about 115 km/h, climbing at 2-3 m/s: 600 m takes about four minutes.',
  'ground.warn': 'Never climb above the tug: you lift its tail and the tug pilot can do nothing. If you get badly out of position, <b>release</b>.',
}

const put = (prefix: string, d: Record<string, string>): Record<string, string> => Object.fromEntries(Object.entries(d).map(([k, v]) => [`guide.${prefix}.${k}`, v]))

addStrings('es', { ...put('glider.winch', { ...COMMON_ES, ...WINCH_ES }), ...put('glider.aerotow', { ...COMMON_ES, ...TOW_ES }) })
addStrings('en', { ...put('glider.winch', { ...COMMON_EN, ...WINCH_EN }), ...put('glider.aerotow', { ...COMMON_EN, ...TOW_EN }) })
