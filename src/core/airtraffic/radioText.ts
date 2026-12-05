// Lo que dice por radio cada piloto del tráfico: autoinformación de aeródromo sin control, como se
// oye en la frecuencia de un campo español («Casarrubios, EC-GK9, viento en cola izquierda pista
// 26 para toma y despegue»), y su equivalente en inglés, portugués, italiano, francés y alemán, con
// la fraseología que usa un piloto de cada país en su idioma:
//  · pt: «perna do vento», «toque e anda», «borregar» (Portugal: descolar, aterragem, placa);
//  · it: «Traffico <campo>», «sottovento», «tocca e riparti», «riattacco»;
//  · fr: autoinformación francesa, que empieza y acaba con el nombre del campo; «vent arrière main
//    gauche», «posé-décollé», «complet», «je remets les gaz»;
//  · de: «<Platz> Radio» (lo que se llama hoy a un campo sin control), «im linken Gegenanflug»,
//    «Aufsetzen und Durchstarten», «starte durch».
// {side} es atc.L / atc.R y concuerda con la palabra de cada idioma («viento en cola izquierda»,
// «sottovento sinistro», «im linken Gegenanflug»); {nm} va en letra y speech.ts corrige el singular.

import { addStrings, t } from '../i18n.ts'
import type { RadioMsg } from './sim.ts'

addStrings('es', {
  'atc.title': 'Radio',
  'atc.field': 'Tráfico',
  'atc.L': 'izquierda',
  'atc.R': 'derecha',
  'atc.taxi': '{field}, {cs}, en plataforma, rodando al punto de espera de la pista {rwy}',
  'atc.holding': '{field}, {cs}, en punto de espera de la pista {rwy}, mantengo',
  'atc.lineUp': '{field}, {cs}, entrando y alineando pista {rwy}',
  'atc.takeoff': '{field}, {cs}, despegando pista {rwy}, para circuitos',
  'atc.takeoffLeaving': '{field}, {cs}, despegando pista {rwy}, abandono la zona',
  'atc.downwindTG': '{field}, {cs}, viento en cola {side} pista {rwy}, para toma y despegue',
  'atc.downwindFull': '{field}, {cs}, viento en cola {side} pista {rwy}, para toma final',
  'atc.final': '{field}, {cs}, en final pista {rwy}',
  'atc.goAroundBusy': '{field}, {cs}, pista ocupada, frustrando',
  'atc.goAround': '{field}, {cs}, frustrando',
  'atc.vacated': '{field}, {cs}, pista {rwy} libre',
  'atc.inbound': '{field}, {cs}, autogiro a {nm} millas, para incorporarme a viento en cola {side} de la pista {rwy}',
  'atc.voiceLoading': 'Bajando la voz de la radio ({mb} MB, solo la primera vez): {pct} %',
  'atc.voiceReady': 'Voz de la radio lista',
  'atc.voiceError': 'No se ha podido bajar la voz de la radio: las llamadas, solo escritas',
})
addStrings('en', {
  'atc.title': 'Radio',
  'atc.field': 'Traffic',
  'atc.L': 'left',
  'atc.R': 'right',
  'atc.taxi': '{field} traffic, {cs}, on the apron, taxiing to holding point runway {rwy}',
  'atc.holding': '{field} traffic, {cs}, holding short runway {rwy}',
  'atc.lineUp': '{field} traffic, {cs}, lining up runway {rwy}',
  'atc.takeoff': '{field} traffic, {cs}, taking off runway {rwy}, remaining in the circuit',
  'atc.takeoffLeaving': '{field} traffic, {cs}, taking off runway {rwy}, leaving the area',
  'atc.downwindTG': '{field} traffic, {cs}, {side} downwind runway {rwy}, touch and go',
  'atc.downwindFull': '{field} traffic, {cs}, {side} downwind runway {rwy}, full stop',
  'atc.final': '{field} traffic, {cs}, final runway {rwy}',
  'atc.goAroundBusy': '{field} traffic, {cs}, runway occupied, going around',
  'atc.goAround': '{field} traffic, {cs}, going around',
  'atc.vacated': '{field} traffic, {cs}, runway {rwy} vacated',
  'atc.inbound': '{field} traffic, {cs}, gyroplane {nm} miles out, joining {side} downwind runway {rwy}',
  'atc.voiceLoading': 'Downloading the radio voice ({mb} MB, first time only): {pct} %',
  'atc.voiceReady': 'Radio voice ready',
  'atc.voiceError': 'Could not download the radio voice: calls shown as text only',
})

