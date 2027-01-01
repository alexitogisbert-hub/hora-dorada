/**
 * Parches de shader compartidos por todos los materiales:
 *  - niebla con altura que se tiñe hacia el sol (hora dorada),
 *  - mapa de luz nocturna: la luz de farolas, escaparates y neones de TODA la ciudad en una textura
 *    cenital, en lugar de cientos de luces puntuales,
 *  - fachadas con habitaciones falsas en 3D tras el cristal (interior mapping),
 *  - calzada y aceras con charcos, ondas de lluvia y reflejo plano,
 *  - carrocería con escamas metálicas, polvo y gotas,
 *  - tope de luz difusa, para que en el bloom solo entren emisores y brillos especulares.
 */
import * as THREE from 'three';
import { person, type PersonKind } from './person';

export const U = {
  uSunDir: { value: new THREE.Vector3(0, 1, 0) },
  uFogSun: { value: new THREE.Color() },
  uFogSunAmt: { value: 0 },
  uNight: { value: 0 },
  uLit: { value: 0 },
  uTime: { value: 0 },
  uLightMap: { value: null as THREE.Texture | null },
  uLmRect: { value: new THREE.Vector4() },
  uNoise: { value: null as THREE.Texture | null },
  uRefl: { value: null as THREE.Texture | null },
  uReflMatrix: { value: new THREE.Matrix4() },
  uReflOn: { value: 0 },
  /** Altura del plano del espejo. */
  uReflY: { value: 0 },
  /** Detalle fino de cerca: 0 en los dos niveles más bajos. */
  uFine: { value: 1 },
  /** Suelo mojado y lluvia cayendo, 0..1. */
  uWet: { value: 0 },
  uRain: { value: 0 },
};

THREE.ShaderChunk.fog_pars_vertex = /* glsl */ `
#ifdef USE_FOG
  varying float vFogDepth;
  varying vec3 vFogRay;
#endif`;
THREE.ShaderChunk.fog_vertex = /* glsl */ `
#ifdef USE_FOG
  vFogDepth = -mvPosition.z;
  vFogRay = mvPosition.xyz * mat3(viewMatrix);
#endif`;
THREE.ShaderChunk.fog_pars_fragment = /* glsl */ `
#ifdef USE_FOG
  uniform vec3 fogColor;
  uniform float fogDensity;
  uniform vec3 uSunDir;
  uniform vec3 uFogSun;
  uniform float uFogSunAmt;
  varying float vFogDepth;
  varying vec3 vFogRay;
  float cityFog(out vec3 col) {
    float fd = length(vFogRay);
    vec3 dir = vFogRay / max(fd, 1e-4);
    float dy = vFogRay.y * 0.011;
    float hInt = abs(dy) > 0.001 ? (1.0 - exp(-dy)) / dy : 1.0;
    float od = fogDensity * fd * exp(-0.011 * max(cameraPosition.y, 0.0)) * hInt;
    float s = max(dot(dir, uSunDir), 0.0);
    col = mix(fogColor, uFogSun, clamp((pow(s, 6.0) * 0.6 + pow(s, 40.0) * 0.4) * uFogSunAmt, 0.0, 1.0));
    return (1.0 - exp(-pow(od, 1.35))) * 0.97;
  }
#endif`;
THREE.ShaderChunk.fog_fragment = /* glsl */ `
#ifdef USE_FOG
  vec3 fogCol;
  float fogFactor = cityFog(fogCol);
  gl_FragColor.rgb = mix(gl_FragColor.rgb, fogCol, fogFactor);
#endif`;

export type PatchKind = 'plain' | 'facade' | 'office' | 'shop' | 'road' | 'ground' | 'foliage' | 'night' | 'soil' | 'land' | 'sea' | 'paint' | 'trim' | 'plate' | PersonKind | 'vitrina' | 'cristal' | 'janela' | 'predio' | 'calcada';

const PARS = /* glsl */ `
uniform sampler2D uLightMap; uniform vec4 uLmRect; uniform float uNight; uniform float uLit; uniform float uTime;
uniform sampler2D uNoise; uniform float uWet; uniform float uRain; uniform float uFine;
float h12(vec2 p){ vec3 p3 = fract(vec3(p.xyx) * .1031); p3 += dot(p3, p3.yzx + 33.33); return fract((p3.x + p3.y) * p3.z); }
`;

const LIGHTMAP = /* glsl */ `
#include <emissivemap_fragment>
{
  vec3 wP = vFogRay + cameraPosition;
  vec3 wN = inverseTransformDirection(normal, viewMatrix);
  vec2 lmUv = (wP.xz + wN.xz * 1.3 - uLmRect.xy) * uLmRect.zw;
  vec3 lm = texture2D(uLightMap, lmUv).rgb;
  float hf = exp(-max(wP.y - 5.0, 0.0) * 0.3);
  float nf = 0.5 + 0.5 * max(wN.y, 0.0);
  totalEmissiveRadiance += diffuseColor.rgb * lm * (uNight * hf * nf * 2.6);
}
`;

const INTERIOR = /* glsl */ `
{
  float glass = smoothstep(0.35, 0.65, texelRoughness.r);
  if (glass > 0.01) {
    vec2 cuv = vMapUv * 8.0;
    vec2 cell = floor(cuv);
    vec2 p = fract(cuv);
    float h1 = h12(cell + 0.5);
    float h2 = h12(cell.yx * 1.7 + 9.1);
    #ifdef OFFICE
      float litKey = mix(h12(vec2(floor(cell.x / 4.0), cell.y) + 3.3), h1, 0.25);
    #else
      float litKey = h1;
    #endif
    float lit = smoothstep(0.0, 0.03, uLit - litKey);
    vec3 wN2 = inverseTransformDirection(nonPerturbedNormal, viewMatrix);
    vec3 T = normalize(vec3(wN2.z, 0.0, -wN2.x));
    vec3 V = normalize(vFogRay);
    vec3 rd = vec3(dot(V, T) / 3.2, V.y / 3.3, -dot(V, wN2) / 4.2);
    rd += vec3(1e-4);
    vec3 ro = vec3(p, 0.0);
    vec3 inv = 1.0 / rd;
    vec3 tt = max(-ro * inv, (1.0 - ro) * inv);
    float t = min(tt.x, min(tt.y, tt.z));
    vec3 hit = ro + rd * t;
    vec3 wall = mix(vec3(0.85, 0.72, 0.55), vec3(0.6, 0.7, 0.78), step(0.72, h2));
    vec3 room = wall * (0.55 + 0.35 * hit.y);
    if (tt.y < tt.x && tt.y < tt.z) room = rd.y > 0.0 ? vec3(1.0) : wall * vec3(0.4, 0.33, 0.28);
    else if (tt.z < tt.x) { // pared del fondo: muebles y cuadros
      float f = step(hit.y, 0.32 + 0.2 * h2) * step(fract(hit.x * 2.0 + h1), 0.7);
      room = mix(room, wall * 0.22, f);
      vec2 q = abs(hit.xy - vec2(0.3 + 0.4 * h2, 0.66));
      room = mix(room, vec3(0.25, 0.2, 0.3), step(q.x, 0.13) * step(q.y, 0.1));
    }
    room *= 1.15 - 0.6 * hit.z;
    float curtain = step(h2, 0.45) * (step(p.x, 0.22 + 0.25 * h1) + step(0.78 - 0.2 * h1, p.x));
    #ifndef OFFICE
      room = mix(room, wall * (0.65 + 0.15 * sin(p.x * 70.0)), clamp(curtain, 0.0, 1.0));
    #endif
    #ifdef OFFICE
      vec3 lamp = mix(vec3(1.0, 0.84, 0.6), vec3(0.7, 0.86, 1.0), step(0.7, h2));
    #else
      vec3 lamp = mix(vec3(1.0, 0.68, 0.36), vec3(1.0, 0.86, 0.66), h2);
      lamp = mix(lamp, vec3(0.35, 0.5, 1.0), step(0.95, h2));
    #endif
    totalEmissiveRadiance += glass * room * lamp * (lit * (0.3 + LITK * uNight) * (0.25 + 0.95 * pow(h12(cell + 7.7), 1.6)));
    totalEmissiveRadiance += glass * room * 0.035 * (1.0 - lit) * (1.0 - uNight);
  }
}
`;

