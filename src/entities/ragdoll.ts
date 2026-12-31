/** Cuerpo que cae de verdad: quince puntos unidos por varillas que mueven el esqueleto. Mientras está consciente se protege: adelanta las manos, encoge las piernas y sujeta la cabeza. */
import * as THREE from 'three';
import type { Box, ColliderGrid, Obb } from '../core/collision';
import { clamp } from '../core/util';

type V3 = THREE.Vector3;
const JOINTS = ['Bip01', 'Bip01_Neck', 'Bip01_Head', 'Bip01_L_UpperArm', 'Bip01_L_Forearm', 'Bip01_L_Hand', 'Bip01_R_UpperArm', 'Bip01_R_Forearm', 'Bip01_R_Hand', 'Bip01_L_Thigh', 'Bip01_L_Calf', 'Bip01_L_Foot', 'Bip01_R_Thigh', 'Bip01_R_Calf', 'Bip01_R_Foot'];
const RAD = [0.12, 0.12, 0.1, 0.08, 0.05, 0.04, 0.08, 0.05, 0.04, 0.1, 0.06, 0.06, 0.1, 0.06, 0.06];
/** Varillas: punto, punto, rigidez. */
const STICKS: [number, number, number][] = [[0, 1, 1], [3, 6, 1], [9, 12, 1], [1, 3, 1], [1, 6, 1], [0, 9, 1], [0, 12, 1], [3, 9, 0.5], [6, 12, 0.5], [3, 12, 0.4], [6, 9, 0.4], [1, 2, 1], [2, 3, 0.35], [2, 6, 0.35], [3, 4, 1], [4, 5, 1], [6, 7, 1], [7, 8, 1], [9, 10, 1], [10, 11, 1], [12, 13, 1], [13, 14, 1]];
/** Distancias mínimas: ni las piernas se cruzan ni el cuerpo se dobla más de lo posible. */
const APART: [number, number, number][] = [[10, 13, 0.15], [11, 14, 0.15], [5, 0, 0.2], [8, 0, 0.2], [4, 1, 0.2], [7, 1, 0.2], [10, 1, 0.42], [13, 1, 0.42], [11, 9, 0.3], [14, 12, 0.3], [5, 3, 0.2], [8, 6, 0.2], [2, 0, 0.55]];
const GRAV = 11, SUB = 1 / 120;

export interface Obstacle extends Obb { vx: number; vz: number }

const basis = (left: V3, up: V3, out: THREE.Quaternion) => {
  X.copy(left).normalize(); Y.copy(up).addScaledVector(X, -up.dot(X)).normalize(); Z.crossVectors(X, Y);
  return out.setFromRotationMatrix(MM.makeBasis(X, Y, Z));
};

export class Ragdoll {
  readonly p: V3[] = []; private q: V3[] = [];
  private len: number[]; private bones: THREE.Object3D[]; private spine: THREE.Object3D[];
  private rot0 = new Map<THREE.Object3D, THREE.Quaternion>(); private dir0 = new Map<number, V3>();
  private fp0 = new THREE.Quaternion(); private fc0 = new THREE.Quaternion();
  private acc = 0; private calm = 0; private buf: Box[] = [];
  age = 0; settled = false;
  /** Mayor golpe contra el suelo o una pared desde la última consulta, en m/s. */
  bump = 0;