addStrings('pt', {
  'atc.title': 'Rádio',
  'atc.field': 'Tráfego',
  'atc.L': 'esquerda',
  'atc.R': 'direita',
  'atc.taxi': '{field}, {cs}, na placa, a rolar para o ponto de espera da pista {rwy}',
  'atc.holding': '{field}, {cs}, no ponto de espera da pista {rwy}, a aguardar',
  'atc.lineUp': '{field}, {cs}, a entrar e alinhar na pista {rwy}',
  'atc.takeoff': '{field}, {cs}, a descolar da pista {rwy}, para circuitos',
  'atc.takeoffLeaving': '{field}, {cs}, a descolar da pista {rwy}, a deixar a zona',
  'atc.downwindTG': '{field}, {cs}, perna do vento {side} da pista {rwy}, para toque e anda',
  'atc.downwindFull': '{field}, {cs}, perna do vento {side} da pista {rwy}, para aterragem final',
  'atc.final': '{field}, {cs}, na final da pista {rwy}',
  'atc.goAroundBusy': '{field}, {cs}, pista ocupada, a borregar',
  'atc.goAround': '{field}, {cs}, a borregar',
  'atc.vacated': '{field}, {cs}, pista {rwy} livre',
  'atc.inbound': '{field}, {cs}, autogiro a {nm} milhas, para entrar na perna do vento {side} da pista {rwy}',
  'atc.voiceLoading': 'A descarregar a voz do rádio ({mb} MB, só da primeira vez): {pct} %',
  'atc.voiceReady': 'Voz do rádio pronta',
  'atc.voiceError': 'Não foi possível descarregar a voz do rádio: chamadas só por escrito',
})
addStrings('it', {
  'atc.title': 'Radio',
  'atc.field': 'Traffico',
  'atc.L': 'sinistro',
  'atc.R': 'destro',
  'atc.taxi': 'Traffico {field}, {cs}, dal piazzale, rullo al punto attesa pista {rwy}',
  'atc.holding': 'Traffico {field}, {cs}, al punto attesa pista {rwy}, mantengo',
  'atc.lineUp': 'Traffico {field}, {cs}, entro e mi allineo pista {rwy}',
  'atc.takeoff': 'Traffico {field}, {cs}, in decollo pista {rwy}, rimango in circuito',
  'atc.takeoffLeaving': 'Traffico {field}, {cs}, in decollo pista {rwy}, lascio la zona',
  'atc.downwindTG': 'Traffico {field}, {cs}, sottovento {side} pista {rwy}, per tocca e riparti',
  'atc.downwindFull': 'Traffico {field}, {cs}, sottovento {side} pista {rwy}, per atterraggio completo',
  'atc.final': 'Traffico {field}, {cs}, in finale pista {rwy}',
  'atc.goAroundBusy': 'Traffico {field}, {cs}, pista occupata, riattacco',
  'atc.goAround': 'Traffico {field}, {cs}, riattacco',
  'atc.vacated': 'Traffico {field}, {cs}, pista {rwy} libera',
  'atc.inbound': 'Traffico {field}, {cs}, autogiro a {nm} miglia, per inserimento in sottovento {side} pista {rwy}',
  'atc.voiceLoading': 'Scaricamento della voce radio ({mb} MB, solo la prima volta): {pct} %',
  'atc.voiceReady': 'Voce radio pronta',
  'atc.voiceError': 'Impossibile scaricare la voce radio: chiamate solo scritte',
})
addStrings('fr', {
  'atc.title': 'Radio',
  'atc.field': 'Trafic',
  'atc.L': 'main gauche',
  'atc.R': 'main droite',
  'atc.taxi': "{field}, {cs}, au parking, je roule vers le point d'arrêt piste {rwy}, {field}",
  'atc.holding': "{field}, {cs}, au point d'arrêt piste {rwy}, je maintiens, {field}",
  'atc.lineUp': "{field}, {cs}, je m'aligne piste {rwy}, {field}",
  'atc.takeoff': '{field}, {cs}, je décolle piste {rwy}, je reste dans le circuit, {field}',
  'atc.takeoffLeaving': '{field}, {cs}, je décolle piste {rwy}, je quitte le circuit, {field}',
  'atc.downwindTG': '{field}, {cs}, vent arrière {side} piste {rwy}, pour un posé-décollé, {field}',
  'atc.downwindFull': '{field}, {cs}, vent arrière {side} piste {rwy}, pour un complet, {field}',
  'atc.final': '{field}, {cs}, en finale piste {rwy}, {field}',
  'atc.goAroundBusy': '{field}, {cs}, piste occupée, je remets les gaz, {field}',
  'atc.goAround': '{field}, {cs}, je remets les gaz, {field}',
  'atc.vacated': '{field}, {cs}, piste {rwy} dégagée, {field}',
  'atc.inbound': '{field}, {cs}, autogire à {nm} nautiques, pour intégrer la vent arrière {side} piste {rwy}, {field}',
  'atc.voiceLoading': 'Téléchargement de la voix radio ({mb} Mo, la première fois seulement) : {pct} %',
  'atc.voiceReady': 'Voix radio prête',
  'atc.voiceError': 'Impossible de télécharger la voix radio : messages en texte seulement',
})
addStrings('de', {
  'atc.title': 'Funk',
  'atc.field': 'Radio',
  'atc.L': 'linken',
  'atc.R': 'rechten',
  'atc.taxi': '{field} Radio, {cs}, rolle vom Vorfeld zum Rollhalt Piste {rwy}',
  'atc.holding': '{field} Radio, {cs}, am Rollhalt Piste {rwy}, warte',
  'atc.lineUp': '{field} Radio, {cs}, rolle auf Piste {rwy}',
  'atc.takeoff': '{field} Radio, {cs}, starte Piste {rwy}, bleibe in der Platzrunde',
  'atc.takeoffLeaving': '{field} Radio, {cs}, starte Piste {rwy}, verlasse die Platzrunde',
  'atc.downwindTG': '{field} Radio, {cs}, im {side} Gegenanflug Piste {rwy}, zum Aufsetzen und Durchstarten',
  'atc.downwindFull': '{field} Radio, {cs}, im {side} Gegenanflug Piste {rwy}, zur Landung',
  'atc.final': '{field} Radio, {cs}, im Endanflug Piste {rwy}',
  'atc.goAroundBusy': '{field} Radio, {cs}, Piste belegt, starte durch',
  'atc.goAround': '{field} Radio, {cs}, starte durch',
  'atc.vacated': '{field} Radio, {cs}, Piste {rwy} verlassen',
  'atc.inbound': '{field} Radio, {cs}, Tragschrauber, {nm} Meilen entfernt, Einflug in den {side} Gegenanflug Piste {rwy}',
  'atc.voiceLoading': 'Funkstimme wird geladen ({mb} MB, nur beim ersten Mal): {pct} %',
  'atc.voiceReady': 'Funkstimme bereit',
  'atc.voiceError': 'Funkstimme konnte nicht geladen werden: Funksprüche nur als Text',
})

/**
 * Sin nombre de campo, el genérico (atc.field) puede repetir la palabra que ya trae la plantilla
 * («Traffic traffic», «Traffico Traffico», «Radio Radio»): se dice una vez.
 */
export function oncePrefix(s: string): string {
  return s.replace(/^([\p{L}'-]+)\s+\1(?=[\s,])/iu, '$1')
}

/** Texto de un mensaje de radio en el idioma del juego. */
export function radioText(m: RadioMsg): string {
  const field = String(m.vars.field || '') || t('atc.field')
  const side = m.vars.side ? t(`atc.${m.vars.side}`) : ''
  return oncePrefix(t(`atc.${m.key}`, { ...m.vars, field, side, cs: m.callsign }))
}
