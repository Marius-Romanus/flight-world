// Pasos de la guía de pilotaje (src/core/hud/Guide.ts) para un planeador, según cómo despegue y quién
// vuele el lanzamiento: los textos `guide.glider.winch.*` y `guide.glider.aerotow.*` (modo normal),
// `guide.glider.winchEasy.*` y `guide.glider.aerotowEasy.*` (modo fácil) y `guide.glider.over.*` (el
// velero ya ha aterrizado) sustituyen a los generales (los del autogiro). Cuál toca lo dice game.ts
// (`guideId`). Las teclas salen de las asignaciones del jugador (`{key:<mando>}`) y las velocidades del
// lanzamiento, de cada velero (`guideVars` en game.ts: `{wLo}`-`{wHi}` en la subida del torno, `{wMax}` su
// máxima en torno y `{hand}` la velocidad con que el piloto automático devuelve los mandos).

import { addStrings } from '../../core/i18n.ts'

const OUT = '<kbd>{key:airbrakeOut}</kbd>'
const IN = '<kbd>{key:airbrakeIn}</kbd>'
const REL = '<kbd>{key:release}</kbd>'
const RESET = '<kbd>{key:reset}</kbd>'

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
    <li>Alas <b>niveladas</b> con la palanca hasta el final: sin velocidad, un ala acabará apoyando (así descansa un velero).</li>
    <li>Aerofrenos <b>a fondo</b> (${OUT}): el final de su recorrido frena la rueda.</li>
    <li>Recto con los pedales; la palanca, atrás al ir parando.</li>`,
  'landing.goTitle': 'Para volver a volar',
  'landing.go': `<li>Un velero no despega solo: cuando pare, <b>nueva salida</b> (${RESET}) para volver a la cabecera.</li>`,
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
    <li>Wings <b>level</b> with the stick to the very end: with no speed left a wing will finally go down (that is how a glider rests).</li>
    <li>Airbrakes <b>fully out</b> (${OUT}): the end of their travel brakes the wheel.</li>
    <li>Straight with the pedals; stick back as it stops.</li>`,
  'landing.goTitle': 'To fly again',
  'landing.go': `<li>A glider cannot take off on its own: once stopped, <b>new launch</b> (${RESET}) takes you back to the launch point.</li>`,
}

const WINCH_ES: Record<string, string> = {
  'ground.title': 'Despegue con torno',
  'ground.steps': `
    <li>Aerofrenos <b>dentro</b> (${IN} hasta el tope) y compensador a medias. El velero descansa sobre un ala.</li>
    <li>Pulsa ${REL}: el ayudante engancha el cable y <b>levanta el ala</b>; el torno tensa.</li>
    <li><b>«¡Fuera!»</b>: acelera a 100 km/h en tres o cuatro segundos. Palanca casi neutra y alas niveladas; despega solo. Si un ala toca el suelo, el lanzamiento se para.</li>
    <li>Los primeros 50 m, <b>poco asiento</b>. Después tira <b>poco a poco</b> hasta unos 40° manteniendo {wLo}-{wHi} km/h (nunca más de {wMax}).</li>
    <li>Arriba el cable tira del morro hacia abajo y el torno corta: <b>baja el morro</b> y suelta con ${REL} (si no, el gancho suelta solo). En el torno nadie te avisa: se nota.</li>`,
  'ground.note': 'Con 1000 m de cable se sube a unos 400 m: lo justo para un circuito o para buscar la primera térmica. Hay un lanzamiento por vuelo.',
  'ground.warn': 'Si el cable se rompe o el torno falla: <b>morro abajo enseguida</b>, suelta y aterriza recto o con un viraje suave. Por eso no se tira fuerte cerca del suelo.',
}
const WINCH_EN: Record<string, string> = {
  'ground.title': 'Winch launch',
  'ground.steps': `
    <li>Airbrakes <b>closed</b> (${IN} to the stop) and trim in the middle. The glider rests on one wing.</li>
    <li>Press ${REL}: the helper hooks the cable on and <b>lifts the wing</b>; the winch takes up slack.</li>
    <li><b>“All out!”</b>: it reaches 100 km/h in three or four seconds. Stick almost neutral and wings level; it lifts off by itself. If a wing touches the ground, the launch is stopped.</li>
    <li>For the first 50 m, <b>a shallow climb</b>. Then pull back <b>gradually</b> to about 40°, holding {wLo}-{wHi} km/h (never above {wMax}).</li>
    <li>At the top the cable pulls the nose down and the winch cuts: <b>lower the nose</b> and release with ${REL} (otherwise the hook back-releases). On the winch nobody tells you: you feel it.</li>`,
  'ground.note': 'With 1000 m of cable you get about 400 m: just enough for a circuit or to look for the first thermal. There is one launch per flight.',
  'ground.warn': 'If the cable breaks or the winch fails: <b>nose down at once</b>, release and land ahead or with a gentle turn. That is why you never pull hard near the ground.',
}

