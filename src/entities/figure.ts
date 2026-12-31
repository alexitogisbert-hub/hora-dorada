/** Persona animada: mezcla de clips capturados, acciones sueltas, caídas con física y gestos de la cara. */
import * as THREE from 'three';
import type { ColliderGrid } from '../core/collision';
import { clamp, smoothstep } from '../core/util';
import { Ragdoll, type Obstacle } from './ragdoll';

/** Acción suelta en curso. `hold` la deja en el último fotograma; `manual` la avanza quien la lanzó. */
export interface Shot { name: string; t: number; to: number; speed: number; in: number; out: number; hold: boolean; manual: boolean; age: number; done: boolean }
/** Levantarse: dónde está la cadera (m) y hacia dónde apunta la cabeza en el primer fotograma, respecto al punto final. */
const RISE = { levantar_a: { x: -0.15, z: 0.65, head: -0.103 }, levantar_b: { x: 0.56, z: -0.08, head: 1.875 } };
const MAIN = ['Bip01', 'Bip01_Spine', 'Bip01_Spine1', 'Bip01_Spine2', 'Bip01_Neck', 'Bip01_Head', ...['L', 'R'].flatMap((s) => ['Clavicle', 'UpperArm', 'Forearm', 'Hand', 'Thigh', 'Calf', 'Foot'].map((b) => `Bip01_${s}_${b}`))];

export class Figure {
  readonly root = new THREE.Group();
  readonly tilt = new THREE.Group();
  readonly mixer: THREE.AnimationMixer;
  readonly act = new Map<string, THREE.AnimationAction>();
  readonly bones = new Map<string, THREE.Object3D>();
  shot: Shot | null = null;
  doll: Ragdoll | null = null;
  private main: THREE.Object3D[];
  private clean: THREE.Quaternion[]; private cleanPos = new THREE.Vector3(); private dirty = false;
  private froz: THREE.Quaternion[]; private frozPos = new THREE.Vector3(); private frozT = 0; private frozDur = 0;
  private face: THREE.Mesh | null = null; private blink = 2; private gaze = 0; private gx = 0; private gy = 0;
  /** 0..1: ceño y boca de esfuerzo o de dolor. */
  strain = 0; pain = 0;

  constructor(scene: THREE.Object3D, clips: Map<string, THREE.AnimationClip>) {
    this.root.add(this.tilt); this.tilt.add(scene);
    this.mixer = new THREE.AnimationMixer(scene);
    for (const [n, c] of clips) { const a = this.mixer.clipAction(c); a.play(); a.enabled = false; a.setEffectiveWeight(0); this.act.set(n, a); }
    scene.traverse((o) => { if (MAIN.includes(o.name)) this.bones.set(o.name, o); const m = o as THREE.Mesh; if (m.isMesh && m.morphTargetDictionary?.parpadeo !== undefined) this.face = m; });
    this.main = MAIN.map((n) => this.bones.get(n)!); this.clean = this.main.map(() => new THREE.Quaternion()); this.froz = this.main.map(() => new THREE.Quaternion());
  }

  play(name: string, o: { from?: number; to?: number; speed?: number; in?: number; out?: number; hold?: boolean; manual?: boolean } = {}): Shot {
    const a = this.act.get(name)!; if (this.shot) this.freeze(0.14);
    return (this.shot = { name, t: o.from ?? 0, to: o.to ?? a.getClip().duration, speed: o.speed ?? 1, in: o.in ?? 0.12, out: o.out ?? 0.22, hold: !!o.hold, manual: !!o.manual, age: 0, done: false });
  }
  stop(fade = 0.2) { if (this.shot) { this.freeze(fade); this.shot = null; } }
  /** Guarda la postura actual y la funde con la siguiente durante `dur` segundos. */
  freeze(dur: number) { this.main.forEach((b, i) => this.froz[i].copy(b.quaternion)); this.frozPos.copy(this.main[0].position); this.frozT = 0; this.frozDur = dur; }

