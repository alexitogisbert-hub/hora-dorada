/** Cámara: persecución con FOV dinámico, capó, tercera y primera persona, sin atravesar paredes. */
import * as THREE from 'three';
import type { ColliderGrid } from '../core/collision';
import type { Input } from '../core/input';
import { clamp, damp, dampAngle, lerp, smoothstep, wrapAngle } from '../core/util';
import type { CarPhysics } from './carPhysics';
import type { PlayerModel, WalkBody } from './player';

export const CAR_VIEWS = ['Persecución', 'Lejana', 'Capó'];
export const FOOT_VIEWS = ['Tercera persona', 'Primera persona'];

export class CameraRig {
  carView = 0;
  footView = 0;
  /** Orientación de la cámara a pie (hacia dónde mira). */
  yaw = 0;
  pitch = -0.12;
  private lookX = 0; private lookY = 0;
  private chaseYaw = 0; private shake = 0; private fov = 62; private dist = 5;
  private pos = new THREE.Vector3(); private look = new THREE.Vector3();
  private blend = 1; private fromPos = new THREE.Vector3(); private fromQ = new THREE.Quaternion();

  constructor(readonly cam: THREE.PerspectiveCamera, public grid: ColliderGrid) {}

  /** Transición suave al subir o bajar del coche o cambiar de vista. */
  cut(t = 0) { this.blend = t; this.fromPos.copy(this.cam.position); this.fromQ.copy(this.cam.quaternion); }
  kick(v: number) { this.shake = Math.min(1, this.shake + v); }
  snapBehind(h: number) { this.yaw = h; this.chaseYaw = h; this.lookX = this.lookY = 0; }

  car(dt: number, c: CarPhysics, input: Input) {
    const v = c.speed, sp = clamp(v / 70, 0, 1);
    this.lookX = clamp(this.lookX - input.mouseX * 0.0032, -3.1, 3.1); this.lookY = clamp(this.lookY + input.mouseY * 0.0022, -0.25, 0.75);
    if (input.idle > 1.1 && v > 2) { this.lookX = damp(this.lookX, 0, 3.2, dt); this.lookY = damp(this.lookY, 0, 3.2, dt); }
    // sigue más a la trayectoria que al morro: se ve el coche cruzado al derrapar
    const travel = v > 4 && c.forward > 0 ? c.heading - clamp(wrapAngle(c.heading - Math.atan2(c.vx, c.vz)), -0.9, 0.9) * 0.62 : c.heading;
    this.chaseYaw = dampAngle(this.chaseYaw, travel, 5.2 + sp * 3, dt);
    const fovT = (this.carView === 2 ? 66 : 58) + smoothstep(5, 75, v) * 19 + (c.nitroOn ? 9 : 0);
    this.fov = damp(this.fov, fovT, c.nitroOn ? 5 : 3, dt);

    if (this.carView === 2) {
      const s = Math.sin(c.heading), k = Math.cos(c.heading);
      this.pos.set(c.x + s * c.eye.z, c.y + c.eye.y + c.pitch * -0.6, c.z + k * c.eye.z);
      const y = c.heading + this.lookX;
      this.look.set(this.pos.x + Math.sin(y) * 10, this.pos.y - 0.55 - c.pitch * 7 - this.lookY * 9, this.pos.z + Math.cos(y) * 10);
      this.finish(dt, -c.roll * 0.7, v);
      return;
    }
    const far = this.carView === 1;
    this.dist = damp(this.dist, (far ? 7.6 : 5.15) + c.eye.back + sp * 1.5 + (c.nitroOn ? 0.8 : 0) - clamp(c.gLong * 0.02, -0.3, 0.2), 4, dt);
    const h = (far ? 2.55 : 1.55) + c.eye.up + this.lookY * 4.5 - sp * 0.18, y = this.chaseYaw + this.lookX;
    const fx = c.x, fy = c.y + 1.02 + c.eye.up, fz = c.z;
    this.pos.set(c.x - Math.sin(y) * this.dist, c.y + h, c.z - Math.cos(y) * this.dist);
    this.unclip(fx, fy, fz);
    const ahead = 2.4 + sp * 2.5;
    this.look.set(c.x + Math.sin(y) * ahead, c.y + 0.92 + c.eye.up * 0.7, c.z + Math.cos(y) * ahead);
    this.finish(dt, clamp(-c.gLat * 0.0016, -0.03, 0.03), v);
  }

