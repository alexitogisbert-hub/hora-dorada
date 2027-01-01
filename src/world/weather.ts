/** Clima: chubascos que van y vienen, lluvia por partículas en GPU y salpicaduras en el suelo. */
import * as THREE from 'three';
import { clamp, damp, makeRng } from '../core/util';
import { U } from '../render/materials';

export type WeatherMode = 'variable' | 'despejado' | 'lluvia';
const DROPS = 7000, BOX = 34, HIGH = 20, SPLASH = 260;

const RAIN_VERT = /* glsl */ `
attribute vec3 seed; uniform vec3 uCam, uVel, uCamVel; uniform float uClock, uAmount, uNight; uniform vec3 uTint; uniform sampler2D uLightMap; uniform vec4 uLmRect;
varying float vA; varying vec2 vQ; varying vec3 vC;
void main() {
  // cada gota vive en una caja que envuelve a la cámara y se repite sin costuras
  vec3 box = vec3(${BOX}.0, ${HIGH}.0, ${BOX}.0), v = uVel * (0.85 + 0.3 * fract(seed.x * 7.3 + seed.z));
  vec3 p = mod(seed * box + v * uClock - uCam + box * 0.5, box) - box * 0.5 + uCam;
  // la estela sigue la velocidad relativa: al conducir, la lluvia viene de frente
  vec3 rel = v - uCamVel, ax = normalize(rel), to = p - uCam; float dist = length(to);
  vec3 side = normalize(cross(ax, to / max(dist, 1e-3)));
  float len = clamp(length(rel) * 0.021, 0.18, 1.0);
  p += side * position.x * (0.0045 + 0.0011 * dist) + ax * position.y * len;
  vec3 lm = texture2D(uLightMap, (p.xz - uLmRect.xy) * uLmRect.zw).rgb * uNight * exp(-max(p.y - 6.0, 0.0) * 0.35);
  vC = uTint + lm * 2.2;
  vA = step(fract(seed.y * 91.7 + seed.x * 13.1), uAmount) * smoothstep(0.5, 2.2, dist) * (1.0 - smoothstep(9.0, ${(BOX / 2).toFixed(1)}, dist));
  vQ = position.xy;
  gl_Position = projectionMatrix * viewMatrix * vec4(p, 1.0);
}`;
const RAIN_FRAG = 'varying float vA; varying vec2 vQ; varying vec3 vC; void main(){ float a = vA * (1. - abs(vQ.x) * 1.4) * smoothstep(-.5, .3, vQ.y) * (1.0 - smoothstep(.42, .5, vQ.y)) * .46; if (a < .004) discard; gl_FragColor = vec4(vC, a); }';

export class Weather {
  mode: WeatherMode = 'variable';
  /** Lluvia cayendo y agua acumulada en el suelo, 0..1. */
  rain = 0;
  wet = 0;
  private left = 170; private raining = false; private clock = 0;
  private drops: THREE.Mesh; private mat: THREE.ShaderMaterial;
  private splash: THREE.Points; private sp = new Float32Array(SPLASH * 3).fill(-999); private age = new Float32Array(SPLASH); private next = 0; private due = 0;
  private prev = new THREE.Vector3(); private camVel = new THREE.Vector3();

