/**
 * Render en HDR con profundidad de escena:
 *   reflejo plano → escena → luz volumétrica (media resolución) → desenfoque de movimiento
 *   → bloom → mapeo de tono y gradación de color.
 * Calidad adaptable según los FPS.
 */
import * as THREE from 'three';
import { FullScreenQuad } from 'three/examples/jsm/postprocessing/Pass.js';
import { UnrealBloomPass } from 'three/examples/jsm/postprocessing/UnrealBloomPass.js';
import type { Grade } from './grading';
import { U } from './materials';

export type Quality = 'auto' | 'alta' | 'media' | 'baja';
/** Niveles de calidad, de mejor a peor. En automático se baja o sube según los FPS. */
const LEVELS = [
  { px: 1.5, msaa: 4, refl: 0.5, shadow: 2048, bloom: true, vol: 20, blur: 11, ao: 14 },
  { px: 1.0, msaa: 4, refl: 0.4, shadow: 2048, bloom: true, vol: 14, blur: 9, ao: 10 },
  { px: 1.0, msaa: 2, refl: 0.25, shadow: 1024, bloom: true, vol: 9, blur: 7, ao: 7 },
  { px: 0.85, msaa: 0, refl: 0, shadow: 1024, bloom: true, vol: 0, blur: 5, ao: 0 },
  { px: 0.65, msaa: 0, refl: 0, shadow: 1024, bloom: false, vol: 0, blur: 0, ao: 0 },
];
const FIXED: Record<Exclude<Quality, 'auto'>, number> = { alta: 0, media: 2, baja: 4 };

const VERT = 'varying vec2 vUv; void main(){ vUv = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }';
const IGN = 'float ign(vec2 p){ return fract(52.9829189 * fract(dot(p, vec2(0.06711056, 0.00583715)))); }';

/** Marcha de rayos contra el mapa de sombras del sol, la luz de las farolas y los faros propios. */
const VOLUME_FRAG = /* glsl */ `
uniform sampler2D tDepth, uLightMap; uniform sampler2DShadow uShadow;
uniform mat4 uInvVP, uShadowM; uniform vec3 uCam, uSunDir, uSunCol, uSpotPos, uSpotDir; uniform vec4 uLmRect;
uniform float uNight, uSpot, uHaze, uSunHaze, uFrame, uShadowOn; varying vec2 vUv;
${IGN}
void main() {
  float d = texture2D(tDepth, vUv).r;
  vec4 w = uInvVP * vec4(vec3(vUv, d) * 2.0 - 1.0, 1.0);
  vec3 ray = w.xyz / w.w - uCam;
  float full = length(ray), len = min(full, 95.0);
  vec3 dir = ray / full, sum = vec3(0.0); float seen = 1.0;
  float mu = dot(dir, uSunDir);
  // fase de Henyey-Greenstein: la bruma brilla sobre todo mirando hacia el sol
  float g = 0.6, phase = (1.0 - g * g) / pow(1.0 + g * g - 2.0 * g * mu, 1.5) * 0.0796;
  float jit = ign(gl_FragCoord.xy + uFrame * 5.588), prev = 0.0;
  for (int i = 0; i < STEPS; i++) {
    float k = (float(i) + jit) / float(STEPS), t = len * k * sqrt(k);
    float nextT = len * pow((float(i) + 1.0) / float(STEPS), 1.5), dt = nextT - prev; prev = nextT;
    vec3 p = uCam + dir * t;
    float low = exp(-max(p.y, 0.0) * 0.045) * dt, dens = uHaze * low;
    // el sol: cada tramo dispersa lo que su extinción retira de la luz, y los de delante tapan a los de detrás
    float pass = exp(-uSunHaze * low), lit = (1.0 - pass) * seen; seen *= pass;
    if (uShadowOn > 0.5) {
      vec3 s = (uShadowM * vec4(p, 1.0)).xyz;
      vec2 e = (1.0 - smoothstep(vec2(0.4), vec2(0.5), abs(s.xy - 0.5)));
      if (e.x * e.y > 0.0) sum += uSunCol * (texture(uShadow, vec3(s.xy, s.z)) * e.x * e.y * phase * lit);
    }
    if (uNight > 0.02 && p.y < 9.0) {
      // cono bajo cada farola: cuanto más arriba, más cerca del báculo hay que estar
      vec3 lm = texture2D(uLightMap, (p.xz - uLmRect.xy) * uLmRect.zw).rgb;
      float m = max(lm.r, max(lm.g, lm.b)), h = clamp(p.y / 7.4, 0.0, 1.0);
      sum += lm * (smoothstep(0.03 + 0.42 * h, 0.12 + 0.55 * h, m) * (1.0 - smoothstep(7.2, 8.2, p.y)) * uNight * dens * 0.42);
    }
    if (uSpot > 0.0) {
      vec3 q = p - uSpotPos; float dl = length(q), c = dot(q / max(dl, 1e-3), uSpotDir);
      sum += vec3(1.0, 0.93, 0.8) * (smoothstep(0.93, 0.995, c) * exp(-dl * 0.07) * uSpot * dens * 0.6 / (0.35 + dl * 0.07));
    }
  }
  gl_FragColor = vec4(sum, min(full, 1000.0));
}`;

