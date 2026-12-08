// Ayuda para ver las ascendencias (planeadores, ajuste `thermalAid`). Tres niveles:
//
//  - 'learner' (aprendiz): el aire dibujado. Cada térmica cercana (y las fuertes lejanas) lleva cintas en
//    hélice que suben girando alrededor de su eje, coloreadas con el mismo perfil de Allen que mueve el aire
//    (src/core/sim/wind/thermals.ts) y con una escala fija: amarillo → naranja → rojo cuanto más sube;
//    azul claro → azul cuanto más baja (el anillo de descendencia de fuera y de la mitad alta). Siguen al
//    aire: nacen desde el suelo y mueren desde el suelo (lifeAt), llegan hasta 0,9·ztop, se tumban con la
//    cizalladura (thermalLean) y derivan con el viento. Con viento, haces de líneas de corriente trazadas
//    por WindField (traceStream): suben cálidas por barlovento y bajan frías por sotavento. Y trazos sueltos
//    alrededor del aparato con el aire tal cual.
//  - 'hints' (intermedio): no se dibuja la térmica. Se señala la que señalaría un instructor, con una
//    marca sobre su eje a la altura del aparato (distancia y cuánto sube) o una flecha en el borde de la
//    pantalla, como los amigos en el vuelo con amigos.
//  - 'off': nada dibujado (quedan las pistas de verdad: aves, nubes, variómetro, el ala que se levanta).
//
// Solo se usa con aparatos sin motor (main.ts). Nada de esto cambia el aire: lee WindField.
//
// Dibujo (reglas de render/Graphics.ts): superposiciones transparentes en OVERLAY_LAYER (fuera del pase de
// normales), en dos pasadas (albedo donde detrás hay terreno, radiancia donde ya está iluminado) para que
// el sol y la bruma las traten como al paisaje; el trazo de las hélices escribe además su profundidad (sin
// ella el posproceso lo trata como cielo). Cada dibujo vacío no se dibuja (hideWhenEmpty).

import {
  DoubleSide,
  Group,
  InstancedBufferAttribute,
  InstancedBufferGeometry,
  Mesh,
  ShaderMaterial,
  Vector2,
  Vector3,
  BufferAttribute,
  type DirectionalLight,
  type LightProbe,
  type Matrix4,
  type PerspectiveCamera,
  type Scene,
} from 'three'
import { OVERLAY_LAYER, overlayAlbedoPass, overlayLightPass } from '../render/Graphics.ts'
import { hideWhenEmpty } from '../render/emptyDraws.ts'
import { allenProfile, LEAN_N, lifeAt, THERMAL_CELL, THERMAL_RMAX, thermalLean, thermalW, type ThermalField } from '../sim/wind/thermals.ts'
import type { ThermalView, WindField } from '../world/WindField.ts'
import type { World } from '../world/World.ts'
import { pixelScale } from '../world/powerMaterial.ts'
import { addStrings, t } from '../i18n.ts'
import { fmtDistance } from '../net/RemoteAircraft.ts'

export type ThermalAidLevel = 'learner' | 'hints' | 'off'

addStrings('es', {
  'aid.ptr.title': 'Térmica',
})
addStrings('en', {
  'aid.ptr.title': 'Thermal',
})

/** térmicas que se dibujan como mucho, y hasta qué distancia (m) */
const MAX_COLS = 64
/** las de alrededor se consultan hasta NEAR_DIST; las lejanas (para los faros), por sectores: un disco de
 * RING_R a RING_AT de la cámara cada vez, RING_N para la vuelta (el coste repartido, sin picos) */
const NEAR_DIST = 4000
const RING_AT = 6000
const RING_R = 3400
const RING_N = 6
const COL_DIST = 9500
/** hélices: cuántas por térmica (las primeras, cálidas, por dentro), cuántas como mucho y hasta dónde */
const HELIX_PER = 10
const HELIX_WARM = 7
/** (de lejos solo se siguen las que pasan de esta fuerza) */
const FAR_MIN_S = 1
/**
 * Hasta dónde se ve una térmica: solo depende de su fuerza (cuanto mejor, de más lejos), así que cada una
 * aparece siempre a la misma distancia y fundiéndose en el último 30 % de su alcance: floja (0,3) a
 * ~850 m, media (0,85) a ~2,8 km, de las mejores (1,5) a ~5 km. (Antes eran las 6 «más cerca» y 4 fuertes
 * de lejos: una normal salía de golpe a pocos cientos de metros cuando entraba en el grupo, y el usuario no
 * entendía por qué unas se veían de lejos y otras no.)
 */
const helixReach = (s: number): number => Math.min(HELIX_DIST, Math.max(0, 500 + 3500 * (s - 0.2)))
const HELIX_DIST = 9000
/** cuántas térmicas con hélices (las de más dentro de su alcance) y sitio para 3 más que entran o salen */
const HELIX_COLS = 16
const MAX_HELIX = HELIX_PER * (HELIX_COLS + 3)
/** la cinta es más ancha que el trazo: lo de fuera es su halo */
const HELIX_HALO = 2.2
/** líneas de corriente de ladera: cuántas y cuántos puntos (cada 45 m) */
const MAX_LINES = 60
const LINE_PTS = 56
/** trazos de aire */
const MAX_STREAKS = 700
const THERMAL_STREAK_DIST = 2600
const FREE_RADIUS = 1300
const FREE_MAX = 260
/** muestras del viento completo por fotograma (WindField.sampleAt cuesta ~10–20 µs) */
const SAMPLES_PER_FRAME = 6

// ---------------------------------------------------------------------------
// GLSL: perfil de Allen (el de thermals.ts) y la paleta
// ---------------------------------------------------------------------------

const ALLEN_GLSL = /* glsl */ `
uniform float uZi;
uniform float uWstar;
// hasta dónde se estira la ascendencia (zi, o más con cúmulos) y la inclinación del eje con la cizalladura
// (thermals.ts: ThermalField.ztop, thermalLean; este y norte respecto a su sitio a 0,4·zi)
uniform float uZtop;
uniform vec2 uLean[${LEAN_N + 1}];
vec2 leanAt(float z) {
  float f = clamp(z / uZtop * ${LEAN_N}.0, 0.0, ${LEAN_N}.0);
  int k = int(min(${LEAN_N - 1}.0, floor(f)));
  return mix(uLean[k], uLean[k + 1], f - float(k));
}
// nace desde el suelo y muere desde el suelo (thermals.ts: lifeAt)
float lifeAt(float frac, float zr) {
  float top = frac / 0.3 * 1.3;
  float bot = (frac - 0.7) / 0.3 * 1.3 - 0.3;
  return (1.0 - smoothstep(-0.3, 0.0, zr - top)) * smoothstep(0.0, 0.3, zr - bot);
}
// la media del núcleo a esa altura (allenProfile.wMean)
float allenMean(float z) {
  float zr = z / uZi;
  if (zr <= 0.0 || z >= 0.9 * uZtop) return 0.0;
  float stretch = 1.0 + (uZtop / uZi - 1.0) * smoothstep(0.4, 1.0, zr);
  return uWstar * pow(zr, 1.0 / 3.0) * max(0.0, 1.0 - 1.1 * zr / stretch);
}
// radio exterior (allenProfile.r2 por el factor de la térmica, sin pasar de THERMAL_RMAX)
float allenR2(float z, float rk) {
  float zr = max(z / uZi, 0.02);
  return min(${THERMAL_RMAX}.0, max(10.0, 0.102 * pow(zr, 1.0 / 3.0) * (1.0 - 0.25 * min(1.0, zr)) * uZi) * rk);
}
// constantes de forma de Allen (2006), tabla 1, según r1/r2 (thermals.ts: SHAPE)
float allenW(float z, float r, float s, float rk, float life) {
  float zr = z / uZi;
  if (zr <= 0.0 || z >= 0.9 * uZtop || life <= 0.0) return 0.0;
  float wMean = allenMean(z);
  float r2 = allenR2(z, rk);
  float ratio = r2 < 600.0 ? 0.0011 * r2 + 0.14 : 0.8;
  float r1 = ratio * r2;
  float wPeak = 3.0 * wMean * (r2 * r2 * r2 - r2 * r2 * r1) / (r2 * r2 * r2 - r1 * r1 * r1) * s * life;
  vec4 k = vec4(1.5352, 2.5826, -0.0113, 0.0008);
  if (ratio > 0.195) k = vec4(1.5265, 3.6054, -0.0176, 0.0005);
  if (ratio > 0.305) k = vec4(1.4866, 4.8354, -0.032, 0.0001);
  if (ratio > 0.415) k = vec4(1.2042, 7.7904, 0.0848, 0.0001);
  if (ratio > 0.525) k = vec4(0.8816, 13.972, 0.3404, 0.0001);
  if (ratio > 0.635) k = vec4(0.7067, 23.994, 0.5689, 0.0002);
  if (ratio > 0.745) k = vec4(0.6189, 42.797, 0.7157, 0.0001);
  float rr = r / r2;
  if (rr >= 2.0) return 0.0;
  float bell = 1.0 / (1.0 + pow(abs(k.x * rr + k.z), k.y));
  float wl = r > r1 ? 0.5235988 * sin(3.14159265 * rr) : 0.0;
  float wd = zr > 0.5 ? 2.5 * wl * (zr - 0.5) : 0.0;
  return wPeak * (bell + k.w * rr + wd) * (1.0 - smoothstep(1.6, 2.0, rr)) * smoothstep(0.0, 15.0, z);
}
`

/**
 * Paleta de la velocidad vertical (m/s), un solo degradado: azul donde baja mucho, azul claro, y hacia el
 * amarillo al acercarse a cero; amarillo, naranja y rojo cuanto más sube.
 */
