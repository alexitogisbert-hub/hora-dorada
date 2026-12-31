/** Peatones: recorren las aceras, se paran a mirar el móvil y se apartan si un coche se les echa encima. */
import * as THREE from 'three';
import { clone } from 'three/addons/utils/SkeletonUtils.js';
import type { Box, ColliderGrid } from '../core/collision';
import type { Rig } from '../core/models';
import { clamp, damp, dampAngle, makeRng } from '../core/util';
import { CURB, type Block, type CityPlan } from './plan';

const COUNT = 46, NEAR = 14, FAR = 78, R = 0.3;
/** Distancias al bordillo por las que se puede caminar, por orden de preferencia. */
const LANES = [2.8, 3.5, 2.4, 3.1, 2.05];
type Doing = 'andar' | 'pasear' | 'quieto' | 'mirar' | 'movil' | 'huir';
const NATIVE = { andar: 1.01, pasear: 0.85, correr: 2.9 };
interface Car { x: number; z: number; vx: number; vz: number; heading: number; halfL: number; halfW: number; speed: number }

class Walker {
  readonly root = new THREE.Group();
  x = 0; z = 0; heading = 0; on = false;
  block!: Block; s = 0; dir = 1; off = 2.8; want = 2.8; lane = 0;
  doing: Doing = 'andar'; left = 0; pace = 1; fx = 0; fz = 0; skip = 0; stuck = 0;
  private mixer: THREE.AnimationMixer; private act = new Map<string, THREE.AnimationAction>(); private cur = '';
  constructor(rig: Rig, seed: number) {
    const o = clone(rig.scene); o.scale.setScalar(0.01 * (0.97 + (seed % 7) * 0.01)); this.root.add(o);
    this.mixer = new THREE.AnimationMixer(o);
    for (const [n, c] of rig.clips) if (n !== 'sprint') { const a = this.mixer.clipAction(c); a.play(); a.setEffectiveWeight(0); a.time = (seed * 0.37) % c.duration; this.act.set(n, a); }
  }
  pose(dt: number, speed: number) {
    const n = this.doing === 'huir' ? 'correr' : this.doing;
    if (this.cur === '') this.act.get(n)!.setEffectiveWeight(1);
    this.cur = n;
    for (const [k, a] of this.act) { const w = damp(a.getEffectiveWeight(), k === n ? 1 : 0, 7, dt); a.enabled = w > 0.004; a.setEffectiveWeight(w); }
    for (const k of ['andar', 'pasear', 'correr'] as const) this.act.get(k)!.timeScale = Math.max(0.3, speed / NATIVE[k]);
    this.mixer.update(dt);
  }
}

export class People {
  readonly list: Walker[] = [];
  private rng = makeRng(2718); private buf: Box[] = []; private frame = 0;

  constructor(private plan: CityPlan, private grid: ColliderGrid, rigs: Rig[], scene: THREE.Object3D) {
    for (let i = 0; i < COUNT; i++) { const w = new Walker(rigs[i % rigs.length], i); w.root.visible = false; scene.add(w.root); this.list.push(w); }
  }

  /** Punto del perímetro de la manzana a `off` metros del bordillo, y su dirección de avance. */
  private at(b: Block, s: number, off: number, out: { x: number; z: number; h: number }) {
    const w = b.x1 - b.x0 - off * 2, d = b.z1 - b.z0 - off * 2, L = 2 * (w + d); s = ((s % L) + L) % L;
    if (s < w) { out.x = b.x0 + off + s; out.z = b.z0 + off; out.h = Math.PI / 2; }
    else if (s < w + d) { out.x = b.x1 - off; out.z = b.z0 + off + s - w; out.h = 0; }
    else if (s < 2 * w + d) { out.x = b.x1 - off - (s - w - d); out.z = b.z1 - off; out.h = -Math.PI / 2; }
    else { out.x = b.x0 + off; out.z = b.z1 - off - (s - 2 * w - d); out.h = Math.PI; }
    return out;
  }
  private free(x: number, z: number, r = R) { return !this.grid.query(x - r, z - r, x + r, z + r, this.buf).some((b) => b.y1 > 0.4 && b.y0 < 1.7 && x > b.x0 - r && x < b.x1 + r && z > b.z0 - r && z < b.z1 + r); }

  /** ¿Hay un edificio entre la cámara y este punto? */
  private hidden(c: THREE.Vector3, x: number, z: number) { return this.grid.sweep(c.x, 1.6, c.z, x, 1.6, z, 0) < 1; }