/** Oclusión ambiental en pantalla, a media resolución: oscurece rincones, juntas y contactos. r = luz, g = distancia. */
const AO_FRAG = /* glsl */ `
uniform sampler2D tDepth; uniform vec4 uRay; uniform vec2 uRange, uTexel; uniform float uRadius; varying vec2 vUv;
${IGN}
vec3 at(vec2 uv) { uv = (floor(uv / uTexel) + 0.5) * uTexel; float d = texture2D(tDepth, uv).r, z = uRange.x * uRange.y / (uRange.y - d * (uRange.y - uRange.x)); return vec3((uv * uRay.xy + uRay.zw) * z, -z); }
void main() {
  vec3 p = at(vUv + uTexel * 0.25);
  float z = -p.z, near = (1.0 - smoothstep(45.0, 90.0, z));
  if (near <= 0.0) { gl_FragColor = vec4(1.0, z, 0.0, 1.0); return; }
  vec2 c = vUv + uTexel * 0.25;
  vec3 l = p - at(c - vec2(uTexel.x, 0.0)), r = at(c + vec2(uTexel.x, 0.0)) - p, b = p - at(c - vec2(0.0, uTexel.y)), t = at(c + vec2(0.0, uTexel.y)) - p;
  vec3 n = normalize(cross(abs(l.z) < abs(r.z) ? l : r, abs(b.z) < abs(t.z) ? b : t));
  // giro propio de cada celda de 4 × 4: el filtro, del mismo tamaño, lo borra del todo
  vec2 g4 = mod(floor(gl_FragCoord.xy), 4.0); float a0 = fract((g4.x + g4.y * 4.0) * 0.4375 + g4.y * 0.0625) * 6.2832, sum = 0.0, R2 = uRadius * uRadius;
  vec2 rad = min(uRadius / (z * uRay.xy), vec2(0.16));
  for (int i = 0; i < AO; i++) {
    float k = (float(i) + 0.6) / float(AO), a = a0 + float(i) * 2.399963;
    vec3 v = at(vUv + vec2(cos(a), sin(a)) * rad * k) - p;
    float d2 = dot(v, v), f = max(0.0, 1.0 - d2 / R2);
    sum += f * f * max(0.0, dot(v, n) - 0.0025 * z - 0.004) / (sqrt(d2) + 0.01);
  }
  gl_FragColor = vec4(mix(1.0, max(0.0, 1.0 - 2.8 * sum / float(AO)), near), z, 0.0, 1.0);
}`;