  constructor(bones: Map<string, THREE.Object3D>, private grid: ColliderGrid, private ground: (x: number, z: number) => number, vel: V3, spin: V3, private tone = 1) {
    this.bones = JOINTS.map((n) => bones.get(n)!); this.spine = ['Bip01_Spine', 'Bip01_Spine1', 'Bip01_Spine2'].map((n) => bones.get(n)!);
    for (const b of this.bones) this.p.push(b.getWorldPosition(new THREE.Vector3()));
    this.p[2].addScaledVector(A.subVectors(this.p[2], this.p[1]).normalize(), 0.1);
    this.len = STICKS.map(([a, b]) => this.p[a].distanceTo(this.p[b]));
    this.frames(this.fp0, this.fc0);
    for (const b of [...this.bones, ...this.spine]) this.rot0.set(b, b.getWorldQuaternion(new THREE.Quaternion()));
    for (const [a, b] of [[1, 2], [3, 4], [4, 5], [6, 7], [7, 8], [9, 10], [10, 11], [12, 13], [13, 14]]) this.dir0.set(a, new THREE.Vector3().subVectors(this.p[b], this.p[a]).normalize());
    // velocidad inicial: traslación más giro alrededor de la cadera
    for (const p of this.p) { A.subVectors(p, this.p[0]); B.crossVectors(spin, A).add(vel); this.q.push(p.clone().addScaledVector(B, -SUB)); }
  }
  private frames(fp: THREE.Quaternion, fc: THREE.Quaternion) { const p = this.p; A.subVectors(p[1], p[0]); basis(B.subVectors(p[9], p[12]), A, fp); basis(B.subVectors(p[3], p[6]), A, fc); }

  /** Empujón repentino a todo el cuerpo. */
  push(v: V3) { for (const q of this.q) q.addScaledVector(v, -SUB); this.settled = false; this.calm = 0; }