  private spawn(w: Walker, cam: THREE.Vector3, fx: number, fz: number, first: boolean): boolean {
    const r = this.rng, b = r.pick(this.plan.blocks), near = Math.hypot(clamp(cam.x, b.x0, b.x1) - cam.x, clamp(cam.z, b.z0, b.z1) - cam.z);
    if (near > FAR - 10) return false;
    w.s = r.range(0, 2 * (b.x1 - b.x0 + b.z1 - b.z0)); w.lane = r.int(0, 1); w.off = w.want = LANES[w.lane];
    const p = this.at(b, w.s, w.off, P), dx = p.x - cam.x, dz = p.z - cam.z, d = Math.hypot(dx, dz);
    if (d > FAR - 6 || d < (first ? 7 : NEAR)) return false;
    if (!first && d < 55 && (dx * fx + dz * fz) / d > 0.3) return false; // no aparecer a la vista
    if (!this.free(p.x, p.z, 0.45) || this.list.some((o) => o !== w && o.on && (o.x - p.x) ** 2 + (o.z - p.z) ** 2 < 6)) return false;
    if (r.chance(0.9) && this.hidden(cam, p.x, p.z)) return false; // la gente, donde se la ve
    w.block = b; w.dir = r.chance(0.5) ? 1 : -1; w.x = p.x; w.z = p.z; w.heading = p.h + (w.dir < 0 ? Math.PI : 0); w.on = true;
    w.pace = r.range(1.05, 1.45); this.choose(w, r.chance(0.7));
    w.root.rotation.y = w.heading;
    return true;
  }
  private choose(w: Walker, walk: boolean) {
    const r = this.rng;
    if (walk) { w.doing = r.chance(0.7) ? 'andar' : 'pasear'; w.left = r.range(12, 40); } else { w.doing = r.pick(['quieto', 'mirar', 'movil', 'movil'] as const); w.left = w.doing === 'mirar' ? 4.6 : r.range(6, 16); }
  }

  update(dt: number, cam: THREE.Camera, car: Car, walker: { x: number; z: number; y: number } | null, night: number, rain: number) {
    cam.getWorldDirection(D); const fl = Math.hypot(D.x, D.z) || 1, fx = D.x / fl, fz = D.z / fl, c = cam.position, first = this.frame === 0;
    this.frame++;
    // de noche y con lluvia hay menos gente
    const quota = Math.round(COUNT * (1 - 0.35 * night) * (1 - 0.5 * rain));
    this.list.forEach((w, i) => {
      const d = w.on ? Math.hypot(w.x - c.x, w.z - c.z) : 1e9;
      if (w.on && d > 34 && (this.frame + i * 7) % 90 === 0 && this.hidden(c, w.x, w.z)) w.on = false;
      if (w.on && (d > FAR || (i >= quota && d > 40))) w.on = false;
      if (!w.on) { if (i < quota) for (let k = 0; k < (first ? 200 : 6) && !this.spawn(w, c, fx, fz, first); k++); w.root.visible = false; if (!w.on) return; }
      const speed = dt > 0 ? this.move(w, dt, car, walker) : 0;
      w.root.position.set(w.x, CURB, w.z); w.root.rotation.y = dampAngle(w.root.rotation.y, w.heading, 7, dt);
      const ahead = (w.x - c.x) * fx + (w.z - c.z) * fz;
      w.root.visible = d < 6 || ahead > d * 0.3;
      // lejos basta con animar uno de cada dos o tres fotogramas
      w.skip += dt;
      if (w.root.visible && (d < 28 || (this.frame + i) % (d < 50 ? 2 : 3) === 0)) { w.pose(Math.min(w.skip, 0.1), speed); w.skip = 0; }
    });
  }

