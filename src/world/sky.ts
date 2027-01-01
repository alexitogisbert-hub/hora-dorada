/** Cielo, sol/luna, niebla e iluminación ambiental según la hora del día. */
import * as THREE from 'three';
import { clamp01, lerp, smoothstep } from '../core/util';
import { U } from '../render/materials';
import { Encuadre, RecorteSombra } from '../render/recorte';

interface Key { e: number; zen: number; zi: number; hor: number; hi: number; glow: number; gi: number; sun: number; si: number; env: number; exp: number; cloud: number; ci: number; shade: number; sh: number }
/** Paleta por elevación solar en grados. */
const KEYS: Key[] = [
  { e: -16, zen: 0x070c1c, zi: 0.55, hor: 0x18233f, hi: 0.55, glow: 0x18233f, gi: 0.1, sun: 0xff7030, si: 0, env: 1.6, exp: 1.12, cloud: 0x2a3550, ci: 0.4, shade: 0x0a0f1c, sh: 0.4 },
  { e: -6, zen: 0x101d48, zi: 0.7, hor: 0x4d5578, hi: 0.7, glow: 0xff7440, gi: 0.45, sun: 0xff6028, si: 0, env: 1.6, exp: 1.12, cloud: 0x5f5c78, ci: 0.6, shade: 0x1a2140, sh: 0.6 },
  { e: 0, zen: 0x25407c, zi: 0.8, hor: 0xcf9470, hi: 0.8, glow: 0xff8038, gi: 1.3, sun: 0xff7030, si: 1.6, env: 1.6, exp: 1.08, cloud: 0xeab08c, ci: 0.95, shade: 0x4a466c, sh: 0.8 },
  { e: 7, zen: 0x33609f, zi: 0.8, hor: 0xe39a62, hi: 0.8, glow: 0xff8a30, gi: 1.25, sun: 0xffa052, si: 6.2, env: 1.65, exp: 1.02, cloud: 0xffcf9a, ci: 1.3, shade: 0x8a7f92, sh: 0.8 },
  { e: 20, zen: 0x3a74c2, zi: 0.85, hor: 0xd6cdbf, hi: 0.95, glow: 0xffc27a, gi: 0.95, sun: 0xffcf95, si: 5.6, env: 1.6, exp: 0.9, cloud: 0xfff4e2, ci: 1.35, shade: 0x9aa6b8, sh: 0.9 },
  { e: 60, zen: 0x2a66bd, zi: 0.9, hor: 0xb7d2e6, hi: 1.0, glow: 0xfff3dc, gi: 0.9, sun: 0xfff2df, si: 5.4, env: 1.6, exp: 0.82, cloud: 0xffffff, ci: 1.4, shade: 0xa9b8ca, sh: 0.95 },
];

