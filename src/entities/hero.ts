/** Protagonista en acción: salud, saltos, puñetazos, golpes recibidos, caídas y levantarse. */
import * as THREE from 'three';
import type { GameAudio } from '../core/audio';
import type { ColliderGrid } from '../core/collision';
import { clamp } from '../core/util';
import type { Car, People, Walker } from '../world/people';
import { dropOf, type PlayerModel, type WalkBody } from './player';
import { carKick } from './ragdoll';

/** Fotograma del impacto (s) y fuerza de cada golpe del combo. Tres seguidos tumban a cualquiera. */
const BLOWS = [{ at: 0.28, power: 1.1 }, { at: 0.25, power: 1.3 }, { at: 0.38, power: 2 }];
/** Metros de caída sin daño, desde los que se cae rodando, y daño por cada metro de más. */
const SAFE = 3, TUMBLE = 4.5, PER_METRE = 9;

export class Hero {
  health = 100; max = 100;
  /** Multiplica la velocidad a pie (zapatillas). */
  pace = 1;
  /** Fracción de la salud que se recupera sola. */
  regen = 0.5;
  dead = false;
  onDeath: (() => void) | null = null;
  onHurt: ((n: number) => void) | null = null;
  onKick: ((v: number) => void) | null = null;
  /** Ha pegado a alguien; `ko` si lo ha tumbado. */
  onBlow: ((w: Walker, ko: boolean) => void) | null = null;
  private quiet = 0; private jumpT = -1; private riseT = 0; private lieT = 0;
  private blow = -1; private blowT = 0; private queued = false; private lunge = 0; private chainT = 0;

  constructor(public walk: WalkBody, readonly model: PlayerModel, public grid: ColliderGrid, private audio: GameAudio) {}

  /** En el suelo o levantándose. */
  get down() { return !!this.model.doll || this.riseT > 0; }
  /** Puede moverse y actuar. */
  get able() { return !this.dead && !this.down && this.model.stagger <= 0; }
  get punching() { return this.blow >= 0; }

  /** Antes de la física: decide el movimiento permitido y si despega. */
  update(dt: number, wish: { x: number; z: number }, jump: boolean, punch: boolean, cars: Car[], people: People | null): boolean {
    const { walk: b, model: m } = this;
    this.quiet += dt; this.chainT -= dt;
    if (!this.dead && this.quiet > 8 && this.health < this.max * this.regen) this.health = Math.min(this.max * this.regen, this.health + 3 * dt);
    if (m.doll) { this.lie(dt, cars); wish.x = wish.z = 0; return false; }
    if (this.riseT > 0) { this.riseT -= dt; wish.x = wish.z = 0; return false; }
    if (m.stagger > 0) { wish.x *= 0.12; wish.z *= 0.12; return false; }

    // puños
    if (punch && b.grounded && this.jumpT < 0) { if (this.blow < 0 || this.blowT > BLOWS[this.blow].at) this.strike(people); else this.queued = true; }
    if (this.blow >= 0) {
      const k = BLOWS[this.blow], was = this.blowT; this.blowT += dt * 1.15; m.guard = 3.5;
      wish.x = Math.sin(b.heading) * this.lunge; wish.z = Math.cos(b.heading) * this.lunge;
      if (was < k.at && this.blowT >= k.at) { this.lunge = 0; this.connect(k.power, people); }
      if (this.blowT > k.at + 0.1 && this.queued) { this.queued = false; this.strike(people); } else if (this.blowT > k.at + 0.22) { this.blow = -1; this.chainT = 0.55; }
      return false;
    }
    // salto: primero la flexión, luego el despegue
    if (this.jumpT >= 0) { this.jumpT -= dt; if (this.jumpT < 0) { this.audio.effort(); return b.grounded; } return false; }
    if (jump && b.grounded) { this.jumpT = m.jump(b.speed); }
    return false;
  }