/** Suma la luz volumétrica (filtro bilateral) y desenfoca según el movimiento real de cada píxel. */
const MOTION_FRAG = /* glsl */ `
uniform sampler2D tColor, tDepth, tVol, tAo; uniform vec2 uAoTexel; uniform float uAoK; uniform mat4 uInvVP, uPrevVP, uSubInv, uSubPrev; uniform vec3 uCam, uSubC, uSubH;
uniform vec4 uSubRect; uniform vec2 uSubDepth, uRange, uVolTexel; uniform float uShutter, uFrame, uSmear; varying vec2 vUv;
${IGN}
float lin(float d) { return uRange.x * uRange.y / (uRange.y - d * (uRange.y - uRange.x)); }
void main() {
  float d = texture2D(tDepth, vUv).r;
  vec4 w = uInvVP * vec4(vec3(vUv, d) * 2.0 - 1.0, 1.0); w /= w.w;
  vec3 c = texture2D(tColor, vUv).rgb;
  #if BLUR > 0
    // el coche (o el personaje) se mueve con la cámara: se reproyecta con su propia matriz
    vec4 l = uSubInv * w; vec3 q = abs(l.xyz - uSubC) - uSubH;
    vec4 was = max(q.x, max(q.y, q.z)) < 0.0 ? uSubPrev * l : w;
    vec4 pc = uPrevVP * was;
    vec2 v = pc.w > 0.0 ? (vUv - (pc.xy / pc.w * 0.5 + 0.5)) * uShutter : vec2(0.0);
    v *= min(1.0, uSmear / max(length(v), 1e-5));
    if (dot(v, v) > 4e-7) {
      float j = ign(gl_FragCoord.xy + uFrame * 5.588) - 0.5, n = 1.0;
      bool own = was.x != w.x || was.z != w.z;
      for (int i = 0; i < BLUR; i++) {
        vec2 uv = vUv + v * ((float(i) + 0.5 + j) / float(BLUR) - 0.5);
        // nada del protagonista se arrastra sobre el fondo
        float z = lin(texture2D(tDepth, uv).r);
        bool sub = uv.x > uSubRect.x && uv.y > uSubRect.y && uv.x < uSubRect.z && uv.y < uSubRect.w && z > uSubDepth.x && z < uSubDepth.y;
        float k = sub && !own ? 0.0 : 1.0;
        c += min(texture2D(tColor, uv).rgb, vec3(24.0)) * k; n += k;
      }
      c /= n;
    }
  #endif
  #ifdef OCCLUSION
    float z0 = lin(d), as = 0.0, aw = 1e-4;
    for (int y = 0; y < 4; y++) for (int x = 0; x < 4; x++) { vec2 s = texture2D(tAo, vUv + (vec2(x, y) - 1.5) * uAoTexel).rg; float k = exp(-abs(s.g - z0) / (0.02 + z0 * 0.02)) + 1e-4; as += s.r * k; aw += k; }
    // lo que emite luz propia no se oscurece
    c *= mix(1.0, pow(as / aw, uAoK), 1.0 - smoothstep(1.0, 2.5, max(c.r, max(c.g, c.b))));
  #endif
  #ifdef VOLUME
    float r = min(length(w.xyz - uCam), 1000.0), ws = 1e-4; vec3 vs = vec3(0.0);
    for (int y = -1; y <= 1; y++) for (int x = -1; x <= 1; x++) {
      vec4 s = texture2D(tVol, vUv + vec2(x, y) * uVolTexel * 1.35);
      float k = exp(-abs(s.a - r) / (0.4 + r * 0.06)) + 1e-3; vs += s.rgb * k; ws += k;
    }
    c += vs / ws;
  #endif
  gl_FragColor = vec4(c, 1.0);
}`;

