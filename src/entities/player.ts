/** Personaje a pie: controlador con gravedad, escalones y azoteas, y mezcla de animaciones capturadas. */
import * as THREE from 'three';
import { within, type Box, type ColliderGrid, type Ground } from '../core/collision';
import type { Rig } from '../core/models';
import { clamp, damp, wrapAngle } from '../core/util';
import { patch } from '../render/materials';
import { clampYaw, Figure } from './figure';
import { type Intent, Motion, quick } from './motion';

const RADIUS = 0.33, HEIGHT = 1.78, STEP = 0.42, PROBE = 0.2, GRAVITY = 13.5, JUMP = 4.5;
/** Lo que dura en el aire un salto en llano, en segundos. */
const AIR = (2 * JUMP) / GRAVITY;

/** Movimiento sin gráficos (se prueba también en Node). */
export class WalkBody {
  x = 0; y = 0; z = 0;
  vx = 0; vy = 0; vz = 0;
  /** Aceleración y velocidad deseada: el cuerpo tiene inercia, no cambia de golpe. */
  ax = 0; az = 0; gx = 0; gz = 0;
  heading = 0;
  grounded = true;
  onMetal = false;
  landed = 0;
  private buf: Box[] = [];

  constructor(private grid: ColliderGrid, readonly ground: Ground, private limit: { x0: number; x1: number; z0: number; z1: number }, private confine: ((b: WalkBody, m: number) => void) | null = null) {}

  place(x: number, z: number, y = this.ground(x, z)) { this.x = x; this.y = y; this.z = z; this.vx = this.vy = this.vz = this.ax = this.az = this.gx = this.gz = 0; this.grounded = true; }
  /** Tiempo de respuesta: frenar y dar la vuelta cuesta más cuanto más rápido se va. */
  get half() { const v = this.speed, g = Math.hypot(this.gx, this.gz), back = v > 0.5 && g > 0.5 ? 0.5 - (this.vx * this.gx + this.vz * this.gz) / (2 * v * g) : g > v ? 0 : 0.35; return 0.1 + Math.min(v, 6.5) * (0.007 + back * 0.026); }
  get speed() { return Math.hypot(this.vx, this.vz); }

  /** ¿Cabe de pie una persona en este punto? */
  free(x: number, z: number, r = RADIUS + 0.05, y0?: number) {
    const l = this.limit;
    if (x < l.x0 + r || x > l.x1 - r || z < l.z0 + r || z > l.z1 - r) return false;
    const y = this.ground(x, z, y0); return !this.grid.query(x - r, z - r, x + r, z + r, this.buf).some((b) => b.y1 > y + 0.35 && b.y0 < y + HEIGHT && within(b, x, z, r));
  }