  step(dt: number, cars: Obstacle[]) {
    if (this.settled) return;
    this.age += dt; this.acc = Math.min(this.acc + dt, 0.06);
    const p = this.p, near = this.grid.query(p[0].x - 1.6, p[0].z - 1.6, p[0].x + 1.6, p[0].z + 1.6, this.buf), g = this.ground(p[0].x, p[0].z);
    const cs = cars.filter((c) => (c.x - p[0].x) ** 2 + (c.z - p[0].z) ** 2 < 22);
    while (this.acc >= SUB) {
      this.acc -= SUB; let v2 = 0;
      for (let i = 0; i < p.length; i++) {
        A.subVectors(p[i], this.q[i]); if (A.length() > 0.35) A.setLength(0.35);
        v2 += A.lengthSq(); this.q[i].copy(p[i]); p[i].addScaledVector(A, 0.9985); p[i].y -= GRAV * SUB * SUB;
      }
      this.brace(g);
      for (let it = 0; it < 8; it++) {
        STICKS.forEach(([a, b, k], i) => { A.subVectors(p[b], p[a]); const l = A.length() || 1e-4, d = ((l - this.len[i]) / l) * 0.5 * k; p[a].addScaledVector(A, d); p[b].addScaledVector(A, -d); });
        for (const [a, b, m] of APART) { A.subVectors(p[b], p[a]); const l = A.length() || 1e-4; if (l < m) { const d = ((l - m) / l) * 0.4; p[a].addScaledVector(A, d); p[b].addScaledVector(A, -d); } }
        this.hinges();
      }
      for (let i = 0; i < p.length; i++) this.contact(i, near, cs, g);
      // en reposo cuando apenas se mueve
      this.calm = Math.sqrt(v2 / p.length) / SUB < 0.35 ? this.calm + SUB : 0;
      if ((this.calm > 0.35 && this.age > 0.8) || this.age > 7) { this.settled = true; break; }
    }
  }
  /** Músculos: fuerzas suaves hacia una postura de protección que se agotan en poco más de un segundo o con el golpe. */
  private brace(ground: number) {
    const p = this.p, q = this.q, k = this.tone * clamp(1.25 - this.age, 0, 1); if (this.bump > 4) this.tone *= 0.9985;
    this.frames(Q1, Q2);
    const pull = (i: number, t: V3, g: number) => { C.subVectors(t, p[i]); const l = C.length(); if (l > 0.5) C.setLength(0.5); p[i].addScaledVector(C, g); q[i].addScaledVector(C, g * 0.45); };
    // el cuello nunca queda del todo suelto
    A.set(0, 0.24, 0.05).applyQuaternion(Q2).add(p[1]); pull(2, A, 0.012 + 0.03 * k);
    if (k < 0.02) return;
    const vx = p[1].x - q[1].x, vz = p[1].z - q[1].z, v = Math.hypot(vx, vz), h = p[1].y - ground, near = clamp(1.7 - h, 0, 1) * clamp(h * 2.2, 0, 1);
    if (v > 0.004) {
      X.set(vx / v, 0, vz / v); Z.set(1, 0, 0).applyQuaternion(Q2);
      for (const [i, side] of [[5, 1], [8, -1]] as const) { B.copy(p[1]).addScaledVector(X, 0.4).addScaledVector(Z, side * 0.2); B.y = Math.max(ground + 0.05, p[1].y - 0.42); pull(i, B, 0.028 * k * near); }
    }
    for (const [i, side] of [[10, 1], [13, -1]] as const) { B.set(side * 0.13, -0.24, 0.3).applyQuaternion(Q1).add(p[0]); pull(i, B, 0.012 * k); }
  }
  /** Rodillas y codos solo doblan hacia un lado. */
  private hinges() {
    const p = this.p; this.frames(Q1, Q2);
    for (const [h, k, f, s, fr] of [[9, 10, 11, 1, Q1], [12, 13, 14, 1, Q1], [3, 4, 5, -1, Q2], [6, 7, 8, -1, Q2]] as [number, number, number, number, THREE.Quaternion][]) {
      A.set(0, 0, s).applyQuaternion(fr); B.addVectors(p[h], p[f]).multiplyScalar(0.5); C.subVectors(p[k], B);
      const d = C.dot(A); if (d < 0.015) { p[k].addScaledVector(A, (0.015 - d) * 0.5); p[h].addScaledVector(A, (d - 0.015) * 0.2); p[f].addScaledVector(A, (d - 0.015) * 0.2); }
    }
  }
  private contact(i: number, near: Box[], cars: Obstacle[], ground: number) {
    const p = this.p[i], q = this.q[i], r = RAD[i], rub = (nx: number, ny: number, nz: number, k: number) => {
      A.subVectors(p, q); const vn = A.x * nx + A.y * ny + A.z * nz; if (vn < 0) this.bump = Math.max(this.bump, -vn / SUB);
      // sin rebote en la normal y con rozamiento en el plano
      B.set(A.x - nx * vn, A.y - ny * vn, A.z - nz * vn); q.copy(p).addScaledVector(B, -(1 - k)); if (vn > 0) q.addScaledVector(C.set(nx, ny, nz), -vn * 0.3);
    };
    for (const b of near) {
      const F = b.f, c = F ? F.c : 1, s = F ? F.s : 0, wx = F ? p.x - F.x : p.x, wz = F ? p.z - F.z : p.z, x = wx * c - wz * s, z = wx * s + wz * c;
      if (x < b.x0 - r || x > b.x1 + r || z < b.z0 - r || z > b.z1 + r || p.y > b.y1 + r || p.y < b.y0 - r) continue;
      const o = [x - b.x0 + r, b.x1 + r - x, z - b.z0 + r, b.z1 + r - z, b.y1 + r - p.y], m = Math.min(...o), k = o.indexOf(m);
      if (k === 4) { p.y = b.y1 + r; rub(0, 1, 0, 0.09); } else { const d = k % 2 ? 1 : -1, nx = k < 2 ? d * c : d * s, nz = k < 2 ? -d * s : d * c; p.x += nx * m; p.z += nz * m; rub(nx, 0, nz, 0.05); }
    }
    for (const c of cars) {
      const s = Math.sin(c.heading), k = Math.cos(c.heading), dx = p.x - c.x, dz = p.z - c.z, f = dx * s + dz * k, l = dx * k - dz * s, top = Math.abs(f + 0.2) < c.halfL * 0.45 ? 1.3 : 0.85;
      const of = c.halfL + r - Math.abs(f), ol = c.halfW + r - Math.abs(l), oy = top + r - p.y; if (of <= 0 || ol <= 0 || oy <= 0) continue;
      if (oy < of && oy < ol) { p.y += oy; q.y = Math.max(q.y, p.y - 0.01); } else if (ol < of) { const m = ol * Math.sign(l || 1) * 0.7; p.x += k * m; p.z -= s * m; q.x += k * m * 0.5; q.z -= s * m * 0.5; } else { const m = of * Math.sign(f || 1) * 0.7; p.x += s * m; p.z += k * m; q.x += s * m * 0.5; q.z += k * m * 0.5; }
    }
    if (p.y < ground + r) { p.y = ground + r; rub(0, 1, 0, 0.07); }
  }