const PALETTE_GLSL = /* glsl */ `
// (escala fija, la misma en todo: −1,5 azul · −0,4 azul claro · 0 amarillo pálido · +0,6 amarillo · +1,6 naranja · +2,8 rojo;
// lo que baja va a azul antes que lo que sube a naranja: alrededor de las térmicas el aire baja poco, unas décimas)
vec3 liftColor(float w) {
  if (w >= 0.0) {
    vec3 c = mix(vec3(1.0, 0.9, 0.5), vec3(1.0, 0.78, 0.12), smoothstep(0.0, 0.6, w));
    c = mix(c, vec3(1.0, 0.42, 0.05), smoothstep(0.6, 1.6, w));
    return mix(c, vec3(0.88, 0.1, 0.04), smoothstep(1.6, 2.8, w));
  }
  vec3 c = mix(vec3(1.0, 0.9, 0.5), vec3(0.22, 0.6, 1.0), smoothstep(0.0, 0.4, -w));
  return mix(c, vec3(0.06, 0.24, 0.95), smoothstep(0.4, 1.5, -w));
}
`

/** La misma paleta en la CPU (trazos), en lineal. */
function liftColor(w: number, out: number[]): number[] {
  const ss = (a: number, b: number, x: number) => {
    const tt = Math.min(1, Math.max(0, (x - a) / (b - a)))
    return tt * tt * (3 - 2 * tt)
  }
  const mix = (a: number[], b: number[], k: number) => {
    out[0] = a[0] + (b[0] - a[0]) * k
    out[1] = a[1] + (b[1] - a[1]) * k
    out[2] = a[2] + (b[2] - a[2]) * k
    return out
  }
  if (w >= 0) {
    mix([1, 0.9, 0.5], [1, 0.78, 0.12], ss(0, 0.6, w))
    mix([out[0], out[1], out[2]], [1, 0.42, 0.05], ss(0.6, 1.6, w))
    return mix([out[0], out[1], out[2]], [0.88, 0.1, 0.04], ss(1.6, 2.8, w))
  }
  mix([1, 0.9, 0.5], [0.22, 0.6, 1], ss(0, 0.4, -w))
  return mix([out[0], out[1], out[2]], [0.06, 0.24, 0.95], ss(0.4, 1.5, -w))
}

/**
 * Hélices: cintas que suben enroscadas alrededor de cada térmica, con el radio de Allen de cada altura
 * (se ensanchan hacia arriba). Su color es el del aire por donde pasan (cálidas dentro, frías en el borde,
 * donde baja) y llevan trazos que corren a la velocidad vertical del aire: suben en el núcleo y bajan en
 * el anillo. (Las térmicas de verdad apenas giran: la espiral es el dibujo de lo que hace el planeador
 * que la aprovecha, no del aire.)
 */
const HELIX_SEG = 900
const HELIX_VS = /* glsl */ `
  #include <common>
  #include <logdepthbuf_pars_vertex>
  ${ALLEN_GLSL}
  attribute vec4 hBase;   // pie del eje (x, y, z) y altura (m)
  attribute vec4 hShape;  // radio (en radios de Allen), fase, paso con su sentido (m), fuerza
  attribute vec4 hMore;   // factor del radio, visibilidad, lo que han corrido los trazos (m)
  uniform float uPx;
  uniform float uEnv;
  varying float vW;
  varying float vZ;
  varying float vSide;
  varying float vA;
  varying float vU;
  flat varying float vSpeed;
  flat varying float vSeed;
  varying float vSoft;
  varying float vLife;
  // radio de la cinta a la altura z (el de Allen por su fracción, ondulando despacio, cada cinta a su
  // manera: nada de muelle perfecto)
  float helixR(float z) {
    float wob = 1.0 + 0.08 * sin(z / 97.0 + hShape.y * 3.0) + 0.03 * sin(z / 41.0 + hShape.y * 7.0);
    return hShape.x * allenR2(z, hMore.x) * wob;
  }
  vec3 helixAt(float u) {
    float z = u * hBase.w;
    float r = helixR(z);
    float a = hShape.y + 6.2831853 * z / hShape.z + 0.15 * sin(z / 130.0 + hShape.y * 5.0);
    // el eje, tumbado con la cizalladura (x este, z sur)
    vec2 l = leanAt(z);
    return hBase.xyz + vec3(l.x + r * cos(a), z, -l.y + r * sin(a));
  }
  const float HALO = ${HELIX_HALO.toFixed(2)};
  void main() {
    float u = position.x;
    float du = 1.0 / ${HELIX_SEG}.0;
    vec3 p = helixAt(u);
    vec4 mv = viewMatrix * vec4(p, 1.0);
    vec4 mq = viewMatrix * vec4(helixAt(min(u + du, 1.0)), 1.0);
    vec4 mo = viewMatrix * vec4(helixAt(max(u - du, 0.0)), 1.0);
    vec2 dir = mq.xy / max(-mq.z, 0.1) - mo.xy / max(-mo.z, 0.1);
    float dl = length(dir);
    vec2 side = dl > 1e-7 ? vec2(-dir.y, dir.x) / dl : vec2(1.0, 0.0);
    float dist = max(-mv.z, 0.1);
    // el trazo, 3,6 m de ancho (de lejos, nunca menos de 3 píxeles: lo engordado se aclara); la cinta es
    // más ancha para llevar el halo
    float wdt = max(3.6, 3.0 * uPx * dist);
    mv.xy += side * position.y * wdt * HALO * 0.5;
    float z = u * hBase.w;
    // (lo que hay de térmica a esa altura en esta fase de su vida: arriba aún no ha llegado, o abajo ya se fue)
    vLife = lifeAt(hMore.w, z / uZi);
    vW = allenW(z, helixR(z), hShape.w, hMore.x, vLife) - uEnv * allenMean(z);
    vZ = z;
    vSide = position.y * HALO;
    vU = u;
    vSpeed = hMore.z;
    vSeed = hShape.y;
    // al acercarse se van apagando trazos uno a uno, cada uno con un fundido (FS), pero desde 400 m y no
    // todos: dentro de la térmica quedan algunos pasando cerca, más tenues; a pocos metros, nada
    vSoft = smoothstep(30.0, 400.0, dist);
    vA = hMore.y * clamp(4.0 * 3.6 / wdt, 0.45, 1.0) * (0.55 + 0.45 * vSoft) * smoothstep(10.0, 45.0, dist);
    // el pie se difumina en los ~150 m de abajo (ahí la térmica aún está recogiendo el aire caliente del
    // suelo): con el pie marcado, al derivar con el viento parecía un tornado arrastrándose por el campo
    vA *= smoothstep(20.0, 170.0, z);
    gl_Position = projectionMatrix * mv;
    #include <logdepthbuf_vertex>
  }
`

const HELIX_FS = /* glsl */ `
  #include <common>
  #include <logdepthbuf_pars_fragment>
  ${PALETTE_GLSL}
  uniform vec3 light;
  uniform float uTime;
  uniform float uGlow;
  varying float vW;
  varying float vZ;
  varying float vSide;
  varying float vA;
  varying float vU;
  flat varying float vSpeed;
  flat varying float vSeed;
  varying float vSoft;
  varying float vLife;
  // (sin senos de números grandes: un error ínfimo del dato daba otro valor en cada píxel, y los trazos
  // salían con grano. Hash de Dave Hoskins, estable)
  float hash11(float p) {
    p = fract(p * 0.1031);
    p *= p + 33.33;
    p *= p + p;
    return fract(p);
  }
  void main() {
    #include <logdepthbuf_fragment>
    float aw = abs(vW);
    float a = vA * (0.3 + 0.7 * smoothstep(0.1, 1.2, aw)) * smoothstep(0.05, 0.3, aw) * smoothstep(0.0, 0.3, vLife);
    // un hilo tenue continuo (la hélice se lee entera) y encima trazos largos que corren con el aire:
    // cada tramo de 64 m de altura lleva uno (o, pocas veces, un hueco) de largo distinto, que nace fino,
    // engorda y se afila
    float s = (vZ - vSpeed) / 64.0 + vSeed * 3.7;
    float i = floor(s);
    float h1 = hash11(i + vSeed * 17.0);
    float h2 = hash11(i * 1.7 + vSeed * 31.0 + 5.37);
    float t = (s - i) / (0.5 + 0.35 * h2);
    float on = step(0.2, h1) * step(t, 1.0);
    float taper = sin(3.14159265 * clamp(t, 0.0, 1.0));
    float body = on * smoothstep(0.0, 0.25, t) * (1.0 - smoothstep(0.6, 1.0, t)) * (0.6 + 0.4 * h1);
    float across = abs(vSide) / max(taper, 0.08);
    // núcleo del trazo (afilado en las puntas) y un halo suave alrededor, como luz
    float core = 1.0 - smoothstep(0.45, 1.0, across);
    float halo = 0.22 * exp(-2.2 * across * across);
    float thread = 0.12 * (1.0 - smoothstep(0.1, 0.6, abs(vSide)));
    // desaparecer de cerca: cada trazo tiene su umbral y se funde en un tramo de distancia (se queda un
    // tercio); el hilo, a mitad
    float keep = 0.3 + 0.7 * vSoft;
    float h3 = hash11(i * 2.3 + vSeed * 13.0 + 9.0);
    body *= clamp((keep * 1.35 - h3) / 0.35, 0.0, 1.0);
    thread *= clamp((vSoft * 1.35 - 0.5) / 0.35, 0.0, 1.0);
    a *= smoothstep(0.0, 0.03, vU) * (1.0 - smoothstep(0.92, 1.0, vU));
    a *= max(body * max(core, halo), thread);
    #ifdef DEPTH_ONLY
      // solo la profundidad de lo que cubre bien el trazo (sin color, después de pintarlos: no tapa otras
      // hélices): si no, las nubes de detrás (posproceso) se pintan encima. Lo tenue, no: recortaría las nubes
      if (a < 0.35) discard;
      gl_FragColor = vec4(0.0);
      return;
    #endif
    if (a < 0.004) discard;
    // donde más sube, el centro del trazo se enciende hacia blanco cálido
    vec3 col = liftColor(vW);
    col = mix(col, vec3(1.0, 0.93, 0.78), 0.45 * body * core * smoothstep(1.4, 3.0, vW));
    gl_FragColor = vec4(col * uGlow * light * a, a);
  }
`