  /** El mezclador no reescribe los huesos que no cambian: hay que devolverles su valor antes de avanzar. */
  private restore() { if (!this.dirty) return; this.main.forEach((b, i) => b.quaternion.copy(this.clean[i])); this.main[0].position.copy(this.cleanPos); this.dirty = false; }
  private keep() { if (this.dirty) return; this.main.forEach((b, i) => this.clean[i].copy(b.quaternion)); this.cleanPos.copy(this.main[0].position); this.dirty = true; }

  update(dt: number, base: [string, number][], look?: { yaw: number; pitch: number; lean: number }) {
    const s = this.shot; let w = 0;
    if (s) {
      s.age += dt; if (!s.manual) s.t += dt * s.speed;
      w = smoothstep(0, s.in, s.age);
      if (!s.hold && !s.manual) w *= smoothstep(0, s.out * s.speed, s.to - s.t);
      if (s.t >= s.to) { s.t = s.to; if (!s.hold && !s.manual) { s.done = true; this.shot = null; w = 0; } }
    }
    this.restore();
    for (const a of this.act.values()) a.setEffectiveWeight(0);
    let sum = w; for (const [n, x] of base) { const a = this.act.get(n)!, q = x * (1 - w); if (q > 0.003) { a.enabled = true; a.setEffectiveWeight(a.getEffectiveWeight() + q); sum += q; } }
    if (s && w > 0.003) { const a = this.act.get(s.name)!; a.enabled = true; a.timeScale = 0; a.time = Math.min(s.t, a.getClip().duration - 1e-3); a.setEffectiveWeight(a.getEffectiveWeight() + w); }
    for (const a of this.act.values()) if (a.getEffectiveWeight() <= 0.003) a.enabled = false;
    if (sum > 0.01) this.mixer.update(dt);
    if (this.frozT < this.frozDur || look) this.keep();
    if (this.frozT < this.frozDur) {
      this.frozT += dt; const k = smoothstep(0, 1, this.frozT / this.frozDur);
      this.main.forEach((b, i) => b.quaternion.slerpQuaternions(this.froz[i], this.clean[i], k)); this.main[0].position.lerpVectors(this.frozPos, this.cleanPos, k);
    }
    if (look) this.bend(look, 1 - w);
  }
  /** Inclina el tronco y gira la cabeza hacia donde se mira. */
  private bend(l: { yaw: number; pitch: number; lean: number }, k: number) {
    this.root.updateWorldMatrix(true, true); this.root.getWorldQuaternion(R); Ri.copy(R).invert();
    const turn = (n: string, x: number, y: number) => {
      const b = this.bones.get(n)!; b.parent!.getWorldQuaternion(P); T.copy(R).multiply(D.setFromEuler(E.set(x, y, 0, 'YXZ'))).multiply(Ri);
      b.quaternion.copy(D.copy(P).invert().multiply(T).multiply(P).multiply(b.quaternion)); b.updateWorldMatrix(false, false);
    };
    if (Math.abs(l.lean) > 0.004) { turn('Bip01_Spine', l.lean * 0.5 * k, 0); turn('Bip01_Spine1', l.lean * 0.5 * k, 0); turn('Bip01_Neck', -l.lean * 0.6 * k, 0); }
    if (Math.abs(l.yaw) + Math.abs(l.pitch) > 0.01) { turn('Bip01_Spine2', 0, l.yaw * 0.16 * k); turn('Bip01_Neck', l.pitch * 0.35 * k, l.yaw * 0.34 * k); turn('Bip01_Head', l.pitch * 0.5 * k, l.yaw * 0.5 * k); }
  }

