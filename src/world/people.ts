/** Peatones: recorren las aceras, se asustan, se defienden, se caen y se levantan. */
import * as THREE from 'three';
import { clone } from 'three/addons/utils/SkeletonUtils.js';
import { within, type Box, type ColliderGrid, type Ground } from '../core/collision';
import { dress, LONGE, type Rig } from '../core/models';
import { clamp, damp, makeRng, wrapAngle } from '../core/util';
import { Figure } from '../entities/figure';
import { type Intent, Motion } from '../entities/motion';
import { carKick, type Obstacle } from '../entities/ragdoll';
import { dist, round, shrink, signed, type P as Pt } from './geo';
import { CURB, type CityPlan } from './plan';
import type { Block } from './town';

const COUNT = 46, NEAR = 14, FAR = 78, R = 0.3;
/** Lo que cada carril se aparta de la línea central de la acera (hacia dentro), por orden de preferencia. */
const LANES = [0, 0.7, -0.4, 0.3, -0.75];
/** Vuelta a una manzana por el centro de la acera. */
interface Loop { pts: Pt[]; cum: number[]; len: number; k: number }
type Doing = 'andar' | 'pasear' | 'quieto' | 'mirar' | 'movil' | 'huir' | 'pelear' | 'dolido' | 'caido' | 'levantarse' | 'perseguir';
const HP = 4;
export interface Car extends Obstacle { speed: number; cop?: boolean }
export interface Me { x: number; y: number; z: number; heading: number; down: boolean }