  foot(dt: number, b: WalkBody, m: PlayerModel, input: Input) {
    this.yaw = wrapAngle(this.yaw - input.mouseX * 0.0026); this.pitch = clamp(this.pitch - input.mouseY * 0.0022, -1.2, 1.1);
    const v = b.speed;
    // sin ratón, la cámara se recoloca sola detrás del personaje
    if (input.idle > 2.5 && v > 1 && this.footView === 0) { const d = wrapAngle(b.heading - this.yaw); if (Math.abs(d) < 2.6) this.yaw = wrapAngle(this.yaw + d * (1 - Math.exp(-1.3 * dt))); }
    const run = smoothstep(3, 6, v), ph = m.phase, bob = clamp(v / 3, 0, 1) * (b.grounded ? 1 : 0);
    this.fov = damp(this.fov, (this.footView ? 72 : 60) + run * 7, 5, dt);
    const sy = Math.sin(this.yaw), cy = Math.cos(this.yaw), cp = Math.cos(this.pitch), sp = Math.sin(this.pitch);
    const y = m.root.position.y;
    if (this.footView === 1) {
      const up = Math.abs(Math.sin(ph)) * (0.035 + run * 0.035) * bob, sw = Math.cos(ph) * (0.02 + run * 0.02) * bob;
      this.pos.set(b.x + sy * 0.1 + cy * sw, y + 1.64 - up, b.z + cy * 0.1 - sy * sw);
      this.look.set(this.pos.x + sy * cp, this.pos.y + sp, this.pos.z + cy * cp);
      this.finish(dt, Math.cos(ph) * 0.0045 * bob, 0);
      return;
    }
    const sh = 0.42, d = 2.75 + run * 0.45, fx = b.x - cy * sh * 0.4, fy = y + 1.52, fz = b.z + sy * sh * 0.4;
    this.pos.set(b.x - sy * cp * d - cy * sh, y + 1.55 - sp * d - Math.abs(Math.sin(ph)) * 0.022 * bob, b.z - cy * cp * d + sy * sh);
    if (this.pos.y < y + 0.25) this.pos.y = y + 0.25;
    this.unclip(fx, fy, fz);
    this.look.set(this.pos.x + sy * cp, this.pos.y + sp, this.pos.z + cy * cp);
    this.finish(dt, Math.cos(ph) * 0.0025 * bob, 0);
  }

  /** Cámara de escaparate para el garaje y el menú. */
  orbit(dt: number, c: { x: number; y: number; z: number }, a: number, dist: number, h: number, shift: number) {
    this.pos.set(c.x + Math.sin(a) * dist, c.y + h, c.z + Math.cos(a) * dist);
    this.unclip(c.x, c.y + 1, c.z);
    this.look.set(c.x + Math.cos(a) * shift, c.y + 0.6, c.z - Math.sin(a) * shift);
    this.fov = damp(this.fov, 46, 4, dt);
    this.finish(dt, 0, 0);
  }

  private unclip(fx: number, fy: number, fz: number) {
    const t = this.grid.sweep(fx, fy, fz, this.pos.x, this.pos.y, this.pos.z, 0.22);
    if (t < 1) this.pos.set(lerp(fx, this.pos.x, t), lerp(fy, this.pos.y, t), lerp(fz, this.pos.z, t));
  }

  private finish(dt: number, roll: number, v: number) {
    const cam = this.cam, t = performance.now() / 1000;
    this.shake = damp(this.shake, 0, 5, dt);
    const j = this.shake * 0.24 + smoothstep(38, 85, v) * 0.014;
    this.pos.x += Math.sin(t * 47) * j; this.pos.y += Math.sin(t * 59 + 1) * j * 0.8; this.pos.z += Math.cos(t * 53) * j;
    this.pos.y = Math.max(this.pos.y, 0.25);
    cam.position.copy(this.pos); cam.up.set(0, 1, 0); cam.lookAt(this.look); cam.rotateZ(roll);
    if (this.blend < 1) {
      this.blend = Math.min(1, this.blend + dt / 0.65);
      const k = smoothstep(0, 1, this.blend);
      cam.position.lerpVectors(this.fromPos, this.pos, k); q.copy(cam.quaternion); cam.quaternion.slerpQuaternions(this.fromQ, q, k);
    }
    if (Math.abs(cam.fov - this.fov) > 0.01) { cam.fov = this.fov; cam.updateProjectionMatrix(); }
    cam.updateMatrixWorld();
  }
}
const q = new THREE.Quaternion();