  /** Parpadeo, mirada y gestos. */
  gesture(dt: number, seed = Math.random) {
    const f = this.face; if (!f) return;
    const d = f.morphTargetDictionary!, m = f.morphTargetInfluences!;
    if ((this.blink -= dt) < -0.16) this.blink = 1.6 + seed() * 3.6 + (seed() < 0.15 ? -1.5 : 0);
    const shut = this.blink < 0 ? Math.sin((-this.blink / 0.16) * Math.PI) : 0;
    if ((this.gaze -= dt) < 0) { this.gaze = 0.5 + seed() * 2.4; const wide = seed() < 0.4; this.gx = (seed() - 0.5) * (wide ? 1 : 0.24); this.gy = (seed() - 0.6) * (wide ? 0.5 : 0.16); }
    const go = (n: string, v: number, k: number) => { const i = d[n]; if (i !== undefined) m[i] += (v - m[i]) * Math.min(1, dt * k); };
    const out = this.doll?.settled ? 1 : 0;
    m[d.parpadeo] = Math.max(shut, out, this.pain * 0.75);
    go('izq', Math.max(0, this.gx), 30); go('der', Math.max(0, -this.gx), 30); go('arriba', Math.max(0, this.gy), 30); go('abajo', Math.max(0, -this.gy), 30);
    go('sonrisa', this.strain + this.pain > 0.05 ? 0 : 0.14, 3); go('ceno', Math.max(this.strain, this.pain) * 0.9, 9); go('entornar', this.strain * 0.6 + 0.04, 9); go('mueca', Math.max(this.pain, this.strain * 0.7), 12); go('boca', Math.max(this.pain * 0.45, this.strain * 0.16, out * 0.12), 12);
    this.pain = Math.max(0, this.pain - dt * 1.1); this.strain = Math.max(0, this.strain - dt * 0.8);
  }

  // ------------------------------------------------------------- caídas
  fall(grid: ColliderGrid, ground: (x: number, z: number) => number, vel: THREE.Vector3, spin: THREE.Vector3) {
    if (this.doll) { this.doll.push(vel); return; }
    this.root.updateWorldMatrix(true, true); this.keep(); this.shot = null; this.frozT = this.frozDur = 0;
    this.doll = new Ragdoll(this.bones, grid, ground, vel, spin); this.pain = 1;
  }
  /** Avanza la caída. El grupo raíz sigue a la cadera. */
  stepDoll(dt: number, cars: Obstacle[], floor: (x: number, z: number) => number) {
    const d = this.doll!, was = d.settled; d.step(dt, cars); if (was) return;
    const p = d.p[0]; this.root.position.set(p.x, Math.min(p.y, Math.max(floor(p.x, p.z), p.y - 0.9)), p.z); this.root.updateWorldMatrix(true, false); d.pose();
  }
  /** Deja la caída y empieza a levantarse. Devuelve dónde quedará de pie y mirando hacia dónde. */
  rise(speed = 1): { x: number; z: number; heading: number; time: number } {
    const d = this.doll!, l = d.lying(), n = l.prone ? 'levantar_a' : 'levantar_b', r = RISE[n], hip = this.main[0], heading = l.head - r.head, s = Math.sin(heading), k = Math.cos(heading);
    const x = l.x - (r.x * k + r.z * s), z = l.z - (r.z * k - r.x * s);
    hip.getWorldPosition(V); hip.getWorldQuaternion(R);
    this.root.position.x = x; this.root.position.z = z; this.root.rotation.y = heading; this.tilt.rotation.set(0, 0, 0); this.root.updateWorldMatrix(true, true);
    this.doll = null; const shot = this.play(n, { speed, in: 0.01, out: 0.45 });
    hip.parent!.worldToLocal(V); hip.position.copy(V); hip.quaternion.copy(hip.parent!.getWorldQuaternion(P).invert().multiply(R));
    this.freeze(0.6);
    return { x, z, heading, time: (shot.to - shot.t) / speed };
  }
  /** Vuelve de golpe a estar de pie (al reaparecer). */
  reset() { this.doll = null; this.shot = null; this.frozT = this.frozDur = 0; this.pain = this.strain = 0; this.tilt.rotation.set(0, 0, 0); }
}
export const clampYaw = (a: number) => clamp(a, -1.15, 1.15);
const V = new THREE.Vector3(), R = new THREE.Quaternion(), Ri = new THREE.Quaternion(), P = new THREE.Quaternion(), T = new THREE.Quaternion(), D = new THREE.Quaternion(), E = new THREE.Euler();