/**
 * Líneas de corriente del viento sobre el relieve (ascendencia de ladera y rotor de sotavento): cada tramo
 * es una cinta entre dos puntos de la línea, del color del aire en cada extremo, con trazos que corren a la
 * velocidad del viento (hacia donde va).
 */
const LINE_VS = /* glsl */ `
  #include <common>
  #include <logdepthbuf_pars_vertex>
  attribute vec4 lA;   // inicio del tramo y su distancia por la línea (m)
  attribute vec4 lB;   // fin del tramo y su distancia
  attribute vec4 lM;   // vertical del aire en cada extremo (m/s), opacidad y velocidad del viento (m/s)
  attribute vec2 lT;   // cuándo nace y cuándo muere la línea (s, reloj de la ayuda)
  uniform float uPx;
  uniform float uTime;
  varying float vW;
  varying float vS;
  varying float vSide;
  varying float vA;
  varying float vSpeed;
  void main() {
    float k = position.x;
    vec4 a = viewMatrix * vec4(lA.xyz, 1.0);
    vec4 b = viewMatrix * vec4(lB.xyz, 1.0);
    vec4 p = mix(a, b, k);
    vec2 dir = b.xy / max(-b.z, 0.1) - a.xy / max(-a.z, 0.1);
    float dl = length(dir);
    vec2 side = dl > 1e-7 ? vec2(-dir.y, dir.x) / dl : vec2(1.0, 0.0);
    float dist = max(-p.z, 0.1);
    float wdt = max(3.0, 2.0 * uPx * dist);
    p.xy += side * position.y * wdt * 0.5;
    vW = mix(lM.x, lM.y, k);
    vS = mix(lA.w, lB.w, k);
    vSide = position.y;
    vSpeed = lM.w;
    float env = clamp((uTime - lT.x) / 2.0, 0.0, 1.0) * clamp((lT.y - uTime) / 2.0, 0.0, 1.0);
    vA = lM.z * env * clamp(3.0 * 3.0 / wdt, 0.45, 1.0) * smoothstep(10.0, 60.0, dist);
    gl_Position = projectionMatrix * p;
    #include <logdepthbuf_vertex>
  }
`

const LINE_FS = /* glsl */ `
  #include <common>
  #include <logdepthbuf_pars_fragment>
  ${PALETTE_GLSL}
  uniform vec3 light;
  uniform float uTime;
  uniform float uGlow;
  varying float vW;
  varying float vS;
  varying float vSide;
  varying float vA;
  varying float vSpeed;
  void main() {
    #include <logdepthbuf_fragment>
    float aw = abs(vW);
    // lo que ni sube ni baja: blanco tenue (solo dice hacia dónde va el viento)
    vec3 c = mix(vec3(0.9, 0.93, 0.96), liftColor(vW), smoothstep(0.2, 0.7, aw));
    float a = vA * (0.3 + 0.7 * smoothstep(0.2, 1.2, aw)) * (1.0 - vSide * vSide);
    float dash = fract(vS / 90.0 - uTime * vSpeed / 90.0);
    a *= 0.3 + 0.7 * smoothstep(0.0, 0.1, dash) * (1.0 - smoothstep(0.4, 1.0, dash));
    if (a < 0.004) discard;
    gl_FragColor = vec4(c * uGlow * light * a, a);
  }
`

const STREAK_VS = /* glsl */ `
  #include <common>
  #include <logdepthbuf_pars_vertex>
  attribute vec4 iPos;   // cabeza del trazo y ancho de verdad (m)
  attribute vec4 iTail;  // de la cabeza a la cola (m) y opacidad
  attribute vec3 iCol;
  uniform float uPx;
  varying vec2 vUv;
  varying vec4 vCol;
  void main() {
    vec4 h = viewMatrix * vec4(iPos.xyz, 1.0);
    vec4 tl = viewMatrix * vec4(iPos.xyz - iTail.xyz, 1.0);
    vec4 p = mix(h, tl, position.x);
    vec2 dir = h.xy / max(-h.z, 0.1) - tl.xy / max(-tl.z, 0.1);
    float dl = length(dir);
    vec2 side = dl > 1e-6 ? vec2(-dir.y, dir.x) / dl : vec2(1.0, 0.0);
    float dist = max(-p.z, 0.1);
    // como los cables: nunca más fino que 1,5 píxeles; lo engordado se aclara
    float wdt = max(iPos.w, 1.5 * uPx * dist);
    p.xy += side * position.y * wdt * 0.5;
    vUv = position.xy;
    vCol = vec4(iCol, iTail.w * clamp(2.5 * iPos.w / wdt, 0.25, 1.0));
    gl_Position = projectionMatrix * p;
    #include <logdepthbuf_vertex>
  }
`

const STREAK_FS = /* glsl */ `
  #include <common>
  #include <logdepthbuf_pars_fragment>
  uniform vec3 light;
  varying vec2 vUv;
  varying vec4 vCol;
  void main() {
    #include <logdepthbuf_fragment>
    float a = vCol.a * (1.0 - vUv.y * vUv.y) * (1.0 - 0.85 * vUv.x);
    if (a < 0.004) discard;
    gl_FragColor = vec4(vCol.rgb * light * a, a);
  }
`

// ---------------------------------------------------------------------------

interface Col {
  id: number
  wx: number
  wz: number
  groundY: number
  s: number
  /** la fuerza de la última consulta: `s` va hacia ella poco a poco (sin saltos de color) */
  sT: number
  rk: number
  /** fase de su vida (0 nace, 1 muere: thermals.ts, lifeAt) y lo que dura (s): avanza entre consultas */
  frac: number
  period: number
  /** 0..1: aparece y se va suave */
  vis: number
  /** 0..1: sus hélices entran y salen suaves (al pasar a ser o dejar de ser de las más cercanas) */
  hw: number
  /** cuánto han corrido los trazos de cada hélice (m): se acumula, para que un cambio de fuerza no los haga saltar */
  ph: Float32Array
  seen: boolean
  e: number
  n: number
  /** lo que falta por corregir de la posición, el suelo y el radio tras cada consulta: se aplica poco a poco */
  cx: number
  cz: number
  cy: number
  rkT: number
}

/** Lo que el módulo necesita de cada fotograma (main.ts). */
export interface ThermalAidFrame {
  level: ThermalAidLevel
  /** aparato sin motor, en vuelo o en el menú; false lo esconde todo */
  active: boolean
  /** el asistente de térmica en pantalla (con los relojes del HUD, no en el menú ni en la repetición) */
  hud: boolean
  flying: boolean
  world: World | null
  /** null: viento del terreno apagado (no hay térmicas) */
  field: WindField | null
  camera: PerspectiveCamera
  /** aparato: posición, velocidad (mundo), velocidad aerodinámica y altura sobre el suelo */
  pos: Vector3
  vel: Vector3
  tas: number
  /** viento en el aparato (mundo) */
  wind: Vector3
  simMs: number
}

const _v = new Vector3()
const _c = [0, 0, 0]

export class ThermalAid {
  private readonly root = new Group()
  // la capa del día (las mismas en todas las hélices)
  private readonly colUniforms = {
    uZi: { value: 1000 },
    uWstar: { value: 1 },
    uZtop: { value: 1000 },
    uLean: { value: Array.from({ length: LEAN_N + 1 }, () => new Vector2()) },
  }
  // hélices
  private readonly hGeo: InstancedBufferGeometry
  private readonly hBase = new Float32Array(MAX_HELIX * 4)
  private readonly hShape = new Float32Array(MAX_HELIX * 4)
  private readonly hMore = new Float32Array(MAX_HELIX * 4)
  private readonly hUniforms = { uTime: { value: 0 }, uEnv: { value: 0.1 }, uGlow: { value: 1.25 } }
  // líneas de corriente sobre el relieve
  private readonly lGeo: InstancedBufferGeometry
  private readonly lA = new Float32Array(MAX_LINES * LINE_PTS * 4)
  private readonly lB = new Float32Array(MAX_LINES * LINE_PTS * 4)
  private readonly lM = new Float32Array(MAX_LINES * LINE_PTS * 4)
  private readonly lT = new Float32Array(MAX_LINES * LINE_PTS * 2)
  private lines: Array<{ pts: Float32Array; n: number; born: number; dies: number; speed: number }> = []
  /** las líneas solo se reescriben cuando cambian (el fundido lo hace el sombreador) */
  private linesDirty = false
  /** vecinas pendientes de trazar (x, y, z): una traza por fotograma como mucho */
  private readonly lineQueue: number[] = []
  private queueLife = 0
  private readonly trace = new Float32Array(LINE_PTS * 5)
  private readonly trace2 = new Float32Array(LINE_PTS * 5)
  private traceT = 0
  private frame = 0
  // trazos
  private readonly stGeo: InstancedBufferGeometry
  private readonly sPos = new Float32Array(MAX_STREAKS * 4)
  private readonly sTail = new Float32Array(MAX_STREAKS * 4)
  private readonly sCol = new Float32Array(MAX_STREAKS * 3)
  private readonly p = new Float32Array(MAX_STREAKS * 3)
  private readonly vel = new Float32Array(MAX_STREAKS * 3)
  private readonly age = new Float32Array(MAX_STREAKS)
  private readonly life = new Float32Array(MAX_STREAKS)
  private readonly wv = new Float32Array(MAX_STREAKS)
  /** −1 libre; si no, id de su térmica */
  private readonly owner = new Float64Array(MAX_STREAKS).fill(-1)
  private readonly rel = new Float32Array(MAX_STREAKS * 2)
  private readonly nextSample = new Float32Array(MAX_STREAKS)
  private readonly alive = new Uint8Array(MAX_STREAKS)
  private readonly agl = new Float32Array(MAX_STREAKS)
  // luz (como la niebla de la fumigación)
  private readonly light = new Vector3(0.5, 0.5, 0.5)
  private readonly lights: { sun: DirectionalLight; sky: LightProbe }
  // térmicas a la vista
  private cols: Col[] = []
  private readonly byId = new Map<number, Col>()
  private readonly views: ThermalView[] = []
  private refresh = 0
  private refreshN = 0
  private readonly q = new Vector3()
  /** reloj del aire de la última vez (la deriva va con él, no con el del fotograma: pausa, cámara lenta…) */
  private lastSim = NaN
  private clock = 0
  private tf: ThermalField | null = null
  // asistente de térmica
  private readonly ptr: ThermalPointer
  /** la térmica que se señala (para no saltar de una a otra por poco) */
  private ptrId = -1