const SKY_FRAG = /* glsl */ `
uniform vec3 uZen, uHor, uGlow, uCloud, uShade, uSunDir2, uMoonDir, uSunCol;
uniform float uStars, uTime2, uEnv, uDisc, uOver;
uniform sampler2D uNoise2;
varying vec3 vDir;
float h13(vec3 p){ p = fract(p * .1031); p += dot(p, p.zyx + 31.32); return fract((p.x + p.y) * p.z); }
float fbm(vec2 p){ return texture2D(uNoise2, p).r * .55 + texture2D(uNoise2, p * 2.7 + .3).g * .3 + texture2D(uNoise2, p * 7.1).b * .15; }
void main() {
  vec3 d = normalize(vDir);
  float up = max(d.y, 0.0);
  float s = max(dot(d, uSunDir2), 0.0);
  float hz = exp(-up * 5.5);
  vec3 col = mix(uZen, uHor, hz);
  col = mix(col, uHor * 0.92 + uZen * 0.08, exp(-up * 16.0) * 0.6);
  float az = max(dot(normalize(d.xz + 1e-5), normalize(uSunDir2.xz + 1e-5)), 0.0);
  col += uGlow * (pow(s, 6.0) * 0.2 + pow(s, 48.0) * 0.34 + pow(s, 400.0) * 1.2);
  col += uGlow * pow(az, 3.0) * exp(-up * 7.0) * 0.32;
  // nubes: dos capas de cirros y cúmulos bajos, iluminadas desde el sol
  if (d.y > 0.015) {
    vec2 p = d.xz / (d.y + 0.12);
    vec2 q = p * 0.052 + uTime2 * vec2(0.0006, 0.0003);
    float n = fbm(q), n2 = fbm(q + normalize(uSunDir2.xz + 1e-4) * 0.012);
    float cov = smoothstep(0.5 - 0.6 * uOver, 0.74 - 0.42 * uOver, n) * smoothstep(0.015, 0.16 - 0.1 * uOver, d.y);
    float wisps = smoothstep(0.42, 0.85, fbm(p * vec2(0.02, 0.075) + 0.6)) * 0.4 * smoothstep(0.05, 0.3, d.y);
    float light = clamp(0.55 + (n - n2) * 6.0, 0.0, 1.0);
    vec3 cc = mix(uShade, uCloud + uGlow * pow(s, 5.0) * 0.8, light);
    col = mix(col, cc, cov * mix(0.88, 0.97, uOver));
    col = mix(col, uCloud, wisps * (1.0 - uOver));
    if (uStars > 0.01) {
      vec3 g = d * 260.0, c = floor(g);
      float h = h13(c);
      float st = step(0.9975, h) * (1.0 - smoothstep(0.0, 0.45, length(fract(g) - 0.5)));
      col += st * uStars * (1.0 - cov) * (0.5 + 1.8 * fract(h * 913.0)) * vec3(0.9, 0.95, 1.1);
    }
  }
  float m = dot(d, uMoonDir);
  if (uDisc > 0.5) {
    col += uSunCol * smoothstep(0.99985, 0.99994, dot(d, uSunDir2)) * 38.0 * smoothstep(-0.02, 0.02, d.y) * (1.0 - uOver);
    float disc = smoothstep(0.99972, 0.9998, m);
    col = mix(col, vec3(1.7, 1.75, 1.8) * (0.7 + 0.5 * texture2D(uNoise2, d.xz * 9.0).r), disc * uStars);
  }
  col += vec3(0.4, 0.5, 0.75) * pow(max(m, 0.0), 220.0) * 0.35 * uStars;
  // sierra lejana en el horizonte
  float a = atan(d.z, d.x);
  float ridge = 0.012 + 0.034 * texture2D(uNoise2, vec2(a * 0.32, 0.37)).r + 0.012 * texture2D(uNoise2, vec2(a * 1.7, 0.71)).g;
  float hill = 1.0 - smoothstep(ridge - 0.002, ridge + 0.002, d.y);
  col = mix(col, mix(uHor * 0.72 + uZen * 0.12, uHor + uGlow * pow(az, 6.0) * 0.4, 0.45), hill * 0.75);
  if (d.y < 0.0) col = mix(col, uEnv > 0.5 ? uHor * 0.2 + uSunCol * vec3(0.3, 0.26, 0.2) * (smoothstep(-0.02, 0.25, uSunDir2.y) * (1.0 - 0.8 * uOver)) : uHor, (1.0 - smoothstep(-0.05, 0.0, d.y)));
  // la luz ambiental de un cielo azul llega ya mezclada con la que rebota en las fachadas
  if (uEnv > 0.5) col = mix(vec3(dot(col, vec3(0.3, 0.59, 0.11))), col, 0.62);
  gl_FragColor = vec4(col, 1.0);
}`;

export class Sky {
  hour = 19.3;
  readonly sunDir = new THREE.Vector3();
  readonly moonDir = new THREE.Vector3(-0.45, 0.62, -0.62).normalize();
  readonly light = new THREE.DirectionalLight(0xffffff, 1);
  /** Hacia el sol o la luna, según quién alumbre. */
  get lightDir() { return tmpD.subVectors(this.light.position, this.light.target.position).normalize(); }
  readonly dome: THREE.Mesh;
  elevation = 0;
  exposure = 1;
  shadowRange = 80;
  /** Cielo cubierto, 0..1. */
  overcast = 0;
  private envOver = 0;
  private mat: THREE.ShaderMaterial;
  private envScene = new THREE.Scene();
  private envWin: THREE.MeshBasicMaterial;
  private envWall: THREE.MeshBasicMaterial;
  private envLamp: THREE.MeshBasicMaterial;
  private pmrem: THREE.PMREMGenerator;
  private envRT: THREE.WebGLRenderTarget | null = null;
  private envHour = -99;
  private fog = new THREE.FogExp2(0xffffff, 0.0026);