  constructor(scene: THREE.Object3D, private ground: (x: number, z: number) => number) {
    const rng = makeRng(901), g = new THREE.InstancedBufferGeometry(), seed = new Float32Array(DROPS * 3);
    for (let i = 0; i < seed.length; i++) seed[i] = rng();
    g.setAttribute('position', new THREE.Float32BufferAttribute([-0.5, -0.5, 0, 0.5, -0.5, 0, 0.5, 0.5, 0, -0.5, 0.5, 0], 3));
    g.setIndex([0, 1, 2, 0, 2, 3]); g.setAttribute('seed', new THREE.InstancedBufferAttribute(seed, 3)); g.instanceCount = DROPS;
    this.mat = new THREE.ShaderMaterial({
      vertexShader: RAIN_VERT, fragmentShader: RAIN_FRAG, transparent: true, depthWrite: false, side: THREE.DoubleSide,
      uniforms: { uCam: { value: new THREE.Vector3() }, uVel: { value: new THREE.Vector3(1.6, -11.5, 0.7) }, uCamVel: { value: this.camVel }, uClock: { value: 0 }, uAmount: U.uRain, uTint: { value: new THREE.Color() }, uNight: U.uNight, uLightMap: U.uLightMap, uLmRect: U.uLmRect },
    });
    this.drops = new THREE.Mesh(g, this.mat);
    const s = new THREE.BufferGeometry();
    s.setAttribute('position', new THREE.BufferAttribute(this.sp, 3).setUsage(THREE.DynamicDrawUsage)); s.setAttribute('age', new THREE.BufferAttribute(this.age, 1).setUsage(THREE.DynamicDrawUsage));
    this.splash = new THREE.Points(s, new THREE.ShaderMaterial({
      transparent: true, depthWrite: false, uniforms: { uTint: this.mat.uniforms.uTint, uScale: { value: 600 }, uNight: U.uNight, uLightMap: U.uLightMap, uLmRect: U.uLmRect },
      vertexShader: 'attribute float age; uniform float uScale, uNight; uniform vec3 uTint; uniform sampler2D uLightMap; uniform vec4 uLmRect; varying float a; varying vec3 c; void main(){ a = age; c = uTint + texture2D(uLightMap, (position.xz - uLmRect.xy) * uLmRect.zw).rgb * uNight * 2.2; vec4 m = modelViewMatrix * vec4(position, 1.); gl_Position = projectionMatrix * m; gl_PointSize = min(.13 * uScale / max(-m.z, .5), 60.); }',
      // anillo tumbado que se abre y chorrito central
      fragmentShader: 'varying float a; varying vec3 c; void main(){ vec2 p = vec2(gl_PointCoord.x - .5, 1. - gl_PointCoord.y) * 2.; float r = length(vec2(p.x, (p.y - .35) * 3.)), s = (1.0 - smoothstep(.0, .16, abs(r - a * .85))) * .7 + (1.0 - smoothstep(.0, .1, abs(p.x))) * (1.0 - smoothstep(.3, .35 + 1.1 * a, p.y)) * step(.3, p.y) * (1. - a); float k = min(s, 1.) * (1. - a) * .55; if (k < .01) discard; gl_FragColor = vec4(c, k); }',
    }));
    for (const o of [this.drops, this.splash]) { o.frustumCulled = false; o.renderOrder = 6; o.layers.set(1); o.visible = false; scene.add(o); }
  }

  setMode(m: WeatherMode) { this.mode = m; if (m === 'variable') this.left = Math.min(this.left, 60); }

  /** running: el tiempo solo cambia mientras se juega. roofY: altura del suelo bajo el jugador si está en una azotea. */
  update(dt: number, running: boolean, cam: THREE.PerspectiveCamera, tint: THREE.Color, viewH: number, roofY: number) {
    if (running && this.mode === 'variable' && (this.left -= dt) <= 0) { this.raining = !this.raining; this.left = this.raining ? 90 + Math.random() * 60 : 180 + Math.random() * 150; }
    const goal = this.mode === 'lluvia' || (this.mode === 'variable' && this.raining) ? 1 : 0;
    // al llover el suelo se empapa en segundos; secarse lleva más de un minuto
    this.rain = damp(this.rain, goal, 0.45, dt); if (Math.abs(this.rain - goal) < 0.004) this.rain = goal;
    this.wet = this.rain > this.wet ? damp(this.wet, this.rain, 0.6, dt) : Math.max(0, this.wet - dt / 80);
    U.uRain.value = this.rain; U.uWet.value = this.wet;

    const on = this.rain > 0.01;
    this.drops.visible = this.splash.visible = on;
    // velocidad de cámara suavizada; un corte de plano no cuenta
    tmp.copy(cam.position).sub(this.prev).divideScalar(Math.max(dt, 1e-3)); this.prev.copy(cam.position);
    if (tmp.lengthSq() < 9000) this.camVel.lerp(tmp, 1 - Math.exp(-9 * dt));
    if (!on) return;
    this.clock += dt; this.mat.uniforms.uClock.value = this.clock;
    this.mat.uniforms.uCam.value.copy(cam.position); this.mat.uniforms.uTint.value.copy(tint);
    (this.splash.material as THREE.ShaderMaterial).uniforms.uScale.value = viewH / (2 * Math.tan((cam.fov * Math.PI) / 360));
    for (let i = 0; i < SPLASH; i++) this.age[i] = Math.min(1, this.age[i] + dt * 4.2);
    this.due = Math.min(this.due + dt * SPLASH * 4 * this.rain, SPLASH);
    cam.getWorldDirection(tmp);
    const f = Math.atan2(tmp.x, tmp.z);
    while (this.due >= 1) {
      this.due--;
      const i = this.next = (this.next + 1) % SPLASH, a = f + (Math.random() - 0.5) * 1.9, r = 1.5 + Math.random() * 13, x = cam.position.x + Math.sin(a) * r, z = cam.position.z + Math.cos(a) * r;
      this.sp[i * 3] = x; this.sp[i * 3 + 1] = clamp(roofY > 1 ? roofY : this.ground(x, z), -5, 400) + 0.07; this.sp[i * 3 + 2] = z; this.age[i] = 0;
    }
    this.splash.geometry.attributes.position.needsUpdate = true; this.splash.geometry.attributes.age.needsUpdate = true;
  }
}
const tmp = new THREE.Vector3();