/** Mapeo de tono y gradación: balance de blancos, elevación/gamma/ganancia, tono partido y acabado. */
const FINISH_FRAG = /* glsl */ `
precision highp float;
uniform sampler2D tColor; uniform vec2 uTexel; uniform float uTime, uFlash, uSat, uCon; uniform vec3 uWhite, uLift, uGamma, uGain, uShadowTint, uHighTint;
varying vec2 vUv;
#include <tonemapping_pars_fragment>
#include <colorspace_pars_fragment>
float h(vec2 p){ vec3 q = fract(vec3(p.xyx) * .1031); q += dot(q, q.yzx + 33.33); return fract((q.x + q.y) * q.z); }
void main() {
  vec3 c = texture2D(tColor, vUv).rgb;
  // enfoque: devuelve el microcontraste que se come el suavizado, sin pasarse nunca del rango de los vecinos
  {
    vec3 n = texture2D(tColor, vUv + vec2(0.0, uTexel.y)).rgb, s = texture2D(tColor, vUv - vec2(0.0, uTexel.y)).rgb, e = texture2D(tColor, vUv + vec2(uTexel.x, 0.0)).rgb, w = texture2D(tColor, vUv - vec2(uTexel.x, 0.0)).rgb;
    c = clamp(c + (c - (n + s + e + w) * 0.25) * 0.55, min(c, min(min(n, s), min(e, w))), max(c, max(max(n, s), max(e, w))));
  }
  c *= uWhite;
  c = sRGBTransferOETF(vec4(ACESFilmicToneMapping(c), 1.0)).rgb;
  c = pow(max(uGain * (c + uLift * (1.0 - c)), 0.0), 1.0 / uGamma);
  c = mix(c, c * c * (3.0 - 2.0 * c), uCon);
  float l = dot(c, vec3(0.2126, 0.7152, 0.0722));
  c *= mix(uShadowTint, vec3(1.0), smoothstep(0.0, 0.5, l)) * mix(vec3(1.0), uHighTint, smoothstep(0.45, 1.0, l));
  c = mix(vec3(l), c, uSat);
  vec2 v = vUv - 0.5;
  c *= 1.0 - dot(v, v) * 0.16;
  c += (h(gl_FragCoord.xy + fract(uTime) * 91.0) - 0.5) * 0.005; // lo justo para que los degradados no hagan bandas
  c = mix(c, vec3(1.0, 0.25, 0.12), uFlash * smoothstep(0.25, 0.8, length(v)));
  gl_FragColor = vec4(c, 1.0);
}`;

const u = <T,>(value: T) => ({ value });

export class Pipeline {
  readonly renderer: THREE.WebGLRenderer;
  quality: Quality = 'auto';
  level = 1;
  /** Factor de distancia del detalle pequeño según la calidad. */
  get detail() { return [1.25, 1, 0.8, 0.6, 0.45][this.level]; }
  flash = 0;
  /** Fracción de 1/60 s que el obturador queda abierto. */
  shutter = 0.5;
  /** Longitud máxima del desenfoque, en fracción de pantalla. */
  smear = 0.05;
  /** Densidad de la bruma alrededor de farolas y faros. */
  haze = 0.012;
  /** Dispersión de la luz del sol, por metro: la misma magnitud que la niebla de las superficies. */
  sunHaze = 0.002;
  /** Altura del plano del espejo: la de la calle que se pisa. */
  mirror = 0;
  /** Faros propios (0 = apagados). */
  spot = 0;
  readonly spotPos = new THREE.Vector3();
  readonly spotDir = new THREE.Vector3(0, 0, 1);
  readonly bloomK = { strength: 0.24, threshold: 1.25 };
  hideInReflection: THREE.Object3D[] = [];
  onLevel: (() => void) | null = null;

  private scn!: THREE.WebGLRenderTarget; private hdr!: THREE.WebGLRenderTarget; private vol: THREE.WebGLRenderTarget | null = null; private occ: THREE.WebGLRenderTarget | null = null;
  private bloom!: UnrealBloomPass;
  private quad = new FullScreenQuad();
  private refl: THREE.WebGLRenderTarget | null = null;
  private vcam = new THREE.PerspectiveCamera();
  private slow = 0; private fast = 0; private ema = 16; private warm = 0; private drops = 0; private frame = 0;
  private vp = new THREE.Matrix4(); private prevVP = new THREE.Matrix4(); private prevPos = new THREE.Vector3(1e9, 0, 0); private prevDir = new THREE.Vector3();
  private subject: THREE.Object3D | null = null; private subPrev = new THREE.Matrix4();

