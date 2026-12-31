/** Personaje a pie: controlador con gravedad, escalones y azoteas, y mezcla de animaciones capturadas. */
import * as THREE from 'three';
import type { Box, ColliderGrid } from '../core/collision';
import type { Rig } from '../core/models';
import { clamp, damp, dampAngle, smoothstep, wrapAngle } from '../core/util';
import { patch } from '../render/materials';
import { clampYaw, Figure } from './figure';

const RADIUS = 0.33, HEIGHT = 1.78, STEP = 0.42, PROBE = 0.2, GRAVITY = 13.5, JUMP = 4.5;
/** Lo que dura en el aire un salto en llano, en segundos. */
const AIR = (2 * JUMP) / GRAVITY;

/** Movimiento sin gráficos (se prueba también en Node). */
export class WalkBody {
  x = 0; y = 0; z = 0;
  vx = 0; vy = 0; vz = 0;
  heading = 0;
  grounded = true;
  onMetal = false;
  landed = 0;
  private buf: Box[] = [];

  constructor(private grid: ColliderGrid, readonly ground: (x: number, z: number) => number, private limit: { x0: number; x1: number; z0: number; z1: number }) {}

  place(x: number, z: number, y = this.ground(x, z)) { this.x = x; this.y = y; this.z = z; this.vx = this.vy = this.vz = 0; this.grounded = true; }
  get speed() { return Math.hypot(this.vx, this.vz); }

  /** ¿Cabe de pie una persona en este punto? */
  free(x: number, z: number, r = RADIUS + 0.05) {
    const l = this.limit;
    if (x < l.x0 + r || x > l.x1 - r || z < l.z0 + r || z > l.z1 - r) return false;
    return !this.grid.query(x - r, z - r, x + r, z + r, this.buf).some((b) => b.y1 > 0.5 && b.y0 < HEIGHT);
  }

  step(dt: number, wishX: number, wishZ: number, jump: boolean) {
    this.landed = 0;
    const acc = this.grounded ? 9 : 1.6;
    this.vx = damp(this.vx, wishX, acc, dt); this.vz = damp(this.vz, wishZ, acc, dt);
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
      const cx = clamp(this.x, b.x0, b.x1), cz = clamp(this.z, b.z0, b.z1);
      let dx = this.x - cx, dz = this.z - cz;
      const d2 = dx * dx + dz * dz;
      if (d2 >= RADIUS * RADIUS) continue;
      if (d2 > 1e-9) { const d = Math.sqrt(d2), k = (RADIUS - d) / d; dx *= k; dz *= k; this.x += dx; this.z += dz; const l = Math.hypot(dx, dz) || 1, nx = dx / l, nz = dz / l, vn = this.vx * nx + this.vz * nz; if (vn < 0) { this.vx -= vn * nx; this.vz -= vn * nz; } }
      else { // centro dentro de la caja: salir por la cara más próxima
        const o = [this.x - b.x0, b.x1 - this.x, this.z - b.z0, b.z1 - this.z], m = Math.min(...o), i = o.indexOf(m);
        if (i === 0) this.x = b.x0 - RADIUS; else if (i === 1) this.x = b.x1 + RADIUS; else if (i === 2) this.z = b.z0 - RADIUS; else this.z = b.z1 + RADIUS;
      }
    }
    this.x = clamp(this.x, this.limit.x0 + RADIUS, this.limit.x1 - RADIUS); this.z = clamp(this.z, this.limit.z0 + RADIUS, this.limit.z1 - RADIUS);

    // apoyo: el suelo o la caja más alta que se pueda pisar
    let top = this.ground(this.x, this.z), metal = false;
    for (const b of q) if (b.y1 <= feet + STEP && b.y1 > top && this.over(b, PROBE)) { top = b.y1; metal = b.kind === 'step'; }
    const snap = this.grounded && this.vy <= 0 && this.y - top < STEP;
    if (this.y <= top || snap) {
      if (!this.grounded) this.landed = -this.vy;
      this.y = top; this.vy = 0; this.grounded = true; this.onMetal = metal;
    } else this.grounded = false;
  }
  /** Lo que hay bajo los pies a partir de una altura: el suelo o la caja pisable más alta. */
  support(x: number, z: number, y: number) { let top = this.ground(x, z); for (const b of this.grid.query(x - 0.05, z - 0.05, x + 0.05, z + 0.05, this.buf)) if (b.y1 <= y + 0.15 && b.y1 > top && x > b.x0 && x < b.x1 && z > b.z0 && z < b.z1) top = b.y1; return top; }
  /** Suelo de la calle; las cajas chocan aparte. */
  floor(x: number, z: number) { return this.ground(x, z); }
  private over(b: Box, r: number) { return this.x > b.x0 - r && this.x < b.x1 + r && this.z > b.z0 - r && this.z < b.z1 + r; }
}