const WINCH_EASY_ES: Record<string, string> = {
  'ground.title': 'Despegue con torno · modo fácil',
  'ground.steps': `
    <li>Pulsa ${REL}: el ayudante engancha el cable y levanta el ala; el torno tensa.</li>
    <li>El <b>piloto automático</b> hace la subida: la carrera, la rotación poco a poco hasta unos 40° y el morro abajo al llegar arriba. Fíjate en la velocidad ({wLo}-{wHi} km/h) y en el asiento: es lo que harás tú en modo normal.</li>
    <li>Arriba <b>suelta solo</b>, coge {hand} km/h y te <b>devuelve los mandos</b>: te lo dice un aviso.</li>
    <li>Si quieres soltar antes, ${REL}.</li>`,
  'ground.note': 'Con 1000 m de cable se sube a unos 400 m: lo justo para un circuito o para buscar la primera térmica. Hay un lanzamiento por vuelo.',
  'ground.warn': 'Cuando quieras volarlo tú: en el menú, pestaña Aparato, «Quién vuela el lanzamiento» › Normal.',
}
const WINCH_EASY_EN: Record<string, string> = {
  'ground.title': 'Winch launch · easy mode',
  'ground.steps': `
    <li>Press ${REL}: the helper hooks the cable on and lifts the wing; the winch takes up slack.</li>
    <li>The <b>autopilot</b> flies the climb: the ground run, the gradual rotation to about 40° and the nose coming down at the top. Watch the speed ({wLo}-{wHi} km/h) and the attitude: that is what you will do in normal mode.</li>
    <li>At the top it <b>releases by itself</b>, settles at {hand} km/h and <b>hands you the controls</b>: a message tells you.</li>
    <li>To release earlier, ${REL}.</li>`,
  'ground.note': 'With 1000 m of cable you get about 400 m: just enough for a circuit or to look for the first thermal. There is one launch per flight.',
  'ground.warn': 'When you want to fly it yourself: in the menu, Aircraft tab, “Who flies the launch” › Normal.',
}

const TOW_ES: Record<string, string> = {
  'ground.title': 'Despegue remolcado',
  'ground.steps': `
    <li>Aerofrenos <b>dentro</b> (${IN} hasta el tope) y compensador a medias. El velero descansa sobre un ala.</li>
    <li>Pulsa ${REL}: el ayudante engancha la cuerda y <b>levanta el ala</b>; la remolcadora tensa.</li>
    <li>En la carrera, alas niveladas y <b>recto detrás</b> de la avioneta con los pedales. El planeador despega antes que ella: quédate a <b>uno o dos metros</b> del suelo hasta que despegue.</li>
    <li>Remolcado: la remolcadora <b>justo sobre el horizonte</b> y sus alas paralelas a las tuyas. En los virajes, el mismo alabeo que ella.</li>
    <li>A la altura acordada (la ves en el altímetro y ella la canta por radio) <b>suelta</b> con ${REL} y vira a la derecha; ella se va a la izquierda.</li>`,
  'ground.note': 'Señales de la remolcadora: si <b>balancea las alas</b>, suelta ya; si <b>mueve el timón</b>, llevas los aerofrenos abiertos. Se remolca a unos 115 km/h y se sube a 2-3 m/s: a 600 m se tarda unos cuatro minutos.',
  'ground.warn': 'No subas por encima de la remolcadora: le levantas la cola y soltará ella la cuerda. Tampoco te vayas de lado ni bajes a su estela. Si te sales mucho de sitio, <b>suelta</b>.',
}
const TOW_EN: Record<string, string> = {
  'ground.title': 'Aerotow launch',
  'ground.steps': `
    <li>Airbrakes <b>closed</b> (${IN} to the stop) and trim in the middle. The glider rests on one wing.</li>
    <li>Press ${REL}: the helper hooks the rope on and <b>lifts the wing</b>; the tug takes up slack.</li>
    <li>On the run, wings level and <b>straight behind</b> the tug with the pedals. The glider lifts off first: stay <b>one or two metres</b> above the ground until the tug is airborne.</li>
    <li>On tow: keep the tug <b>just above the horizon</b> and its wings parallel to yours. In turns, use the same bank.</li>
    <li>At the agreed height (you read it on the altimeter and the tug calls it on the radio) <b>release</b> with ${REL} and turn right; the tug goes left.</li>`,
  'ground.note': 'Signals from the tug: if it <b>rocks its wings</b>, release now; if it <b>waggles its rudder</b>, your airbrakes are open. The tow is flown at about 115 km/h, climbing at 2-3 m/s: 600 m takes about four minutes.',
  'ground.warn': 'Never climb above the tug: you lift its tail and the tug pilot will drop the rope. Do not drift out to the side or sink into its wake either. If you get badly out of position, <b>release</b>.',
}