  constructor(scene: Scene, lights: { sun: DirectionalLight; sky: LightProbe }) {
    this.lights = lights
    this.root.name = 'thermal-aid'

    // hélices: una cinta de HELIX_SEG tramos (x a lo largo, de 0 a 1; y a lo ancho)
    const hp: number[] = []
    const hi: number[] = []
    for (let k = 0; k <= HELIX_SEG; k++) {
      hp.push(k / HELIX_SEG, -1, 0, k / HELIX_SEG, 1, 0)
      if (k < HELIX_SEG) hi.push(2 * k, 2 * k + 2, 2 * k + 1, 2 * k + 1, 2 * k + 2, 2 * k + 3)
    }
    const hg = new InstancedBufferGeometry()
    hg.setAttribute('position', new BufferAttribute(new Float32Array(hp), 3))
    hg.setIndex(hi)
    hg.setAttribute('hBase', new InstancedBufferAttribute(this.hBase, 4))
    hg.setAttribute('hShape', new InstancedBufferAttribute(this.hShape, 4))
    hg.setAttribute('hMore', new InstancedBufferAttribute(this.hMore, 4))
    hg.instanceCount = 0
    this.hGeo = hg
    this.addTwoPass(hg, (lit) =>
      new ShaderMaterial({
        uniforms: { ...this.colUniforms, ...this.hUniforms, uPx: pixelScale, light: { value: lit ? this.light : new Vector3(1, 1, 1) } },
        vertexShader: HELIX_VS,
        fragmentShader: HELIX_FS,
        transparent: true,
        depthWrite: false,
        side: DoubleSide,
      }),
      5,
    )
    // (la de profundidad: transparente pero sin color, después de todo lo de color de la ayuda)
    const hDepth = hideWhenEmpty(
      new Mesh(
        hg,
        new ShaderMaterial({
          uniforms: { ...this.colUniforms, ...this.hUniforms, uPx: pixelScale, light: { value: new Vector3(1, 1, 1) } },
          vertexShader: HELIX_VS,
          fragmentShader: HELIX_FS,
          defines: { DEPTH_ONLY: 1 },
          colorWrite: false,
          transparent: true,
          depthWrite: true,
          side: DoubleSide,
        }),
      ),
    )
    hDepth.frustumCulled = false
    hDepth.renderOrder = 6.8
    hDepth.layers.set(OVERLAY_LAYER)
    this.root.add(hDepth)

    // líneas de corriente: un cuadrilátero por tramo
    const lg = new InstancedBufferGeometry()
    lg.setAttribute('position', new BufferAttribute(new Float32Array([0, -1, 0, 1, -1, 0, 1, 1, 0, 0, 1, 0]), 3))
    lg.setIndex([0, 1, 2, 0, 2, 3])
    lg.setAttribute('lA', new InstancedBufferAttribute(this.lA, 4))
    lg.setAttribute('lB', new InstancedBufferAttribute(this.lB, 4))
    lg.setAttribute('lM', new InstancedBufferAttribute(this.lM, 4))
    lg.setAttribute('lT', new InstancedBufferAttribute(this.lT, 2))
    lg.instanceCount = 0
    this.lGeo = lg
    this.addTwoPass(lg, (lit) =>
      new ShaderMaterial({
        uniforms: { uTime: this.hUniforms.uTime, uGlow: this.hUniforms.uGlow, uPx: pixelScale, light: { value: lit ? this.light : new Vector3(1, 1, 1) } },
        vertexShader: LINE_VS,
        fragmentShader: LINE_FS,
        transparent: true,
        depthWrite: false,
        side: DoubleSide,
      }),
      5.2,
    )

    // trazos: un cuadrilátero (x a lo largo, de la cabeza a la cola; y a lo ancho)
    const q = new InstancedBufferGeometry()
    q.setAttribute('position', new BufferAttribute(new Float32Array([0, -1, 0, 1, -1, 0, 1, 1, 0, 0, 1, 0]), 3))
    q.setIndex([0, 1, 2, 0, 2, 3])
    q.setAttribute('iPos', new InstancedBufferAttribute(this.sPos, 4))
    q.setAttribute('iTail', new InstancedBufferAttribute(this.sTail, 4))
    q.setAttribute('iCol', new InstancedBufferAttribute(this.sCol, 3))
    q.instanceCount = 0
    this.stGeo = q
    this.addTwoPass(q, (lit) =>
      new ShaderMaterial({
        uniforms: { light: { value: lit ? this.light : new Vector3(1, 1, 1) }, uPx: pixelScale },
        vertexShader: STREAK_VS,
        fragmentShader: STREAK_FS,
        transparent: true,
        depthWrite: false,
        side: DoubleSide,
      }),
      6,
    )

    scene.add(this.root)
    this.ptr = new ThermalPointer()
  }

  /** Dos pasadas (render/Graphics.ts): albedo donde hay terreno, luz donde ya está iluminado. */
  private addTwoPass(geo: InstancedBufferGeometry, make: (lit: boolean) => ShaderMaterial, order: number): void {
    for (const lit of [false, true]) {
      const m = make(lit)
      if (lit) overlayLightPass(m)
      else overlayAlbedoPass(m)
      const mesh = hideWhenEmpty(new Mesh(geo, m))
      mesh.frustumCulled = false
      mesh.renderOrder = order + (lit ? 0.5 : 0)
      mesh.layers.set(OVERLAY_LAYER)
      this.root.add(mesh)
    }
  }

  /** Radiancia por unidad de albedo del sol y el cielo (WaterFx.updateLight). */
  private updateLight(): void {
    const { sun, sky } = this.lights
    const sunDir = _v.copy(sun.position).sub(sun.target.position).normalize()
    const k = sun.intensity * Math.max(0, 0.35 + 0.65 * sunDir.y) * 0.6
    const irr = new Vector3()
    sky.sh.getIrradianceAt(_v.set(0, 1, 0), irr)
    this.light
      .set(sun.color.r * k, sun.color.g * k, sun.color.b * k)
      .addScaledVector(irr, sky.intensity)
      .multiplyScalar(1 / Math.PI)
  }

  update(dt: number, f: ThermalAidFrame): void {
    const on = f.active && f.level !== 'off' && Boolean(f.field && f.world)
    if (!on) {
      this.ptr.update(dt, f, null)
      this.lastSim = NaN
      this.hGeo.instanceCount = 0
      this.lGeo.instanceCount = 0
      this.lines.length = 0
      this.lineQueue.length = 0
      this.stGeo.instanceCount = 0
      this.cols.length = 0
      this.byId.clear()
      this.alive.fill(0)
      this.refresh = 0
      return
    }
    this.clock += dt
    const field = f.field!
    const tf = field.thermals
    this.tf = tf
    this.updateLight()
    if (tf) {
      this.colUniforms.uZi.value = tf.zi
      this.colUniforms.uWstar.value = tf.wstar
      this.colUniforms.uZtop.value = tf.ztop ?? tf.zi
      const ln = this.colUniforms.uLean.value
      for (let k = 0; k <= LEAN_N; k++) ln[k].set(tf.lean ? tf.lean[2 * k] : 0, tf.lean ? tf.lean[2 * k + 1] : 0)
    }
    this.updateColumns(dt, f, tf)
    const learner = f.level === 'learner'
    this.writeHelices(dt, f, learner)
    if (learner) this.updateLines(dt, f)
    else {
      this.lGeo.instanceCount = 0
      this.lines.length = 0
      this.lineQueue.length = 0
    }
    if (learner) this.updateStreaks(dt, f, tf)
    else this.stGeo.instanceCount = 0
    // (la marca de la térmica, solo en el nivel de pistas: en el de aprendiz el aire ya está dibujado)
    this.ptr.update(dt, f, !learner && f.hud && f.flying ? this.pickTarget(f, tf) : null)
  }