/**
 * Cristal metido en el muro: el rayo sigue DEPTH metros hacia dentro y, si ahí ya no hay vidrio, lo que se ve es la jamba.
 * De cerca, además, el grano del revoco y el tono desigual del paño. SIZE = metros de una celda, CELLS = celdas por lado.
 */
const RECESS = (size: string, cells: string, glass: string, depth: string) => /* glsl */ `
#include <map_fragment>
float jamb = 0.0, fNear = uFine * (1.0 - smoothstep(20.0, 45.0, vFogDepth));
if (fNear > 0.0) {
  vec3 fN = inverseTransformDirection(normalize(vNormal), viewMatrix), fT = normalize(vec3(fN.z, 0.0, -fN.x)), fV = normalize(vFogRay);
  vec2 into = vec2(dot(fV, fT), fV.y) / max(0.16, -dot(fV, fN)) * ${depth} / (${size}) / ${cells};
  vec4 o0 = texture2D(roughnessMap, vMapUv), o1 = texture2D(roughnessMap, vMapUv + into);
  #define GLASS(o) ${glass}
  jamb = GLASS(o0) * (1.0 - GLASS(o1)) * fNear;
  diffuseColor.rgb = mix(diffuseColor.rgb, texture2D(map, vMapUv + into * 1.5).rgb * (into.y > 0.0 ? 0.42 : 0.7), jamb);
  float fGrain = 1.0 - smoothstep(5.0, 16.0, vFogDepth); vec3 fW = vFogRay + cameraPosition; vec2 fQ = vec2(dot(fW, fT), fW.y);
  float gr = texture2D(uNoise, fQ * 4.7).b * 0.5 + texture2D(uNoise, fQ.yx * 13.0).r * 0.5, blot = texture2D(uNoise, fQ * 0.11).g;
  diffuseColor.rgb *= mix(1.0, mix(0.86 + 0.28 * gr, 1.0, GLASS(o0)), fGrain) * mix(1.0, 0.88 + 0.24 * blot, fNear * (1.0 - GLASS(o0)));
}`;
/** De cerca el escaparate deja de ser un dibujo: el muro se abre y detrás está la vitrina (`vitrina.ts`). Tramado para que no salte; la vitrina no se recorta nunca, la tapa el muro. */
const OPEN_NEAR = 'float gone = smoothstep(32.5, 35.0, vFogDepth) + (1.0 - uFine); bool shown = gone < fract(52.9829189 * fract(dot(gl_FragCoord.xy, vec2(0.06711056, 0.00583715)))) + 0.001;';
const JAMB_ROUGH = '#include <roughnessmap_fragment>\ntexelRoughness.r *= 1.0 - jamb; roughnessFactor = mix(roughnessFactor, 0.85, jamb);';
const JAMB_METAL = '#include <metalnessmap_fragment>\nmetalnessFactor *= 1.0 - jamb;';

/** Asfalto: dos copias de la textura giradas y mezcladas a manchas para que no se vea la cuadrícula, y el árido más fino solo de cerca. */
const ASPHALT = /* glsl */ `
vec2 rwp = vFogRay.xz + cameraPosition.xz, rA = vec2(rwp.x, -rwp.y) / 2.7, rB = mat2(0.788, 0.616, -0.616, 0.788) * vec2(rwp.x, -rwp.y) / 3.7 + 0.37;
float rMix = smoothstep(0.42, 0.58, texture2D(uNoise, rwp * 0.031).b), rNear = uFine * (1.0 - smoothstep(2.5, 11.0, vFogDepth));
vec3 alb = mix(texture2D(map, rA).rgb, texture2D(map, rB).rgb, rMix), rOrm = mix(texture2D(roughnessMap, rA).rgb, texture2D(roughnessMap, rB).rgb, rMix);
alb *= 0.55 + 0.45 * rOrm.r; if (rNear > 0.0) alb *= mix(1.0, clamp(texture2D(map, rA * 3.7 + 0.13).g / 0.06, 0.5, 1.7), 0.4 * rNear);
// edad del firme: zonas más lavadas y más cerradas, a escala de decenas de metros
float age = texture2D(uNoise, rwp * 0.0043 + 0.21).g; alb *= mix(vec3(0.86, 0.87, 0.9), vec3(1.16, 1.13, 1.07), smoothstep(0.3, 0.7, age));
diffuseColor.rgb *= alb;`;
/** Losas: cada una con su tono y su brillo; alguna repuesta, y juntas con tierra y verdín. */
const SLABS = /* glsl */ `
#include <map_fragment>
vec2 rwp = vFogRay.xz + cameraPosition.xz, sg = vMapUv * 8.0; float sRow = floor(sg.y); sg.x -= mod(sRow, 2.0) < 0.5 ? 0.5 : 0.0;
vec2 sId = vec2(floor(sg.x), sRow), sf = abs(fract(sg) - 0.5); float sh = h12(sId + 3.1), sh2 = h12(sId.yx * 1.3 + 17.7), sFar = 1.0 - smoothstep(22.0, 60.0, vFogDepth);
float sNew = step(0.965, sh2) - step(sh2, 0.03); // losas repuestas: más claras o más oscuras
diffuseColor.rgb *= mix(vec3(1.0), mix(vec3(0.92, 0.92, 0.93), vec3(1.07, 1.05, 1.01), sh) * (1.0 + 0.14 * sNew), sFar);
float joint = smoothstep(0.462, 0.492, max(sf.x, sf.y)) * sFar, jn = texture2D(uNoise, rwp * 0.13).g;
diffuseColor.rgb = mix(diffuseColor.rgb, mix(vec3(0.085, 0.072, 0.055), vec3(0.04, 0.055, 0.022), smoothstep(0.52, 0.7, jn)), joint * smoothstep(0.3, 0.75, jn) * 0.75);`;