/** Velocidad real de cada paso capturado, en m/s. A otra velocidad se acelera o frena el clip. */
const GAIT = { andar: 1.01, correr: 2.9, sprint: 5.1 };

/** Altura de caída, en metros, a la que equivale un golpe contra el suelo. */
export const dropOf = (v: number) => (v * v) / (2 * GRAVITY);

/** Protagonista: elige la mezcla de clips según lo que hace el cuerpo. */
export class PlayerModel extends Figure {
  phase = 0;
  /** Segundos que quedan con los puños en alto. */
  guard = 0;
  /** Segundos sin control tras una mala caída. */
  stagger = 0;
  readonly jacket = { value: new THREE.Vector4(1, 1, 1, 0) };
  readonly trousers = { value: new THREE.Vector4(1, 1, 1, 0) };
  private v = 0; private air = 0; private airT = 0; private fallW = 0; private still = 0; private lookK = 0; private turn = 0; private lean = 0; private yaw = 0; private pitch = 0; private guardK = 0; private wasV = 0;

  constructor(rig: Rig) {
    rig.scene.scale.setScalar(0.01); super(rig.scene, rig.clips);
    rig.scene.traverse((o) => { const m = (o as THREE.Mesh).material as THREE.MeshStandardMaterial | undefined; if (m?.name === 'body') { m.userData.uniforms = { uJacket: this.jacket, uTrousers: this.trousers }; patch(m, 'ropa'); } else if (m?.name === 'head') patch(m, 'piel'); });
  }

  /** Empieza el gesto del salto. Devuelve los segundos que tarda en despegar. */
  jump(speed: number): number {
    if (speed < 1.6) { this.play('saltar', { from: 0.27, speed: 1.75, manual: true, in: 0.09 }); return 0.13; }
    this.play('brincar', { from: 0, manual: true, in: 0.08 }); return 0.02;
  }