  step(dt: number, wishX: number, wishZ: number, jump: boolean) {
    this.landed = 0;
    this.gx = wishX; this.gz = wishZ;
    if (this.grounded) { // muelle crítico sobre la velocidad: arranca y frena con aceleración continua
      const y = quick(this.half), e = Math.exp(-y * dt), jx = this.vx - wishX, jz = this.vz - wishZ, kx = this.ax + jx * y, kz = this.az + jz * y;
      this.vx = e * (jx + kx * dt) + wishX; this.vz = e * (jz + kz * dt) + wishZ; this.ax = e * (this.ax - kx * y * dt); this.az = e * (this.az - kz * y * dt);
    } else { this.vx = damp(this.vx, wishX, 1.6, dt); this.vz = damp(this.vz, wishZ, 1.6, dt); this.ax = this.az = 0; }
    if (jump && this.grounded) { this.vy = JUMP; this.grounded = false; }
    this.x += this.vx * dt; this.z += this.vz * dt;
    const wasY = this.y;
    this.vy -= GRAVITY * dt;
    this.y += this.vy * dt;

    const q = this.grid.query(this.x - 0.6, this.z - 0.6, this.x + 0.6, this.z + 0.6, this.buf);
    const feet = Math.max(this.y, this.grounded ? wasY : this.y);
    // techo: al saltar bajo un rellano se corta la subida
    if (this.vy > 0) for (const b of q) if (this.over(b, RADIUS * 0.8) && wasY + HEIGHT <= b.y0 + 0.02 && this.y + HEIGHT > b.y0) { this.y = b.y0 - HEIGHT; this.vy = 0; }
    for (let it = 0; it < 3; it++) for (const b of q) {
      if (b.y1 <= feet + STEP || b.y0 >= feet + HEIGHT - 0.05) continue;
      // en el sistema de la caja: `c` y `s` giran de ahí al mundo
      const f = b.f, c = f ? f.c : 1, s = f ? f.s : 0, ox = f ? this.x - f.x : this.x, oz = f ? this.z - f.z : this.z, lx = ox * c - oz * s, lz = ox * s + oz * c;
      let dx = lx - clamp(lx, b.x0, b.x1), dz = lz - clamp(lz, b.z0, b.z1);
      const d2 = dx * dx + dz * dz;
      if (d2 >= RADIUS * RADIUS) continue;
      if (d2 > 1e-9) { const d = Math.sqrt(d2), k = (RADIUS - d) / d, wx = (dx * c + dz * s) * k, wz = (dz * c - dx * s) * k; this.x += wx; this.z += wz; const l = Math.hypot(wx, wz) || 1, nx = wx / l, nz = wz / l, vn = this.vx * nx + this.vz * nz; if (vn < 0) { this.vx -= vn * nx; this.vz -= vn * nz; const an = this.ax * nx + this.az * nz; if (an < 0) { this.ax -= an * nx; this.az -= an * nz; } } }
      else { // centro dentro de la caja: salir por la cara más próxima
        const o = [lx - b.x0, b.x1 - lx, lz - b.z0, b.z1 - lz], m = Math.min(...o), i = o.indexOf(m); dx = i === 0 ? -m - RADIUS : i === 1 ? m + RADIUS : 0; dz = i === 2 ? -m - RADIUS : i === 3 ? m + RADIUS : 0;
        this.x += dx * c + dz * s; this.z += dz * c - dx * s;
      }
    }
    this.confine?.(this, RADIUS);
    this.x = clamp(this.x, this.limit.x0 + RADIUS, this.limit.x1 - RADIUS); this.z = clamp(this.z, this.limit.z0 + RADIUS, this.limit.z1 - RADIUS);

    // apoyo: el suelo o la caja más alta que se pueda pisar
    let top = this.ground(this.x, this.z, feet), metal = false;
    for (const b of q) if (b.y1 <= feet + STEP && b.y1 > top && this.over(b, PROBE)) { top = b.y1; metal = b.kind === 'step'; }
    const snap = this.grounded && this.vy <= 0 && this.y - top < STEP;
    if (this.y <= top || snap) {
      if (!this.grounded) this.landed = -this.vy;
      this.y = top; this.vy = 0; this.grounded = true; this.onMetal = metal;
    } else this.grounded = false;
  }
  /** Lo que hay bajo los pies a partir de una altura: el suelo o la caja pisable más alta. */
  support(x: number, z: number, y: number) { let top = this.ground(x, z, y); for (const b of this.grid.query(x - 0.05, z - 0.05, x + 0.05, z + 0.05, this.buf)) if (b.y1 <= y + 0.15 && b.y1 > top && within(b, x, z, 0)) top = b.y1; return top; }
  /** Suelo de la calle; las cajas chocan aparte. */
  floor(x: number, z: number) { return this.ground(x, z, this.y); }
  private over(b: Box, r: number) { return within(b, this.x, this.z, r); }
}

/** Altura de caída, en metros, a la que equivale un golpe contra el suelo. */
export const dropOf = (v: number) => (v * v) / (2 * GRAVITY);

