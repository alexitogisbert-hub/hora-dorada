/** Cámara: persecución con FOV dinámico, capó, tercera y primera persona, sin atravesar paredes. */
import * as THREE from 'three';
import type { ColliderGrid, Ground } from '../core/collision';
import type { Input } from '../core/input';
import { clamp, damp, lerp, smoothstep, wrapAngle } from '../core/util';
import type { CarPhysics } from './carPhysics';
import { quick } from './motion';
import type { PlayerModel, WalkBody } from './player';

export const CAR_VIEWS = ['Persecución', 'Lejana', 'Capó'];
export const FOOT_VIEWS = ['Tercera persona', 'Primera persona'];

/** Muelle con amortiguación crítica: persigue un valor sin tirones ni rebotes, conservando la velocidad. */
class Spring {
  v = 0; d = 0;
  constructor(private half: number) {}
  set(v: number) { this.v = v; this.d = 0; }
  to(goal: number, dt: number, half = this.half) { const y = quick(half), e = Math.exp(-y * dt), j = this.v - goal, k = this.d + j * y; this.v = goal + e * (j + k * dt); this.d = e * (this.d - k * y * dt); return this.v; }
  /** Igual, para ángulos. */
  turn(goal: number, dt: number, half = this.half) { this.to(this.v + wrapAngle(goal - this.v), dt, half); return this.v; }
}
/** Ruido suave de −1 a 1: una cámara al hombro tiembla así, no como un seno. */
const noise = (t: number, seed: number) => { const i = Math.floor(t), f = t - i, h = (n: number) => { const s = Math.sin(n * 127.1 + seed * 311.7) * 43758.5453; return (s - Math.floor(s)) * 2 - 1; }; return lerp(h(i), h(i + 1), f * f * f * (f * (f * 6 - 15) + 10)); };

export class CameraRig {
  carView = 0;
  footView = 0;
  /** Orientación de la cámara a pie (hacia dónde mira). */
  yaw = 0;
  pitch = -0.12;
  private lookX = 0; private lookY = 0; private time = 0;
  private trauma = 0; private fov = new Spring(0.2); private roll = new Spring(0.16);
  // persecución
  private chase = new Spring(0.13); private dist = new Spring(0.22); private lift = new Spring(0.12); private side = new Spring(0.2); private nod = new Spring(0.18); private grade = new Spring(0.28);
  // a pie: el punto que sigue la cámara va con algo de retraso
  private ax = new Spring(0.07); private ay = new Spring(0.1); private az = new Spring(0.07); private back = new Spring(0.2); private shoulder = new Spring(0.3); private far = true; private clear = 1;
  private pos = new THREE.Vector3(); private look = new THREE.Vector3();
  /** Punto despejado desde el que mira cada vista: la cabeza o el techo del coche. */
  private from = new THREE.Vector3();
  /** Lo que se aparta de la pared que tiene al lado. */
  private slipX = 0; private slipZ = 0; private fresh = true;
  private blend = 1; private fromPos = new THREE.Vector3(); private fromQ = new THREE.Quaternion();

  constructor(readonly cam: THREE.PerspectiveCamera, public grid: ColliderGrid, public ground: Ground) { this.fov.set(62); this.dist.set(5); this.back.set(2.75); this.shoulder.set(0.42); }

  /** Transición suave al subir o bajar del coche o cambiar de vista. */
  cut(t = 0) { this.blend = t; this.far = this.fresh = true; this.clear = 1; this.fromPos.copy(this.cam.position); this.fromQ.copy(this.cam.quaternion); }
  kick(v: number) { this.trauma = Math.min(1, this.trauma + v * 0.85); }
  snapBehind(h: number) { this.yaw = h; this.chase.set(h); this.lookX = this.lookY = 0; }