export class Walker {
  readonly fig: Figure;
  readonly root: THREE.Group;
  x = 0; z = 0; heading = 0; on = false;
  block!: Block; s = 0; dir = 1; off = 0; want = 0; lane = 0;
  doing: Doing = 'andar'; left = 0; pace = 1; fx = 0; fz = 0; skip = 0; stuck = 0;
  hp = HP; brave = false; cool = 0; swing = -1; out = 0; seen = false; vx = 0; vz = 0; wary = 0;
  /** Solo agentes: a dónde van, si van a por el jugador y si reparten golpes. */
  goal: { x: number; z: number } | null = null; hunt = false; hits = false; side = 1; hold = 0;
  /** Segundos en que puede escurrirse entre coches pegados. */
  squeeze = 0;
  /** Rapidez actual: nadie arranca ni frena de golpe. */
  v = 0;
  readonly motion: Motion;
  private it: Intent = { x: 0, z: 0, vx: 0, vz: 0, ax: 0, az: 0, gx: 0, gz: 0, yaw: 0, goal: 0, half: 0.18 };
  private turnV = 0; private lastX = 0; private lastZ = 0; private look = { yaw: 0, pitch: 0, lean: 0 }; private bumped = 0; private curious: boolean;
  constructor(rig: Rig, seed: number, readonly cop = false, look = 0) {
    const o = clone(rig.scene); dress(o, rig.wear, look); o.scale.setScalar(0.01 * (0.97 + (seed % 7) * 0.01));
    this.fig = new Figure(o, rig.clips, rig.motion); this.root = this.fig.root; this.motion = new Motion(rig.motion, seed + 1, 0.2); this.motion.rest(seed * 47); this.curious = seed % 3 !== 0;
    this.root.updateMatrixWorld(true); this.root.traverse((q) => { const m = q as THREE.SkinnedMesh; if (m.isSkinnedMesh) { m.boundingSphere = new THREE.Sphere(new THREE.Vector3(), 4 / m.matrixWorld.getMaxScaleOnAxis()); m.userData.sombra = m.castShadow; this.skins.push(m); this.cerca.push(m.geometry); } });
  }
  private skins: THREE.SkinnedMesh[] = []; private cerca: THREE.BufferGeometry[] = []; private lejos = false; private sombra = 2;
  /** Más allá de 30 m basta la malla ligera; vuelve a la buena a 27 para que no parpadee. La sombra de la cabeza deja de distinguirse a 36 y la del cuerpo, a 52. */
  detail(d: number) { const s = d < 36 ? 2 : d < 52 ? 1 : 0; if (this.sombra !== s) { this.sombra = s; for (const m of this.skins) m.castShadow = m.userData.sombra && (s > 1 || (s > 0 && (m.material as THREE.Material).name !== 'head')); } const l = d > (this.lejos ? 27 : 30); if (l === this.lejos) return; this.lejos = l; this.skins.forEach((m, i) => { m.geometry = (l && LONGE.get(this.cerca[i])) || this.cerca[i]; }); }
  /** Cámara y sol descartan a quien no les toca. Mientras rueda por el suelo no: el cuerpo se aleja de su raíz. */
  cull() { const c = !this.fig.doll; if (this.skins[0]?.frustumCulled !== c) for (const m of this.skins) m.frustumCulled = c; }
  get down() { return this.doing === 'caido' || this.doing === 'levantarse'; }
  /** Cambia de rapidez poco a poco (m/s²). */
  go(speed: number, acc: number, dt: number) { return (this.v += clamp(speed - this.v, -acc * 1.5 * dt, acc * dt)); }
  /** Coloca la animación donde está el cuerpo. */
  put() { this.motion.place(this.x, this.z, this.heading); this.it.yaw = this.heading; this.turnV = 0; this.it.vx = this.it.vz = 0; this.lastX = this.x; this.lastZ = this.z; }
  /** Un roce: el hombro cede. */
  brush(x: number, z: number, k: number) { if (this.bumped > 0) return; this.bumped = 0.6; this.fig.jolt(x, z, k, x * Math.cos(this.heading) - z * Math.sin(this.heading) > 0 ? -k : k); }
  pose(dt: number, speed: number, d: number, me: Me | null, ground: Ground) {
    const it = this.it, f = this.fig, q = dt > 0 ? 1 / dt : 0, k = 1 - Math.exp(-dt * 14); this.bumped -= dt;
    let vx = (this.x - this.lastX) * q, vz = (this.z - this.lastZ) * q; if (vx * vx + vz * vz > 80) vx = vz = 0; this.lastX = this.x; this.lastZ = this.z;
    it.x = this.x; it.z = this.z; it.vx += (vx - it.vx) * k; it.vz += (vz - it.vz) * k; it.gx = Math.sin(this.heading) * speed; it.gz = Math.cos(this.heading) * speed;
    // el cuerpo gira con inercia hacia donde va
    const n = Math.max(1, Math.ceil(dt / 0.02)), h = dt / n, w = this.doing === 'pelear' || this.doing === 'perseguir' ? 17 : 11; for (let i = 0; i < n; i++) { this.turnV += (wrapAngle(this.heading - it.yaw) * w * w - 2 * w * this.turnV) * h; it.yaw = wrapAngle(it.yaw + this.turnV * h); } it.goal = this.heading;
    const M = this.motion, y0 = M.yaw; M.step(dt, it, f.shot ? 10 : 0);
    this.root.position.set(M.x, damp(this.root.position.y, ground(this.x, this.z, this.root.position.y), 12, dt), M.z); this.root.rotation.y = M.yaw;
    const v = Math.hypot(it.vx, it.vz), rate = dt > 0 ? wrapAngle(M.yaw - y0) * q : 0; f.tilt.rotation.z = damp(f.tilt.rotation.z, -clamp(rate * v * 0.008, -0.14, 0.14), 6, dt);
    // mira a quien tiene cerca, o hacia donde va a girar
    const L = this.look, near = this.curious && me && d < 9 && Math.hypot(me.x - this.x, me.z - this.z) < 4.5, a = near ? wrapAngle(Math.atan2(me!.x - this.x, me!.z - this.z) - M.yaw) : wrapAngle(this.heading - M.yaw), can = Math.abs(a) < 1.7 && this.doing !== 'movil' && !f.shot;
    L.yaw = damp(L.yaw, can ? clamp(a, -1.05, 1.05) * 0.8 : 0, 4.5, dt);
    const still = (this.doing === 'mirar' || this.doing === 'movil') && v < 0.25 && !f.shot;
    if (d < 16) f.gesture(dt); f.update(dt, still ? this.doing : M, d < 24 ? { look: L, floor: d < 17 ? ground : undefined } : {});
  }
}

export class People {
  readonly list: Walker[] = [];
  private rng = makeRng(2718); private buf: Box[] = []; private frame = 0; private cars: Car[] = []; private loops = new Map<Block, Loop>(); private near: Block[] = []; private nx = 1e9; private nz = 1e9;
  /** Avisos para el juego. */
  onHit: ((w: Walker, speed: number) => void) | null = null;
  onPunch: ((w: Walker) => void) | null = null;
  onThud: ((w: Walker, v: number) => void) | null = null;