/** Suelo: manchas de humedad y charcos que crecen con la lluvia. */
/** Mosaico portugués: remiendos de otra partida de piedra y zonas pisadas más pulidas. */
const MOSAICO = /* glsl */ `
#include <map_fragment>
vec2 rwp = vFogRay.xz + cameraPosition.xz; float sh2 = texture2D(uNoise, rwp * 0.11).r, sFar = 1.0 - smoothstep(30.0, 80.0, vFogDepth);
float rem = smoothstep(0.66, 0.68, texture2D(uNoise, floor(rwp * 0.62) * 0.173).g); diffuseColor.rgb *= mix(1.0, 0.86, rem * sFar) * mix(vec3(0.94, 0.93, 0.9), vec3(1.04), sh2);`;
const GROUND_SURFACE = (road: boolean, base = road ? ASPHALT : SLABS) => /* glsl */ `
${base}
float rn1 = texture2D(uNoise, rwp * 0.0071).r;
float rn2 = texture2D(uNoise, rwp * 0.043).g;
float rn3 = texture2D(uNoise, rwp * 0.21).b;
float wetK = rn1 * ${road ? '0.55 + rn2 * 0.33 + rn3 * 0.12' : '0.3 + rn2 * 0.45 + rn3 * 0.25'};
// el agua se queda en lo llano: nada de charcos en una cuesta, en una rampa ni en el canto de un puente
vec3 gN = cross(dFdx(vFogRay), dFdy(vFogRay)); float flatK = smoothstep(0.9965, 0.9995, abs(gN.y) / max(length(gN), 1e-9));
float puddle = ${road ? 'smoothstep(0.615 - 0.13 * uWet, 0.69 - 0.1 * uWet, wetK)' : 'smoothstep(0.645 - 0.12 * uWet, 0.71 - 0.09 * uWet, wetK)'} * smoothstep(0.12, 0.55, uWet) * flatK;
float dampK = max(smoothstep(0.46, 0.66, wetK) * mix(0.14, ${road ? '1.0' : '0.7'}, smoothstep(0.0, 0.3, uWet)), uWet * 0.92);
diffuseColor.rgb *= (0.78 + 0.44 * rn2) * mix(1.0, 0.62, max(dampK * 0.8, puddle));
`;

/** Anillos de gotas sobre el agua: devuelve la pendiente (x, z). */
const RIPPLES = /* glsl */ `
vec2 ripples(vec2 p) {
  vec2 sum = vec2(0.0);
  for (int k = 0; k < 2; k++) {
    vec2 q = p * (k == 0 ? 2.6 : 4.1) + float(k) * 17.3, c = floor(q), f = fract(q) - 0.5;
    float h = h12(c + float(k) * 3.7), t = fract(uTime * 1.25 + h);
    vec2 o = f - (vec2(h12(c + 5.1), h12(c + 9.7)) - 0.5) * 0.5;
    float d = length(o), w = sin((d - t * 0.46) * 46.0) * (1.0 - smoothstep(0.0, 0.09, abs(d - t * 0.42))) * (1.0 - t);
    sum += o / max(d, 1e-3) * w * step(h12(c + floor(uTime * 1.25 + h)), 0.75);
  }
  return sum;
}`;

const REFLECTION = /* glsl */ `
if (uReflOn > 0.5) {
  vec4 rp = uReflMatrix * vec4(vFogRay + cameraPosition, 1.0);
  vec3 nW = inverseTransformDirection(normal, viewMatrix);
  vec2 ruv = clamp(rp.xy / rp.w + nW.xz * 0.05, 0.003, 0.997); // en el borde se estira lo último visible, sin franja oscura
  float gloss = 1.0 - smoothstep(0.05, 0.62, roughnessFactor);
  float spread = roughnessFactor * 0.16;
  float lod = roughnessFactor * 9.0;
  vec3 refl = vec3(0.0);
  float wsum = 0.0;
  for (int i = -2; i <= 2; i++) { // estirado vertical, como en el asfalto mojado real
    float w = 1.0 - abs(float(i)) * 0.28;
    refl += min(textureLod(uRefl, ruv + vec2(0.0, float(i) * spread * 0.5), lod).rgb, vec3(12.0)) * w;
    wsum += w;
  }
  refl /= wsum;
  float ndv = saturate(dot(normal, normalize(vViewPosition)));
  float Fr = 0.024 + 0.976 * pow(1.0 - ndv, 5.0);
  float k = gloss * (1.0 - smoothstep(0.2, 0.45, abs(vFogRay.y + cameraPosition.y - uReflY))) * REFL_K;
  outgoingLight = outgoingLight - reflectedLight.indirectSpecular * k + refl * Fr * k;
}
#include <opaque_fragment>`;

/**
 * Rodadura: una franja por calle que MULTIPLICA lo ya dibujado, sin volver a iluminar. Da a cada calle su tono, marca las
 * roderas y el aceite de los carriles y ensucia los bordes. uv = (metros al eje, metros recorridos); el color lleva
 * (media calzada y tono, eje del carril 1, eje del carril 2; en negativo si no hay bordillo) y normal.x la longitud.
 */
export const wearMaterial = () => new THREE.ShaderMaterial({
  uniforms: U as unknown as Record<string, THREE.IUniform>, transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -1, polygonOffsetUnits: -2, fog: false, toneMapped: false,
  blending: THREE.CustomBlending, blendSrc: THREE.DstColorFactor, blendDst: THREE.ZeroFactor, blendSrcAlpha: THREE.ZeroFactor, blendDstAlpha: THREE.OneFactor,
  vertexShader: 'attribute vec3 color; varying vec2 vR; varying vec3 vC, vW; varying float vL; void main(){ vR = uv; vC = color; vL = normal.x; vec4 w = modelMatrix * vec4(position, 1.0); vW = w.xyz; gl_Position = projectionMatrix * viewMatrix * w; }',
  fragmentShader: /* glsl */ `
uniform sampler2D uNoise; uniform float uWet; varying vec2 vR; varying vec3 vC, vW; varying float vL;
float bell(float x, float w) { x /= w; return exp(-x * x); }
void main() {
  float far = distance(vW, cameraPosition), k = (1.0 - smoothstep(60.0, 125.0, far)) * (1.0 - 0.55 * uWet); if (k <= 0.0) discard;
  float o = abs(vR.x), halfW = floor(vC.r) * 0.1, tone = fract(vC.r), d = min(abs(o - abs(vC.g)), vC.b > 0.0 ? abs(o - vC.b) : 99.0);
  vec3 a = texture2D(uNoise, vR * vec2(0.11, 0.017) + tone).rgb, b = texture2D(uNoise, vW.xz * 0.19).rgb;
  float ends = smoothstep(0.0, 7.0, min(vR.y, vL - vR.y));
  float rut = bell(d - 0.8, 0.3) * smoothstep(0.25, 0.7, a.r), oil = bell(d, 0.36) * smoothstep(0.3, 0.75, a.g) * (0.55 + 0.6 * b.r);
  vec3 f = vec3(mix(1.0, 0.86 + 0.28 * tone, ends)) * (1.0 + (0.14 * rut - 0.26 * oil) * ends);
  // bordes: tierra y arenilla que el tráfico barre hacia los lados, con un límite irregular
  float e = halfW - o, dust = 1.0 - smoothstep(0.05, 0.35 + 1.1 * a.b * b.g, e + (b.b - 0.5) * 0.35);
  f *= mix(vec3(1.0), vC.g < 0.0 ? vec3(1.5, 1.36, 1.12) * (0.75 + 0.5 * b.r) : vec3(0.74, 0.71, 0.66) * (0.8 + 0.45 * b.r), dust * 0.8);
  gl_FragColor = vec4(mix(vec3(1.0), f, k), 1.0);
}`,
});

/**
 * Ventana de un edificio nuevo: un solo cuadro que dibuja marcos, hojas, cortinas, persianas y la habitación de detrás.
 * La malla lleva los datos en el color de vértice: r = azar de la ventana, g = ancho / 8, b = tipo + 8 × carpintería + alto / 8.
 * Tipos: 0 corredera de dos hojas, 1 de cuatro, 2 ventanal con montante, 3 puerta de terraza, 4 persiana de enrollar, 5 basculante, 6 balcón acristalado, 7 cristal oscuro de hotel.
 */