  private volMat = new THREE.ShaderMaterial({
    vertexShader: VERT, fragmentShader: VOLUME_FRAG, depthTest: false, depthWrite: false, defines: { STEPS: 14 },
    uniforms: {
      tDepth: u<THREE.Texture | null>(null), uShadow: u<THREE.Texture | null>(null), uInvVP: u(new THREE.Matrix4()), uShadowM: u(new THREE.Matrix4()), uCam: u(new THREE.Vector3()),
      uSunCol: u(new THREE.Color()), uSpotPos: u(this.spotPos), uSpotDir: u(this.spotDir), uSpot: u(0), uHaze: u(0), uSunHaze: u(0), uFrame: u(0), uShadowOn: u(0),
      uLightMap: U.uLightMap, uLmRect: U.uLmRect, uNight: U.uNight, uSunDir: U.uSunDir,
    },
  });
  private aoMat = new THREE.ShaderMaterial({
    vertexShader: VERT, fragmentShader: AO_FRAG, depthTest: false, depthWrite: false, defines: { AO: 10 },
    uniforms: { tDepth: u<THREE.Texture | null>(null), uRay: u(new THREE.Vector4()), uRange: u(new THREE.Vector2()), uTexel: u(new THREE.Vector2()), uRadius: u(0.6) },
  });
  private motMat = new THREE.ShaderMaterial({
    vertexShader: VERT, fragmentShader: MOTION_FRAG, depthTest: false, depthWrite: false, defines: { BLUR: 9 },
    uniforms: {
      tColor: u<THREE.Texture | null>(null), tDepth: u<THREE.Texture | null>(null), tVol: u<THREE.Texture | null>(null), tAo: u<THREE.Texture | null>(null), uAoTexel: u(new THREE.Vector2()), uAoK: u(1), uInvVP: this.volMat.uniforms.uInvVP, uPrevVP: u(this.prevVP), uSubInv: u(new THREE.Matrix4()), uSubPrev: u(this.subPrev),
      uCam: this.volMat.uniforms.uCam, uSubC: u(new THREE.Vector3()), uSubH: u(new THREE.Vector3()), uSubRect: u(new THREE.Vector4()), uSubDepth: u(new THREE.Vector2()), uRange: u(new THREE.Vector2()),
      uVolTexel: u(new THREE.Vector2()), uShutter: u(0), uSmear: u(0.05), uFrame: this.volMat.uniforms.uFrame,
    },
  });
  private finMat = new THREE.RawShaderMaterial({
    vertexShader: 'precision highp float; attribute vec3 position; attribute vec2 uv; ' + VERT, fragmentShader: FINISH_FRAG, depthTest: false, depthWrite: false,
    uniforms: {
      tColor: u<THREE.Texture | null>(null), uTexel: u(new THREE.Vector2()), toneMappingExposure: u(1), uTime: u(0), uFlash: u(0), uSat: u(1), uCon: u(0.2), uWhite: u(new THREE.Vector3(1, 1, 1)),
      uLift: u(new THREE.Vector3()), uGamma: u(new THREE.Vector3(1, 1, 1)), uGain: u(new THREE.Vector3(1, 1, 1)), uShadowTint: u(new THREE.Vector3(1, 1, 1)), uHighTint: u(new THREE.Vector3(1, 1, 1)),
    },
  });

  constructor(canvas: HTMLCanvasElement, public scene: THREE.Scene, private camera: THREE.PerspectiveCamera, private sun: THREE.DirectionalLight | null = null) {
    this.renderer = new THREE.WebGLRenderer({ canvas, antialias: false, powerPreference: 'high-performance' });
    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.type = THREE.PCFShadowMap;
    this.renderer.shadowMap.autoUpdate = false;
    this.renderer.info.autoReset = false;
    this.vcam.layers.set(0);
    window.addEventListener('resize', () => this.apply());
  }

  setSun(l: THREE.DirectionalLight) { this.sun = l; }

  setQuality(q: Quality) {
    this.quality = q;
    this.level = q === 'auto' ? 1 : FIXED[q];
    this.warm = 0; this.drops = 0;
    this.apply();
  }

  /** Objeto al que sigue la cámara, con su caja en espacio local. */
  follow(o: THREE.Object3D, center: THREE.Vector3, half: THREE.Vector3) {
    if (this.subject === o) return;
    this.subject = o; o.updateMatrixWorld(); this.subPrev.copy(o.matrixWorld);
    this.motMat.uniforms.uSubC.value.copy(center); this.motMat.uniforms.uSubH.value.copy(half);
  }

  grade(g: Grade) {
    const f = this.finMat.uniforms;
    f.uSat.value = g.sat; f.uCon.value = g.con;
    for (const [k, v] of [['uWhite', g.white], ['uLift', g.lift], ['uGamma', g.gamma], ['uGain', g.gain], ['uShadowTint', g.shadow], ['uHighTint', g.high]] as const) f[k].value.fromArray(v);
  }