  constructor(private plan: CityPlan, private grid: ColliderGrid, private ground: Ground, rigs: Rig[], private scene: THREE.Object3D) {
    for (let i = 0; i < COUNT; i++) { const w = new Walker(rigs[i % rigs.length], i, false, Math.floor(i / rigs.length)); w.root.visible = false; scene.add(w.root); this.list.push(w); }
  }

  /** Agente guardado hasta que `Police` lo saque de un coche. */
  addOfficer(rig: Rig, seed: number): Walker { const w = new Walker(rig, seed, true); w.root.visible = false; this.scene.add(w.root); this.list.push(w); return w; }
  /** Baja del coche. */
  deploy(w: Walker, x: number, z: number, h: number, y?: number) {
    w.x = x; w.z = z; w.heading = h; w.on = true; this.fresh(w); w.hp = 6; w.brave = true; w.doing = 'perseguir'; w.goal = null; w.stuck = w.squeeze = 0; w.side = this.rng.chance(0.5) ? 1 : -1;
    w.root.position.y = this.ground(x, z, y); w.root.rotation.y = h;
  }
  /** Se queda patrullando a pie por la acera más cercana. */
  stroll(w: Walker) { w.block = this.closest(w.x, w.z); w.lane = 0; w.want = w.off = LANES[0]; w.goal = null; this.rejoin(w); }

  private loop(b: Block): Loop {
    let l = this.loops.get(b); if (l) return l;
    const mid = Math.min(2.8, b.walk * 0.62), pts = round(shrink(b.kerb, () => mid), 1.6, 0.2), cum = [0]; pts.forEach((p, i) => cum.push(cum[i] + dist(p, pts[(i + 1) % pts.length])));
    this.loops.set(b, (l = { pts, cum, len: cum[pts.length], k: b.walk < 3.6 ? 0.5 : 1 })); return l;
  }
  /** Punto de la vuelta a la manzana a `s` metros del principio y `off` hacia dentro, y su dirección de avance. */
  private at(b: Block, s: number, off: number, out: { x: number; z: number; h: number }) {
    const l = this.loop(b), n = l.pts.length; s = ((s % l.len) + l.len) % l.len; let lo = 0, hi = n - 1; while (lo < hi) { const m = (lo + hi + 1) >> 1; if (l.cum[m] <= s) lo = m; else hi = m - 1; }
    const p = l.pts[lo], q = l.pts[(lo + 1) % n], d = l.cum[lo + 1] - l.cum[lo] || 1, t = (s - l.cum[lo]) / d, tx = (q[0] - p[0]) / d, tz = (q[1] - p[1]) / d; off *= l.k;
    out.x = p[0] + (q[0] - p[0]) * t + tz * off; out.z = p[1] + (q[1] - p[1]) * t - tx * off; out.h = Math.atan2(tx, tz); return out;
  }
  private closest(x: number, z: number): Block { let best = this.plan.blocks[0], bd = 1e9; for (const b of this.plan.blocks) { if (!walkable(b) || gap(b, x, z) > bd) continue; const d = Math.max(0, signed(b.kerb, x, z)); if (d < bd) { bd = d; best = b; } } return best; }
  private free(x: number, z: number, r = R) { const y = this.ground(x, z); for (const b of this.grid.query(x - r, z - r, x + r, z + r, this.buf)) if (b.y1 > y + 0.3 && b.y0 < y + 1.6 && within(b, x, z, r)) return false; return true; }

  /** ¿Hay un edificio entre la cámara y este punto? */
  private hidden(c: THREE.Vector3, x: number, z: number) { return this.grid.sweep(c.x, 1.6, c.z, x, 1.6, z, 0) < 1; }