  private move(w: Walker, dt: number, car: Car, me: { x: number; z: number; y: number } | null): number {
    const ox = w.x, oz = w.z;
    // ¿pasa el coche por aquí en el próximo segundo?
    const rx = w.x - car.x, rz = w.z - car.z, v2 = car.vx * car.vx + car.vz * car.vz;
    if (v2 > 16 && rx * rx + rz * rz < 900) {
      const t = clamp((rx * car.vx + rz * car.vz) / v2, 0, 1.2), mx = rx - car.vx * t, mz = rz - car.vz * t, m = Math.hypot(mx, mz);
      if (m < 2.3) {
        const v = Math.sqrt(v2), side = Math.sign(rx * car.vz - rz * car.vx) || 1;
        let ex = (side * car.vz) / v, ez = (-side * car.vx) / v;
        if (!this.free(w.x + ex * 1.2, w.z + ez * 1.2)) { ex = -ex; ez = -ez; if (!this.free(w.x + ex * 1.2, w.z + ez * 1.2)) { ex = car.vx / v; ez = car.vz / v; } }
        w.fx = ex; w.fz = ez; w.doing = 'huir'; w.left = 1.1;
      }
    }
    w.left -= dt;
    let speed = 0;
    if (w.doing === 'huir') {
      speed = 5.2; const nx = w.x + w.fx * speed * dt, nz = w.z + w.fz * speed * dt;
      if (this.free(nx, nz)) { w.x = nx; w.z = nz; } else speed = 0;
      w.heading = Math.atan2(w.fx, w.fz);
      if (w.left <= 0) this.rejoin(w);
    } else {
      if (w.left <= 0) this.choose(w, w.doing !== 'andar' && w.doing !== 'pasear' ? true : this.rng.chance(0.55));
      if (w.doing === 'andar' || w.doing === 'pasear') {
        speed = w.doing === 'andar' ? w.pace : 0.85;
        const b = w.block;
        // mira un paso por delante y cambia de carril si hay un obstáculo
        const q = this.at(b, w.s + w.dir * 1.3, w.want, P);
        if (!this.free(q.x, q.z)) { const o = LANES.findIndex((l) => { const k = this.at(b, w.s + w.dir * 1.3, l, P); return this.free(k.x, k.z); }); if (o >= 0) w.want = LANES[o]; else { w.dir *= -1; } }
        w.off = damp(w.off, w.want, 2.2, dt); w.s += w.dir * speed * dt;
        const p = this.at(b, w.s, w.off, P), dx = p.x - w.x, dz = p.z - w.z, l = Math.hypot(dx, dz);
        if (l > 1e-5) w.heading = Math.atan2(dx, dz);
        const k = Math.min(1, (speed * 1.5 * dt) / Math.max(l, 1e-6)); w.x += dx * k; w.z += dz * k;
      }
    }
    // nadie se atraviesa: ni otros peatones, ni el coche, ni el jugador
    for (const o of this.list) {
      if (o === w || !o.on) continue;
      const dx = w.x - o.x, dz = w.z - o.z, d2 = dx * dx + dz * dz; if (d2 > 2.9) continue;
      const l = Math.sqrt(d2) || 1e-3;
      if (l < 0.62) { const k = (0.62 - l) / l; w.x += dx * k; w.z += dz * k; }
      // cada uno se aparta hacia su derecha un poco antes de cruzarse
      else if (speed > 0 && w.doing !== 'huir' && -(dx * Math.sin(w.heading) + dz * Math.cos(w.heading)) > 0.4 * l) w.want = LANES[w.dir > 0 ? 1 : 2];
    }
    push(w, car.x, car.z, car.heading, car.halfL + R, car.halfW + R);
    if (me && me.y < 1.5) { const dx = w.x - me.x, dz = w.z - me.z, l = Math.hypot(dx, dz); if (l < 0.62 && l > 1e-4) { w.x += (dx / l) * (0.62 - l); w.z += (dz / l) * (0.62 - l); } }
    // ningún empujón mete a nadie dentro de un obstáculo; si se queda atascado, da la vuelta
    if (this.free(w.x, w.z, 0.05)) { w.stuck = 0; return speed; }
    w.x = ox; w.z = oz;
    if ((w.stuck += dt) > 1) { w.stuck = 0; w.dir *= -1; this.rejoin(w); }
    return 0;
  }
  /** Vuelve al recorrido por el punto más cercano del perímetro. */
  private rejoin(w: Walker) {
    let best = 1e9; const L = 2 * (w.block.x1 - w.block.x0 + w.block.z1 - w.block.z0);
    for (let s = 0; s < L; s += 1.5) { const p = this.at(w.block, s, w.want, P), d = (p.x - w.x) ** 2 + (p.z - w.z) ** 2; if (d < best) { best = d; w.s = s; } }
    w.doing = 'andar'; w.left = this.rng.range(10, 25);
  }
}
function push(o: { x: number; z: number }, x: number, z: number, h: number, L: number, W: number) {
  const dx = o.x - x, dz = o.z - z; if (dx * dx + dz * dz > 14) return;
  const s = Math.sin(h), c = Math.cos(h), f = dx * s + dz * c, l = dx * c - dz * s, pf = L - Math.abs(f), pl = W - Math.abs(l);
  if (pf <= 0 || pl <= 0) return;
  if (pl < pf) { const k = pl * (l < 0 ? -1 : 1); o.x += c * k; o.z -= s * k; } else { const k = pf * (f < 0 ? -1 : 1); o.x += s * k; o.z += c * k; }
}
const P = { x: 0, z: 0, h: 0 }, D = new THREE.Vector3();