  /** Lleva el esqueleto a la postura de los puntos. */
  pose() {
    const p = this.p; this.frames(Q1, Q2);
    const dp = Q3.copy(Q1).multiply(Q4.copy(this.fp0).invert()), dc = Q5.copy(Q2).multiply(Q4.copy(this.fc0).invert());
    const root = this.bones[0], par = root.parent!;
    par.updateWorldMatrix(true, false);
    root.position.copy(par.worldToLocal(A.copy(p[0]))); this.set(root, Q6.copy(dp));
    this.spine.forEach((b, i) => this.set(b, Q6.copy(dp).slerp(dc, (i + 1) / 3)));
    const limb = (i: number, b: THREE.Object3D, carry: THREE.Quaternion, to: number) => {
      A.copy(this.dir0.get(i)!).applyQuaternion(carry); B.subVectors(p[to], p[i]).normalize(); carry.premultiply(Q4.setFromUnitVectors(A, B)); this.set(b, Q6.copy(carry));
    };
    limb(1, this.bones[1], Q7.copy(dc), 2);
    for (const [a, b, c, base] of [[3, 4, 5, dc], [6, 7, 8, dc], [9, 10, 11, dp], [12, 13, 14, dp]] as [number, number, number, THREE.Quaternion][]) { Q7.copy(base); limb(a, this.bones[a], Q7, b); limb(b, this.bones[b], Q7, c); }
  }
  /** Rotación en el mundo = giro acumulado × rotación inicial. */
  private set(b: THREE.Object3D, delta: THREE.Quaternion) { delta.multiply(this.rot0.get(b)!); b.parent!.getWorldQuaternion(Q8).invert(); b.quaternion.copy(Q8.multiply(delta)); b.updateWorldMatrix(false, false); }

  /** Cómo ha quedado: hacia dónde apunta la cabeza y si está boca abajo. */
  lying() { const p = this.p; this.frames(Q1, Q2); A.set(0, 0, 1).applyQuaternion(Q2); return { x: p[0].x, z: p[0].z, y: p[0].y, head: Math.atan2(p[2].x - p[0].x, p[2].z - p[0].z), prone: A.y < 0.1 }; }
}
/** Impulso de un atropello: hacia delante, algo hacia arriba y con volteo sobre el capó. */
export function carKick(vx: number, vz: number, side: number, vel: V3, spin: V3) {
  const v = Math.hypot(vx, vz) || 1, k = clamp(v, 3, 24);
  vel.set((vx / v) * k * 0.72 + (vz / v) * side * 1.6, clamp(k * 0.24, 1.2, 4.8), (vz / v) * k * 0.72 - (vx / v) * side * 1.6);
  spin.set((-vz / v) * clamp(k * 0.38, 1.5, 6.5), side * 1.5, (vx / v) * clamp(k * 0.38, 1.5, 6.5));
}
const A = new THREE.Vector3(), B = new THREE.Vector3(), C = new THREE.Vector3(), X = new THREE.Vector3(), Y = new THREE.Vector3(), Z = new THREE.Vector3(), MM = new THREE.Matrix4();
const Q1 = new THREE.Quaternion(), Q2 = new THREE.Quaternion(), Q3 = new THREE.Quaternion(), Q4 = new THREE.Quaternion(), Q5 = new THREE.Quaternion(), Q6 = new THREE.Quaternion(), Q7 = new THREE.Quaternion(), Q8 = new THREE.Quaternion();