  private spawn(w: Walker, cam: THREE.Vector3, fx: number, fz: number, first: boolean): boolean {
    if (Math.hypot(cam.x - this.nx, cam.z - this.nz) > 12) { this.nx = cam.x; this.nz = cam.z; this.near = this.plan.blocks.filter((b) => walkable(b) && gap(b, cam.x, cam.z) < FAR - 10); }
    if (!this.near.length) return false; const r = this.rng, b = r.pick(this.near);
    w.s = r.range(0, this.loop(b).len); w.lane = r.int(0, 1); w.off = w.want = LANES[w.lane];
    const p = this.at(b, w.s, w.off, P), dx = p.x - cam.x, dz = p.z - cam.z, d = Math.hypot(dx, dz);
    if (d > FAR - 6 || d < (first ? 7 : NEAR)) return false;
    if (!first && d < 55 && (dx * fx + dz * fz) / d > 0.3) return false; // no aparecer a la vista
    if (!this.free(p.x, p.z, 0.45) || this.list.some((o) => o !== w && o.on && (o.x - p.x) ** 2 + (o.z - p.z) ** 2 < 6)) return false;
    if (r.chance(0.9) && this.hidden(cam, p.x, p.z)) return false; // la gente, donde se la ve
    w.block = b; w.dir = r.chance(0.5) ? 1 : -1; w.x = p.x; w.z = p.z; w.heading = p.h + (w.dir < 0 ? Math.PI : 0); w.on = true;
    w.pace = r.range(1.05, 1.45); this.choose(w, r.chance(0.7));
    w.root.rotation.y = w.heading; this.fresh(w);
    return true;
  }
  private fresh(w: Walker) { w.fig.reset(); w.hp = HP; w.brave = this.rng.chance(0.3); w.cool = 0; w.swing = -1; w.out = 0; w.wary = 0; w.vx = w.vz = w.v = 0; w.put(); w.root.position.set(w.x, CURB, w.z); }
  private choose(w: Walker, walk: boolean) {
    const r = this.rng;
    if (walk) { w.doing = r.chance(0.7) ? 'andar' : 'pasear'; w.left = r.range(12, 40); } else { w.doing = r.pick(['quieto', 'mirar', 'movil', 'movil'] as const); w.left = w.doing === 'mirar' ? 4.6 : r.range(6, 16); }
  }

  update(dt: number, cam: THREE.Camera, cars: Car[], walker: Me | null, night: number, rain: number) {
    this.cars = cars;
    cam.getWorldDirection(D); const fl = Math.hypot(D.x, D.z) || 1, fx = D.x / fl, fz = D.z / fl, c = cam.position, first = this.frame === 0;
    this.frame++;
    // de noche y con lluvia hay menos gente
    const quota = Math.round(COUNT * (1 - 0.35 * night) * (1 - 0.5 * rain));
    this.list.forEach((w, i) => {
      w.cull(); const d = w.on ? Math.hypot(w.x - c.x, w.z - c.z) : 1e9; if (w.on) w.detail(d);
      if (w.cop) { if (!w.on) { w.root.visible = false; return; } } // de los agentes se encarga `Police`
      else if (w.on && d > (w.down ? 60 : 34) && (this.frame + i * 7) % 90 === 0 && this.hidden(c, w.x, w.z)) w.on = false;
      if (!w.cop && w.on && (d > FAR || (i >= quota && d > 40))) w.on = false;
      if (!w.on) { if (i < quota) for (let k = 0; k < (first ? 200 : 6) && !this.spawn(w, c, fx, fz, first); k++); w.root.visible = false; if (!w.on) return; }
      if (w.doing === 'caido') { this.lie(w, dt); w.root.visible = d < 6 || (w.x - c.x) * fx + (w.z - c.z) * fz > d * 0.3; return; }
      const speed = dt > 0 ? this.move(w, dt, walker) : 0; if (w.fig.doll) return;
      const ahead = (w.x - c.x) * fx + (w.z - c.z) * fz;
      w.root.visible = d < 6 || ahead > d * 0.3;
      // lejos basta con animar uno de cada dos o tres fotogramas
      w.skip += dt;
      if (w.root.visible && (d < 28 || (this.frame + i) % (d < 50 ? 2 : 3) === 0)) { w.pose(Math.min(w.skip, 0.1), speed, d, walker, this.ground); w.skip = 0; }
    });
  }