  constructor(private scene: THREE.Scene, private renderer: THREE.WebGLRenderer) {
    const c = () => ({ value: new THREE.Color() });
    this.mat = new THREE.ShaderMaterial({
      side: THREE.BackSide, depthWrite: false, depthTest: true, fog: false, toneMapped: false,
      uniforms: {
        uZen: c(), uHor: c(), uGlow: c(), uCloud: c(), uShade: c(), uSunCol: c(), uSunDir2: { value: this.sunDir }, uMoonDir: { value: this.moonDir },
        uStars: { value: 0 }, uTime2: { value: 0 }, uEnv: { value: 0 }, uDisc: { value: 1 }, uOver: { value: 0 }, uNoise2: U.uNoise,
      },
      vertexShader: 'varying vec3 vDir; void main(){ vDir = position; vec4 p = projectionMatrix * modelViewMatrix * vec4(position, 1.0); gl_Position = p; }',
      fragmentShader: SKY_FRAG,
    });
    const g = new THREE.SphereGeometry(1, 48, 32);
    this.dome = new THREE.Mesh(g, this.mat);
    this.dome.scale.setScalar(1700);
    this.dome.renderOrder = -10;
    this.dome.frustumCulled = false;
    scene.add(this.dome);

    // entorno para los reflejos de carrocerías y cristales: cielo + siluetas de edificios + farolas
    const ed = new THREE.Mesh(g, this.mat); ed.scale.setScalar(80); this.envScene.add(ed);
    this.envWall = new THREE.MeshBasicMaterial(); this.envWin = new THREE.MeshBasicMaterial(); this.envLamp = new THREE.MeshBasicMaterial();
    for (let i = 0; i < 26; i++) {
      const a = (i / 26) * Math.PI * 2, h = 7 + ((i * 7919) % 11) * 1.5;
      if (Math.abs(Math.cos(a)) > 0.955 || Math.abs(Math.sin(a)) > 0.97) continue; // huecos de las calles
      const b = new THREE.Mesh(new THREE.BoxGeometry(6.5, h, 1), this.envWall); b.position.set(Math.cos(a) * 30, h / 2 - 1.5, Math.sin(a) * 30); b.lookAt(0, h / 2 - 1.5, 0); this.envScene.add(b);
      for (let k = 0; k < 7; k++) { const w = new THREE.Mesh(new THREE.PlaneGeometry(0.9, 0.9), this.envWin); w.position.set((((k * 37 + i * 13) % 5) - 2) * 1.2, (((k * 53 + i * 7) % 7) / 7 - 0.4) * h * 0.8, 0.55); b.add(w); }
    }
    for (let i = 0; i < 12; i++) { const l = new THREE.Mesh(new THREE.BoxGeometry(0.35, 0.12, 1.4), this.envLamp); l.position.set(i % 2 ? 5 : -5, 6, (i - 5.5) * 5); this.envScene.add(l); }

    const L = this.light;
    L.castShadow = true;
    L.shadow.mapSize.set(2048, 2048);
    L.shadow.bias = -0.0004; L.shadow.normalBias = 0.045; L.shadow.radius = 2.2;
    L.shadow.camera.near = 1; L.shadow.camera.far = 620;
    // three avisa aquí de la cámara que va a dibujar, también desde los escaparates
    const vista = new Encuadre(); scene.onBeforeRender = (_r, _s, cam) => vista.mira(cam, this.lightDir);
    Object.assign(L.shadow, { _frustum: new RecorteSombra(vista) });
    scene.add(L, L.target);
    scene.fog = this.fog;
    this.pmrem = new THREE.PMREMGenerator(renderer);
    U.uSunDir.value = this.sunDir;
  }

  get isNight() { return this.elevation < -3; }
  get clock() { const m = Math.floor((this.hour % 1) * 60); return `${String(Math.floor(this.hour)).padStart(2, '0')}:${String(m).padStart(2, '0')}`; }