  apply() {
    const L = LEVELS[this.level], w = window.innerWidth, h = window.innerHeight, dpr = window.devicePixelRatio || 1;
    const px = L.px < 1 ? L.px : Math.min(dpr, L.px);
    this.renderer.setPixelRatio(px); U.uFine.value = this.level < 3 ? 1 : 0;
    this.renderer.setSize(w, h, false);
    this.camera.aspect = w / h;
    this.camera.updateProjectionMatrix();
    const W = Math.max(8, Math.round(w * px)), H = Math.max(8, Math.round(h * px)), hf = THREE.HalfFloatType;
    for (const t of [this.scn, this.hdr, this.vol, this.occ, this.refl]) { t?.depthTexture?.dispose(); t?.dispose(); }
    this.bloom?.dispose();
    this.scn = new THREE.WebGLRenderTarget(W, H, { type: hf, samples: L.msaa, depthTexture: new THREE.DepthTexture(W, H, THREE.UnsignedIntType) });
    this.hdr = new THREE.WebGLRenderTarget(W, H, { type: hf, depthBuffer: false });
    this.bloom = new UnrealBloomPass(new THREE.Vector2(W / 2, H / 2), 0.24, 0.6, 1.25);
    this.vol = L.vol ? new THREE.WebGLRenderTarget(W >> 1, H >> 1, { type: hf, depthBuffer: false }) : null;
    this.occ = L.ao ? new THREE.WebGLRenderTarget(W >> 1, H >> 1, { type: hf, format: THREE.RGFormat, depthBuffer: false, minFilter: THREE.NearestFilter, magFilter: THREE.NearestFilter }) : null;
    if (L.ao) { this.aoMat.defines.AO = L.ao; this.aoMat.needsUpdate = true; this.motMat.defines.OCCLUSION = 1; } else delete this.motMat.defines.OCCLUSION;
    this.volMat.defines.STEPS = L.vol || 1; this.volMat.needsUpdate = true;
    this.motMat.defines.BLUR = L.blur;
    if (L.vol) this.motMat.defines.VOLUME = 1; else delete this.motMat.defines.VOLUME;
    this.motMat.needsUpdate = true;
    this.refl = null;
    U.uReflOn.value = L.refl ? 1 : 0;
    if (L.refl) {
      this.refl = new THREE.WebGLRenderTarget(Math.round(W * L.refl), Math.round(H * L.refl), { type: hf, generateMipmaps: true, minFilter: THREE.LinearMipmapLinearFilter, samples: 0 });
      U.uRefl.value = this.refl.texture;
    }
    if (this.sun && this.sun.shadow.mapSize.x !== L.shadow) {
      this.sun.shadow.mapSize.set(L.shadow, L.shadow);
      this.sun.shadow.map?.dispose();
      this.sun.shadow.map = null as never;
    }
    this.prevPos.x = 1e9;
    this.onLevel?.();
  }

  /** Mide el tiempo entre fotogramas y ajusta el nivel en modo automático. */
  adapt(frameMs: number) {
    if (this.quality !== 'auto' || frameMs > 400) return;
    this.warm += frameMs;
    if (this.warm < 3000) return; // compilación de shaders
    this.ema += (frameMs - this.ema) * 0.05;
    this.slow = this.ema > 21 ? this.slow + frameMs : 0;
    this.fast = this.ema < 11.5 ? this.fast + frameMs : 0;
    let next = this.level;
    if (this.slow > 1600 && this.level < LEVELS.length - 1) { next++; this.drops++; }
    else if (this.fast > 9000 && this.level > 0 && this.drops === 0) next--;
    if (next !== this.level) { this.level = next; this.slow = this.fast = 0; this.ema = 16; this.warm = 1200; this.apply(); }
  }