  car(dt: number, c: CarPhysics, input: Input) {
    const v = c.speed, sp = clamp(v / 70, 0, 1);
    this.lookX = clamp(this.lookX - input.mouseX * 0.0032, -3.1, 3.1); this.lookY = clamp(this.lookY + input.mouseY * 0.0022, -0.25, 0.75);
    if (input.idle > 1.1 && v > 2) { this.lookX = damp(this.lookX, 0, 3.2, dt); this.lookY = damp(this.lookY, 0, 3.2, dt); }
    // sigue más a la trayectoria que al morro: se ve el coche cruzado al derrapar
    const travel = v > 4 && c.forward > 0 ? c.heading - clamp(wrapAngle(c.heading - Math.atan2(c.vx, c.vz)), -0.9, 0.9) * 0.62 : c.heading;
    this.chase.turn(travel, dt, 0.13 - sp * 0.045);
    this.fov.to((this.carView === 2 ? 66 : 58) + smoothstep(5, 75, v) * 19 + (c.nitroOn ? 9 : 0) + clamp(c.gLong * 0.3, -3, 2.5), dt, c.nitroOn ? 0.12 : 0.22);

    if (this.carView === 2) {
      const s = Math.sin(c.heading), k = Math.cos(c.heading);
      this.pos.set(c.x + s * c.eye.z, c.y + c.eye.y + c.pitch * -0.6, c.z + k * c.eye.z);
      const y = c.heading + this.lookX + clamp(c.steer * 0.25, -0.1, 0.1);
      this.look.set(this.pos.x + Math.sin(y) * 10, this.pos.y - 0.55 - c.pitch * 7 - this.lookY * 9, this.pos.z + Math.cos(y) * 10);
      this.from.set(c.x, this.pos.y, c.z); this.finish(dt, -c.roll * 0.7, v, 1);
      return;
    }
    const far = this.carView === 1;
    // el coche tira de la cámara al acelerar, se le echa encima al frenar y se desplaza en las curvas
    const d = this.dist.to((far ? 7.6 : 5.15) + c.eye.back + sp * 1.4 + (c.nitroOn ? 0.9 : 0) + clamp(c.gLong * 0.05, -0.55, 0.4), dt), y = this.chase.v + this.lookX;
    const h = (far ? 2.55 : 1.55) + c.eye.up + this.lookY * 4.5 - sp * 0.18, cy = this.lift.to(c.y, dt, Math.abs(this.lift.v - c.y) > 3 ? 1e-3 : 0.12), sl = this.side.to(clamp(c.gLat * 0.022, -0.32, 0.32) * (Math.abs(this.lookX) > 0.6 ? 0 : 1), dt), gr = this.grade.to(clamp(Math.tan(c.tilt), -0.5, 0.5), dt), nd = this.nod.to(clamp(c.gLong * 0.012, -0.16, 0.1), dt);
    this.pos.set(c.x - Math.sin(y) * d + Math.cos(y) * sl, cy + h + nd * 0.5 + gr * d * 0.75, c.z - Math.cos(y) * d - Math.sin(y) * sl);
    this.unclip(dt, c.x, cy + 1.02 + c.eye.up, c.z);
    const ahead = 2.4 + sp * 2.5;
    this.look.set(c.x + Math.sin(y) * ahead, cy + 0.92 + c.eye.up * 0.7 - nd - gr * ahead * 0.8, c.z + Math.cos(y) * ahead);
    this.finish(dt, this.roll.to(clamp(-c.gLat * 0.0026, -0.045, 0.045), dt), v, 1);
  }

  foot(dt: number, b: WalkBody, m: PlayerModel, input: Input) {
    this.yaw = wrapAngle(this.yaw - input.mouseX * 0.0026); this.pitch = clamp(this.pitch - input.mouseY * 0.0022, -1.2, 1.1);
    const v = b.speed;
    // sin ratón, la cámara se recoloca sola detrás del personaje
    if (input.idle > 2.5 && v > 1 && this.footView === 0) { const d = wrapAngle(b.heading - this.yaw); if (Math.abs(d) < 2.6) this.yaw = wrapAngle(this.yaw + d * (1 - Math.exp(-1.3 * dt))); }
    const run = smoothstep(3, 6, v);
    this.fov.to((this.footView ? 72 : 60) + run * 7, dt);
    const sy = Math.sin(this.yaw), cy = Math.cos(this.yaw), cp = Math.cos(this.pitch), sp = Math.sin(this.pitch), r = m.root.position;
    // si el sitio al que sigue salta (puertas, azoteas, reaparecer), la cámara salta con él
    if (this.far || (r.x - this.ax.v) ** 2 + (r.z - this.az.v) ** 2 > 9 || Math.abs(r.y - this.ay.v) > 4) { this.ax.set(r.x); this.ay.set(r.y); this.az.set(r.z); this.far = false; }
    const lag = m.doll ? 0.13 : 0.07 + run * 0.02, x = this.ax.to(r.x, dt, lag), y = this.ay.to(r.y, dt, b.grounded ? 0.1 : 0.06), z = this.az.to(r.z, dt, lag);
    if (this.footView === 1) {
      // en primera persona los ojos van con la cadera capturada, atenuada para no marear
      const up = m.bob.y * 0.75, sw = m.bob.x * 0.55;
      this.pos.set(b.x + sy * 0.1 + cy * sw, y + 1.62 + up, b.z + cy * 0.1 - sy * sw);
      this.look.set(this.pos.x + sy * cp, this.pos.y + sp, this.pos.z + cy * cp);
      this.from.set(b.x, this.pos.y, b.z); this.finish(dt, this.roll.to(-sw * 0.14, dt, 0.08), 0, 0.5);
      return;
    }
    const f = this.back.to(2.75 + run * 0.55 + (m.guard > 0 ? 0.35 : 0), dt), sh = this.shoulder.to(0.42 + (m.guard > 0 ? 0.12 : 0), dt), up = m.bob.y * 0.35;
    this.pos.set(x - sy * cp * f - cy * sh, y + 1.55 - sp * f + up, z - cy * cp * f + sy * sh);
    if (this.pos.y < y + 0.25) this.pos.y = y + 0.25;
    this.unclip(dt, r.x - cy * sh * 0.4, y + 1.52, r.z + sy * sh * 0.4);
    this.look.set(this.pos.x + sy * cp, this.pos.y + sp, this.pos.z + cy * cp);
    // se ladea apenas hacia el interior de la curva
    const drift = v > 1 ? wrapAngle(Math.atan2(b.vx, b.vz) - this.yaw) : 0;
    this.finish(dt, this.roll.to(Math.abs(drift) < 1.6 ? clamp(drift * run * 0.018, -0.02, 0.02) : 0, dt, 0.25), run * 9, 0.45);
  }