  /** Avanza la animación. Devuelve true en el instante en que un pie toca el suelo. */
  animate(dt: number, b: WalkBody, bodyVisible: boolean, camYaw: number, camPitch: number): boolean {
    this.v = damp(this.v, b.speed, 10, dt); this.air = damp(this.air, b.grounded ? 0 : 1, 11, dt);
    const s = this.shot, leap = s && (s.name === 'saltar' || s.name === 'brincar') ? s : null;
    // --- en el aire
    if (b.grounded) {
      if (this.airT > 0 && leap && leap.t > (leap.name === 'saltar' ? 0.5 : 0.05)) { // recepción
        leap.manual = false; leap.t = Math.max(leap.t, leap.name === 'saltar' ? 0.93 : 0.74); leap.speed = leap.name === 'saltar' ? (b.speed > 1 ? 2 : 1.35) : 1; leap.out = b.speed > 1 ? 0.3 : 0.2;
        if (leap.name === 'brincar') this.phase = 0.35 * Math.PI * 2;
      } else if (leap?.manual) { leap.t += dt * leap.speed; if (leap.t > (leap.name === 'saltar' ? 0.6 : 0.3)) this.stop(0.2); }
      this.airT = 0;
    } else {
      this.airT += dt; const k = this.airT / AIR;
      if (leap) { const [a, z] = leap.name === 'saltar' ? [0.5, 0.92] : [0.04, 0.74]; leap.t = a + (z - a) * Math.min(1, k); if (k > 1.3) this.stop(0.35); }
    }
    this.fallW = damp(this.fallW, !b.grounded && !this.shot && this.airT > 0.12 ? 1 : 0, b.grounded ? 14 : 5, dt);

    // --- pesos por velocidad: quieto → andar → trotar → correr
    const v = this.v, move = smoothstep(0.12, 0.8, v), jog = smoothstep(1.5, 2.6, v), fast = smoothstep(3.4, 5.6, v), g = 1 - this.fallW;
    this.still = v < 0.2 ? this.still + dt : 0; this.guard = Math.max(0, this.guard - dt); this.stagger = Math.max(0, this.stagger - dt);
    this.lookK = damp(this.lookK, this.still > 6 && this.still % 17 < 4.6 ? 1 : 0, 3, dt); this.guardK = damp(this.guardK, this.guard > 0 ? 1 : 0, 6, dt);
    const idle = (1 - move) * g * (1 - this.guardK);
    const w: [string, number][] = [['andar', move * (1 - jog) * g], ['correr', move * jog * (1 - fast) * g], ['sprint', move * jog * fast * g], ['quieto', idle * (1 - this.lookK)], ['mirar', idle * this.lookK], ['guardia', (1 - move) * g * this.guardK], ['aire', this.fallW]];
    const D = (n: string) => this.act.get(n)!.getClip().duration, native = GAIT.andar * (1 - jog) + (GAIT.correr * (1 - fast) + GAIT.sprint * fast) * jog;
    const dur = D('andar') * (1 - jog) + (D('correr') * (1 - fast) + D('sprint') * fast) * jog, prev = Math.floor(this.phase / Math.PI);
    if (b.grounded) this.phase += (dt / dur) * (v / native) * Math.PI * 2;
    const stepNow = b.grounded && b.speed > 0.6 && Math.floor(this.phase / Math.PI) !== prev, u = (this.phase / (Math.PI * 2)) % 1;
    for (const n of ['andar', 'correr', 'sprint']) { const a = this.act.get(n)!; a.timeScale = 0; a.time = u * D(n); }
    // manoteo en una caída larga: va y viene por la toma
    const fl = this.act.get('aire')!; fl.timeScale = 0; fl.time = (0.5 - 0.5 * Math.cos(this.airT * 7)) * D('aire') * 0.98;

    // --- cuerpo: gira, se inclina en las curvas y echa el peso hacia donde acelera
    this.root.visible = bodyVisible;
    if (!this.doll) {
      // al bajar de un coche el clip termina a 53 cm del asiento: el cuerpo ya está en la acera
      const k = this.shot?.name === 'salir' ? 1 : 0, sh = Math.sin(this.root.rotation.y), ch = Math.cos(this.root.rotation.y);
      this.root.position.set(b.x - k * (0.53 * ch + 0.13 * sh), damp(this.root.position.y, b.y, b.grounded ? 18 : 60, dt), b.z - k * (0.13 * ch - 0.53 * sh));
      if (Math.abs(this.root.position.y - b.y) > 1.2) this.root.position.y = b.y;
      const h0 = this.root.rotation.y; this.root.rotation.y = dampAngle(h0, b.heading, v > 3 ? 8 : 10, dt);
      const rate = dt > 0 ? wrapAngle(this.root.rotation.y - h0) / dt : 0, acc = dt > 0 ? (b.speed - this.wasV) / dt : 0; this.wasV = b.speed;
      this.turn = damp(this.turn, clamp(rate * Math.min(v, 6) * 0.011, -0.2, 0.2), 7, dt);
      this.lean = damp(this.lean, clamp(acc * 0.012, -0.1, 0.13) + fast * 0.13 + jog * (1 - fast) * 0.05, 6, dt);
      this.tilt.rotation.set(this.lean * 0.45, 0, b.grounded ? -this.turn : 0);
    }
    if (this.guard > 0) this.strain = Math.max(this.strain, 0.45); if (fast > 0.6) this.strain = Math.max(this.strain, 0.3);
    if (this.doll) { if (bodyVisible) this.gesture(dt); return false; }
    // la cabeza acompaña a la cámara, salvo que mire hacia atrás
    const rel = wrapAngle(camYaw - this.root.rotation.y), can = Math.abs(rel) < 1.9 && b.grounded && !this.shot;
    this.yaw = damp(this.yaw, can ? clampYaw(rel) * 0.85 : 0, 5, dt); this.pitch = damp(this.pitch, can ? clamp(-camPitch, -0.5, 0.5) * 0.7 : 0, 5, dt);
    if (bodyVisible) { this.update(dt, w, { yaw: this.yaw, pitch: this.pitch, lean: this.lean * 1.1 }); this.gesture(dt); }
    return stepNow;
  }
}
export const PERSON_HEIGHT = HEIGHT;