  /** En el suelo: cae con física y, si puede, se levanta y huye. */
  private lie(w: Walker, dt: number) {
    const f = w.fig, d = f.doll; if (!d || dt <= 0) return;
    f.stepDoll(dt, this.cars, this.ground); w.x = d.p[0].x; w.z = d.p[0].z;
    if (d.bump > 4) this.onThud?.(w, d.bump); d.bump = 0;
    if (!d.settled) return;
    // un coche que pasa por encima lo vuelve a mover
    for (const c of this.cars) if (c.speed > 1.5 && Math.hypot(c.x - w.x, c.z - w.z) < c.halfL + 0.6) { d.settled = false; d.age = 1; }
    if ((w.out -= dt) > 0) return;
    const r = f.rise(1.15); w.x = r.x; w.z = r.z; w.heading = r.heading; w.doing = 'levantarse'; w.left = r.time; w.hp = Math.max(w.hp, 2);
    if (!this.free(w.x, w.z, 0.05)) { w.x = d.p[0].x; w.z = d.p[0].z; }
    w.v = 0; w.put();
  }
  /** Derriba a alguien. `out` son los segundos que tarda en levantarse. */
  topple(w: Walker, vel: THREE.Vector3, spin: THREE.Vector3, out: number) {
    w.root.updateWorldMatrix(true, true); w.fig.fall(this.grid, this.ground, vel, spin, out > 8 ? 0.3 : 1); w.doing = 'caido'; w.out = out; w.swing = -1;
  }
  /** Puñetazo del jugador. Devuelve si lo ha tumbado. */
  punch(w: Walker, from: { x: number; z: number }, power: number): boolean {
    if (w.down) return false;
    const dx = w.x - from.x, dz = w.z - from.z, l = Math.hypot(dx, dz) || 1, nx = dx / l, nz = dz / l; w.hp -= power; w.vx = nx * (1.2 + power); w.vz = nz * (1.2 + power);
    this.scare(w.x, w.z, 14, w);
    if (w.hp <= 0) { this.topple(w, V.set(nx * 2.6, 1.1, nz * 2.6), S.set(nz * 3.2, 0, -nx * 3.2), this.rng.range(9, 16)); return true; }
    w.heading = Math.atan2(-nx, -nz); w.fig.play('recibir', { from: 0.12, speed: 1.35, in: 0.05, out: 0.25 }); w.fig.jolt(nx, nz, 0.6 + power * 0.35, this.rng.range(-0.8, 0.8)); w.v = 0; w.doing = 'dolido'; w.left = 0.85; w.swing = -1;
    return false;
  }
  /** Quien ve una pelea o un atropello sale corriendo. */
  scare(x: number, z: number, r: number, skip: Walker | null = null) {
    for (const o of this.list) {
      const dx = o.x - x, dz = o.z - z, d = Math.hypot(dx, dz);
      if (o === skip || o.cop || !o.on || d > r || o.down || o.doing === 'dolido' || (o.doing === 'pelear' && o.brave)) continue;
      this.flee(o, dx / (d || 1), dz / (d || 1), this.rng.range(3, 6));
    }
  }
  private flee(w: Walker, ex: number, ez: number, t: number) { w.fx = ex; w.fz = ez; w.doing = 'huir'; w.left = t; }
  /** Saca a alguien de un coche: cae al lado y luego huye o se encara. */
  eject(x: number, z: number, nx: number, nz: number, cam: THREE.Vector3): Walker | null {
    const w = this.list.filter((o) => !o.cop && (!o.on || Math.hypot(o.x - cam.x, o.z - cam.z) > 40)).sort((a, b) => +a.on - +b.on)[0]; if (!w) return null;
    w.block = this.closest(x, z); w.x = x; w.z = z; w.heading = Math.atan2(nx, nz); w.on = true; w.lane = 0; w.want = w.off = LANES[0];
    this.fresh(w); w.doing = 'quieto'; w.root.position.set(x, this.ground(x, z), z); w.root.rotation.y = w.heading; w.root.visible = true; w.pose(0.016, 0, 0, null, this.ground);
    this.topple(w, V.set(nx * 2.4, 0.9, nz * 2.4), S.set(nz * 2.2, 1.5, -nx * 2.2), this.rng.range(0.4, 1.2)); w.hp = HP;
    return w;
  }
  /** Quien anda por la calzada o está en el suelo, para que el tráfico frene. */
  strays(out: { x: number; z: number }[]) { for (const w of this.list) if (w.on && (w.cop || w.down || w.doing === 'huir' || w.doing === 'pelear' || w.doing === 'dolido')) out.push(w); return out; }
  /** La persona de pie más cercana delante de alguien. */
  target(x: number, z: number, h: number, reach: number, spread: number): Walker | null {
    let best: Walker | null = null, bd = reach;
    for (const w of this.list) { if (!w.on || w.down) continue; const d = Math.hypot(w.x - x, w.z - z); if (d < bd && Math.abs(wrapAngle(Math.atan2(w.x - x, w.z - z) - h)) < spread) { bd = d; best = w; } }
    return best;
  }

