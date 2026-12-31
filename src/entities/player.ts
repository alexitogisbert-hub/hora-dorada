/** Personaje a pie: controlador con gravedad, escalones y azoteas, y mezcla de animaciones capturadas. */
import * as THREE from 'three';
import type { Box, ColliderGrid } from '../core/collision';
import type { Rig } from '../core/models';
import { clamp, damp, dampAngle, smoothstep } from '../core/util';

const RADIUS = 0.33, HEIGHT = 1.78, STEP = 0.42, PROBE = 0.2, GRAVITY = 21;

/** Movimiento sin gráficos (se prueba también en Node). */
export class WalkBody {
  x = 0; y = 0; z = 0;
  vx = 0; vy = 0; vz = 0;
  heading = 0;
  grounded = true;
  onMetal = false;
  landed = 0;
  private buf: Box[] = [];

  constructor(private grid: ColliderGrid, private ground: (x: number, z: number) => number, private limit: { x0: number; x1: number; z0: number; z1: number }) {}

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
    const acc = this.grounded ? 13 : 3.5;
    this.vx = damp(this.vx, wishX, acc, dt); this.vz = damp(this.vz, wishZ, acc, dt);
    if (jump && this.grounded) { this.vy = 6.6; this.grounded = false; }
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
  private over(b: Box, r: number) { return this.x > b.x0 - r && this.x < b.x1 + r && this.z > b.z0 - r && this.z < b.z1 + r; }
}

/** Velocidad real de cada paso capturado, en m/s. A otra velocidad se acelera o frena el clip. */
const GAIT = { andar: 1.01, correr: 2.9, sprint: 5.1 };

/** Protagonista: malla con esqueleto y mezcla de animaciones capturadas. */
export class PlayerModel {
  readonly root = new THREE.Group();
  phase = 0;
  private mixer: THREE.AnimationMixer;
  private act = new Map<string, THREE.AnimationAction>();
  private v = 0; private air = 0; private still = 0; private look = 0;

  constructor(rig: Rig) {
    rig.scene.scale.setScalar(0.01); this.root.add(rig.scene);
    this.mixer = new THREE.AnimationMixer(rig.scene);
    for (const n of ['quieto', 'mirar', 'andar', 'correr', 'sprint']) { const a = this.mixer.clipAction(rig.clips.get(n)!); a.play(); a.setEffectiveWeight(n === 'quieto' ? 1 : 0); this.act.set(n, a); }
  }

  /** Avanza la animación. Devuelve true en el instante en que un pie toca el suelo. */
  animate(dt: number, b: WalkBody, bodyVisible: boolean): boolean {
    this.v = damp(this.v, b.speed, 9, dt); this.air = damp(this.air, b.grounded ? 0 : 1, 11, dt);
    const v = this.v, w = new Map<string, number>([['quieto', 0], ['mirar', 0], ['andar', 0], ['correr', 0], ['sprint', 0]]);
    // pesos por velocidad: quieto → andar → trotar → correr
    const move = smoothstep(0.15, 0.9, v), jog = smoothstep(1.5, 2.6, v), fast = smoothstep(3.4, 5.6, v);
    w.set('andar', move * (1 - jog)); w.set('correr', move * jog * (1 - fast)); w.set('sprint', move * jog * fast);
    this.still = v < 0.2 ? this.still + dt : 0;
    this.look = damp(this.look, this.still > 6 && this.still % 17 < 4.6 ? 1 : 0, 3, dt);
    w.set('quieto', (1 - move) * (1 - this.look)); w.set('mirar', (1 - move) * this.look);
    // en el aire, zancada congelada
    if (this.air > 0.01) { for (const [k, x] of w) w.set(k, x * (1 - this.air)); w.set('sprint', w.get('sprint')! + this.air); }

    const A = (n: string) => this.act.get(n)!, native = GAIT.andar * (1 - jog) + (GAIT.correr * (1 - fast) + GAIT.sprint * fast) * jog;
    const dur = A('andar').getClip().duration * (1 - jog) + (A('correr').getClip().duration * (1 - fast) + A('sprint').getClip().duration * fast) * jog;
    const prev = Math.floor(this.phase / Math.PI);
    if (b.grounded) this.phase += (dt / dur) * (v / native) * Math.PI * 2;
    const stepNow = b.grounded && b.speed > 0.6 && Math.floor(this.phase / Math.PI) !== prev, u = (this.phase / (Math.PI * 2)) % 1;
    for (const n of ['andar', 'correr', 'sprint']) { const a = A(n); a.timeScale = 0; a.time = (this.air > 0.5 ? 0.3 : u) * a.getClip().duration; }
    for (const [n, x] of w) A(n).setEffectiveWeight(x);

    this.root.visible = bodyVisible;
    this.root.position.set(b.x, damp(this.root.position.y, b.y, 18, dt), b.z);
    if (Math.abs(this.root.position.y - b.y) > 1.2) this.root.position.y = b.y;
    this.root.rotation.y = dampAngle(this.root.rotation.y, b.heading, 11, dt);
    if (bodyVisible) this.mixer.update(dt);
    return stepNow;
  }
}
export const PERSON_HEIGHT = HEIGHT;
