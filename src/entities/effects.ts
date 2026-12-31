/** Partículas (humo, chispas) y marcas de neumático. */
import * as THREE from 'three';
import { smokePuff, softDot } from '../world/textures';

class Particles {
  readonly points: THREE.Points;
  private i = 0;
  private pos: Float32Array; private vel: Float32Array; private data: Float32Array; private life: Float32Array; private max: Float32Array; private size0: Float32Array; private alpha0: Float32Array; private grow: Float32Array;
  readonly tint = { value: new THREE.Color(1, 1, 1) };
  private scale = { value: 600 };
  constructor(private n: number, tex: THREE.Texture, additive: boolean, private gravity: number, private drag: number) {
    this.pos = new Float32Array(n * 3).fill(-999); this.vel = new Float32Array(n * 3); this.data = new Float32Array(n * 3);
    this.life = new Float32Array(n); this.max = new Float32Array(n).fill(1); this.size0 = new Float32Array(n); this.alpha0 = new Float32Array(n); this.grow = new Float32Array(n);
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(this.pos, 3).setUsage(THREE.DynamicDrawUsage));
    g.setAttribute('data', new THREE.BufferAttribute(this.data, 3).setUsage(THREE.DynamicDrawUsage)); // tamaño, alfa, giro
    this.points = new THREE.Points(g, new THREE.ShaderMaterial({
      transparent: true, depthWrite: false, blending: additive ? THREE.AdditiveBlending : THREE.NormalBlending,
      uniforms: { map: { value: tex }, tint: this.tint, scale: this.scale },
      vertexShader: 'attribute vec3 data; uniform float scale; varying vec2 a; void main(){ a = data.yz; vec4 m = modelViewMatrix * vec4(position,1.0); gl_Position = projectionMatrix * m; a.x *= smoothstep(0.8, 3.5, -m.z); gl_PointSize = min(data.x * scale / max(-m.z, 0.3), 512.0); }',
      fragmentShader: 'uniform sampler2D map; uniform vec3 tint; varying vec2 a; void main(){ vec2 p = gl_PointCoord - .5; float s = sin(a.y), c = cos(a.y); vec4 t = texture2D(map, clamp(mat2(c,-s,s,c) * p + .5, 0., 1.)); gl_FragColor = vec4(t.rgb * tint, t.a * a.x); if (gl_FragColor.a < .003) discard; }',
    }));
    this.points.frustumCulled = false; this.points.renderOrder = 5; this.points.layers.set(1);
  }
  emit(x: number, y: number, z: number, vx: number, vy: number, vz: number, life: number, size: number, grow: number, alpha: number) {
    const i = this.i = (this.i + 1) % this.n;
    this.pos.set([x, y, z], i * 3); this.vel.set([vx, vy, vz], i * 3);
    this.life[i] = this.max[i] = life; this.size0[i] = size; this.grow[i] = grow; this.alpha0[i] = alpha; this.data[i * 3 + 2] = Math.random() * 6.28;
  }
  update(dt: number, viewH: number, fov: number) {
    this.scale.value = viewH / (2 * Math.tan((fov * Math.PI) / 360));
    const k = Math.exp(-this.drag * dt);
    for (let i = 0; i < this.n; i++) {
      const j = i * 3;
      if (this.life[i] <= 0) { this.data[j] = 0; this.data[j + 1] = 0; continue; }
      this.life[i] -= dt;
      const t = 1 - this.life[i] / this.max[i];
      this.vel[j] *= k; this.vel[j + 1] = this.vel[j + 1] * k - this.gravity * dt; this.vel[j + 2] *= k;
      this.pos[j] += this.vel[j] * dt; this.pos[j + 1] = Math.max(0.03, this.pos[j + 1] + this.vel[j + 1] * dt); this.pos[j + 2] += this.vel[j + 2] * dt;
      this.data[j] = this.size0[i] + this.grow[i] * t; this.data[j + 1] = this.alpha0[i] * (1 - t) * Math.min(1, t * 9 + 0.2); this.data[j + 2] += dt * 0.5;
    }
    this.points.geometry.attributes.position.needsUpdate = true; this.points.geometry.attributes.data.needsUpdate = true;
  }
}