  /**
   * La térmica que señalaría un instructor a la altura del aparato: la que más deja subir virando en ella
   * (el aire a `CIRCLE_R` de su eje, con su fase de vida, su suelo y la descendencia del entorno, menos lo
   * que cae un velero virando) entre 1 + distancia/800 m; la señalada solo cambia si otra es claramente
   * mejor (un 40 %). Siempre hay una mientras haya alguna a la vista, aunque no dé para subir.
   */
  private pickTarget(f: ThermalAidFrame, tf: ThermalField | null): PointerTarget | null {
    if (!tf) return null
    const p = f.pos
    const ztop = tf.ztop ?? tf.zi
    let best: PointerTarget | null = null
    let bestScore = 0
    let bestId = -1
    let cur: PointerTarget | null = null
    let curScore = 0
    for (const c of this.cols) {
      if (c.vis < 0.3) continue
      // a la altura del aparato (si va por encima del techo, el techo)
      const z = Math.min(0.85 * ztop, Math.max(40, p.y - c.groundY))
      thermalLean(tf, z, _lean)
      const ax = c.wx + _lean.e
      const az = c.wz - _lean.n
      const d = Math.hypot(ax - p.x, az - p.z)
      if (d > 6000) continue
      // (el perfil es redondo: el aire a ese radio es el de toda la vuelta)
      const air = thermalW(tf, colInfo(c), CIRCLE_R, z, 1) - this.hUniforms.uEnv.value * allenProfile(tf.zi, tf.wstar, z, ztop).wMean
      if (air <= 0) continue
      const score = air / (1 + d / 800)
      const tg = { x: ax, y: c.groundY + z, z: az, dist: d, w: air - CIRCLE_SINK }
      if (c.id === this.ptrId) {
        cur = tg
        curScore = score
      }
      if (score > bestScore) {
        best = tg
        bestScore = score
        bestId = c.id
      }
    }
    if (cur && curScore > bestScore / 1.4) return cur
    this.ptrId = bestId
    return best
  }

  // --- térmicas a la vista --------------------------------------------------

  private updateColumns(dt: number, f: ThermalAidFrame, tf: ThermalField | null): void {
    // deriva con el viento entre consultas, con el reloj del aire; y las correcciones de la última consulta
    // entran repartidas (~1 s): una térmica nunca da un salto
    const ds = this.lastSim === this.lastSim ? Math.min(5, Math.max(0, (f.simMs - this.lastSim) / 1000)) : 0
    this.lastSim = f.simMs
    const k = Math.min(1, dt * 2.5)
    for (const c of this.cols) {
      if (tf) {
        c.wx += tf.vE * ds
        c.wz -= tf.vN * ds
      }
      c.wx += c.cx * k
      c.wz += c.cz * k
      c.groundY += c.cy * k
      c.cx -= c.cx * k
      c.cz -= c.cz * k
      c.cy -= c.cy * k
      c.rk += (c.rkT - c.rk) * k
      c.frac = Math.min(1, c.frac + ds / c.period)
    }
    this.refresh -= dt
    if (this.refresh <= 0) {
      // una vez las de alrededor, otra un sector lejano (cada 0,25 s)
      this.refresh = 0.25
      const cam = f.camera.position
      const k = this.refreshN++
      const q = this.q.copy(cam)
      let R = NEAR_DIST
      if (k % 2) {
        const a = (((k >> 1) % RING_N) / RING_N) * TAU
        q.x += Math.sin(a) * RING_AT
        q.z -= Math.cos(a) * RING_AT
        R = RING_R
        // (a la altura del suelo: si allí no hay relieve cargado, la consulta toma el suelo de su punto, y con
        // la altura de la cámara las térmicas saldrían del aire)
        const w = f.world!
        if (w.sampleGround(q.x, q.z, cam.y, _gs)) q.y = _gs.y
        else if (w.sampleGround(cam.x, cam.z, cam.y, _gs)) q.y = _gs.y
      }
      const n = tf ? f.field!.thermalsNear(q, R, f.simMs, this.views, MAX_COLS) : 0
      // lo que estaba en el disco consultado y ya no sale, se va (si la lista se ha llenado, lo que queda más
      // lejos de la última no se ha mirado: sigue como estaba); y lo que queda ya muy lejos de la cámara
      // De un sector lejano solo cuenta lo que queda fuera de las de alrededor (ahí manda la consulta cercana:
      // el suelo de cada consulta difiere unos metros) y solo las fuertes (las únicas que se dibujan de lejos)
      const ring = R === RING_R
      const inNear = (x: number, z: number, m: number) => Math.hypot(x - cam.x, z - cam.z) < NEAR_DIST - m
      const reach = n === MAX_COLS ? Math.hypot(this.views[n - 1].wx - q.x, this.views[n - 1].wz - q.z) - 100 : R
      for (const c of this.cols) {
        const dq = Math.hypot(c.wx - q.x, c.wz - q.z)
        if ((dq < reach && !(ring && inNear(c.wx, c.wz, 0))) || Math.hypot(c.wx - cam.x, c.wz - cam.z) > COL_DIST) c.seen = false
      }
      for (let k = 0; k < n; k++) {
        const v = this.views[k]
        if (ring && (inNear(v.wx, v.wz, 300) || v.strength * v.q < FAR_MIN_S)) continue
        let c = this.byId.get(v.id)
        if (!c) {
          c = { id: v.id, wx: v.wx, wz: v.wz, groundY: v.groundY, s: 0, sT: 0, rk: v.rk, frac: 0, vis: 0, hw: 0, ph: new Float32Array(HELIX_PER), period: v.period, seen: true, e: v.e, n: v.n, cx: 0, cz: 0, cy: 0, rkT: v.rk }
          this.byId.set(v.id, c)
          this.cols.push(c)
        }
        c.seen = true
        // (lo que difiere de lo dibujado se corrige poco a poco; el suelo cambia al llegar la rejilla fina)
        c.cx = v.wx - c.wx
        c.cz = v.wz - c.wz
        c.cy = v.groundY - c.groundY
        c.rkT = v.rk
        if (c.vis <= 0) {
          c.wx = v.wx
          c.wz = v.wz
          c.groundY = v.groundY
          c.rk = v.rk
          c.cx = c.cz = c.cy = 0
        }
        c.sT = v.strength * v.q
        if (c.vis <= 0) c.s = c.sT
        c.frac = v.frac
        c.period = v.period
        c.e = v.e
        c.n = v.n
      }
    }
    for (let k = this.cols.length - 1; k >= 0; k--) {
      const c = this.cols[k]
      c.s += (c.sT - c.s) * Math.min(1, dt * 1.5)
      c.vis = Math.min(1, Math.max(0, c.vis + (c.seen ? dt : -dt) / 2))
      if (!c.seen && c.vis <= 0) {
        this.byId.delete(c.id)
        this.cols.splice(k, 1)
      }
    }
  }

  private writeHelices(dt: number, f: ThermalAidFrame, learner: boolean): void {
    const tf = this.tf
    if (!learner || !tf) {
      this.hGeo.instanceCount = 0
      return
    }
    this.hUniforms.uTime.value = this.clock
    // descendencia del entorno (la de sampleThermals, con el radio de media altura)
    const ztop = tf.ztop ?? tf.zi
    const r2m = allenProfile(tf.zi, tf.wstar, 0.5 * tf.zi, ztop).r2
    const frac = Math.min(0.5, (Math.PI * r2m * r2m * tf.fill * 0.8) / (THERMAL_CELL * THERMAL_CELL))
    this.hUniforms.uEnv.value = (frac / (1 - frac)) * tf.gate
    const cam = f.camera.position
    // llevan hélices las que están dentro de su alcance (`helixReach`: cuanto más fuerte, de más lejos); si
    // hay más de HELIX_COLS, las que están más dentro de él. Las que ya están tienen algo de ventaja (no se
    // alternan) y al entrar o salir del grupo se funden en ~2 s
    const ranked = this.cols
      .filter((c) => c.vis > 0.01)
      .map((c) => {
        const d = Math.hypot(c.wx - cam.x, c.wz - cam.z)
        const reach = helixReach(c.s)
        const ok = c.s >= 0.1 && d <= reach
        const keep = c.hw > 0.5 ? 0.85 : 1
        return { c, d, reach, e: ok ? (d / reach) * keep : Infinity, want: false }
      })
      .sort((a, b) => a.e - b.e)
    for (let k = 0; k < Math.min(HELIX_COLS, ranked.length); k++) ranked[k].want = ranked[k].e < Infinity
    for (const o of ranked) o.c.hw = Math.min(1, Math.max(0, o.c.hw + (o.want ? dt : -dt) / 2))
    // (las que entran o salen caben también: hay sitio para 3 más que las elegidas)
    const near = ranked
      .filter((o) => o.c.hw > 0)
      .sort((a, b) => Number(b.want) - Number(a.want) || b.c.hw - a.c.hw)
      .slice(0, Math.floor(MAX_HELIX / HELIX_PER))
    // del suelo a donde acaba la ascendencia (0,9·ztop; lo que hay en cada fase de su vida, el sombreador)
    const H = 0.9 * ztop
    let n = 0
    for (const { c, d, reach } of near) {
      const vis = c.vis * c.hw * (1 - smooth(0.7 * reach, reach, d)) * smooth(0.1, 0.4, c.s)
      if (vis <= 0.01) continue
      const turn = hash01(c.id, 91) < 0.5 ? 1 : -1
      const info = colInfo(c)
      // los trazos corren a lo que sube el aire a una altura donde hay térmica en esta fase de su vida
      // (a media capa, o dentro de lo que ya ha subido o de la burbuja que queda al morir)
      const top = (c.frac / 0.3) * 1.3
      const bot = ((c.frac - 0.7) / 0.3) * 1.3 - 0.3
      const zMid = Math.min(0.85 * ztop, Math.max(0.03 * tf.zi, Math.min(Math.max(0.45, bot + 0.35), top - 0.2) * tf.zi))
      const pMid = allenProfile(tf.zi, tf.wstar, zMid, ztop)
      const r2Mid = pMid.r2
      const envMid = this.hUniforms.uEnv.value * pMid.wMean
      for (let h = 0; h < HELIX_PER; h++) {
        const warm = h < HELIX_WARM
        const rf = warm ? 0.18 + (0.8 * (h + hash01(c.id, h + 40))) / HELIX_WARM : 1.2 + (0.6 * (h - HELIX_WARM + hash01(c.id, h + 40))) / (HELIX_PER - HELIX_WARM)
        const o = n * 4
        this.hBase[o] = c.wx
        this.hBase[o + 1] = c.groundY - 10
        this.hBase[o + 2] = c.wz
        this.hBase[o + 3] = H
        this.hShape[o] = rf
        this.hShape[o + 1] = hash01(c.id, h + 60) * Math.PI * 2
        // una de cada tres gira al revés: se cruzan con las demás como hilos trenzados
        this.hShape[o + 2] = (h % 3 === 2 ? -turn : turn) * (120 + 140 * hash01(c.id, h + 80))
        this.hShape[o + 3] = c.s
        this.hMore[o] = c.rk
        this.hMore[o + 1] = vis * (warm ? 1 : 0.8)
        // los trazos corren a lo que sube (o baja) el aire en esa cinta a media altura: se acumula
        const w = thermalW(tf, info, Math.min(THERMAL_RMAX, r2Mid * c.rk) * rf, zMid, 1) - envMid
        c.ph[h] += w * dt
        this.hMore[o + 2] = c.ph[h]
        this.hMore[o + 3] = c.frac
        n++
      }
    }
    this.hGeo.instanceCount = n
    for (const k of ['hBase', 'hShape', 'hMore']) (this.hGeo.getAttribute(k) as InstancedBufferAttribute).needsUpdate = true
  }