/** Protagonista: traduce lo que hace el cuerpo a capturas, saltos, mirada y pies en el suelo. */
export class PlayerModel extends Figure {
  /** Segundos que quedan con los puños en alto. */
  guard = 0;
  /** Segundos sin control tras una mala caída. */
  stagger = 0;
  /** Vaivén de la cadera al andar, en metros, para que la cámara lo acompañe. */
  readonly bob = { x: 0, y: 0 };
  readonly motion: Motion;
  readonly jacket = { value: new THREE.Vector4(1, 1, 1, 0) };
  readonly trousers = { value: new THREE.Vector4(1, 1, 1, 0) };
  private airT = 0; private still = 0; private turn = 0; private lean = 0; private yaw = 0; private pitch = 0; private face0 = 0; private face1 = 0;
  private intent: Intent = { x: 0, z: 0, vx: 0, vz: 0, ax: 0, az: 0, gx: 0, gz: 0, yaw: 0, goal: 0, half: 0.15 };

  constructor(rig: Rig) {
    rig.scene.scale.setScalar(0.01); super(rig.scene, rig.clips); this.motion = new Motion(rig.motion);
    rig.scene.traverse((o) => { const m = (o as THREE.Mesh).material as THREE.MeshStandardMaterial | undefined; if (m?.name === 'body') { m.userData.uniforms = { uJacket: this.jacket, uTrousers: this.trousers }; patch(m, 'ropa'); } else if (m?.name === 'head') patch(m, 'piel'); });
  }

  /** Aparece de golpe en un sitio. */
  put(b: WalkBody) { this.floor = null; this.align(b); this.root.position.set(b.x, b.y, b.z); this.root.rotation.y = b.heading; for (const n of ['turn', 'lean', 'yaw', 'pitch'] as const) this[n] = 0; }

  /** Pone la animación donde está el cuerpo, sin mover lo dibujado (al levantarse del suelo). */
  align(b: WalkBody) { this.motion.place(b.x, b.z, b.heading); this.face0 = b.heading; this.face1 = 0; }

  /** Empieza el gesto del salto. Devuelve los segundos que tarda en despegar. */
  jump(speed: number): number {
    if (speed < 1.6) { this.play('saltar', { from: 0.26, speed: 2, manual: true, in: 0.1 }); return 0.16; }
    this.play('brincar', { from: 0, speed: 1.4, manual: true, in: 0.1 }); return 0.045;
  }