const SEG = 700;
class Skids {
  readonly mesh: THREE.Mesh;
  private pos = new Float32Array(SEG * 12); private a = new Float32Array(SEG * 4); private i = 0;
  private last: ({ x: number; z: number; lx: number; lz: number; a: number } | null)[] = [null, null];
  constructor() {
    const g = new THREE.BufferGeometry(), idx = new Uint16Array(SEG * 6);
    for (let k = 0; k < SEG; k++) idx.set([0, 1, 2, 0, 2, 3].map((q) => q + k * 4), k * 6);
    g.setAttribute('position', new THREE.BufferAttribute(this.pos, 3)); g.setAttribute('alpha', new THREE.BufferAttribute(this.a, 1)); g.setIndex(new THREE.BufferAttribute(idx, 1));
    this.mesh = new THREE.Mesh(g, new THREE.ShaderMaterial({
      transparent: true, depthWrite: false, side: THREE.DoubleSide, polygonOffset: true, polygonOffsetFactor: -3, polygonOffsetUnits: -6,
      vertexShader: 'attribute float alpha; varying float a; void main(){ a = alpha; gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.0); }',
      fragmentShader: 'varying float a; void main(){ gl_FragColor = vec4(vec3(0.006), a); }',
    }));
    this.mesh.frustumCulled = false; this.mesh.renderOrder = 2; this.mesh.layers.set(1);
  }
  add(w: number, x: number, z: number, y: number, dx: number, dz: number, alpha: number) {
    if (alpha < 0.05) { this.last[w] = null; return; }
    const h = 0.115, l = this.last[w];
    if (l && (l.x - x) ** 2 + (l.z - z) ** 2 < 0.05) return;
    const lx = -dz * h, lz = dx * h;
    if (l && (l.x - x) ** 2 + (l.z - z) ** 2 < 16) {
      const k = this.i = (this.i + 1) % SEG;
      this.pos.set([l.x + l.lx, y, l.z + l.lz, l.x - l.lx, y, l.z - l.lz, x - lx, y, z - lz, x + lx, y, z + lz], k * 12); this.a.set([l.a, l.a, alpha, alpha], k * 4);
      const g = this.mesh.geometry; g.attributes.position.needsUpdate = true; g.attributes.alpha.needsUpdate = true;
    }
    this.last[w] = { x, z, lx, lz, a: alpha };
  }
}

export class Effects {
  readonly smoke = new Particles(420, smokePuff(), false, -0.35, 1.1);
  readonly sparks = new Particles(220, softDot(), true, 9, 0.6);
  readonly skids = new Skids();
  private acc = 0; private mist = 0;
  constructor(scene: THREE.Object3D) {
    scene.add(this.smoke.points, this.sparks.points, this.skids.mesh);
    this.sparks.tint.value.setRGB(6, 2.8, 0.8);
  }
  tyreSmoke(dt: number, x: number, z: number, y: number, vx: number, vz: number, k: number) {
    this.acc += dt * 46 * k;
    while (this.acc > 1) {
      this.acc--;
      const r = () => Math.random() - 0.5;
      this.smoke.emit(x + r() * 0.3, y + 0.12, z + r() * 0.3, vx * 0.16 + r() * 1.3, 0.5 + Math.random() * 0.9, vz * 0.16 + r() * 1.3, 0.9 + Math.random() * 1.1, 0.35, 2.4 + Math.random() * 1.8, 0.12 + k * 0.2);
    }
  }
  /** Agua pulverizada que levantan las ruedas en mojado. */
  spray(dt: number, x: number, z: number, y: number, vx: number, vz: number, k: number) {
    this.mist += dt * 34 * k;
    while (this.mist > 1) {
      this.mist--;
      const r = () => Math.random() - 0.5;
      this.smoke.emit(x + r() * 0.35, y + 0.14, z + r() * 0.35, vx * 0.42 + r() * 1.6, 0.9 + Math.random() * 1.1, vz * 0.42 + r() * 1.6, 0.4 + Math.random() * 0.4, 0.22, 1.7 + Math.random(), 0.05 + k * 0.09);
    }
  }
  burst(x: number, y: number, z: number, nx: number, nz: number, power: number) {
    const n = Math.min(46, 6 + power * 3);
    for (let i = 0; i < n; i++) { const r = () => (Math.random() - 0.5) * 2; this.sparks.emit(x, y + Math.random() * 0.4, z, nx * 3 + r() * (3 + power * 0.35), 1 + Math.random() * 4.5, nz * 3 + r() * (3 + power * 0.35), 0.25 + Math.random() * 0.55, 0.045, -0.02, 1); }
    if (power > 6) for (let i = 0; i < 7; i++) this.smoke.emit(x, y + 0.3, z, nx * 1.5 + Math.random() - 0.5, 0.8, nz * 1.5 + Math.random() - 0.5, 0.9, 0.4, 1.7, 0.22);
  }
  update(dt: number, viewH: number, fov: number, light: THREE.Color) {
    this.smoke.tint.value.copy(light);
    this.smoke.update(dt, viewH, fov); this.sparks.update(dt, viewH, fov);
  }
}