const JANELA = /* glsl */ `
float jT = floor(vColor.b + 0.002), jW = vColor.g * 8.0, jH = (vColor.b - jT) * 8.0, jS = vColor.r, jTom = floor(jT / 8.0), jK = jT - jTom * 8.0;
vec2 jp = vUv * vec2(jW, jH), jf = max(fwidth(jp), vec2(1e-4));
float jn = jK < 0.5 ? 2.0 : jK < 1.5 ? 4.0 : jK < 2.5 ? max(2.0, floor(jW / 1.05 + 0.5)) : jK < 3.5 ? max(2.0, floor(jW / 1.35 + 0.5)) : jK < 4.5 ? 2.0 : jK < 5.5 ? 1.0 : jK < 6.5 ? max(3.0, floor(jW / 0.72 + 0.5)) : max(1.0, floor(jW / 1.6 + 0.5));
float jl = jW / jn, jhoja = floor(jp.x / jl), jh1 = h12(vec2(jS * 91.7, jS * 37.3)), jh2 = h12(vec2(jS * 53.1 + 3.0, 7.7)), jh3 = h12(vec2(jS * 17.9 + jhoja, 2.3));
#define BAR(d, w, f) (clamp(((w) * 0.5 - abs(d)) / (f) + 0.5, 0.0, 1.0) * min(1.0, (w) / (f)))
float jm = jK > 5.5 && jK < 6.5 ? 0.022 : 0.05;
float jfr = max(max(BAR(jp.x, 0.12, jf.x), BAR(jp.x - jW, 0.12, jf.x)), max(BAR(jp.y, 0.13, jf.y), BAR(jp.y - jH, 0.12, jf.y)));
jfr = max(jfr, BAR(jp.x - jl * floor(jp.x / jl + 0.5), jm, jf.x));
if (jK > 0.5 && jK < 2.5 && jH > 1.2) jfr = max(jfr, BAR(jp.y - (jH - 0.48), 0.05, jf.y));
if (jK > 4.5 && jK < 5.5) jfr = max(jfr, BAR(jp.y - 0.3 * floor(jp.y / 0.3 + 0.5), 0.035, jf.y));
vec3 jc = jTom < 0.5 ? vec3(0.56, 0.58, 0.59) : jTom < 1.5 ? vec3(0.78, 0.77, 0.73) : jTom < 2.5 ? vec3(0.1, 0.075, 0.055) : vec3(0.2, 0.095, 0.045);
vec3 jg = jK > 5.5 && jK < 6.5 ? vec3(0.07, 0.15, 0.135) : jK > 6.5 ? vec3(0.05, 0.065, 0.075) : vec3(0.075, 0.1, 0.115);
// cortina, estor o veneciana: es lo que de día da vida a una fachada de pisos
float jcur = 0.0; vec3 jpano = vec3(0.0); float jsx = vUv.x, jdobra = 0.84 + 0.16 * sin(jp.x * 46.0 + 3.0 * sin(jp.x * 7.0 + jS * 40.0)); jdobra = mix(jdobra, 0.84, clamp(jf.x * 14.0, 0.0, 1.0));
if (jK < 4.5 || jK > 5.5) {
  if (jh1 < 0.4) { float ab = 0.5 * jh2; jcur = 1.0 - smoothstep(0.0, 0.02, min(jsx, 1.0 - jsx) - (0.5 - ab * 0.9)); if (jh2 < 0.35) jcur = 1.0; jpano = mix(vec3(0.74, 0.72, 0.66), vec3(0.62, 0.52, 0.38), step(0.82, h12(vec2(jS * 77.0, 1.0)))) * jdobra; }
  else if (jh1 < 0.58) { float baja = jH * (1.0 - jh2 * 0.85); jcur = smoothstep(baja - 0.02, baja, jp.y); float vz = 0.72 + 0.28 * smoothstep(-0.4, 0.5, sin(jp.y * 105.0)); jpano = vec3(0.7, 0.69, 0.65) * mix(vz, 0.84, clamp(jf.y * 30.0, 0.0, 1.0)); }
}
float jpers = 0.0;
if (jK > 3.5 && jK < 4.5) { float baja = jH * (jh3 < 0.3 ? 0.06 : jh3 < 0.75 ? 0.35 + 0.5 * jh2 : 0.97); jpers = smoothstep(baja - 0.01, baja + 0.01, jp.y); float rip = sin(jp.y * 118.0); jfr *= 1.0 - jpers; jcur *= 1.0 - jpers; jpano = mix(jpano, (jTom > 2.5 ? vec3(0.24, 0.115, 0.05) : vec3(0.6, 0.58, 0.52)) * mix(0.72 + 0.28 * smoothstep(-0.6, 0.6, rip), 0.86, clamp(jf.y * 34.0, 0.0, 1.0)), jpers); }
if (jK > 4.5 && jK < 5.5) { jcur = 0.75; jpano = vec3(0.34, 0.38, 0.38); }
float jop = max(jfr, jpers), jvid = 1.0 - jop;
diffuseColor.rgb = mix(mix(jg * (0.8 + 0.4 * jh3), jpano * 0.5, jcur * 0.9), mix(jpano, jc, step(jpers, jfr)), jop);
// sombra del dintel y suciedad del alféizar
diffuseColor.rgb *= mix(1.0, 0.62 + 0.38 * smoothstep(0.0, 0.3, jH - jp.y), 0.8);
float jR = mix(0.055 + 0.05 * jh3, jpers > jfr ? 0.72 : 0.38, jop), jM = mix(mix(0.62, 0.1, jcur), jpers > jfr ? 0.0 : (jTom < 0.5 ? 0.75 : 0.1), jop);
`;
const JANELA_LUZ = /* glsl */ `
{
  float lit = smoothstep(0.0, 0.03, uLit * (jK > 6.5 ? 0.72 : 0.95) - h12(vec2(jS * 29.3, 11.1)));
  vec3 wN2 = inverseTransformDirection(nonPerturbedNormal, viewMatrix), T = normalize(vec3(wN2.z, 0.0, -wN2.x)), V = normalize(vFogRay);
  vec3 rd = vec3(dot(V, T) / max(jW, 2.6), V.y / 2.8, -dot(V, wN2) / 4.4) + vec3(1e-4), ro = vec3(vUv.x * jW / max(jW, 2.6), (jp.y + (jH < 2.0 ? 0.9 : 0.05)) / 2.8, 0.0), inv = 1.0 / rd, tt = max(-ro * inv, (1.0 - ro) * inv);
  float t = min(tt.x, min(tt.y, tt.z)); vec3 hit = ro + rd * t, wall = jh2 < 0.4 ? vec3(0.9, 0.82, 0.68) : jh2 < 0.75 ? vec3(0.82, 0.86, 0.84) : vec3(0.72, 0.5, 0.36), room = wall * (0.5 + 0.4 * hit.y);
  if (tt.y < tt.x && tt.y < tt.z) room = rd.y > 0.0 ? vec3(0.95) : wall * vec3(0.42, 0.32, 0.24);
  else if (tt.z < tt.x) { float f = step(hit.y, 0.3 + 0.14 * jh1) * step(fract(hit.x * 1.6 + jh1), 0.66); room = mix(room, wall * 0.2, f); vec2 q = abs(hit.xy - vec2(0.3 + 0.4 * jh1, 0.6)); room = mix(room, vec3(0.18, 0.28, 0.3) + 0.3 * vec3(jh2, 0.2, jh1), step(q.x, 0.14) * step(q.y, 0.1)); }
  room *= 1.15 - 0.55 * hit.z;
  room = mix(room, jpano * 0.75, jcur * 0.85);
  vec3 lamp = jK > 6.5 ? vec3(1.0, 0.74, 0.42) : mix(vec3(1.0, 0.7, 0.4), vec3(1.0, 0.92, 0.78), jh2); if (jh1 > 0.96) lamp = vec3(0.4, 0.55, 1.0);
  totalEmissiveRadiance += jvid * room * lamp * (lit * (0.25 + 0.95 * uNight) * (0.3 + 0.8 * pow(h12(vec2(jS * 61.0, 5.0)), 1.4)) + 0.05 * (1.0 - lit) * (1.0 - uNight));
}
`;
/** Muros nuevos: lluvia de años. Chorretones a lo largo de la fachada, zócalo salpicado y paños de distinta mano de pintura. */
const PREDIO = /* glsl */ `
#include <map_fragment>
vec3 pW = vFogRay + cameraPosition, pN = inverseTransformDirection(normalize(vNormal), viewMatrix); float pu = dot(pW.xz, normalize(vec2(pN.z, -pN.x) + 1e-5)), pV = 1.0 - smoothstep(0.3, 0.7, abs(pN.y));
float pe1 = texture2D(uNoise, vec2(pu * 0.21, pW.y * 0.011)).r, pe2 = texture2D(uNoise, vec2(pu * 0.9 + 0.3, pW.y * 0.03)).g, pb = texture2D(uNoise, vec2(pu, pW.y) * 0.037).b;
float escorre = smoothstep(0.5, 0.8, pe1 * 0.6 + pe2 * 0.5) * pV;
diffuseColor.rgb *= mix(vec3(1.0), vec3(0.72, 0.7, 0.66), escorre * 0.5) * (0.93 + 0.14 * pb) * mix(vec3(1.0), vec3(0.74, 0.7, 0.63), pV * (1.0 - smoothstep(0.2, 1.3, pW.y + (pe2 - 0.5))) * 0.55);`;