  /** Avanza la animación. Devuelve true en el instante en que un pie toca el suelo. */
  animate(dt: number, b: WalkBody, bodyVisible: boolean, camYaw: number, camPitch: number): boolean {
    const s = this.shot, leap = s && (s.name === 'saltar' || s.name === 'brincar') ? s : null, v = b.speed;
    // --- en el aire
    if (b.grounded) {
      if (this.airT > 0 && leap && leap.t > (leap.name === 'saltar' ? 0.5 : 0.08)) { // recepción
        const run = v > 1; leap.manual = false; leap.t = Math.max(leap.t, leap.name === 'saltar' ? 1.16 : 0.535); leap.speed = leap.name === 'saltar' ? (run ? 1.6 : 1.2) : 1.25; leap.out = run ? 0.28 : 0.2; leap.to = Math.min(leap.to, leap.t + (run ? 0.24 : 0.45));
      } else if (leap?.manual) { leap.t += dt * leap.speed; if (leap.t > (leap.name === 'saltar' ? 0.75 : 0.3)) this.stop(0.2); }
      if (this.airT > 0.12) this.absorb(this.fallV);
      this.airT = 0;
    } else {
      this.airT += dt; this.fallV = Math.max(0, -b.vy); const k = this.airT / AIR;
      if (leap) { const [a, z] = leap.name === 'saltar' ? [0.58, 1.15] : [0.067, 0.53]; leap.t = a + (z - a) * Math.min(1, k) ** 1.15; if (k > 1.3) this.stop(0.35); }
    }
    this.still = v < 0.2 && b.grounded ? this.still + dt : 0; this.guard = Math.max(0, this.guard - dt); this.stagger = Math.max(0, this.stagger - dt);

    // --- hacia dónde mira el cuerpo: un muelle, no un giro instantáneo
    const y = quick(0.085 + Math.min(v, 6) * 0.007), e = Math.exp(-y * dt), j = wrapAngle(this.face0 - b.heading), k = this.face1 + j * y;
    this.face0 = b.heading + e * (j + k * dt); this.face1 = e * (this.face1 - k * y * dt);
    const it = this.intent; it.x = b.x; it.z = b.z; it.vx = b.vx; it.vz = b.vz; it.ax = b.ax; it.az = b.az; it.gx = b.gx; it.gz = b.gz; it.yaw = this.face0; it.goal = b.heading; it.half = b.half;
    const h0 = this.motion.yaw; this.motion.step(dt, it, s ? 14 : 0);
    this.root.visible = bodyVisible;
    if (this.doll) { if (bodyVisible) this.gesture(dt); return false; }

    // --- cuerpo: se inclina en las curvas y echa el peso hacia donde acelera
    const M = this.motion, sh = Math.sin(M.yaw), ch = Math.cos(M.yaw), out = this.shot?.name === 'salir' ? 1 : 0; // al bajar de un coche el clip termina a 53 cm del asiento
    this.root.position.set(M.x - out * (0.53 * ch + 0.13 * sh), damp(this.root.position.y, b.y, b.grounded ? 13 : 60, dt), M.z - out * (0.13 * ch - 0.53 * sh));
    if (Math.abs(this.root.position.y - b.y) > 1.2) this.root.position.y = b.y;
    this.root.rotation.y = M.yaw;
    const rate = dt > 0 ? wrapAngle(M.yaw - h0) / dt : 0, push = b.ax * sh + b.az * ch;
    this.turn = damp(this.turn, clamp(rate * Math.min(v, 6) * 0.009, -0.2, 0.2), 6, dt); this.lean = damp(this.lean, clamp(push * 0.011, -0.16, 0.16), 7, dt);
    this.tilt.rotation.set(this.lean * 0.6, 0, b.grounded ? -this.turn : 0);
    this.bob.x = damp(this.bob.x, M.h[0], 14, dt); this.bob.y = damp(this.bob.y, M.h[1] - M.db.hip, 18, dt);
    if (this.guard > 0) this.strain = Math.max(this.strain, 0.45); if (v > 5) this.strain = Math.max(this.strain, 0.3);

    // la cabeza acompaña a la cámara, salvo que mire hacia atrás, y se adelanta al girar
    const rel = wrapAngle(camYaw - M.yaw), can = Math.abs(rel) < 1.9 && b.grounded && !this.shot;
    this.yaw = damp(this.yaw, can ? clampYaw(rel) * 0.85 : clampYaw(wrapAngle(b.heading - M.yaw)) * 0.6, 6, dt); this.pitch = damp(this.pitch, can ? clamp(-camPitch, -0.5, 0.5) * 0.7 : 0, 5, dt);
    if (bodyVisible) {
      const idle = v < 0.3 && this.still > 0.35, base = !b.grounded && this.airT > 0.12 ? 'aire' : idle && this.guard > 0 ? 'guardia' : idle && this.still > 6 && this.still % 17 < 4.5 ? 'mirar' : M;
      const fl = base === 'aire' ? (0.5 - 0.5 * Math.cos(this.airT * 7)) * this.act.get('aire')!.getClip().duration * 0.98 : undefined; // manoteo: va y viene por la toma
      this.update(dt, base, { look: { yaw: this.yaw, pitch: this.pitch, lean: this.lean }, floor: this.floor ??= (x, z) => b.support(x, z, this.root.position.y + 0.25), grounded: b.grounded, time: fl }); this.gesture(dt);
    }
    return b.grounded && M.stepped;
  }
  /** Suelo bajo los pies del cuerpo actual (cambia al entrar en un interior). */
  floor: ((x: number, z: number) => number) | null = null;
  private fallV = 0;
}
export const PERSON_HEIGHT = HEIGHT;