  private strike(people: People | null) {
    this.blow = this.blow >= 0 ? (this.blow + 1) % 3 : this.chainT > 0 ? (this.lastBlow + 1) % 3 : 0; this.lastBlow = this.blow; this.blowT = 0;
    const b = this.walk, t = people?.target(b.x, b.z, b.heading, 2.6, 1.5) ?? null; this.lunge = 0.5;
    if (t) { b.heading = Math.atan2(t.x - b.x, t.z - b.z); this.lunge = clamp((Math.hypot(t.x - b.x, t.z - b.z) - 0.82) / BLOWS[this.blow].at, 0, 5); }
    this.model.play(`golpe${this.blow + 1}`, { speed: 1.15, in: 0.07, out: 0.2 }); this.model.strain = 1; this.audio.swing();
  }
  private lastBlow = 0;
  private connect(power: number, people: People | null) {
    const b = this.walk, t = people?.target(b.x, b.z, b.heading, 1.4, 0.9); if (!t) return;
    const ko = people!.punch(t, b, power); this.audio.punch(ko ? 1.3 : 0.9); this.model.jolt(-Math.sin(b.heading), -Math.cos(b.heading), 0.22); this.onKick?.(ko ? 0.35 : 0.2); this.onBlow?.(t, ko);
  }
  /** Le alcanza un puño. */
  struck(from: Walker) {
    if (this.dead || this.down) return;
    const b = this.walk, dx = b.x - from.x, dz = b.z - from.z, l = Math.hypot(dx, dz) || 1; this.audio.punch(0.9); this.onKick?.(0.4); this.model.jolt(dx / l, dz / l, 0.8, Math.random() - 0.5);
    b.vx += (dx / l) * 1.6; b.vz += (dz / l) * 1.6; this.hurt(8); if (this.dead) { this.knock(V.set((dx / l) * 2.4, 0.8, (dz / l) * 2.4), S.set((dz / l) * 3, 0, (-dx / l) * 3)); return; }
    this.blow = -1; b.heading = Math.atan2(-dx, -dz); this.model.play('recibir', { from: 0.12, speed: 1.5, in: 0.05, out: 0.2 }); this.model.stagger = 0.35; this.model.guard = 4; this.model.pain = 1;
  }
  hurt(n: number) {
    if (this.dead || n <= 0) return;
    this.health = Math.max(0, this.health - n); this.quiet = 0; this.onHurt?.(n);
    if (this.health <= 0) { this.dead = true; this.onDeath?.(); }
  }
  heal(n: number) { this.health = Math.min(this.max, this.health + n); }

  /** Tras la física: ¿ha caído desde muy alto? */
  touchdown(v: number) {
    if (v < 1.5 || this.model.doll) return;
    const h = dropOf(v), b = this.walk; this.audio.land(v * 1.3);
    if (h < 1.45) return;
    this.onKick?.(clamp(h / 12, 0.1, 0.9));
    if (h > SAFE) this.hurt((h - SAFE) * PER_METRE);
    if (h > TUMBLE || this.dead) { const s = Math.sin(b.heading), c = Math.cos(b.heading); this.knock(V.set(b.vx * 0.9 + s * 1.2, 0.6, b.vz * 0.9 + c * 1.2), S.set(c * 3.4, 0, -s * 3.4)); return; }
    this.model.stop(0.05); const run = b.speed > 2; this.model.play('caer', { from: 0.05, speed: run ? 1.7 : 1.25, in: 0.05, out: 0.5 }); this.model.stagger = run ? 0.35 : 0.75; this.model.pain = h > SAFE ? 1 : 0.4;
  }
  /** Lo atropellan. */
  hit(vx: number, vz: number, side: number) {
    if (this.down) return;
    const v = Math.hypot(vx, vz); carKick(vx, vz, side, V, S); this.audio.thump(v); this.onKick?.(0.9); this.hurt((v - 2) * 3); this.knock(V, S);
  }
  /** Pierde el equilibrio y cae con física. */
  knock(vel: THREE.Vector3, spin: THREE.Vector3) {
    const b = this.walk; this.blow = -1; this.jumpT = -1; this.lieT = 0; this.model.root.position.set(b.x, b.y, b.z);
    this.model.fall(this.grid, (x, z) => b.floor(x, z), vel, spin, this.dead ? 0.3 : 1);
  }
  private lie(dt: number, cars: Car[]) {
    const { walk: b, model: m } = this, d = m.doll!;
    m.stepDoll(dt, cars, (x, z) => b.support(x, z, d.p[0].y));
    const p = d.p[0]; b.x = p.x; b.z = p.z; b.y = m.root.position.y; b.vx = b.vz = b.vy = 0; b.grounded = true;
    if (d.bump > 3) { this.audio.land(d.bump); if (d.bump > 8 && !this.dead) this.hurt((d.bump - 8) * 1.5); } d.bump = 0;
    if (!d.settled || this.dead) return;
    if ((this.lieT += dt) < 0.45) return;
    const y = b.support(p.x, p.z, p.y), r = m.rise(1.45); b.place(r.x, r.z, y); b.heading = r.heading; m.align(b); this.riseT = r.time * 0.88;
  }
  /** Vuelve a estar de pie y sano. */
  revive(health: number) { this.model.reset(); this.model.stagger = 0; this.dead = false; this.health = health; this.riseT = 0; this.blow = -1; this.jumpT = -1; }
}
const V = new THREE.Vector3(), S = new THREE.Vector3();