  /** Cámara de escaparate para el garaje y el menú. */
  orbit(dt: number, c: { x: number; y: number; z: number }, a: number, dist: number, h: number, shift: number) {
    this.pos.set(c.x + Math.sin(a) * dist, c.y + h, c.z + Math.cos(a) * dist);
    this.unclip(dt, c.x, c.y + 1, c.z);
    this.look.set(c.x + Math.cos(a) * shift, c.y + 0.6, c.z - Math.sin(a) * shift);
    this.fov.to(46, dt);
    this.finish(dt, 0, 0, 1);
  }

  /** No atraviesa paredes: si tiene una al lado se desliza junto a ella; si se interpone, se acerca al instante y se aleja despacio. */
  private unclip(dt: number, fx: number, fy: number, fz: number) {
    p.copy(this.pos); this.grid.keepOut(p, 0.34); const e = this.fresh ? 1 : 1 - Math.exp(-14 * dt); this.fresh = false;
    this.slipX += (p.x - this.pos.x - this.slipX) * e; this.slipZ += (p.z - this.pos.z - this.slipZ) * e; this.pos.x += this.slipX; this.pos.z += this.slipZ;
    p.set(fx, fy, fz); this.grid.keepOut(p, 0.16); fx = p.x; fz = p.z;
    const t = this.grid.sweep(fx, fy, fz, this.pos.x, this.pos.y, this.pos.z, 0.04); this.from.set(fx, fy, fz);
    this.clear = t < this.clear ? t : Math.min(t, damp(this.clear, 1, 3.5, dt) + dt * 0.1);
    if (this.clear < 0.999) this.pos.set(lerp(fx, this.pos.x, this.clear), lerp(fy, this.pos.y, this.clear), lerp(fz, this.pos.z, this.clear));
  }

  private finish(dt: number, roll: number, v: number, hand: number) {
    const cam = this.cam; this.time += dt; const t = this.time;
    this.trauma = Math.max(0, this.trauma - dt * 1.5); cam.position.copy(this.pos); cam.up.set(0, 1, 0);
    // sacudida: sobre todo giro, con ruido y al cuadrado, para que los golpes pequeños apenas se noten
    const k = this.trauma * this.trauma, road = smoothstep(30, 85, v) * 0.0035, breath = 0.0016 * hand, s = 17;
    cam.position.x += noise(t * s, 1) * k * 0.09; cam.position.y = Math.max(cam.position.y + noise(t * s, 2) * k * 0.11, this.ground(cam.position.x, cam.position.z, cam.position.y) + 0.25); cam.position.z += noise(t * s, 3) * k * 0.09;
    cam.lookAt(this.look); cam.rotateX(noise(t * s, 4) * k * 0.045 + noise(t * 13, 5) * road + noise(t * 0.55, 6) * breath); cam.rotateY(noise(t * s, 7) * k * 0.045 + noise(t * 11, 8) * road * 0.6 + noise(t * 0.45, 9) * breath); cam.rotateZ(roll + noise(t * s, 10) * k * 0.05);
    if (this.blend < 1) {
      this.blend = Math.min(1, this.blend + dt / 0.75);
      const b = this.blend, e = b * b * b * (b * (b * 6 - 15) + 10);
      cam.position.lerpVectors(this.fromPos, p.copy(cam.position), e); q.copy(cam.quaternion); cam.quaternion.slerpQuaternions(this.fromQ, q, e);
    }
    if (Math.abs(cam.fov - this.fov.v) > 0.01) { cam.fov = this.fov.v; cam.updateProjectionMatrix(); }
    // lo último, ya con sacudidas y transiciones: ni el ojo ni las esquinas de lo que encuadra pueden entrar en una pared
    const f = this.from, c = cam.position, k1 = this.grid.sweep(f.x, f.y, f.z, c.x, c.y, c.z, 0.02); if (k1 < 1) c.lerpVectors(f, p.copy(c), k1);
    const h1 = Math.tan((cam.fov * Math.PI) / 360); this.grid.keepOut(c, cam.near * Math.sqrt(1 + h1 * h1 * (1 + cam.aspect * cam.aspect)) + 0.07);
    cam.updateMatrixWorld();
  }
}
const q = new THREE.Quaternion(), p = new THREE.Vector3();