  update(dt: number, focus: THREE.Vector3, camera: THREE.Camera) {
    // un día dura ~20 min; la hora dorada y el anochecer transcurren más despacio
    const golden = this.elevation > -7 && this.elevation < 14;
    this.hour = (this.hour + (dt * 24) / (20 * 60) * (golden ? 0.45 : 1.15)) % 24;

    const a = ((this.hour - 6.5) / 14) * Math.PI; // salida 6:30, puesta 20:30
    const sa = this.hour > 6.5 && this.hour < 20.5 ? Math.sin(a) : -Math.sin((((this.hour + 24 - 20.5) % 24) / 10) * Math.PI);
    const ca = this.hour > 6.5 && this.hour < 20.5 ? Math.cos(a) : -Math.cos((((this.hour + 24 - 20.5) % 24) / 10) * Math.PI);
    this.sunDir.set(ca, sa * 0.92, sa * 0.5 + 0.05).normalize();
    this.elevation = THREE.MathUtils.radToDeg(Math.asin(this.sunDir.y));

    const e = this.elevation;
    let i = 0;
    while (i < KEYS.length - 2 && e > KEYS[i + 1].e) i++;
    const A = KEYS[i], B = KEYS[i + 1], t = clamp01((e - A.e) / (B.e - A.e));
    const u = this.mat.uniforms;
    const mix = (out: THREE.Color, k: 'zen' | 'hor' | 'glow' | 'cloud' | 'shade', m: 'zi' | 'hi' | 'gi' | 'ci' | 'sh') =>
      out.set(A[k]).multiplyScalar(A[m]).lerp(tmp.set(B[k]).multiplyScalar(B[m]), t);
    mix(u.uZen.value, 'zen', 'zi'); mix(u.uHor.value, 'hor', 'hi'); mix(u.uGlow.value, 'glow', 'gi'); mix(u.uCloud.value, 'cloud', 'ci'); mix(u.uShade.value, 'shade', 'sh');
    // nublado: todo tira a un gris frío y el resplandor del sol se apaga
    const O = this.overcast;
    if (O > 0) {
      const lum = (c: THREE.Color) => c.r * 0.3 + c.g * 0.59 + c.b * 0.11, grey = (c: THREE.Color, k: number, m: number) => { const l = lum(c) * m; c.lerp(tmp.setRGB(l * 0.9, l, l * 1.12), O * k); };
      grey(u.uHor.value, 0.85, 0.62); grey(u.uZen.value, 0.85, 0.8); grey(u.uCloud.value, 0.9, 0.5); grey(u.uShade.value, 0.9, 0.62); u.uGlow.value.multiplyScalar(1 - 0.86 * O);
    }
    u.uOver.value = O;
    u.uSunCol.value.set(A.sun).lerp(tmp.set(B.sun), t);
    u.uStars.value = smoothstep(-3, -11, e) * (1 - O);
    u.uTime2.value += dt;

    this.fog.color.copy(u.uHor.value).multiplyScalar(0.86).lerp(tmp.copy(u.uZen.value), 0.16);
    U.uFogSun.value.copy(u.uGlow.value).multiplyScalar(0.5).add(tmp.copy(u.uHor.value).multiplyScalar(0.28));
    U.uFogSunAmt.value = smoothstep(-9, 2, e) * (1 - 0.65 * smoothstep(14, 40, e));
    this.fog.density = lerp(0.0015, 0.0019, 1 - smoothstep(8, 30, e)) + 0.0021 * O;

    U.uNight.value = smoothstep(4, -5, e);
    U.uLit.value = 0.16 * O * (1 - U.uNight.value) + 0.05 + 0.47 * smoothstep(9, -4, e) - 0.2 * smoothstep(0.5, 3, this.hour < 6 ? this.hour : 0);
    U.uTime.value += dt;
    this.exposure = lerp(A.exp, B.exp, t);
    this.scene.environmentIntensity = lerp(A.env, B.env, t);

    // sol o luna, nunca ambos
    const L = this.light;
    const sunI = lerp(A.si, B.si, t) * smoothstep(-0.5, 1.5, e) * (1 - 0.88 * O);
    const dir = e > -2 ? this.sunDir : this.moonDir;
    if (e > -2) { L.color.copy(u.uSunCol.value); L.intensity = sunI; }
    else { L.color.set(0x8ea6dc); L.intensity = 0.55 * smoothstep(-3, -8, e) * (1 - 0.96 * O); }
    const r = this.shadowRange, sc = L.shadow.camera;
    if (sc.right !== r) { sc.left = sc.bottom = -r; sc.right = sc.top = r; sc.updateProjectionMatrix(); }
    // encaja el centro en la rejilla del mapa de sombras para que no vibren
    const texel = (2 * r) / L.shadow.mapSize.x;
    side.crossVectors(UP, dir).normalize(); up.crossVectors(dir, side);
    const px = Math.round(focus.dot(side) / texel) * texel, py = Math.round(focus.dot(up) / texel) * texel, pz = focus.dot(dir);
    L.target.position.set(0, 0, 0).addScaledVector(side, px).addScaledVector(up, py).addScaledVector(dir, pz);
    L.position.copy(L.target.position).addScaledVector(dir, 330);
    L.target.updateMatrixWorld();

    this.dome.position.copy(camera.position);
    if (Math.abs(this.hour - this.envHour) > 0.07 || Math.abs(O - this.envOver) > 0.12) this.refreshEnvironment();
  }

  private refreshEnvironment() {
    this.envHour = this.hour; this.envOver = this.overcast;
    const u = this.mat.uniforms, n = U.uNight.value;
    this.envWall.color.copy(u.uHor.value).multiplyScalar(0.42).lerp(tmp.copy(u.uZen.value).multiplyScalar(0.45), 0.4);
    this.envWin.color.set(0xffc58a).multiplyScalar(0.05 + 1.5 * n);
    this.envLamp.color.set(0xffb469).multiplyScalar(0.1 + 9 * n);
    u.uEnv.value = 1; u.uDisc.value = 0;
    const old = this.envRT;
    this.envRT = this.pmrem.fromScene(this.envScene, 0.012, 0.1, 200);
    this.scene.environment = this.envRT.texture;
    old?.dispose();
    u.uEnv.value = 0; u.uDisc.value = 1;
    void this.renderer;
  }
}
const tmp = new THREE.Color();
const tmpD = new THREE.Vector3();
const side = new THREE.Vector3(), up = new THREE.Vector3(), UP = new THREE.Vector3(0, 1, 0);