/** Añade a un material la atmósfera común y el efecto pedido. Idempotente. */
export function patch<T extends THREE.Material>(mat: T, kind: PatchKind = 'plain'): T {
  if (mat.userData.patched) return mat;
  mat.userData.patched = kind;
  const std = (mat as unknown as THREE.MeshStandardMaterial).isMeshStandardMaterial;
  mat.customProgramCacheKey = () => 'hd-' + kind + (mat.userData.dirt ?? '');
  mat.onBeforeCompile = (sh) => {
    Object.assign(sh.uniforms, U, mat.userData.uniforms ?? {});
    if (!std) return;
    const ground = kind === 'road' || kind === 'ground' || kind === 'calcada';
    let f = sh.fragmentShader;
    let v = sh.vertexShader;
    f = f.replace('#include <fog_pars_fragment>', '#include <fog_pars_fragment>\n' + PARS);
    let emissive = LIGHTMAP;

    if (kind === 'facade' || kind === 'office') {
      if (kind === 'office') f = '#define OFFICE\n' + f;
      f = `#define LITK ${kind === 'office' ? '0.42' : '0.85'}\n` + f;
      emissive += INTERIOR;
      f = f.replace('#include <map_fragment>', RECESS('vec2(3.2, 3.3)', '8.0', 'smoothstep(0.35, 0.65, (o).r)', kind === 'office' ? '0.08' : '0.15')).replace('#include <roughnessmap_fragment>', JAMB_ROUGH).replace('#include <metalnessmap_fragment>', JAMB_METAL);
    }
    if (kind === 'janela') {
      f = f.replace('#include <color_fragment>', '').replace('#include <map_fragment>', JANELA).replace('#include <roughnessmap_fragment>', 'float roughnessFactor = jR;').replace('#include <metalnessmap_fragment>', 'float metalnessFactor = jM;');
      // ningún cristal está a plomo: cada hoja refleja un trozo distinto de cielo
      f = f.replace('#include <normal_fragment_maps>', '#include <normal_fragment_maps>\nnormal = normalize(normal + (viewMatrix * vec4((jh3 - 0.5) * 0.07, (jh2 - 0.5) * 0.09, (jh1 - 0.5) * 0.07, 0.0)).xyz * jvid);');
      emissive += JANELA_LUZ;
    }
    if (kind === 'predio') f = f.replace('#include <map_fragment>', PREDIO);
    if (kind === 'shop') {
      emissive = emissive + '\ntotalEmissiveRadiance *= 1.0 - 0.85 * jamb;';
      f = f.replace('#include <map_fragment>', `${OPEN_NEAR}\nif (shown && texture2D(roughnessMap, vMapUv).r > 0.5) discard;\n#include <map_fragment>`);
      f = f.replace('#include <map_fragment>', RECESS('vec2(8.0, 4.75)', '5.0', '(1.0 - smoothstep(0.2, 0.32, (o).g))', '0.16')).replace('#include <roughnessmap_fragment>', JAMB_ROUGH).replace('#include <metalnessmap_fragment>', JAMB_METAL);
    }
    if (ground) {
      f = f.replace('#include <map_fragment>', GROUND_SURFACE(kind === 'road', kind === 'calcada' ? MOSAICO : undefined));
      f = f.replace('#include <roughnessmap_fragment>', (kind === 'road' ? 'float roughnessFactor = clamp(rOrm.g * (0.78 + 0.4 * rn2), 0.3, 1.0);' : '#include <roughnessmap_fragment>\nroughnessFactor *= mix(1.0, 0.86 + 0.22 * sh2, sFar);') + '\nroughnessFactor = mix(mix(roughnessFactor, mix(0.55, 0.24, uWet), dampK), 0.05 + 0.07 * rn3, puddle);');
      f = f.replace('#include <normal_fragment_maps>', /* glsl */ `${kind === 'road' ? /* glsl */ `
        { // la calzada mira hacia arriba: el relieve se monta directamente en ejes del mundo
          vec2 nA = texture2D(normalMap, rA).xy * 2.0 - 1.0, nB = (texture2D(normalMap, rB).xy * 2.0 - 1.0) * mat2(0.788, 0.616, -0.616, 0.788), q = mix(nA, nB, rMix);
          if (rNear > 0.0) q += (texture2D(normalMap, rA * 3.7 + 0.13).xy * 2.0 - 1.0) * 0.55 * rNear;
          q *= normalScale;
          normal = normalize(normal + (viewMatrix * vec4(q.x, 0.0, -q.y, 0.0)).xyz);
        }` : '#include <normal_fragment_maps>'}
        normal = normalize(mix(normal, nonPerturbedNormal, max(puddle * 0.96, dampK * (0.35 + 0.3 * uWet))));
        if (uRain > 0.01 && vFogDepth < 38.0) {
          vec2 rip = ripples(rwp) * (uRain * (0.25 + 0.75 * puddle) * dampK * (1.0 - vFogDepth / 38.0));
          normal = normalize(normal + (viewMatrix * vec4(rip.x, 0.0, rip.y, 0.0)).xyz * 0.5);
        }`);
      f = f.replace('#include <fog_pars_fragment>', '#include <fog_pars_fragment>\nuniform sampler2D uRefl; uniform mat4 uReflMatrix; uniform float uReflOn; uniform float uReflY;');
      f = f.replace('void main() {', RIPPLES + '\nvoid main() {');
      // la acera está 15 cm por encima del plano del espejo: solo refleja cuando se moja
      f = f.replace('#include <opaque_fragment>', REFLECTION.replace('REFL_K', kind === 'road' ? '1.0' : 'smoothstep(0.1, 0.6, uWet)'));
    } else if (kind === 'soil') {
      f = f.replace('#include <map_fragment>', /* glsl */ `
        #include <map_fragment>
        vec2 rwp = vFogRay.xz + cameraPosition.xz;
        float gn = texture2D(uNoise, rwp * 0.031).r * 0.6 + texture2D(uNoise, rwp * 0.17).g * 0.4;
        float dampK = max(smoothstep(0.42, 0.62, gn), uWet);
        diffuseColor.rgb *= (0.8 + 0.4 * gn) * mix(1.0, 0.72, dampK);`);
      f = f.replace('#include <roughnessmap_fragment>', '#include <roughnessmap_fragment>\nroughnessFactor = mix(roughnessFactor, 0.45, dampK * 0.7);');
    } else if (kind === 'land') {
      v = v.replace('#include <fog_pars_vertex>', '#include <fog_pars_vertex>\nattribute vec3 tone; varying vec3 vTone;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvTone = tone;');
      // terreno: hierba, arena, roca y hojarasca según el color del vértice (r arena, g roca, b arboleda)
      f = f.replace('#include <fog_pars_fragment>', '#include <fog_pars_fragment>\nvarying vec3 vTone; uniform sampler2D uSand; uniform sampler2D uRock; uniform sampler2D uRockN; uniform sampler2D uLeaves;\nvec3 tri(sampler2D t, vec3 p, vec3 w) { return texture2D(t, p.zy).rgb * w.x + texture2D(t, p.xz).rgb * w.y + texture2D(t, p.xy).rgb * w.z; }');
      f = f.replace('#include <color_fragment>', '');
      f = f.replace('#include <map_fragment>', /* glsl */ `
        vec2 rwp = vFogRay.xz + cameraPosition.xz;
        float ly = vFogRay.y + cameraPosition.y;
        float g1 = texture2D(uNoise, rwp * 0.0037).r, g2 = texture2D(uNoise, rwp * 0.029).g, g3 = texture2D(uNoise, rwp * 0.17).b;
        float away = smoothstep(18.0, 120.0, vFogDepth);
        vec3 gr = mix(texture2D(map, rwp / 3.6).rgb, texture2D(map, rwp / 27.0).rgb, 0.35 + 0.4 * away);
        gr *= mix(vec3(0.96, 1.0, 0.9), vec3(1.5, 1.22, 0.86), smoothstep(0.42, 0.66, g1 * 0.6 + g2 * 0.4)) * (0.82 + 0.36 * g3);
        // tono: pasto seco del sertão, verde hondo de la selva, tierra roja y arena blanca
        gr *= mix(mix(vec3(1.5, 1.1, 0.68), vec3(1.0), smoothstep(0.0, 0.5, vTone.x + (g2 - 0.5) * 0.3)), vec3(0.72, 0.96, 0.6), smoothstep(0.5, 1.0, vTone.x));
        vec3 lv = mix(texture2D(uLeaves, rwp / 3.1).rgb, texture2D(uLeaves, rwp / 17.0).rgb, 0.3 + 0.4 * away);
        vec3 sa = mix(texture2D(uSand, rwp / 3.3).rgb, texture2D(uSand, rwp / 21.0).rgb, 0.4 + 0.3 * away) * 1.08; sa = mix(sa, vec3(dot(sa, vec3(0.35, 0.45, 0.2))) * vec3(1.42, 1.4, 1.34), vTone.z);
        float g4 = mix(texture2D(uNoise, rwp * 0.83).r, 0.5, smoothstep(12.0, 50.0, vFogDepth)), mn = (g2 - 0.5) * 0.7 + (g3 - 0.5) * 0.35 + (g4 - 0.5) * 0.3;
        float wL = smoothstep(0.35, 0.65, vColor.b + mn), wR = smoothstep(0.4, 0.58, vColor.g + mn * 0.7), wS = smoothstep(0.4, 0.58, vColor.r + mn * 0.85);
        vec3 gc = mix(gr, lv, wL * 0.85), lN = inverseTransformDirection(normalize(vNormal), viewMatrix), gF = normalize(cross(dFdx(vFogRay), dFdy(vFogRay))), lP = vec3(rwp.x, ly, rwp.y); gF *= sign(gF.y) * 1.3; // la normal suavizada de la malla tumba las paredes: pesa más la de la cara
        vec3 lW = pow(abs(normalize(lN + gF)), vec3(5.0)); lW /= lW.x + lW.y + lW.z; float lie = normalize(lN + gF).y;
        // tierra y grava donde la hierba se rinde: al pie de la roca, en lo empinado y al borde de la arena
        float bare = max(smoothstep(0.16, 0.42, vColor.g + mn * 0.9) * (0.85 - 0.6 * wL), smoothstep(0.14, 0.36, vColor.r + mn * 0.5) * 0.6) + 0.5 * smoothstep(0.66, 0.78, g2 * 0.55 + g3 * 0.45) * (1.0 - wL);
        vec3 so = mix(texture2D(uRock, rwp / 2.3).rgb, texture2D(uLeaves, rwp / 2.7).rgb, smoothstep(0.35, 0.65, g3)) * mix(vec3(0.86, 0.72, 0.55), vec3(1.08, 0.95, 0.78), g2) * (0.8 + 0.4 * g4); so = mix(so, dot(so, vec3(0.4, 0.4, 0.2)) * vec3(1.75, 0.82, 0.46), 0.75 * vTone.y + 0.25);
        gc = mix(gc, so, clamp(bare, 0.0, 1.0) * (1.0 - 0.5 * away * (1.0 - wR)));
        float rN = 0.0;
        if (wR > 0.01) { // roca proyectada desde tres lados, para que no se estire en las paredes, con estratos inclinados
          vec3 ro = mix(tri(uRock, lP / 6.0, lW), tri(uRock, lP / 37.0, lW), 0.3 + 0.3 * away);
          rN = uFine * (1.0 - smoothstep(6.0, 26.0, vFogDepth)); if (rN > 0.0) ro *= mix(vec3(1.0), clamp(tri(uRock, lP / 1.7, lW) / 0.3, 0.45, 1.6), 0.6 * rN);
          float st = ly + rwp.x * 0.09 - rwp.y * 0.05 + (g1 - 0.5) * 16.0 + (g2 - 0.5) * 3.5; vec2 ban = vec2(texture2D(uNoise, vec2(st * 0.021, 0.37)).r, texture2D(uNoise, vec2(st * 0.093, 0.71)).g);
          float steep = 1.0 - smoothstep(0.7, 0.92, lie);
          ro *= mix(vec3(1.0), mix(vec3(0.7, 0.68, 0.68), vec3(1.26, 1.17, 1.02), smoothstep(0.3, 0.7, ban.x)) * (0.8 + 0.4 * ban.y), 0.35 + 0.65 * steep);
          ro = mix(ro, dot(ro, vec3(0.4, 0.4, 0.2)) * vec3(1.5, 0.93, 0.66), 0.7 * vTone.y);
          // repisas: la tierra y el musgo se quedan donde la roca se tumba
          ro = mix(ro, mix(so, gr * 0.85, smoothstep(0.45, 0.6, g2)), smoothstep(0.78, 0.94, lie + (g3 - 0.5) * 0.22) * 0.6);
          gc = mix(gc, ro, wR);
        }
        gc = mix(gc, sa, wS);
        // orilla: arena mojada y espuma que sube y baja
        float wetS = wS * (1.0 - smoothstep(-1.4, -1.08, ly + (g2 - 0.5) * 0.25));
        float edge = -1.5 + 0.07 * sin(uTime * 0.55 + g1 * 22.0) + (g3 - 0.5) * 0.05;
        float foam = wS * (1.0 - smoothstep(0.0, 0.045, abs(ly - edge))) * (0.45 + 0.55 * g2) + wS * (1.0 - smoothstep(edge - 0.03, edge, ly)) * 0.35 * g3;
        gc = mix(gc * (1.0 - 0.45 * max(wetS, uWet * 0.6)), vec3(0.86, 0.89, 0.9), clamp(foam, 0.0, 0.85));
        diffuseColor.rgb = gc;`);
      f = f.replace('#include <roughnessmap_fragment>', 'float roughnessFactor = mix(0.95, 0.35, max(wetS, uWet * 0.55));');
      f = f.replace('#include <normal_fragment_maps>', `#include <normal_fragment_maps>
normal = normalize(mix(normal, nonPerturbedNormal, max(max(away, wS * 0.6), wR)));
if (wR > 0.01) {
  vec3 pn = vec3(0.0); float nk = 1.0 - smoothstep(30.0, 110.0, vFogDepth), nf = 1.0 - smoothstep(350.0, 800.0, vFogDepth);
  #define ROCKN(p, k) { vec2 a = texture2D(uRockN, (p).zy).xy * 2.0 - 1.0, b = texture2D(uRockN, (p).xz).xy * 2.0 - 1.0, c = texture2D(uRockN, (p).xy).xy * 2.0 - 1.0; pn += (vec3(0.0, a.y, a.x) * lW.x + vec3(b.x, 0.0, b.y) * lW.y + vec3(c.x, c.y, 0.0) * lW.z) * (k); }
  if (nk > 0.0) { ROCKN(lP / 6.0, nk) if (rN > 0.0) ROCKN(lP / 1.7, 0.6 * rN) }
  if (nf > 0.0) ROCKN(lP / 37.0, 0.9 * nf)
  normal = normalize(normal + (viewMatrix * vec4(pn * wR * (1.0 - wS), 0.0)).xyz);
}`);
    } else if (kind === 'sea') {
      // color y espuma según los metros hasta la orilla
      f = f.replace('#include <fog_pars_fragment>', '#include <fog_pars_fragment>\nuniform sampler2D uCoast; uniform vec4 uCoastRect;');
      f = f.replace('#include <map_fragment>', /* glsl */ `
        vec2 rwp = vFogRay.xz + cameraPosition.xz;
        vec4 cst = texture2D(uCoast, (rwp - uCoastRect.xy) * uCoastRect.zw); if (cst.a < 0.5) discard; // ahí corre un río con su propia lámina
        float off = cst.r * 90.0, pond = max(cst.g, cst.b); off = mix(off, max(off, 7.0 + 4.0 * texture2D(uNoise, rwp * 0.004).r), pond);
        float s1 = texture2D(uNoise, rwp * 0.011 + uTime * 0.002).r, s2 = texture2D(uNoise, rwp * 0.09 - uTime * 0.006).g;
        diffuseColor.rgb = mix(vec3(0.055, 0.2, 0.2), diffuseColor.rgb, smoothstep(2.0, 60.0, off + (s1 - 0.5) * 24.0));
        float w = fract(off / 11.0 + uTime * 0.075 + s1 * 1.4);
        float foam = smoothstep(0.86, 0.97, w) * (1.0 - smoothstep(0.975, 1.0, w)) * (1.0 - smoothstep(8.0, 34.0, off)) * smoothstep(0.38, 0.6, s2) + (1.0 - smoothstep(0.4, 2.6, off + s2 * 1.5)) * 0.6;
        diffuseColor.rgb *= 1.0 - cst.b * vec3(0.35, 0.55, 0.6);
        diffuseColor.rgb = mix(diffuseColor.rgb, mix(vec3(0.1, 0.42, 0.42), vec3(0.04, 0.27, 0.32), s1), cst.g);
        diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.8, 0.85, 0.87), clamp(foam * (1.0 - pond), 0.0, 0.85));`);
      f = f.replace('#include <roughnessmap_fragment>', '#include <roughnessmap_fragment>\nroughnessFactor = mix(roughnessFactor, 0.7, clamp(foam, 0.0, 1.0));');
    } else if (kind === 'paint') {
      v = v.replace('#include <fog_pars_vertex>', '#include <fog_pars_vertex>\nvarying vec3 vObj;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvObj = position;');
      f = f.replace('#include <fog_pars_fragment>', '#include <fog_pars_fragment>\nvarying vec3 vObj;');
      f = f.replace('#include <roughnessmap_fragment>', /* glsl */ `#include <roughnessmap_fragment>
        // polvo y salpicaduras en los bajos; la lluvia lo lava
        float dn = texture2D(uNoise, vObj.zy * vec2(1.6, 0.7) + vObj.x * 0.31).r * 0.35 + texture2D(uNoise, vObj.zy * vec2(7.0, 3.0)).g * 0.65;
        float dirt = (1.0 - smoothstep(0.14, 0.5, vObj.y + (dn - 0.5) * 0.4)) * DIRT * (1.0 - 0.65 * uWet);
        diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.115, 0.095, 0.072), dirt);
        roughnessFactor = mix(roughnessFactor, 0.85, dirt);`.replace('DIRT', String(mat.userData.dirt ?? 0.75)));
      f = f.replace('#include <metalnessmap_fragment>', '#include <metalnessmap_fragment>\nmetalnessFactor *= 1.0 - dirt;');
      f = f.replace('#include <normal_fragment_maps>', /* glsl */ `#include <normal_fragment_maps>
        float nearK = (1.0 - smoothstep(1.5, 9.0, vFogDepth));
        if (nearK > 0.0) { // escamas metálicas bajo el barniz
          vec3 cell = floor(vObj * 420.0);
          vec3 fl = vec3(h12(cell.xy + cell.z * 1.7), h12(cell.yz + cell.x * 2.3), h12(cell.zx + cell.y * 3.1)) - 0.5;
          normal = normalize(normal + fl * 0.13 * nearK * (1.0 - dirt));
        }`);
      f = f.replace('#include <clearcoat_normal_fragment_maps>', /* glsl */ `#include <clearcoat_normal_fragment_maps>
        if (uWet > 0.02 && vFogDepth < 14.0) { // gotas sobre el barniz
          vec2 dq = vObj.xz * 46.0 + vObj.y * vec2(31.0, 17.0), dc = floor(dq), dd = fract(dq) - 0.5;
          float on = step(0.62, h12(dc)) * (1.0 - smoothstep(0.2, 0.34, length(dd))) * uWet * (1.0 - smoothstep(5.0, 14.0, vFogDepth));
          clearcoatNormal = normalize(clearcoatNormal + (viewMatrix * vec4(dd.x, 0.0, dd.y, 0.0)).xyz * on * 1.3);
        }`);
    } else if (kind === 'plate') {
      // el color de instancia no tiñe: elige la matrícula dentro del atlas de 4 × 8
      v = v.replace('#include <color_vertex>', '#include <color_vertex>\nvMapUv = uv * vec2(0.25, 0.125) + instanceColor.xy; vColor.rgb = vec3(1.0);');
    } else if (kind === 'trim') {
      // una sola malla con goma, plástico y metal: cuanto más claro el color, más pulido
      f = f.replace('#include <roughnessmap_fragment>', 'float pol = smoothstep(0.02, 0.32, dot(diffuseColor.rgb, vec3(0.333)));\nfloat roughnessFactor = mix(0.72, 0.24, pol) * (1.0 - 0.4 * uWet);');
      f = f.replace('#include <metalnessmap_fragment>', 'float metalnessFactor = pol * 0.85;');
    } else if (kind === 'ropa') {
      // tiñe la cazadora y el pantalón por su sitio en la pose de reposo; la camiseta, las zapatillas y las manos quedan fuera
      v = v.replace('#include <common>', '#include <common>\nvarying vec3 vRest;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvRest = position;');
      f = f.replace('#include <fog_pars_fragment>', '#include <fog_pars_fragment>\nuniform vec4 uJacket; uniform vec4 uTrousers; varying vec3 vRest;\nfloat inBox(vec2 p, vec4 b) { return step(b.x, p.x) * step(b.y, p.y) * step(p.x, b.z) * step(p.y, b.w); }');
      f = f.replace('#include <map_fragment>', /* glsl */ `#include <map_fragment>
        {
          vec3 dc = diffuseColor.rgb; float lum = dot(dc, vec3(0.3, 0.55, 0.15)), ax = abs(vRest.x);
          vec2 tp = vec2(vMapUv.x, 1.0 - vMapUv.y); // el bajo de la cazadora y la cintura coinciden en altura: ahí decide la textura
          float jeans = max(max(inBox(tp, vec4(0.0, 0.0, 0.3, 0.45)), inBox(tp, vec4(0.7, 0.0, 1.0, 0.45))), inBox(tp, vec4(0.36, 0.4, 0.63, 0.555)));
          float up = max(step(0.3, vRest.z), step(-0.1, vRest.z) * (1.0 - jeans)), cloth = (1.0 - smoothstep(0.28, 0.42, lum)) * (1.0 - smoothstep(1.35, 1.75, dc.r / max(dc.b, 0.004)));
          float top = up * cloth * step(ax, 0.765);
          float pants = (1.0 - up) * smoothstep(-0.9, -0.88, vRest.z);
          diffuseColor.rgb = mix(dc, uJacket.rgb * (0.25 + lum * 11.0), top * uJacket.a);
          diffuseColor.rgb = mix(diffuseColor.rgb, uTrousers.rgb * (0.2 + lum * 4.0), pants * (1.0 - smoothstep(0.6, 0.75, lum)) * uTrousers.a);
        }`);
      [f, v] = person(kind, f, v);
    } else if (kind === 'piel' || kind === 'tela' || kind === 'pelo') [f, v] = person(kind, f, v);
    else if (kind !== 'foliage') {
      // el agua oscurece y abrillanta todo lo demás
      f = f.replace('#include <roughnessmap_fragment>', '#include <roughnessmap_fragment>\nroughnessFactor = mix(roughnessFactor, roughnessFactor * 0.5, uWet * 0.75); diffuseColor.rgb *= 1.0 - 0.22 * uWet;');
    }
    // lo iluminado no pasa del umbral del bloom: florecen los emisores y los brillos, no una pared blanca al sol
    f = f.replace('#include <transmission_fragment>', '#include <transmission_fragment>\ntotalDiffuse /= max(1.0, max(totalDiffuse.r, max(totalDiffuse.g, totalDiffuse.b)) / 1.15);\n// un brillo puntual sobre cristal o laca no debe parecer una bombilla\ntotalSpecular = min(totalSpecular, vec3(3.0));');
    if (f.includes('clearcoatSpecularDirect')) f = f.replace('clearcoatSpecularDirect + clearcoatSpecularIndirect', 'min(clearcoatSpecularDirect, vec3(3.0)) + clearcoatSpecularIndirect');
    if (kind === 'foliage') {
      v = v.replace('#include <fog_pars_vertex>', '#include <fog_pars_vertex>\nuniform float uTime;');
      v = v.replace('#include <begin_vertex>', /* glsl */ `
        #include <begin_vertex>
        #ifdef USE_INSTANCING
          vec3 tp = instanceMatrix[3].xyz;
        #else
          vec3 tp = vec3(0.0);
        #endif
        float sway = smoothstep(0.3, 4.0, transformed.y);
        transformed.x += sin(uTime * 1.3 + tp.x + position.y * 0.9) * 0.05 * sway + sin(uTime * 3.7 + position.z * 3.0) * 0.015 * sway;
        transformed.z += cos(uTime * 1.1 + tp.z + position.x * 0.7) * 0.05 * sway;`);
      // las tarjetas usan normales esféricas: no hay que invertirlas por detrás
      f = f.replace('#include <normal_fragment_begin>', 'float faceDirection = 1.0; vec3 normal = normalize(vNormal); vec3 nonPerturbedNormal = normal;');
      // luz a través de las hojas mirando hacia el sol
      emissive += /* glsl */ `
        { float back = pow(max(dot(normalize(vFogRay), uSunDir), 0.0), 4.0);
          totalEmissiveRadiance += diffuseColor.rgb * uFogSun * back * uFogSunAmt * 0.55; }`;
    }
    if (kind === 'vitrina') { // la luz de los focos va cocida en el color; de noche manda y de día solo acompaña
      emissive += '\ntotalEmissiveRadiance += diffuseColor.rgb * mix(0.16, 0.62, smoothstep(0.0, 0.5, uLit));';
    }
    if (kind === 'cristal') { // solo el reflejo, que crece de canto, y una película mínima de polvo
      f = f.replace('#include <opaque_fragment>', `vec3 gR = reflect(normalize(vFogRay), inverseTransformDirection(normal, viewMatrix)); // lo de enfrente: cielo arriba, edificios en sombra abajo
        float gN = texture2D(uNoise, vec2(atan(gR.x, gR.z) * 0.22, 0.31)).r, gF = 0.07 + 0.72 * pow(1.0 - saturate(dot(normal, normalize(vViewPosition))), 3.0), gS = mix(0.22, 1.0, smoothstep(-0.02, 0.05, gR.y - 0.1 - 0.5 * floor(gN * 7.0) / 7.0));
        #include <opaque_fragment>
        gl_FragColor = vec4(min(reflectedLight.directSpecular + reflectedLight.indirectSpecular * gS * 2.0, vec3(1.6)), gF);`);
    }
    if (kind === 'shop' || kind === 'night') {
      // rótulos y escaparates: se encienden al caer la tarde
      emissive = emissive.replace('#include <emissivemap_fragment>', '#include <emissivemap_fragment>\ntotalEmissiveRadiance *= 0.06 + 0.94 * smoothstep(0.0, 0.5, uLit);');
    }
    f = f.replace('#include <emissivemap_fragment>', emissive);
    sh.fragmentShader = f;
    sh.vertexShader = v;
  };
  return mat;
}

/** Recorre la escena y parchea lo que aún no tenga la atmósfera. */
export function patchScene(root: THREE.Object3D) {
  root.traverse((o) => {
    const m = (o as THREE.Mesh).material;
    if (!m) return;
    for (const mat of Array.isArray(m) ? m : [m]) {
      if (!(mat as THREE.ShaderMaterial).isShaderMaterial && (mat as THREE.MeshBasicMaterial).fog !== false) patch(mat);
    }
  });
}