  // --- líneas de corriente de ladera ---------------------------------------

  private updateLines(dt: number, f: ThermalAidFrame): void {
    const cam = f.camera.position
    const now = this.clock
    this.hUniforms.uTime.value = now
    const before = this.lines.length
    this.lines = this.lines.filter((l) => now < l.dies && (l.pts[0] - cam.x) ** 2 + (l.pts[2] - cam.z) ** 2 < 4500 * 4500)
    if (this.lines.length !== before) this.linesDirty = true
    // una traza por fotograma como mucho (cada una cuesta ~0,15 ms): primero las vecinas pendientes
    this.traceT -= dt
    const wind = Math.hypot(f.wind.x, f.wind.z)
    if (this.lineQueue.length && this.lines.length < MAX_LINES) {
      const z = this.lineQueue.pop()!
      const y = this.lineQueue.pop()!
      const x = this.lineQueue.pop()!
      _v.set(x, y, z)
      const m = f.field!.traceStream(_v, f.simMs, LINE_PTS, 45, this.trace2)
      if (m > 8) this.pushLine(this.trace2, m, now, this.queueLife + Math.random() * 3, wind)
    } else if (this.traceT <= 0 && this.lines.length < MAX_LINES - 5 && wind > 2 && f.world) {
      // una línea nueva: se traza desde barlovento de un punto cercano y se queda solo si pasa por
      // ascendencia o descendencia de ladera
      this.traceT = 0.12
      const a = Math.random() * Math.PI * 2
      const r = 2200 * Math.sqrt(Math.random())
      const ux = f.wind.x / wind
      const uz = f.wind.z / wind
      const x = f.pos.x + Math.cos(a) * r - ux * 900
      const z = f.pos.z + Math.sin(a) * r - uz * 900
      if (f.world.sampleGround(x, z, f.pos.y, _gs)) {
        _v.set(x, _gs.y + 30 + Math.random() * 220, z)
        const n = f.field!.traceStream(_v, f.simMs, LINE_PTS, 45, this.trace)
        let slope = 0
        for (let k = 0; k < n; k++) slope = Math.max(slope, Math.abs(this.trace[k * 5 + 4]))
        if (n > 8 && slope > 0.7) {
          // un haz: la línea y cuatro vecinas (a los lados y por encima), como hilos de humo
          const life = 25 + 15 * Math.random()
          this.pushLine(this.trace, n, now, life, wind)
          this.queueLife = life
          const y0 = this.trace[1]
          for (const [side, up] of [[-45, 0], [45, 0], [-20, 35], [20, -25]]) this.lineQueue.push(x - uz * side, y0 + up, z + ux * side)
        }
      }
    }
    if (!this.linesDirty) return
    this.linesDirty = false
    let m = 0
    for (const l of this.lines) {
      let s = 0
      for (let k = 0; k + 1 < l.n; k++) {
        const o = k * 5
        const dx = l.pts[o + 5] - l.pts[o]
        const dy = l.pts[o + 6] - l.pts[o + 1]
        const dz = l.pts[o + 7] - l.pts[o + 2]
        const q = m * 4
        this.lA[q] = l.pts[o]
        this.lA[q + 1] = l.pts[o + 1]
        this.lA[q + 2] = l.pts[o + 2]
        this.lA[q + 3] = s
        s += Math.sqrt(dx * dx + dy * dy + dz * dz)
        this.lB[q] = l.pts[o + 5]
        this.lB[q + 1] = l.pts[o + 6]
        this.lB[q + 2] = l.pts[o + 7]
        this.lB[q + 3] = s
        this.lM[q] = l.pts[o + 3]
        this.lM[q + 1] = l.pts[o + 8]
        // los extremos de la línea, suaves
        this.lM[q + 2] = Math.min(1, k / 4, (l.n - 2 - k) / 4)
        this.lM[q + 3] = l.speed
        this.lT[m * 2] = l.born
        this.lT[m * 2 + 1] = l.dies
        m++
      }
    }
    this.lGeo.instanceCount = m
    for (const k of ['lA', 'lB', 'lM', 'lT']) {
      const at = this.lGeo.getAttribute(k) as InstancedBufferAttribute
      // solo lo escrito
      at.clearUpdateRanges()
      at.addUpdateRange(0, m * at.itemSize)
      at.needsUpdate = true
    }
  }

  private pushLine(pts: Float32Array, n: number, now: number, life: number, speed: number): void {
    this.lines.push({ pts: pts.slice(0, n * 5), n, born: now, dies: now + life, speed })
    this.linesDirty = true
  }

  // --- trazos de aire --------------------------------------------------------