  /** Se llama justo antes de cada fotograma. */
  before: (() => void) | null = null;
  /** Dibuja `scene` en `to` desde otra cámara, recortando lo que queda detrás de `face`. `res` recibe el tamaño del fotograma principal. */
  portal(scene: THREE.Scene, cam: THREE.PerspectiveCamera, to: THREE.WebGLRenderTarget, face: THREE.Plane, res: THREE.Vector2) {
    const r = this.renderer, L = LEVELS[this.level], w = Math.round(this.scn.width * (L.px < 1 ? 1 : 0.8)), h = Math.round(this.scn.height * (L.px < 1 ? 1 : 0.8)), on = U.uReflOn.value;
    if (to.width !== w || to.height !== h) to.setSize(w, h);
    res.set(this.scn.width, this.scn.height); oblique(cam, face); U.uReflOn.value = 0; r.shadowMap.needsUpdate = this.frame % 2 === 0; r.setRenderTarget(to); r.clear(); r.render(scene, cam); r.setRenderTarget(null); U.uReflOn.value = on;
  }
  /** En interiores no hay asfalto mojado, sol ni bruma. */
  indoor = false;
  private renderReflection() {
    const cam = this.camera, v = this.vcam, r = this.renderer, y = this.mirror;
    // en seco no hay charcos: la ciudad no se dibuja dos veces
    const on = !!this.refl && !this.indoor && U.uWet.value > 0.04 && cam.position.y > y + 0.05; U.uReflOn.value = on ? 1 : 0; if (!on) return;
    v.position.set(cam.position.x, 2 * y - cam.position.y, cam.position.z);
    cam.getWorldDirection(dir);
    look.copy(cam.position).add(dir); look.y = 2 * y - look.y; U.uReflY.value = y;
    v.up.set(0, 1, 0).applyQuaternion(cam.quaternion); v.up.y = -v.up.y;
    v.near = cam.near; v.far = cam.far;
    v.lookAt(look);
    v.updateMatrixWorld();
    v.projectionMatrix.copy(cam.projectionMatrix);
    v.projectionMatrixInverse.copy(cam.projectionMatrixInverse);
    U.uReflMatrix.value.set(0.5, 0, 0, 0.5, 0, 0.5, 0, 0.5, 0, 0, 0.5, 0.5, 0, 0, 0, 1).multiply(v.projectionMatrix).multiply(v.matrixWorldInverse);
    oblique(v, plane.setComponents(0, 1, 0, -y));
    for (const m of this.hideInReflection) m.visible = false;
    r.setRenderTarget(this.refl);
    r.clear();
    r.render(this.scene, v);
    for (const m of this.hideInReflection) m.visible = true;
  }

  /** Prepara las matrices de este fotograma y del anterior. */
  private track(dt: number) {
    const cam = this.camera, m = this.motMat.uniforms, vu = this.volMat.uniforms;
    cam.updateMatrixWorld();
    this.vp.multiplyMatrices(cam.projectionMatrix, cam.matrixWorldInverse);
    vu.uInvVP.value.copy(this.vp).invert(); vu.uCam.value.copy(cam.position);
    cam.getWorldDirection(dir);
    // en un corte de cámara no hay movimiento que desenfocar
    const cut = cam.position.distanceTo(this.prevPos) > 4.5 || dir.dot(this.prevDir) < 0.8;
    m.uShutter.value = cut ? 0 : this.shutter * Math.min(1, 1 / 60 / Math.max(dt, 0.004));
    m.uSmear.value = this.smear; m.uRange.value.set(cam.near, cam.far);
    this.prevPos.copy(cam.position); this.prevDir.copy(dir);
    if (!this.subject) return;
    const M = this.subject.matrixWorld; this.subject.updateMatrixWorld();
    m.uSubInv.value.copy(M).invert();
    // recuadro en pantalla y tramo de profundidad del protagonista
    const c = m.uSubC.value as THREE.Vector3, s = m.uSubH.value as THREE.Vector3, r = m.uSubRect.value.set(1, 1, 0, 0), z = m.uSubDepth.value.set(1e9, 0);
    for (let k = 0; k < 8; k++) {
      clip.set(c.x + (k & 1 ? s.x : -s.x), c.y + (k & 2 ? s.y : -s.y), c.z + (k & 4 ? s.z : -s.z), 1).applyMatrix4(M).applyMatrix4(this.vp);
      z.x = Math.min(z.x, clip.w); z.y = Math.max(z.y, clip.w);
      if (clip.w < 0.1) { r.set(0, 0, 1, 1); continue; }
      const x = (clip.x / clip.w) * 0.5 + 0.5, y = (clip.y / clip.w) * 0.5 + 0.5;
      r.set(Math.min(r.x, x), Math.min(r.y, y), Math.max(r.z, x), Math.max(r.w, y));
    }
  }