const TOW_EASY_ES: Record<string, string> = {
  'ground.title': 'Despegue remolcado · modo fácil',
  'ground.steps': `
    <li>Pulsa ${REL}: el ayudante engancha la cuerda y levanta el ala; la remolcadora tensa.</li>
    <li>El <b>piloto automático</b> vuela el remolque: recto detrás en la carrera y, ya en el aire, con la remolcadora justo sobre el horizonte y alabeando como ella. Es lo que harás tú en modo normal.</li>
    <li>A la altura elegida <b>suelta solo</b>, vira a la derecha y te <b>devuelve los mandos</b> en planeo a {hand} km/h: te lo dice un aviso.</li>
    <li>Si quieres soltar antes, ${REL}.</li>`,
  'ground.note': 'Se remolca a unos 115 km/h y se sube a 2-3 m/s: a 600 m se tarda unos cuatro minutos. Hay un lanzamiento por vuelo.',
  'ground.warn': 'Cuando quieras volarlo tú: en el menú, pestaña Aparato, «Quién vuela el lanzamiento» › Normal.',
}
const TOW_EASY_EN: Record<string, string> = {
  'ground.title': 'Aerotow launch · easy mode',
  'ground.steps': `
    <li>Press ${REL}: the helper hooks the rope on and lifts the wing; the tug takes up slack.</li>
    <li>The <b>autopilot</b> flies the tow: straight behind on the run and, once airborne, with the tug just above the horizon and banking as it does. That is what you will do in normal mode.</li>
    <li>At the chosen height it <b>releases by itself</b>, turns right and <b>hands you the controls</b> in a glide at {hand} km/h: a message tells you.</li>
    <li>To release earlier, ${REL}.</li>`,
  'ground.note': 'The tow is flown at about 115 km/h, climbing at 2-3 m/s: 600 m takes about four minutes. There is one launch per flight.',
  'ground.warn': 'When you want to fly it yourself: in the menu, Aircraft tab, “Who flies the launch” › Normal.',
}

/** el velero ya ha aterrizado: no hay más despegues en este vuelo */
const OVER_ES: Record<string, string> = {
  'ground.title': 'Vuelo terminado',
  'ground.steps': `
    <li>El velero se queda donde ha parado, <b>apoyado en un ala</b>: sin torno ni remolcadora no puede volver a despegar.</li>
    <li>Para volar otra vez, <b>nueva salida</b>: el botón de la tarjeta o ${RESET} te llevan a la cabecera.</li>`,
  'ground.note': 'En un club, el velero se empuja entre todos de vuelta a la salida. Si se ha tomado fuera del campo, se desmonta y vuelve en su remolque de carretera.',
  'ground.warn': 'Antes de bajarse: aerofrenos fuera y el ala del lado del viento, abajo.',
}
const OVER_EN: Record<string, string> = {
  'ground.title': 'Flight over',
  'ground.steps': `
    <li>The glider stays where it stopped, <b>resting on a wingtip</b>: with no winch or tug it cannot take off again.</li>
    <li>To fly again, <b>new launch</b>: the button on the card or ${RESET} take you back to the launch point.</li>`,
  'ground.note': 'At a club everybody pushes the glider back to the launch point. After landing out, it is derigged and comes home in its trailer.',
  'ground.warn': 'Before getting out: airbrakes open and the into-wind wing down.',
}

const put = (prefix: string, d: Record<string, string>): Record<string, string> => Object.fromEntries(Object.entries(d).map(([k, v]) => [`guide.${prefix}.${k}`, v]))

addStrings('es', {
  ...put('glider.winch', { ...COMMON_ES, ...WINCH_ES }),
  ...put('glider.winchEasy', { ...COMMON_ES, ...WINCH_EASY_ES }),
  ...put('glider.aerotow', { ...COMMON_ES, ...TOW_ES }),
  ...put('glider.aerotowEasy', { ...COMMON_ES, ...TOW_EASY_ES }),
  ...put('glider.over', { ...COMMON_ES, ...OVER_ES }),
})
addStrings('en', {
  ...put('glider.winch', { ...COMMON_EN, ...WINCH_EN }),
  ...put('glider.winchEasy', { ...COMMON_EN, ...WINCH_EASY_EN }),
  ...put('glider.aerotow', { ...COMMON_EN, ...TOW_EN }),
  ...put('glider.aerotowEasy', { ...COMMON_EN, ...TOW_EASY_EN }),
  ...put('glider.over', { ...COMMON_EN, ...OVER_EN }),
})