  private move(w: Walker, dt: number, me: Me | null): number {
    const ox = w.x, oz = w.z; w.cool = Math.max(0, w.cool - dt); w.wary = Math.max(0, w.wary - dt);
    const loose = w.doing === 'huir' || w.doing === 'pelear' || w.doing === 'dolido' || w.doing === 'levantarse' || w.doing === 'perseguir';
    for (const car of this.cars) {
      const mine = car === this.cars[0], cop = !!car.cop; if (!mine && !loose && !cop) continue; if (cop && w.cop && !mine) continue; // el tráfico no se sube a la acera
      const rx = w.x - car.x, rz = w.z - car.z, v2 = car.vx * car.vx + car.vz * car.vz; if (v2 < 6 || rx * rx + rz * rz > 900) continue;
      const v = Math.sqrt(v2), s = Math.sin(car.heading), k = Math.cos(car.heading), f = rx * s + rz * k, l = rx * k - rz * s, toward = (rx * car.vx + rz * car.vz) / v;
      // golpe: el coche lo alcanza
      if (v > 3.2 && toward > 0 && Math.abs(f) < car.halfL + R + v * dt * 0.5 && Math.abs(l) < car.halfW + R * 0.8) {
        const side = Math.sign(rx * car.vz - rz * car.vx) || 1; carKick(car.vx, car.vz, side * Math.min(1, Math.abs(l) / car.halfW), V, S);
        w.hp -= v * 0.3; this.topple(w, V, S, w.hp <= 0 ? this.rng.range(16, 26) : this.rng.range(3, 6)); this.scare(w.x, w.z, 22, w); if (mine) this.onHit?.(w, v); return 0;
      }
      // ¿pasa por aquí enseguida? No todo el mundo se da cuenta a tiempo
      if (!(mine || cop) || w.cop || w.doing === 'huir' || w.doing === 'levantarse' || w.wary > 0 || v2 < 16) continue;
      const t = clamp((rx * car.vx + rz * car.vz) / v2, 0, 0.95), mx = rx - car.vx * t, mz = rz - car.vz * t;
      if (Math.hypot(mx, mz) < 2.1) {
        if (!cop && !this.rng.chance(0.62)) { w.wary = 0.8; continue; }
        const side = Math.sign(rx * car.vz - rz * car.vx) || 1; let ex = (side * car.vz) / v, ez = (-side * car.vx) / v;
        if (!this.free(w.x + ex * 1.2, w.z + ez * 1.2)) { ex = -ex; ez = -ez; if (!this.free(w.x + ex * 1.2, w.z + ez * 1.2)) { ex = car.vx / v; ez = car.vz / v; } }
        this.flee(w, ex, ez, 1.1);
      }
    }
    // retroceso de los golpes
    w.x += w.vx * dt; w.z += w.vz * dt; w.vx = damp(w.vx, 0, 7, dt); w.vz = damp(w.vz, 0, 7, dt);
    w.left -= dt;
    let speed = 0;
    if (w.doing === 'levantarse' || w.doing === 'dolido') {
      if (w.left <= 0 && w.cop) { w.doing = 'perseguir'; w.cool = 0.3; }
      else if (w.left <= 0) { const dx = w.x - (me?.x ?? w.x), dz = w.z - (me?.z ?? w.z), l = Math.hypot(dx, dz) || 1; if (w.brave && me && !me.down && l < 9) { w.doing = 'pelear'; w.left = 14; w.cool = 0.35; } else this.flee(w, me ? dx / l : -Math.sin(w.heading), me ? dz / l : -Math.cos(w.heading), this.rng.range(4, 7)); }
    } else if (w.doing === 'pelear') speed = this.fight(w, dt, me);
    else if (w.doing === 'perseguir') speed = this.chase(w, dt, me);
    else if (w.doing === 'huir') {
      speed = w.go(4.6, 9, dt); const nx = w.x + w.fx * speed * dt, nz = w.z + w.fz * speed * dt;
      if (this.free(nx, nz)) { w.x = nx; w.z = nz; } else { const [a, b] = [w.fx, w.fz], t = this.rng.chance(0.5) ? 1 : -1; w.fx = b * t; w.fz = -a * t; }
      w.heading = Math.atan2(w.fx, w.fz);
      if (w.left <= 0) this.rejoin(w);
    } else {
      if (w.left <= 0) this.choose(w, w.doing !== 'andar' && w.doing !== 'pasear' ? true : this.rng.chance(0.55));
      const walk = w.doing === 'andar' ? w.pace : w.doing === 'pasear' ? 0.85 : 0; speed = w.go(walk, 1.9, dt);
      if (speed > 0.05) {
        const b = w.block;
        // mira un paso por delante y cambia de carril si hay un obstáculo
        const q = this.at(b, w.s + w.dir * 1.3, w.want, P);
        if (!this.free(q.x, q.z)) { const o = LANES.findIndex((l) => { const k = this.at(b, w.s + w.dir * 1.3, l, P); return this.free(k.x, k.z); }); if (o >= 0) w.want = LANES[o]; else { w.dir *= -1; } }
        // persigue un punto algo por delante: las esquinas salen redondeadas
        w.off = damp(w.off, w.want, 2.2, dt); const p = this.at(b, w.s + w.dir * 0.55, w.off, P), dx = p.x - w.x, dz = p.z - w.z, l = Math.hypot(dx, dz);
        if (l < 1.3) w.s += w.dir * speed * dt * clamp(1.6 - l, 0.4, 1.25);
        if (l > 0.05) { w.heading = Math.atan2(dx, dz); const k = Math.min(1, (speed * dt) / l); w.x += dx * k; w.z += dz * k; }
      }
    }
    // nadie se atraviesa: ni otros peatones, ni el coche, ni el jugador
    for (const o of this.list) {
      if (o === w || !o.on || o.down) continue;
      const dx = w.x - o.x, dz = w.z - o.z, d2 = dx * dx + dz * dz; if (d2 > 2.9) continue;
      const l = Math.sqrt(d2) || 1e-3;
      if (l < 0.62) { const k = (0.62 - l) / l; w.x += dx * k; w.z += dz * k; }
      // cada uno se aparta hacia su derecha un poco antes de cruzarse
      else if (speed > 0 && w.doing !== 'huir' && w.doing !== 'pelear' && w.doing !== 'perseguir' && -(dx * Math.sin(w.heading) + dz * Math.cos(w.heading)) > 0.4 * l) w.want = LANES[w.dir > 0 ? 1 : 2];
    }
    if (w.squeeze <= 0) for (const c of this.cars) if (loose || c === this.cars[0]) push(w, c.x, c.z, c.heading, c.halfL + R, c.halfW + R);
    if (me && !me.down && Math.abs(me.y - w.root.position.y) < 1.4) { const dx = w.x - me.x, dz = w.z - me.z, l = Math.hypot(dx, dz); if (l < 0.6) w.brush(dx / (l || 1), dz / (l || 1), 0.3); if (l < 0.62 && l > 1e-4) { w.x += (dx / l) * (0.62 - l); w.z += (dz / l) * (0.62 - l); } }
    // ningún empujón mete a nadie dentro de un obstáculo; si se queda atascado, da la vuelta
    if (w.doing === 'perseguir' && w.goal && w.squeeze <= 0) { const near = (w.goal.x - w.x) ** 2 + (w.goal.z - w.z) ** 2 < 0.4 || (me && w.hunt && (me.x - w.x) ** 2 + (me.z - w.z) ** 2 < 2); w.stuck = !near && Math.hypot(w.x - ox, w.z - oz) < dt ? w.stuck + dt : 0; if (w.stuck > 0.6) { w.stuck = 0; w.squeeze = 0.9; } }
    if (this.free(w.x, w.z, 0.05)) { if (w.doing !== 'perseguir') w.stuck = 0; return speed; }
    w.x = ox; w.z = oz;
    if (w.doing !== 'perseguir' && (w.stuck += dt) > 1) { w.stuck = 0; w.dir *= -1; this.rejoin(w); }
    return 0;
  }
  /** Golpe lanzado: a los 0,26 s llega el puño. */
  private swinging(w: Walker, dt: number, d: number) {
    if (w.swing < 0) return false;
    const t = w.swing; w.swing += dt; if (t < 0.26 && w.swing >= 0.26 && d < 1.25) this.onPunch?.(w); if (w.swing > 0.6) { w.swing = -1; w.cool = this.rng.range(0.5, 1.2) * (w.cop ? 1.5 : 1); }
    return true;
  }
  /** Sitio libre para un agente: ni muros ni coches. */
  open(x: number, z: number) {
    if (!this.free(x, z)) return false;
    for (const c of this.cars) { const dx = x - c.x, dz = z - c.z; if (dx * dx + dz * dz > 14) continue; const s = Math.sin(c.heading), k = Math.cos(c.heading); if (Math.abs(dx * s + dz * k) < c.halfL + R && Math.abs(dx * k - dz * s) < c.halfW + R) return false; }
    return true;
  }
  /** Agente a la carrera hacia su objetivo, bordeando lo que encuentre. */
  private chase(w: Walker, dt: number, me: Me | null): number {
    const g = w.goal, near = w.hunt && me && !me.down && Math.abs(me.y - w.root.position.y) < 1.5 ? Math.hypot(me.x - w.x, me.z - w.z) : 99;
    if (this.swinging(w, dt, near)) return 0;
    if (near < 1.05) {
      w.heading = Math.atan2(me!.x - w.x, me!.z - w.z);
      if (w.hits && w.cool <= 0) { w.swing = 0; w.fig.play(this.rng.chance(0.5) ? 'golpe1' : 'golpe2', { in: 0.08, out: 0.2 }); }
      return 0;
    }
    if (!g) return 0;
    const dx = g.x - w.x, dz = g.z - w.z, d = Math.hypot(dx, dz); if (d < 0.35) return 0;
    const v = w.go(d > 2.2 ? 5.7 : 2.4, 11, dt), a = Math.atan2(dx, dz); w.hold -= dt; w.squeeze -= dt;
    for (const q of TURNS) {
      const h = a + q * w.side, s = Math.sin(h), k = Math.cos(h); if (q < 0 && w.hold > 0) continue;
      if (!(w.squeeze > 0 ? this.free(w.x + s * 0.4, w.z + k * 0.4) : this.open(w.x + s * Math.min(0.8, d), w.z + k * Math.min(0.8, d))) || !this.free(w.x + s * v * dt, w.z + k * v * dt)) continue;
      if (q < 0) { w.side *= -1; w.hold = 1.2; } else if (q > 0.6) w.hold = Math.max(w.hold, 0.5);
      w.x += s * v * dt; w.z += k * v * dt; w.heading = h; return v;
    }
    w.hold = 0; return 0;
  }
  /** Persigue al jugador y le pega cuando lo tiene a tiro. */
  private fight(w: Walker, dt: number, me: Me | null): number {
    if (!me || me.down || w.left <= 0 || me.y - w.root.position.y > 1.5) { this.rejoin(w); return 0; }
    const dx = me.x - w.x, dz = me.z - w.z, d = Math.hypot(dx, dz) || 1; if (d > 16) { this.rejoin(w); return 0; }
    w.heading = Math.atan2(dx, dz);
    if (this.swinging(w, dt, d)) return 0;
    if (d < 1.02) { if (w.cool <= 0) { w.swing = 0; w.fig.play(this.rng.chance(0.5) ? 'golpe1' : 'golpe2', { in: 0.08, out: 0.2 }); } return 0; }
    const v = w.go(d > 3 ? 3.6 : 1.5, 9, dt), nx = w.x + (dx / d) * v * dt, nz = w.z + (dz / d) * v * dt; if (this.free(nx, nz)) { w.x = nx; w.z = nz; return v; }
    return 0;
  }
  /** Vuelve al recorrido por el punto más cercano del perímetro. */
  private rejoin(w: Walker) {
    let best = 1e9; const L = this.loop(w.block).len;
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
const walkable = (b: Block) => b.type !== 'D' && !b.isle;
const gap = (b: Block, x: number, z: number) => Math.hypot(Math.max(b.x0 - x, 0, x - b.x1), Math.max(b.z0 - z, 0, z - b.z1));
/** Desvíos que prueba quien persigue, primero hacia su lado preferido. */
const TURNS = [0, 0.45, 0.9, -0.45, -0.9, 1.35, 1.8, -1.35, -1.8, 2.4, -2.4];
const P = { x: 0, z: 0, h: 0 }, D = new THREE.Vector3(), V = new THREE.Vector3(), S = new THREE.Vector3();
