// Pasos de la guía de pilotaje propios del ASW 20 (flaps, tren que se recoge y lastre de agua): los
// textos `guide.asw20.*` van por delante de los del lanzamiento (guideText.ts) en lo que es distinto en
// este velero: el vuelo, el circuito y la carrera. Velocidades de cada flap, del manual de vuelo
// (márgenes de uso de fábrica); finezas y pérdidas, del banco (tools/glider-validate.ts).

import { addStrings } from '../../core/i18n.ts'

const OUT = '<kbd>{key:airbrakeOut}</kbd>'
const IN = '<kbd>{key:airbrakeIn}</kbd>'
const FWD = '<kbd>{key:flapUp}</kbd>'
const BACK = '<kbd>{key:flapDown}</kbd>'
const GEAR = '<kbd>{key:gear}</kbd>'
const DUMP = '<kbd>{key:ballast}</kbd>'

addStrings('es', {
  'guide.asw20.flight.tips': `
    <li>La <b>velocidad</b> se lleva con la palanca y con los <b>flaps</b>: ~100 km/h para llegar lejos (fineza 42), ~85 para caer lo mínimo. La pérdida va de 60 a 73 km/h con los flaps 4 y L, según el agua; con los de correr (3, 2 y 1) llega a 85.</li>
    <li><b>Flaps</b> (${FWD} adelante, ${BACK} atrás): <b>4</b> (+8°) para virar en térmica, hasta 80 km/h; <b>3</b> (0°) de 80 a 110; <b>2</b> (−6°) de 110 a 130; <b>1</b> (−9°) por encima.</li>
    <li><b>Tren arriba</b> al soltar el cable (${GEAR}): con la rueda fuera pierdes un 9 % de planeo.</li>
    <li>Con <b>agua</b> en las alas corre más entre térmicas y sube peor en ellas: todo 10-15 km/h más rápido. Si el día afloja, suéltala (${DUMP}).</li>
    <li>Cuando el variómetro pite, <b>vira</b> con 30-45° de alabeo a 80-85 km/h en flap 4. Manos y pies a la vez: el <b>hilo de lana</b>, al centro.</li>`,
  'guide.asw20.flight.land': `
    <li>Antes del circuito: <b>agua fuera</b> (${DUMP}, tarda unos 4 min) y, en viento en cola, <b>tren abajo</b> (${GEAR}).</li>
    <li>Viento en cola y base en flap <b>4</b>, a <b>90 km/h</b> (más con viento).</li>
    <li>En final, flap <b>L</b>: baja a 55° y frena mucho. La senda se ajusta con los <b>aerofrenos</b> (${OUT} fuera, ${IN} dentro); con todo fuera baja 1:4.</li>
    <li>A un metro del suelo <b>recoge</b> poco a poco y posa a la vez la rueda principal y la de cola. No quites la L cerca del suelo: se hunde.</li>`,
  'guide.asw20.landing.stop': `
    <li>Alas <b>niveladas</b> con la palanca hasta el final; recto con los pedales.</li>
    <li>Aerofrenos <b>a fondo</b> (${OUT}): el final de su recorrido frena la rueda.</li>
    <li>Palanca <b>atrás</b> mientras frenas: la rueda va casi bajo el centro de gravedad y un frenazo levanta la cola.</li>`,
})

addStrings('en', {
  'guide.asw20.flight.tips': `
    <li><b>Speed</b> is flown with the stick and the <b>flaps</b>: ~100 km/h to go far (42:1), ~85 for minimum sink. The stall is at 60 to 73 km/h in flaps 4 and L, depending on water; in the cruising flaps (3, 2 and 1) it goes up to 85.</li>
    <li><b>Flaps</b> (${FWD} forward, ${BACK} back): <b>4</b> (+8°) for thermalling, up to 80 km/h; <b>3</b> (0°) from 80 to 110; <b>2</b> (−6°) from 110 to 130; <b>1</b> (−9°) above that.</li>
    <li><b>Gear up</b> once off the cable (${GEAR}): the wheel costs 9 % of the glide.</li>
    <li>With <b>water</b> in the wings it runs faster between thermals and climbs worse in them: fly everything 10-15 km/h faster. If the day weakens, dump it (${DUMP}).</li>
    <li>When the variometer beeps, <b>circle</b> with 30-45° of bank at 80-85 km/h in flap 4. Hands and feet together: keep the <b>yaw string</b> centred.</li>`,
  'guide.asw20.flight.land': `
    <li>Before the circuit: <b>water out</b> (${DUMP}, it takes about 4 min) and, on the downwind leg, <b>gear down</b> (${GEAR}).</li>
    <li>Downwind and base in flap <b>4</b>, at <b>90 km/h</b> (more in wind).</li>
    <li>On final, flap <b>L</b>: 55° down and a lot of drag. Adjust the glide path with the <b>airbrakes</b> (${OUT} out, ${IN} in); with everything out it comes down at 1:4.</li>
    <li>A metre above the ground <b>round out</b> gently and touch down on the main wheel and the tail wheel together. Do not take L off near the ground: it sinks.</li>`,
  'guide.asw20.landing.stop': `
    <li>Wings <b>level</b> with the stick to the very end; straight with the pedals.</li>
    <li>Airbrakes <b>fully out</b> (${OUT}): the end of their travel brakes the wheel.</li>
    <li>Stick <b>back</b> while braking: the wheel sits almost under the centre of gravity and hard braking lifts the tail.</li>`,
})