  private pass(mat: THREE.Material, to: THREE.WebGLRenderTarget | null) { this.quad.material = mat; this.renderer.setRenderTarget(to); this.quad.render(this.renderer); }

  render(dt: number, exposure: number) {
    const r = this.renderer, vu = this.volMat.uniforms, m = this.motMat.uniforms, f = this.finMat.uniforms;
    r.info.reset(); this.before?.();
    r.shadowMap.needsUpdate = true;
    this.frame = (this.frame + 1) % 64;
    this.renderReflection();
    this.track(dt);
    r.setRenderTarget(this.scn);
    r.clear();
    r.render(this.scene, this.camera);

    vu.uFrame.value = this.frame;
    if (this.vol) {
      const L = this.indoor ? null : this.sun, sm = L?.shadow.map;
      vu.tDepth.value = this.scn.depthTexture;
      vu.uShadowOn.value = sm && L!.intensity > 0.01 ? 1 : 0; if (this.indoor) vu.uSunCol.value.setRGB(0, 0, 0);
      vu.uShadow.value = sm?.depthTexture ?? null;
      if (L) { vu.uShadowM.value.copy(L.shadow.matrix); vu.uSunCol.value.copy(L.color).multiplyScalar(L.intensity); }
      vu.uHaze.value = this.haze; vu.uSunHaze.value = this.sunHaze; vu.uSpot.value = this.spot;
      this.pass(this.volMat, this.vol);
      m.tVol.value = this.vol.texture; m.uVolTexel.value.set(1 / this.vol.width, 1 / this.vol.height);
    }
    if (this.occ) {
      const a = this.aoMat.uniforms, e = this.camera.projectionMatrix.elements, w = this.occ.width, h = this.occ.height;
      a.tDepth.value = this.scn.depthTexture; a.uRay.value.set(2 / e[0], 2 / e[5], (e[8] - 1) / e[0], (e[9] - 1) / e[5]); a.uRange.value.set(this.camera.near, this.camera.far); a.uTexel.value.set(1 / this.scn.width, 1 / this.scn.height); a.uRadius.value = this.indoor ? 0.55 : 0.8;
      this.pass(this.aoMat, this.occ); m.tAo.value = this.occ.texture; m.uAoTexel.value.set(1 / w, 1 / h); m.uAoK.value = this.indoor ? 2 : 1.5;
    }
    m.tColor.value = this.scn.texture; m.tDepth.value = this.scn.depthTexture;
    this.pass(this.motMat, this.hdr);
    this.prevVP.copy(this.vp); if (this.subject) this.subPrev.copy(this.subject.matrixWorld);

    if (LEVELS[this.level].bloom) {
      this.bloom.strength = this.bloomK.strength; this.bloom.threshold = this.bloomK.threshold;
      this.bloom.render(r, this.hdr, this.hdr, dt, false);
    }
    f.tColor.value = this.hdr.texture; f.uTexel.value.set(1 / this.hdr.width, 1 / this.hdr.height); f.toneMappingExposure.value = exposure;
    f.uTime.value = (f.uTime.value + dt) % 100; f.uFlash.value = this.flash;
    this.pass(this.finMat, null);
  }
}
const dir = new THREE.Vector3(), look = new THREE.Vector3(), plane = new THREE.Plane(), clip = new THREE.Vector4(), q = new THREE.Vector4();
/** Plano de recorte oblicuo (Lengyel): el plano cercano pasa a ser `face`, en coordenadas de mundo. */
function oblique(cam: THREE.PerspectiveCamera, face: THREE.Plane) {
  const p = cut.copy(face).applyMatrix4(cam.matrixWorldInverse), e = cam.projectionMatrix.elements;
  clip.set(p.normal.x, p.normal.y, p.normal.z, p.constant); q.set((Math.sign(clip.x) + e[8]) / e[0], (Math.sign(clip.y) + e[9]) / e[5], -1, (1 + e[10]) / e[14]); clip.multiplyScalar(2 / clip.dot(q));
  e[2] = clip.x; e[6] = clip.y; e[10] = clip.z + 1; e[14] = clip.w;
}
const cut = new THREE.Plane();