  private updateStreaks(dt: number, f: ThermalAidFrame, tf: ThermalField | null): void {
    this.frame++
    const cam = f.camera.position
    const field = f.field!
    const world = f.world!
    // cuántos hay de cada clase
    let nTh = 0
    let nFree = 0
    for (let j = 0; j < MAX_STREAKS; j++) {
      if (!this.alive[j]) continue
      if (this.owner[j] >= 0) nTh++
      else nFree++
    }
    // térmicas cercanas para los trazos (las 4 más cercanas: las hélices ya las dibujan)
    const near: Col[] = []
    if (tf) {
      for (const c of this.cols) {
        if (c.vis < 0.3 || c.s < 0.15) continue
        if (Math.hypot(c.wx - cam.x, c.wz - cam.z) < THERMAL_STREAK_DIST) near.push(c)
      }
      near.sort((a, b) => Math.hypot(a.wx - cam.x, a.wz - cam.z) - Math.hypot(b.wx - cam.x, b.wz - cam.z))
      near.length = Math.min(near.length, 4)
    }
    const thTarget = near.length * 45
    // nacen unos pocos por fotograma
    let budget = SAMPLES_PER_FRAME
    for (let spawn = 0; spawn < 10 && tf && near.length && nTh < thTarget; spawn++) {
      const j = this.freeSlot()
      if (j < 0) break
      const c = near[Math.floor(Math.random() * near.length)]
      this.spawnThermal(j, c, tf, cam.y)
      nTh++
    }
    for (let spawn = 0; spawn < 4 && budget > 0 && nFree < FREE_MAX; spawn++) {
      const j = this.freeSlot()
      if (j < 0) break
      budget--
      if (this.spawnFree(j, f, world, field)) nFree++
    }
    // movimiento
    const t = f.simMs
    let n = 0
    for (let j = 0; j < MAX_STREAKS; j++) {
      if (!this.alive[j]) continue
      this.age[j] += dt
      if (this.age[j] >= this.life[j]) {
        this.alive[j] = 0
        continue
      }
      const o = j * 3
      let fade = 1
      if (this.owner[j] >= 0) {
        const c = this.byId.get(this.owner[j])
        if (!c || !tf) {
          this.life[j] = Math.min(this.life[j], this.age[j] + 1)
          fade = 0.5
        }
        if (c && tf) {
          const z = this.p[o + 1] - c.groundY
          const r = Math.sqrt(this.rel[j * 2] * this.rel[j * 2] + this.rel[j * 2 + 1] * this.rel[j * 2 + 1])
          // (el perfil, uno de cada cuatro fotogramas por trazo: el aire cambia despacio)
          const w = (j + this.frame) % 4 === 0 || this.wv[j] !== this.wv[j] ? thermalW(tf, colInfo(c), r, z, 1) : this.wv[j]
          // entra por abajo, sale por arriba (continuidad: la masa que sube se renueva)
          const zr = z / tf.zi
          const vr = (zr < 0.25 ? -0.25 * (1 - zr / 0.25) : zr > 0.7 ? 0.3 * ((zr - 0.7) / 0.2) : 0) * Math.max(0, w)
          if (r > 0.1) {
            this.rel[j * 2] += (this.rel[j * 2] / r) * vr * dt
            this.rel[j * 2 + 1] += (this.rel[j * 2 + 1] / r) * vr * dt
          }
          thermalLean(tf, z, _lean)
          this.p[o] = c.wx + _lean.e + this.rel[j * 2]
          this.p[o + 2] = c.wz - _lean.n + this.rel[j * 2 + 1]
          this.p[o + 1] += w * dt
          this.vel[o] = tf.vE + (r > 0.1 ? (this.rel[j * 2] / r) * vr : 0)
          this.vel[o + 1] = w
          this.vel[o + 2] = -tf.vN + (r > 0.1 ? (this.rel[j * 2 + 1] / r) * vr : 0)
          this.wv[j] = w
          if (z >= 0.9 * (tf.ztop ?? tf.zi) || z < 0 || lifeAt(c.frac, zr) < 0.1) this.life[j] = Math.min(this.life[j], this.age[j] + 0.8)
        }
      } else {
        // suelto: con el viento que se muestreó; se vuelve a muestrear de vez en cuando
        this.p[o] += this.vel[o] * dt
        this.p[o + 1] += this.vel[o + 1] * dt
        this.p[o + 2] += this.vel[o + 2] * dt
        this.agl[j] += this.vel[o + 1] * dt
        if (this.clock >= this.nextSample[j] && budget > 0) {
          budget--
          this.sampleFree(j, world, field, t)
        }
        if (this.agl[j] < 2) this.life[j] = Math.min(this.life[j], this.age[j] + 0.5)
        const dx = this.p[o] - cam.x
        const dz = this.p[o + 2] - cam.z
        if (dx * dx + dz * dz > FREE_RADIUS * FREE_RADIUS * 1.6) this.alive[j] = 0
      }
      // escribir
      const a = this.age[j]
      const L = this.life[j]
      const env = Math.min(1, a / 1.2) * Math.min(1, (L - a) / 1.2)
      const w = this.wv[j]
      const aw = Math.abs(w)
      // lo que apenas sube o baja: un trazo blanco tenue, solo para ver hacia dónde va el viento
      let alpha = (0.25 + 0.55 * smooth(0.25, 1.2, aw)) * env * fade
      const ex = this.p[o] - cam.x
      const ey = this.p[o + 1] - cam.y
      const ez = this.p[o + 2] - cam.z
      const dc = Math.sqrt(ex * ex + ey * ey + ez * ez)
      alpha *= smooth(6, 25, dc) * (1 - smooth(1400, 2200, dc))
      if (alpha <= 0.01) continue
      liftColor(w, _c)
      const neutral = 1 - smooth(0.2, 0.6, aw)
      const q4 = n * 4
      const q3 = n * 3
      this.sPos[q4] = this.p[o]
      this.sPos[q4 + 1] = this.p[o + 1]
      this.sPos[q4 + 2] = this.p[o + 2]
      this.sPos[q4 + 3] = 0.5
      // la cola: lo que recorre en 3 s (entre 4 y 25 m)
      const sp = Math.sqrt(this.vel[o] * this.vel[o] + this.vel[o + 1] * this.vel[o + 1] + this.vel[o + 2] * this.vel[o + 2])
      const len = sp > 0.01 ? Math.min(25, Math.max(4, sp * 3)) / sp : 0
      this.sTail[q4] = this.vel[o] * len
      this.sTail[q4 + 1] = this.vel[o + 1] * len
      this.sTail[q4 + 2] = this.vel[o + 2] * len
      this.sTail[q4 + 3] = alpha
      this.sCol[q3] = _c[0] + (0.92 - _c[0]) * neutral
      this.sCol[q3 + 1] = _c[1] + (0.94 - _c[1]) * neutral
      this.sCol[q3 + 2] = _c[2] + (0.96 - _c[2]) * neutral
      n++
    }
    this.stGeo.instanceCount = n
    for (const k of ['iPos', 'iTail', 'iCol']) (this.stGeo.getAttribute(k) as InstancedBufferAttribute).needsUpdate = true
  }

  private freeSlot(): number {
    for (let k = 0; k < MAX_STREAKS; k++) {
      const j = (this.cursor + k) % MAX_STREAKS
      if (!this.alive[j]) {
        this.cursor = (j + 1) % MAX_STREAKS
        return j
      }
    }
    return -1
  }
  private cursor = 0

  private spawnThermal(j: number, c: Col, tf: ThermalField, camY: number): void {
    // la mitad cerca de la altura de la cámara, el resto a lo largo de toda la térmica
    const ztop = tf.ztop ?? tf.zi
    const top = 0.88 * ztop
    const zc = camY - c.groundY
    // (solo donde hay térmica en esta fase de su vida: unos intentos)
    let z = 15
    for (let k = 0; k < 4; k++) {
      z = Math.random() < 0.6 && zc > 20 && zc < top ? Math.min(top, Math.max(15, zc + (Math.random() - 0.5) * 500)) : 15 + Math.random() * (top - 15)
      if (lifeAt(c.frac, z / tf.zi) > 0.3) break
    }
    const r2 = Math.min(THERMAL_RMAX, allenProfile(tf.zi, tf.wstar, z, ztop).r2 * c.rk)
    // núcleo y borde; uno de cada cinco en el anillo de descendencia de la mitad alta
    const ring = z > 0.5 * tf.zi && Math.random() < 0.25
    const r = ring ? r2 * (1.1 + 0.7 * Math.random()) : r2 * 1.15 * Math.sqrt(Math.random())
    const a = Math.random() * Math.PI * 2
    const o = j * 3
    this.rel[j * 2] = Math.cos(a) * r
    this.rel[j * 2 + 1] = Math.sin(a) * r
    thermalLean(tf, z, _lean)
    this.p[o] = c.wx + _lean.e + this.rel[j * 2]
    this.p[o + 1] = c.groundY + z
    this.p[o + 2] = c.wz - _lean.n + this.rel[j * 2 + 1]
    this.vel[o] = tf.vE
    this.vel[o + 1] = 0
    this.vel[o + 2] = -tf.vN
    this.wv[j] = NaN // (se calcula en el primer fotograma)
    this.owner[j] = c.id
    this.age[j] = 0
    this.life[j] = 7 + 6 * Math.random()
    this.alive[j] = 1
  }

  /** Un trazo suelto alrededor del aparato, con el aire completo del sitio. */
  private spawnFree(j: number, f: ThermalAidFrame, world: World, field: WindField): boolean {
    const a = Math.random() * Math.PI * 2
    const r = FREE_RADIUS * Math.sqrt(Math.random())
    const x = f.pos.x + Math.cos(a) * r
    const z = f.pos.z + Math.sin(a) * r
    if (!world.sampleGround(x, z, f.pos.y, _gs)) return false
    // altura: sobre todo cerca del suelo y de la del aparato
    const acAgl = f.pos.y - _gs.y
    const top = Math.max(200, Math.min(1500, acAgl + 300))
    const agl = Math.random() < 0.5 ? 10 + Math.random() * Math.min(top, 350) : Math.max(10, acAgl + (Math.random() - 0.5) * 400)
    const o = j * 3
    this.p[o] = x
    this.p[o + 1] = _gs.y + agl
    this.p[o + 2] = z
    this.agl[j] = agl
    this.owner[j] = -1
    this.age[j] = 0
    this.life[j] = 6 + 5 * Math.random()
    this.alive[j] = 1
    this.sampleFree(j, world, field, f.simMs)
    // el aire que ni sube ni baja interesa menos: se queda uno de cada tres
    if (Math.abs(this.wv[j]) < 0.3 && Math.random() < 0.66) {
      this.alive[j] = 0
      return false
    }
    return true
  }

  private sampleFree(j: number, _world: World, field: WindField, simMs: number): void {
    const o = j * 3
    _v.set(this.p[o], this.p[o + 1], this.p[o + 2])
    const s = field.sampleAt(_v, Math.max(1, this.agl[j]), simMs)
    this.nextSample[j] = this.clock + 0.8 + 0.6 * Math.random()
    if (!s) return
    this.vel[o] = s.e
    this.vel[o + 1] = s.up
    this.vel[o + 2] = -s.n
    this.wv[j] = s.up
  }

  /** Re-centrado del mundo: todo lo que hay se mueve con él. */
  rebase(m: Matrix4): void {
    for (const c of this.cols) {
      _v.set(c.wx, c.groundY, c.wz).applyMatrix4(m)
      c.wx = _v.x
      c.groundY = _v.y
      c.wz = _v.z
    }
    for (let j = 0; j < MAX_STREAKS; j++) {
      if (!this.alive[j]) continue
      _v.fromArray(this.p, j * 3).applyMatrix4(m).toArray(this.p, j * 3)
    }
    for (const l of this.lines) {
      for (let k = 0; k < l.n; k++) {
        _v.fromArray(l.pts, k * 5).applyMatrix4(m)
        l.pts[k * 5] = _v.x
        l.pts[k * 5 + 1] = _v.y
        l.pts[k * 5 + 2] = _v.z
      }
    }
    this.linesDirty = true
    this.refresh = 0
    this.ptr.rebase(m)
  }

  dispose(): void {
    this.root.removeFromParent()
    this.ptr.dispose()
  }
}

const _gs = { y: 0, normal: new Vector3() }
const _lean = { e: 0, n: 0 }
const _info = { x: 0, y: 0, strength: 0, rk: 1, frac: 0, period: 1, id: 0 }
function colInfo(c: Col): typeof _info {
  _info.strength = c.s
  _info.rk = c.rk
  _info.frac = c.frac
  return _info
}

function smooth(a: number, b: number, x: number): number {
  const t = Math.min(1, Math.max(0, (x - a) / (b - a)))
  return t * t * (3 - 2 * t)
}

function hash01(a: number, b: number): number {
  let h = Math.imul(a | 0, 0x9e3779b1) ^ Math.imul(b + 1, 0x85ebca6b)
  h ^= h >>> 15
  h = Math.imul(h, 0x2c1b3c6d)
  h ^= h >>> 12
  return (h >>> 0) / 4294967296
}

// ---------------------------------------------------------------------------
// Pista de térmica (nivel «pistas»): una marca como la de los amigos en el vuelo con amigos
// ---------------------------------------------------------------------------

/** La térmica señalada: su eje a la altura del aparato (mundo), a qué distancia (m) y cuánto sube ahí (m/s). */
interface PointerTarget {
  x: number
  y: number
  z: number
  dist: number
  /** lo que se subiría virando en ella (m/s; negativo: no da para subir) */
  w: number
}

/**
 * La vuelta de un velero en térmica: 40° de alabeo a 85 km/h son ~65 m de radio, y el ASK 21 cae ahí
 * ~1 m/s (banco tools/glider-thermal.ts: 0,89 a 35°, 1,11 a 45°). La marca dice lo que se subiría así.
 */
const CIRCLE_R = 65
const CIRCLE_SINK = 1.0

const TAU = Math.PI * 2

const ARROW_SVG =
  '<svg viewBox="-12 -12 24 24" aria-hidden="true" style="display:block;width:100%;height:100%"><path d="M10 0 L-7 -8 L-3 0 L-7 8 Z" fill="currentColor" stroke="rgba(0,0,0,0.75)" stroke-width="1.6" stroke-linejoin="round"/></svg>'

const BOX =
  'position:absolute;left:0;top:0;display:flex;flex-direction:column;align-items:center;padding:2px 8px 3px;' +
  'background:rgba(8,10,12,0.58);white-space:nowrap;text-shadow:0 1px 3px rgba(0,0,0,0.9);color:#fff;'
const NAME = 'font:700 15px/1.1 var(--font-cond, Barlow, sans-serif);letter-spacing:0.02em'
const INFO = 'font:600 13px/1.1 var(--font-cond, Barlow, sans-serif);font-variant-numeric:tabular-nums;color:rgba(255,255,255,0.88)'

/**
 * Señala la térmica que señalaría un instructor (la mejor a mano: el pico a la altura del aparato entre
 * 1 + distancia/800 m, como `sampleThermals`), con una marca sobre su eje y, si queda fuera de la
 * pantalla, una flecha en el borde: lo mismo que se ve de los amigos (net/RemoteAircraft.ts). Siempre a
 * la vista mientras se vuela; se va fundiendo si no hay ninguna que merezca la pena.
 */
class ThermalPointer {
  private readonly layer: HTMLDivElement
  private readonly tag: HTMLDivElement
  private readonly tagName: HTMLElement
  private readonly tagInfo: HTMLElement
  private readonly edge: HTMLDivElement
  private readonly edgeArrow: HTMLElement
  private readonly edgeLabel: HTMLDivElement
  private readonly edgeName: HTMLElement
  private readonly edgeInfo: HTMLElement
  private edgeW = 0
  private edgeH = 0
  private alpha = 0
  /** la última señalada (se sigue mostrando mientras se funde) */
  private last: PointerTarget | null = null
  private readonly p = new Vector3()
  private readonly c = new Vector3()

  constructor() {
    const layer = document.createElement('div')
    layer.id = 'thermal-pointer'
    layer.style.cssText = 'position:fixed;inset:0;pointer-events:none;overflow:hidden;z-index:4;display:none'
    const box = (): [HTMLDivElement, HTMLElement, HTMLElement] => {
      const d = document.createElement('div')
      d.style.cssText = BOX
      const b = document.createElement('b')
      b.style.cssText = NAME
      const i = document.createElement('span')
      i.style.cssText = INFO
      d.append(b, i)
      return [d, b, i]
    }
    ;[this.tag, this.tagName, this.tagInfo] = box()
    this.tag.style.willChange = 'transform'
    // el piquito de abajo, hacia el eje
    const tip = document.createElement('i')
    tip.style.cssText =
      'position:absolute;left:50%;bottom:-5px;margin-left:-4px;border:4px solid transparent;border-top-color:rgba(8,10,12,0.58);border-bottom:0'
    this.tag.append(tip)
    this.edge = document.createElement('div')
    this.edge.style.cssText = 'position:absolute;left:0;top:0;width:0;height:0;will-change:transform'
    this.edgeArrow = document.createElement('i')
    this.edgeArrow.style.cssText = 'position:absolute;left:0;top:0;width:26px;height:26px;display:block;filter:drop-shadow(0 0 4px rgba(0,0,0,0.55))'
    this.edgeArrow.innerHTML = ARROW_SVG
    ;[this.edgeLabel, this.edgeName, this.edgeInfo] = box()
    this.edge.append(this.edgeArrow, this.edgeLabel)
    layer.append(this.tag, this.edge)
    document.body.appendChild(layer)
    this.layer = layer
    this.tagName.textContent = this.edgeName.textContent = t('aid.ptr.title')
  }

  update(dt: number, f: ThermalAidFrame, tg: PointerTarget | null): void {
    this.alpha = Math.min(1, Math.max(0, this.alpha + (tg ? dt : -dt) / 0.6))
    if (tg) this.last = tg
    const show = this.alpha > 0 && this.last
    if (!show) {
      if (this.layer.style.display !== 'none') this.layer.style.display = 'none'
      return
    }
    if (this.layer.style.display !== '') this.layer.style.display = ''
    const g = this.last!
    const name = t('aid.ptr.title')
    if (this.tagName.textContent !== name) this.tagName.textContent = this.edgeName.textContent = name
    // el color de lo que sube (el de la paleta)
    liftColor(g.w, _c)
    const col = `rgb(${_c.map((v) => Math.round(255 * Math.sqrt(Math.min(1, v)))).join(',')})`
    const w = Math.round(g.w * 10) / 10
    const txt = `${fmtDistance(g.dist)} · ≈ ${w > 0 ? '+' : ''}${w.toFixed(1).replace('.', ',')} m/s`
    const op = this.alpha.toFixed(3)

    const W = window.innerWidth
    const H = window.innerHeight
    // zona útil (como Multiplayer.screenInset): bajo la barra de arriba y, con los relojes, sobre su panel
    const gauge = Math.max(92, Math.min(148, (W - 120) / 7.2))
    const L = 24
    const R = W - 24
    const T = 54
    const B = H - (f.hud ? gauge + 50 : 24)
    const cam = f.camera
    this.p.set(g.x, g.y, g.z)
    this.c.copy(this.p).applyMatrix4(cam.matrixWorldInverse) // espacio de cámara: delante = z < 0
    if (this.c.z < 0) {
      this.p.project(cam)
      const x = ((this.p.x + 1) / 2) * W
      const y = ((1 - this.p.y) / 2) * H
      if (x >= L && x <= R && y >= T && y <= B) {
        this.edge.style.display = 'none'
        this.tag.style.display = 'flex'
        this.tag.style.transform = `translate(${x.toFixed(1)}px, ${y.toFixed(1)}px) translate(-50%, -100%) translateY(-6px)`
        this.tag.style.opacity = op
        this.tagName.style.color = col
        if (this.tagInfo.textContent !== txt) this.tagInfo.textContent = txt
        return
      }
    }
    this.tag.style.display = 'none'
    // dirección en pantalla sin dividir por la profundidad (vale detrás de la cámara); justo detrás → abajo
    const e = cam.projectionMatrix.elements
    let sx = this.c.x * e[0] * (W / 2)
    let sy = -this.c.y * e[5] * (H / 2)
    const len = Math.hypot(sx, sy)
    if (len < 1e-6) {
      sx = 0
      sy = 1
    } else {
      sx /= len
      sy /= len
    }
    const cx = W / 2
    const cy = H / 2
    const kx = sx > 1e-6 ? (R - cx) / sx : sx < -1e-6 ? (L - cx) / sx : Infinity
    const ky = sy > 1e-6 ? (B - cy) / sy : sy < -1e-6 ? (T - cy) / sy : Infinity
    const k = Math.max(0, Math.min(kx, ky))
    const el = this.edge
    el.style.display = ''
    if (this.edgeInfo.textContent !== txt) {
      this.edgeInfo.textContent = txt
      this.edgeW = 0
    }
    if (!this.edgeW) {
      this.edgeW = this.edgeLabel.offsetWidth
      this.edgeH = this.edgeLabel.offsetHeight
    }
    el.style.transform = `translate(${(cx + sx * k).toFixed(1)}px, ${(cy + sy * k).toFixed(1)}px)`
    el.style.opacity = op
    this.edgeArrow.style.color = col
    this.edgeName.style.color = col
    this.edgeArrow.style.transform = `translate(-50%, -50%) rotate(${Math.atan2(sy, sx).toFixed(3)}rad)`
    // el rótulo, hacia dentro de la pantalla, sin pisar la flecha
    const d = 15 + Math.abs(sx) * (this.edgeW / 2) + Math.abs(sy) * (this.edgeH / 2)
    this.edgeLabel.style.transform = `translate(${(-sx * d).toFixed(1)}px, ${(-sy * d).toFixed(1)}px) translate(-50%, -50%)`
  }

  rebase(m: Matrix4): void {
    if (!this.last) return
    this.p.set(this.last.x, this.last.y, this.last.z).applyMatrix4(m)
    this.last.x = this.p.x
    this.last.y = this.p.y
    this.last.z = this.p.z
  }

  dispose(): void {
    this.layer.remove()
  }
}
