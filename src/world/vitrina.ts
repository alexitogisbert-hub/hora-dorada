/**
 * Escaparates con género de verdad: detrás de cada cristal, a menos de unos 30 m, hay una vitrina de metro y medio con
 * tarima, fondo, luces y los productos del negocio. Más lejos basta con el dibujo del atlas (`shopfronts.ts`).
 * Medidas en metros; el local mide 8 m de ancho, +Z mira a la calle y el cristal está en z = 0.
 */
import * as THREE from 'three';
import { clamp, makeRng, type Rng } from '../core/util';
import { merged } from './props';
import { shopInfo } from './shopfronts';

type G = THREE.BufferGeometry;
const V = THREE.Vector3;
/** Fondo de la vitrina y altura de la tarima y del techo. Los costados van a 45°: así dos vitrinas no se cruzan en una esquina. */
const D = 1.55, Y0 = 0.5, Y1 = 3.68;
const WOOD = 0x8a5f3c, DARK = 0x1d1c1b, STEEL = 0xa9adb0, PAPER = 0xf4f0e6, BRASS = 0xb98f3e, LAMP = -1;
/** Hueco de la puerta. */
const gateOf = (door: 0 | 1 | 2): [number, number] => (door === 1 ? [-0.59, 0.59] : door === 0 ? [-3.74, -2.56] : [2.56, 3.74]);
/** Huecos de escaparate (sin la puerta), como en el atlas. */
export const baysOf = (door: 0 | 1 | 2): [number, number][] => (door === 1 ? [[-3.74, -1.16], [1.16, 3.74]] : door === 0 ? [[-2.4, 0.56], [0.72, 3.74]] : [[-3.74, -0.74], [-0.58, 2.4]]);

/** Mesa de trabajo: junta piezas pintadas. */
class Set_ {
  list: G[] = [];
  constructor(readonly rng: Rng, readonly bays: [number, number][]) {}
  add(g: G, hex: number) {
    const c = hex === LAMP ? new THREE.Color(5, 4.4, 3.5) : new THREE.Color(hex), n = g.attributes.position.count, a = new Float32Array(n * 3); for (let i = 0; i < n; i++) c.toArray(a, i * 3);
    g.setAttribute('color', new THREE.BufferAttribute(a, 3)); this.list.push(g.index ? g.toNonIndexed() : g); return g;
  }
  box(hex: number, w: number, h: number, d: number, x: number, y: number, z: number, ry = 0, rx = 0) { const g = new THREE.BoxGeometry(w, h, d); if (rx) g.rotateX(rx); if (ry) g.rotateY(ry); return this.add(g.translate(x, y, z), hex); }
  cyl(hex: number, r0: number, r1: number, h: number, x: number, y: number, z: number, seg = 8) { return this.add(new THREE.CylinderGeometry(r0, r1, h, seg).translate(x, y, z), hex); }
  ball(hex: number, r: number, x: number, y: number, z: number, sy = 1, sx = 1, sz = 1, seg = 7) { return this.add(new THREE.SphereGeometry(r, seg, Math.max(4, seg - 2)).scale(sx, sy, sz).translate(x, y, z), hex); }
  lathe(hex: number, pts: [number, number][], x: number, y: number, z: number, seg = 12, sz = 1) { return this.add(new THREE.LatheGeometry(pts.map(([a, b]) => new THREE.Vector2(a, b)), seg).scale(1, 1, sz).translate(x, y, z), hex); }
  rod(hex: number, a: [number, number, number], b: [number, number, number], r: number, seg = 5) { const p = new V(...a), q = new V(...b), d = q.clone().sub(p), l = d.length(); return this.add(new THREE.CylinderGeometry(r, r, l, seg).applyQuaternion(new THREE.Quaternion().setFromUnitVectors(new V(0, 1, 0), d.normalize())).translate((p.x + q.x) / 2, (p.y + q.y) / 2, (p.z + q.z) / 2), hex); }
  /** Repite algo a lo largo de los cristales, a la profundidad `z`, sin salirse de los costados. */
  along(step: number, z: number, fn: (x: number, i: number) => void, margin = 0.3) { let i = 0; for (const [a, b] of this.bays) { const lo = Math.max(a + margin, -4 - z + margin + 0.14), hi = Math.min(b - margin, 4 + z - margin - 0.14), n = Math.max(1, Math.floor((hi - lo) / step) + 1); for (let k = 0; k < n; k++) fn(n === 1 ? (lo + hi) / 2 : lo + ((hi - lo) * k) / (n - 1), i++); } }
  /** Escalón corrido tras cada cristal, sin cruzar la entrada. */
  step(hex: number, y0: number, y1: number, d: number, z: number, rx = 0) { const k = 4 + z - d / 2 - 0.02; for (const [a, b] of this.bays) { const p = Math.max(a - 0.02, -k), q = Math.min(b + 0.02, k); this.box(hex, q - p, y1 - y0, d, (p + q) / 2, (y0 + y1) / 2, z, 0, rx); } }
  /** Estante corrido de pared a pared. */
  shelf(y: number, z: number, d: number, hex: number) { this.box(hex, (4 + z) * 2 - 0.12, 0.035, d, 0, y, z); }
  row(y: number, z: number, step: [number, number], fn: (x: number, w: number) => void, half = 4 + z - 0.14) { for (let x = -half; x < half;) { const w = this.rng.range(...step); fn(x + w / 2, w); x += w + 0.008; } }
}

const pick = (r: Rng, l: number[]) => l[Math.floor(r() * l.length)];
const bottle = (s: Set_, hex: number, x: number, y: number, z: number, k = 1) => s.lathe(hex, [[0, 0], [0.037 * k, 0], [0.037 * k, 0.19 * k], [0.014 * k, 0.24 * k], [0.014 * k, 0.31 * k], [0, 0.31 * k]], x, y, z, 6);
const lampOn = (s: Set_, x: number, y: number, z: number, shade = DARK) => { s.rod(DARK, [x, y + 0.1, z], [x, Y1, z], 0.006, 4); s.lathe(shade, [[0.03, 0.14], [0.06, 0.12], [0.17, 0], [0.155, 0]], x, y, z, 12); s.ball(LAMP, 0.055, x, y + 0.02, z, 1, 1, 1, 6); };
const chair = (s: Set_, hex: number, x: number, z: number, a: number) => { const g: G[] = s.list, n = g.length; s.box(hex, 0.38, 0.04, 0.38, 0, 0.45, 0); for (const i of [-1, 1]) for (const k of [-1, 1]) s.box(hex, 0.035, k < 0 ? 0.9 : 0.45, 0.035, i * 0.17, k < 0 ? 0.45 : 0.225, k * 0.17); s.box(hex, 0.38, 0.16, 0.025, 0, 0.8, -0.17); for (let i = n; i < g.length; i++) g[i].rotateY(a).translate(x, Y0, z); };
const table = (s: Set_, top: number, x: number, z: number) => { s.cyl(top, 0.36, 0.36, 0.035, x, Y0 + 0.74, z, 16); s.cyl(DARK, 0.03, 0.03, 0.72, x, Y0 + 0.37, z, 6); s.cyl(DARK, 0.2, 0.22, 0.03, x, Y0 + 0.015, z, 10); };
const washer = (s: Set_, x: number, y: number, z: number, hex: number) => { s.box(hex, 0.6, 0.85, 0.55, x, y + 0.43, z); s.add(new THREE.TorusGeometry(0.19, 0.03, 6, 18).translate(x, y + 0.4, z + 0.285), STEEL); s.add(new THREE.CircleGeometry(0.175, 16).translate(x, y + 0.4, z + 0.287), 0x23313a); s.box(0xd4d8da, 0.56, 0.1, 0.01, x, y + 0.77, z + 0.28); s.cyl(0x30363b, 0.028, 0.028, 0.02, x + 0.17, y + 0.77, z + 0.29, 8).rotateX(0); };

/** Maniquí: cuerpo torneado y prenda encima. */
function dummy(s: Set_, x: number, z: number, a: number, look: number, c1: number, c2: number) {
  const n = s.list.length, skin = 0xd9cdbf, y = Y0 + 0.03;
  s.cyl(0xb9bcbe, 0.17, 0.18, 0.02, 0, y, 0, 14); s.ball(skin, 0.095, 0, y + 1.66, 0.01, 1.28, 0.86, 1, 10); s.cyl(skin, 0.045, 0.055, 0.14, 0, y + 1.5, 0, 8);
  const leg = (k: number, hex: number, top: number, r0: number, r1: number) => s.rod(hex, [k * 0.085, y + 0.04, k * 0.03], [k * 0.08, y + top, 0], r0 + (r1 - r0) * 0, 8);
  if (look === 0) { // vestido con vuelo
    for (const k of [-1, 1]) leg(k, skin, 0.8, 0.045, 0.06);
    s.lathe(c1, [[0.3, 0.52], [0.25, 0.78], [0.165, 0.98], [0.14, 1.06], [0.175, 1.26], [0.19, 1.38], [0.12, 1.45], [0.05, 1.47]], 0, y, 0, 18, 0.72); s.lathe(c2, [[0.147, 1.03], [0.147, 1.08]], 0, y, 0, 16, 0.76);
  } else { // pantalón y chaqueta o jersey
    for (const k of [-1, 1]) leg(k, c2, 0.92, 0.075, 0.09);
    s.lathe(c2, [[0.15, 0.82], [0.165, 0.92], [0.15, 1.0]], 0, y, 0, 14, 0.72); s.lathe(c1, [[0.19, 0.86], [0.175, 1.05], [0.2, 1.28], [0.205, 1.38], [0.12, 1.46], [0.055, 1.49]], 0, y, 0, 18, 0.66); if (look === 2) { s.box(PAPER, 0.07, 0.44, 0.02, 0, y + 1.18, 0.127, 0, -0.05); for (const k of [-1, 1]) s.box(c1, 0.045, 0.34, 0.02, k * 0.045, y + 1.24, 0.138, 0, -0.05).rotateZ(0); }
  }
  for (const k of [-1, 1]) { s.rod(look ? c1 : skin, [k * 0.19, y + 1.37, 0], [k * 0.26, y + 1.1, -0.02], look ? 0.052 : 0.034, 7); s.rod(look ? c1 : skin, [k * 0.26, y + 1.1, -0.02], [k * (k > 0 ? 0.2 : 0.27), y + 0.86, 0.1], look ? 0.045 : 0.028, 7); s.ball(skin, 0.036, k * (k > 0 ? 0.2 : 0.27), y + 0.83, 0.11, 1.5, 0.8, 1, 6); }
  for (let i = n; i < s.list.length; i++) s.list[i].rotateY(a).translate(x, 0, z);
}

const STOCK: Record<string, (s: Set_, r: Rng) => void> = {
  ropa(s, r) {
    const C = [0x7d2233, 0x27384f, 0xc9a45c, 0x49604f, 0x2a2826, 0xb7604a, 0xd8cdbd, 0x5f7f92]; let k = r.int(0, 7);
    s.along(1.15, -0.55, (x, i) => dummy(s, x, -0.55 - (i % 2) * 0.2, r.range(-0.5, 0.5), i % 3, C[k++ % 8], C[(k * 3 + 1) % 8]), 0.5);
    // burro con perchas al fondo
    s.rod(STEEL, [-2.1, Y0 + 1.6, -1.3], [2.1, Y0 + 1.6, -1.3], 0.014); for (let x = -2; x < 2; x += r.range(0.07, 0.12)) s.box(pick(r, C), 0.035, r.range(0.6, 0.95), 0.34, x, Y0 + 1.16, -1.3, r.range(-0.12, 0.12));
  },
  zapatos(s, r) {
    const C = [0x2a1c14, 0x5b3320, 0x17171a, 0x8d5a34, 0xe7e2d8, 0x7d2233, 0x2c4a74]; const shoe = (x: number, y: number, z: number, c: number, a: number) => { const n = s.list.length; for (const k of [-0.055, 0.055]) { s.ball(c, 0.05, k, 0.045, 0.06, 0.75, 0.85, 1.7, 8); s.ball(c, 0.048, k, 0.065, -0.05, 1.15, 0.85, 1.15, 8); s.box(DARK, 0.075, 0.016, 0.25, k, 0.008, 0.02); } for (let i = n; i < s.list.length; i++) s.list[i].rotateY(a).translate(x, y, z); };
    for (let q = 0; q < 4; q++) { const z = -0.35 - q * 0.28, y = Y0 + 0.12 + q * 0.3; s.step(0xe4ddcf, Y0, y, 0.28, z); s.along(0.42, z, (x) => { if (r.chance(0.9)) shoe(x + r.range(-0.03, 0.03), y, z, pick(r, C), r.range(-0.5, 0.5)); s.box(PAPER, 0.05, 0.035, 0.005, x + 0.17, y + 0.02, z + 0.12); }, 0.25); }
  },
  libros(s, r) {
    const C = [0x8f2f2a, 0x2f4f7f, 0x3f6f4f, 0xc79a3c, 0x6b4a7a, 0xd9d2c0, 0x1f2f3a, 0xb7603a, 0x7a8f9a]; for (const y of [0.55, 0.98, 1.41, 1.84, 2.27]) { s.shelf(Y0 + y, -1.3, 0.3, WOOD); s.row(Y0 + y + 0.018, -1.3, [0.025, 0.06], (x, w) => { if (r.chance(0.94)) { const h = r.range(0.2, 0.33); s.box(pick(r, C), w, h, 0.2, x, Y0 + y + 0.018 + h / 2, -1.26 + r.range(-0.02, 0.02)); } }); }
    for (const [z, y] of [[-0.35, 0.22], [-0.72, 0.5]] as const) { s.step(WOOD, Y0 + y - 0.02, Y0 + y + 0.02, 0.34, z, 0.5); s.along(0.27, z, (x) => { const c = pick(r, C), h = r.range(0.25, 0.32); s.box(c, 0.19, h, 0.03, x, Y0 + y + 0.15, z + 0.02, r.range(-0.06, 0.06), -0.32); s.box(0xf0e9da, 0.13, 0.03, 0.004, x, Y0 + y + 0.21, z + 0.017, 0, -0.32); }); }
  },
  farmacia(s, r) {
    const C = [0xf7f7f4, 0xdfeaf5, 0xcfe4d8, 0xf3d9cf, 0xb9d3ea, 0xf5efc9, 0x5aa37a]; for (const y of [0.5, 0.9, 1.3, 1.7, 2.1]) { s.shelf(Y0 + y, -1.3, 0.3, PAPER); s.row(Y0 + y, -1.3, [0.07, 0.15], (x, w) => { const h = r.range(0.1, 0.26); if (r.chance(0.9)) s.box(pick(r, C), w * 0.94, h, 0.12, x, Y0 + y + 0.018 + h / 2, -1.24); }); }
    s.along(0.95, -0.55, (x, i) => { const h = 0.3 + (i % 3) * 0.16; s.cyl(PAPER, 0.24, 0.26, h, x, Y0 + h / 2, -0.55, 18); for (let k = 0; k < 6; k++) { const a = (k / 6) * 6.28, c = C[(i + (k >> 1)) % 7]; if (i % 2) { s.cyl(c, 0.032, 0.036, 0.16, x + Math.cos(a) * 0.15, Y0 + h + 0.08, -0.55 + Math.sin(a) * 0.15, 8); s.cyl(PAPER, 0.018, 0.02, 0.04, x + Math.cos(a) * 0.15, Y0 + h + 0.18, -0.55 + Math.sin(a) * 0.15, 6); } else s.box(c, 0.1, 0.15, 0.05, x + Math.cos(a) * 0.14, Y0 + h + 0.075, -0.55 + Math.sin(a) * 0.14, -a + 1.57); } }, 0.45);
    for (const [w, h] of [[0.34, 0.1], [0.1, 0.34]]) s.box(0x25b864, w, h, 0.05, 0, Y0 + 2.6, -1.3);
  },
  fruta(s, r) {
    const C = [0xd8641c, 0xc22a1f, 0x7fa62e, 0xe2c02f, 0x6a2438, 0xdd8a1c, 0x3f7a35]; for (let q = 0; q < 3; q++) { const z = -0.3 - q * 0.42, y = Y0 + 0.14 + q * 0.3; s.along(0.56, z, (x, i) => { const c = C[(i * 3 + q * 2) % 7]; s.box(WOOD, 0.52, 0.16, 0.4, x, y, z, 0, 0.28); for (let a = 0; a < 5; a++) for (let b = 0; b < 3; b++) s.add(new THREE.SphereGeometry(0.05 * r.range(0.9, 1.12), 6, 4).translate(x - 0.2 + a * 0.1 + r.range(-0.01, 0.01), y + 0.135 - (b - 1) * 0.035 + (r.chance(0.25) ? 0.05 : 0), z + (b - 1) * 0.115), new THREE.Color(c).multiplyScalar(r.range(0.8, 1.15)).getHex()); s.box(PAPER, 0.15, 0.1, 0.006, x + 0.12, y + 0.24, z - 0.16); }, 0.3); }
    s.shelf(Y0 + 1.75, -1.35, 0.28, WOOD); s.row(Y0 + 1.75, -1.35, [0.1, 0.13], (x) => bottle(s, pick(r, [0x3f5a2a, 0xa8742a, 0xd8cfae, 0x7a2a22]), x, Y0 + 1.77, -1.35)); for (let x = -2.2; x < 2.3; x += 0.55) for (let k = 0; k < 5; k++) s.ball(k % 2 ? 0xe2d9c6 : 0xa84a2a, 0.045, x + 0.02 * (k % 2), Y0 + 2.7 - k * 0.075, -1.1, 1, 1, 1, 5);
  },
  pan(s, r) {
    for (const y of [0.95, 1.4, 1.85]) { s.shelf(Y0 + y, -1.3, 0.4, WOOD); s.row(Y0 + y, -1.3, [0.17, 0.27], (x, w) => { const c = pick(r, [0xb9762f, 0xa8622a, 0xc98a45]); s.ball(c, w * 0.44, x, Y0 + y + 0.07, -1.26, 0.6, 1, 1.15, 8); }); }
    s.along(1.1, -0.5, (x, i) => { s.box(0xf1e8d6, 0.9, 0.34, 0.5, x, Y0 + 0.17, -0.5); for (let a = 0; a < 4; a++) for (let b = 0; b < 2; b++) { const X = x - 0.32 + a * 0.21, Z = -0.62 + b * 0.24; if (i % 2) { s.cyl(pick(r, [0xf0dcc0, 0x6a3a22, 0xd79aa0, 0xe8c26a]), 0.06, 0.05, 0.08, X, Y0 + 0.38, Z, 10); s.ball(0xc22a3a, 0.018, X, Y0 + 0.435, Z, 1, 1, 1, 5); } else s.ball(0xc07a35, 0.075, X, Y0 + 0.375, Z, 0.55, 1.25, 0.75, 8); } }, 0.5);
    for (const x of [-1.9, 1.9]) { s.lathe(0x9a7446, [[0.13, 0], [0.18, 0.4], [0.165, 0.4]], x, Y0, -1.0, 12); for (let k = 0; k < 7; k++) s.rod(0xbd8038, [x + Math.cos(k) * 0.07, Y0 + 0.1, -1 + Math.sin(k) * 0.07], [x + Math.cos(k) * 0.14, Y0 + 0.78, -1 + Math.sin(k) * 0.12], 0.03, 6); }
  },
  flores(s, r) {
    const C = [0xc4324a, 0xe3b23a, 0xefe9f2, 0x8a4f9e, 0xe07a95, 0xd9622b]; for (let q = 0; q < 3; q++) { const z = -0.32 - q * 0.44, y = Y0 + q * 0.34; if (q) s.step(WOOD, Y0, Y0 + 0.34 * q, 0.42, z); s.along(0.46, z, (x, i) => { const c = C[(i * 2 + q) % 6], X = x + r.range(-0.04, 0.04); s.lathe(pick(r, [0x8c9296, 0xa35a3a, 0xd8d4c8]), [[0.085, 0], [0.12, 0.24], [0.11, 0.24]], X, y, z, 10); for (let k = 0; k < 7; k++) { const a = k * 2.4, R = 0.05 + 0.02 * k, h = r.range(0.34, 0.52); s.rod(0x3f6a35, [X, y + 0.2, z], [X + Math.cos(a) * R, y + h, z + Math.sin(a) * R], 0.006, 3); s.add(new THREE.IcosahedronGeometry(r.range(0.035, 0.055), 0).translate(X + Math.cos(a) * R, y + h, z + Math.sin(a) * R), c); s.add(new THREE.ConeGeometry(0.03, 0.2, 3).rotateZ(Math.cos(a) * 0.9).rotateX(-Math.sin(a) * 0.9).translate(X + Math.cos(a) * 0.1, y + 0.3, z + Math.sin(a) * 0.1), 0x4a7a3c); } }, 0.28); }
  },
  bicis(s, r) {
    s.along(1.95, -0.62, (x, i) => { const n = s.list.length, c = [0xc23a22, 0x2b6f8f, 0xd9a01f, 0xe8e6df, 0x2f5a3a][i % 5], R = 0.335, w = 0.52; for (const k of [-w, w]) { s.add(new THREE.TorusGeometry(R, 0.022, 6, 26).translate(k, R + 0.02, 0), 0x17181a); s.add(new THREE.TorusGeometry(R - 0.03, 0.01, 4, 26).translate(k, R + 0.02, 0), STEEL); for (let a = 0; a < 7; a++) s.rod(STEEL, [k - Math.cos(a * 0.449) * (R - 0.03), R + 0.02 - Math.sin(a * 0.449) * (R - 0.03), 0], [k + Math.cos(a * 0.449) * (R - 0.03), R + 0.02 + Math.sin(a * 0.449) * (R - 0.03), 0], 0.0025, 3); } const A: [number, number, number] = [-w, R + 0.02, 0], B: [number, number, number] = [-0.06, 0.3, 0], S: [number, number, number] = [-0.2, 0.84, 0], H: [number, number, number] = [0.33, 0.86, 0], F: [number, number, number] = [w, R + 0.02, 0]; for (const [p, q] of [[A, B], [A, S], [B, S], [S, H], [B, H], [H, F]]) s.rod(c, p, q, 0.017, 6); s.rod(STEEL, S, [-0.23, 0.96, 0], 0.012); s.box(DARK, 0.25, 0.045, 0.12, -0.24, 0.98, 0); s.rod(STEEL, H, [0.3, 1.0, 0], 0.012); s.rod(DARK, [0.32, 1.02, -0.24], [0.32, 1.02, 0.24], 0.013); s.cyl(STEEL, 0.085, 0.085, 0.012, 0, 0, 0, 14).rotateX(Math.PI / 2).translate(-0.06, 0.3, 0.03); for (let k = n; k < s.list.length; k++) s.list[k].rotateY(i % 2 ? 0.28 : -0.22).translate(x, Y0, -0.66); }, 0.95);
    for (let k = 0; k < 4; k++) s.add(new THREE.TorusGeometry(0.3, 0.025, 6, 22).translate(-1.6 + k * 1.05, Y0 + 2.2, -1.44), 0x1c1d1f); for (let k = 0; k < 6; k++) s.ball([0xc23a22, 0x2b6f8f, 0xe8e6df][k % 3], 0.12, -1.9 + k * 0.75, Y0 + 1.55, -1.36, 0.75, 0.85, 1.15, 9); s.shelf(Y0 + 1.45, -1.36, 0.3, STEEL);
  },
  pisos(s, r) {
    // láminas colgadas de cables, con foto, texto y precio
    for (const row of [0, 1, 2]) s.along(0.5, -0.16, (x) => { const y = Y0 + 2.35 - row * 0.58; s.box(0xfbfaf6, 0.4, 0.5, 0.012, x, y, -0.16); s.box(new THREE.Color().setHSL(r.range(0.05, 0.6), 0.3, r.range(0.35, 0.6)).getHex(), 0.34, 0.25, 0.004, x, y + 0.09, -0.151); s.box(0x4a4a4a, 0.26, 0.02, 0.004, x - 0.03, y - 0.09, -0.151); s.box(0x8a8a8a, 0.2, 0.014, 0.004, x - 0.06, y - 0.13, -0.151); s.box(0xc0461d, 0.17, 0.04, 0.004, x - 0.075, y - 0.19, -0.151); if (row === 0) for (const k of [-0.18, 0.18]) s.rod(STEEL, [x + k, Y0 + 0.9, -0.165], [x + k, Y1, -0.165], 0.003, 3); }, 0.28);
    for (const x of [-1.5, 1.4]) { s.box(WOOD, 1.2, 0.04, 0.55, x, Y0 + 0.74, -1.05); for (const k of [-0.55, 0.55]) s.box(0xd8d8d6, 0.04, 0.72, 0.5, x + k, Y0 + 0.36, -1.05); s.box(DARK, 0.46, 0.28, 0.025, x, Y0 + 1.02, -1.15); chair(s, 0x2b3f55, x, -0.72, 3.1); s.box(PAPER, 0.2, 0.02, 0.28, x + 0.38, Y0 + 0.77, -1); }
  },
  aparatos(s, r) {
    s.along(0.72, -0.55, (x, i) => { if (i % 3 === 1) { s.box(0xe9ecee, 0.62, 1.75, 0.58, x, Y0 + 0.875, -0.6); s.box(0xb8bdc0, 0.63, 0.012, 0.59, x, Y0 + 1.15, -0.6); for (const y of [0.9, 1.35]) s.box(STEEL, 0.02, 0.3, 0.035, x - 0.25, Y0 + y, -0.295); } else washer(s, x, Y0, -0.55, i % 3 ? 0xe9ecee : 0xc5cacd); }, 0.38);
    for (let k = 0; k < 4; k++) { const x = -1.75 + k * 1.15; s.box(0x0c0d0f, 1.0, 0.58, 0.04, x, Y0 + 2.25, -1.44); s.box([0x3a7fae, 0xb5693a, 0x4c8a5a, 0x7a5aa0][k], 0.94, 0.52, 0.006, x, Y0 + 2.25, -1.417); }
  },
  lavadoras(s) {
    for (let x = -2.1; x < 2.2; x += 0.66) { washer(s, x, Y0, -1.15, 0xeef1f2); washer(s, x, Y0 + 0.88, -1.15, 0xe1e6e8); } s.along(1.8, -0.5, (x) => { s.box(0x2f6f9f, 1.1, 0.05, 0.36, x, Y0 + 0.44, -0.45); for (const k of [-0.45, 0.45]) s.box(STEEL, 0.05, 0.42, 0.3, x + k, Y0 + 0.21, -0.45); s.lathe(0xd7d2c4, [[0.15, 0], [0.2, 0.24], [0.185, 0.24]], x + 0.25, Y0 + 0.47, -0.45, 10); s.ball(0xb9c9d4, 0.15, x + 0.25, Y0 + 0.69, -0.45, 0.55); }, 0.8);
  },
  gafas(s, r) {
    const C = [0x1d1d1f, 0x7a4b26, 0x93302a, 0x2c4a74, 0xb98f3e]; const pair = (x: number, y: number, z: number) => { const c = pick(r, C); for (const k of [-0.034, 0.034]) { s.add(new THREE.TorusGeometry(0.028, 0.0045, 4, 12).translate(x + k, y, z), c); s.rod(c, [x + k * 1.85, y + 0.006, z], [x + k * 1.85, y + 0.006, z - 0.12], 0.003, 3); } s.rod(c, [x - 0.008, y + 0.008, z], [x + 0.008, y + 0.008, z], 0.004, 3); };
    for (const y of [0.9, 1.25, 1.6, 1.95]) { s.box(0xdfe6ea, 4.6, 0.015, 0.2, 0, Y0 + y, -1.4); s.row(Y0 + y, -1.4, [0.17, 0.2], (x) => pair(x, Y0 + y + 0.045, -1.33), 2.2); }
    s.along(0.52, -0.5, (x, i) => { const h = [0.35, 0.6, 0.85][i % 3]; s.box(0xf2f1ec, 0.3, h, 0.3, x, Y0 + h / 2, -0.5); pair(x, Y0 + h + 0.045, -0.42); if (i % 2) s.ball(0xcfc4b6, 0.1, x, Y0 + h + 0.16, -0.55, 1.35, 0.85, 1, 9); });
  },
  moviles(s, r) {
    s.along(0.85, -0.5, (x) => { s.box(0xf3f4f5, 0.62, 0.72, 0.5, x, Y0 + 0.36, -0.5); for (let k = 0; k < 4; k++) { const X = x - 0.21 + k * 0.14; s.box(0x1a1b1e, 0.075, 0.155, 0.01, X, Y0 + 0.83, -0.42, 0, -0.45); s.box([0x3f8fd0, 0x9a5fd0, 0xe08a3a, 0x4fb07a][r.int(0, 3)], 0.066, 0.142, 0.003, X, Y0 + 0.8325, -0.4145, 0, -0.45); } }, 0.45);
    for (const y of [1.15, 1.5, 1.85, 2.2]) for (let x = -2.1; x < 2.15; x += 0.155) { s.rod(STEEL, [x, Y0 + y + 0.12, -1.5], [x, Y0 + y + 0.12, -1.4], 0.004, 3); s.box(new THREE.Color().setHSL(r(), 0.5, r.range(0.3, 0.65)).getHex(), 0.1, 0.19, 0.015, x, Y0 + y, -1.42); }
  },
  herramientas(s, r) {
    s.box(0xb89a6a, 4.7, 2.1, 0.03, 0, Y0 + 1.75, -1.5); for (let q = 0; q < 4; q++) for (let x = -2.15; x < 2.2; x += 0.2) { const y = Y0 + 2.55 - q * 0.45, k = r.int(0, 3), c = pick(r, [0xc2571d, 0x8d6a3c, 0x2b5f8f, 0xd8a41b]); s.rod(c, [x, y - 0.13, -1.45], [x, y + 0.02, -1.45], 0.014); if (k === 0) s.box(0x6d7276, 0.13, 0.045, 0.045, x, y + 0.04, -1.45); else if (k === 1) s.rod(0xa5abaf, [x, y, -1.45], [x, y + 0.15, -1.45], 0.006); else if (k === 2) s.add(new THREE.TorusGeometry(0.032, 0.012, 4, 10, 4.6).translate(x, y + 0.05, -1.45), 0x8f9498); else s.add(new THREE.BoxGeometry(0.09, 0.22, 0.004).translate(x, y + 0.1, -1.45), 0xa9b0b4); }
    s.along(0.44, -0.5, (x, i) => { const n = 1 + (i % 3); for (let k = 0; k < n; k++) { s.cyl([0xd8d8d4, 0x2b5f8f, 0xc23a22, 0xd8a41b][(i + k) % 4], 0.12, 0.12, 0.24, x, Y0 + 0.12 + k * 0.25, -0.5, 14); s.cyl(STEEL, 0.124, 0.124, 0.014, x, Y0 + 0.242 + k * 0.25, -0.5, 14); } });
    s.along(1.5, -0.95, (x) => { s.box(0x2f6b46, 0.5, 0.4, 0.32, x, Y0 + 0.2, -0.95); s.box(0xc23a22, 0.36, 0.17, 0.2, x, Y0 + 0.49, -0.95); s.rod(DARK, [x - 0.12, Y0 + 0.63, -0.95], [x + 0.12, Y0 + 0.63, -0.95], 0.014); });
  },
  pelo(s, r) {
    s.along(1.05, -1.42, (x) => { s.box(PAPER, 0.66, 1.05, 0.03, x, Y0 + 1.6, -1.5); s.box(0x9fb0b8, 0.56, 0.95, 0.01, x, Y0 + 1.6, -1.48); s.box(0xe6dcd6, 0.7, 0.04, 0.24, x, Y0 + 0.95, -1.4); for (let k = 0; k < 4; k++) s.cyl(pick(r, [0xd98aa8, 0xf0e6ea, 0x8a4f9e, 0x3a3a3c]), 0.025, 0.028, 0.16, x - 0.2 + k * 0.12, Y0 + 1.05, -1.38, 7); const z = -0.8; s.cyl(STEEL, 0.2, 0.23, 0.04, x, Y0 + 0.02, z, 14); s.cyl(STEEL, 0.035, 0.035, 0.4, x, Y0 + 0.22, z, 8); s.box(0x6a2440, 0.5, 0.12, 0.48, x, Y0 + 0.48, z); s.box(0x6a2440, 0.46, 0.5, 0.1, x, Y0 + 0.78, z + 0.22, 0, 0.12); for (const k of [-0.27, 0.27]) s.box(DARK, 0.05, 0.05, 0.36, x + k, Y0 + 0.66, z); });
    s.along(0.28, -0.25, (x, i) => { s.cyl([0xd98aa8, 0xf0e6ea, 0xe8c26a, 0x8a4f9e][(i >> 1) % 4], 0.035, 0.04, 0.2, x, Y0 + 0.1, -0.25, 8); s.cyl(DARK, 0.016, 0.016, 0.04, x, Y0 + 0.22, -0.25, 6); });
  },
  vino(s, r) {
    const C = [0x1d2a18, 0x2a1216, 0x3a4a22, 0x6a5a2a]; for (const y of [0.5, 0.95, 1.4, 1.85, 2.3]) { s.shelf(Y0 + y, -1.32, 0.3, WOOD); s.row(Y0 + y, -1.32, [0.09, 0.11], (x) => { if (r.chance(0.92)) { bottle(s, pick(r, C), x, Y0 + y + 0.018, -1.28); s.cyl(r.chance(0.5) ? PAPER : 0xc9b27a, 0.039, 0.039, 0.08, x, Y0 + y + 0.12, -1.28, 6); } }); }
    s.along(1.25, -0.58, (x, i) => { s.lathe(0x7a4f2e, [[0.22, 0], [0.29, 0.25], [0.31, 0.42], [0.29, 0.6], [0.22, 0.85], [0, 0.85]], x, Y0, -0.58, 18); for (const y of [0.08, 0.27, 0.57, 0.77]) s.cyl(0x3a3d40, 0.3 - Math.abs(y - 0.42) * 0.19, 0.3 - Math.abs(y - 0.42) * 0.19, 0.035, x, Y0 + y, -0.58, 18); for (let k = 0; k < 3; k++) bottle(s, C[(i + k) % 4], x - 0.1 + k * 0.1, Y0 + 0.85, -0.58 + (k % 2) * 0.07, 1.05); }, 0.5);
  },
  comedor(s, r) {
    s.along(1.35, -0.72, (x, i) => { table(s, 0xf2ece0, x, -0.72); chair(s, 0x5a3a22, x - 0.52, -0.72, 1.57); chair(s, 0x5a3a22, x + 0.52, -0.72, -1.57); for (const k of [-0.17, 0.17]) { s.cyl(0xffffff, 0.1, 0.07, 0.014, x + k, Y0 + 0.765, -0.72, 14); s.lathe(0xdfe8ea, [[0.022, 0], [0.004, 0.01], [0.004, 0.07], [0.028, 0.1], [0.026, 0.15]], x + k * 0.5, Y0 + 0.757, -0.84, 8); } lampOn(s, x, Y0 + 1.75, -0.72, i % 2 ? 0x7a2a1a : 0x2b2a28); }, 0.62);
    for (let k = 0; k < 4; k++) { const x = -1.7 + k * 1.15; s.box(0x3a2517, 0.62, 0.46, 0.03, x, Y0 + 1.75, -1.5); s.box(pick(r, [0xb9784a, 0x5f7f92, 0xa9a06a, 0x8f4a3a]), 0.52, 0.36, 0.01, x, Y0 + 1.75, -1.48); } s.box(0x5a3a24, 4.8, 0.95, 0.04, 0, Y0 + 0.48, -1.5);
  },
  bar(s, r) { counter(s, r, 0x5a3520, false); }, cafe(s, r) { counter(s, r, 0x7a5236, true); },
};
function counter(s: Set_, r: Rng, wood: number, cafe: boolean) {
  s.box(wood, 4.7, 1.02, 0.34, 0, Y0 + 0.51, -1.05); s.box(0xcfc9bd, 4.8, 0.05, 0.46, 0, Y0 + 1.05, -1.03); for (const y of [1.55, 1.95, 2.35]) { s.shelf(Y0 + y, -1.42, 0.22, 0x3a2517); s.row(Y0 + y, -1.42, [0.1, 0.14], (x) => { if (cafe && y < 1.6) { s.cyl(0xeee8dc, 0.045, 0.032, 0.075, x, Y0 + y + 0.055, -1.4, 9); return; } bottle(s, pick(r, [0x3f5a2a, 0xa8742a, 0x8a2a22, 0xd8cfae, 0x2a4a5a]), x, Y0 + y + 0.018, -1.4); }); }
  if (cafe) { s.box(0xb9bec1, 0.75, 0.42, 0.34, 0.9, Y0 + 1.29, -1.08); s.box(DARK, 0.6, 0.08, 0.02, 0.9, Y0 + 1.36, -0.9); for (const k of [-0.18, 0.18]) s.cyl(DARK, 0.03, 0.03, 0.1, 0.9 + k, Y0 + 1.2, -0.88, 8); } else for (const k of [0.5, 0.65, 0.8]) { s.cyl(BRASS, 0.018, 0.018, 0.34, k, Y0 + 1.24, -1.0, 7); s.box(k === 0.65 ? 0x8a2a22 : DARK, 0.035, 0.13, 0.035, k, Y0 + 1.46, -0.98); }
  s.along(0.95, -0.55, (x, i) => { if (i % 2) { s.cyl(0x6a2a1c, 0.17, 0.17, 0.06, x, Y0 + 0.72, -0.62, 14); s.cyl(STEEL, 0.02, 0.02, 0.7, x, Y0 + 0.35, -0.62, 6); s.cyl(STEEL, 0.17, 0.18, 0.02, x, Y0 + 0.01, -0.62, 12); } else { table(s, wood, x, -0.5); s.cyl(0xf4f0e8, 0.04, 0.028, 0.065, x + 0.1, Y0 + 0.79, -0.45, 9); s.cyl(0xf4f0e8, 0.07, 0.05, 0.01, x + 0.1, Y0 + 0.762, -0.45, 12); } lampOn(s, x, Y0 + 1.95, -0.6); }, 0.45);
}

/** Si el local `k` enseña género: los cerrados y los empapelados, no. */
export const hasShowcase = (k: number) => shopInfo(k).goods in STOCK;
export function showcase(k: number): G {
  const shop = shopInfo(k), fill = STOCK[shop.goods];
  const s = new Set_(makeRng(900 + k), baysOf(shop.door)), wall = new THREE.Color(shop.wall).getHex(), back = 4 - D;
  // tarima, techo, fondo y costados en diagonal
  const quad = (hex: number, p: number[][], n: [number, number, number]) => { const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute([p[0], p[1], p[2], p[0], p[2], p[3]].flat(), 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(Array(6).fill(n).flat(), 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(new Array(12).fill(0), 2)); s.add(g, hex); };
  const z0 = -0.03, [g0, g1] = gateOf(shop.door), frame = new THREE.Color(shop.frame).getHex(), G = -0.86; quad(0x9a7a58, [[-4, Y0, z0], [4, Y0, z0], [back, Y0, -D], [-back, Y0, -D]], [0, 1, 0]); quad(0xe8e4da, [[-back, Y1, -D], [back, Y1, -D], [4, Y1, z0], [-4, Y1, z0]], [0, -1, 0]); quad(wall, [[-back, Y0, -D], [back, Y0, -D], [back, Y1, -D], [-back, Y1, -D]], [0, 0, 1]);
  for (const q of [-1, 1]) quad(wall, q < 0 ? [[-4, Y0, z0], [-back, Y0, -D], [-back, Y1, -D], [-4, Y1, z0]] : [[back, Y0, -D], [4, Y0, z0], [4, Y1, z0], [back, Y1, -D]], [-q * 0.7, 0, 0.7]);
  s.along(0.9, -0.3, (x) => { s.cyl(0xd8d8d6, 0.05, 0.05, 0.08, x, Y1 - 0.04, -0.3, 8); s.cyl(LAMP, 0.036, 0.036, 0.01, x, Y1 - 0.085, -0.3, 8); }); s.box(0xd9cfc0, back * 2, 0.1, 0.02, 0, Y0 + 0.05, -D + 0.012);
  fill(s, s.rng);
  // entrada: un zaguán entre dos tabiques, con felpudo y un fondo en penumbra, y la hoja de cristal algo metida
  const inner = new THREE.Color(wall).multiplyScalar(0.55).getHex();
  const e0 = shop.door === 0 ? -4 : g0, e1 = shop.door === 2 ? 4 : g1, b0 = shop.door === 0 ? -4 - G : g0, b1 = shop.door === 2 ? 4 + G : g1, wide = shop.door === 1 ? 0.56 : 0.16; // en la esquina el costado es la diagonal
  if (shop.door !== 0) s.box(inner, wide, Y1 - 0.15, -G, g0 - wide / 2, (Y1 + 0.15) / 2, G / 2 - 0.03); if (shop.door !== 2) s.box(inner, wide, Y1 - 0.15, -G, g1 + wide / 2, (Y1 + 0.15) / 2, G / 2 - 0.03);
  quad(0x7d766c, [[e0, 0.165, z0], [e1, 0.165, z0], [b1, 0.165, G], [b0, 0.165, G]], [0, 1, 0]); quad(inner, [[b0, 0.15, G], [b1, 0.15, G], [b1, Y1, G], [b0, Y1, G]], [0, 0, 1]); s.box(0x2b2522, 0.5, 0.02, 0.4, (b0 + b1) / 2, 0.18, -0.5);
  if (shop.door === 0) quad(inner, [[-4, 0.15, z0], [b0, 0.15, G], [b0, Y1, G], [-4, Y1, z0]], [0.7, 0, 0.7]); if (shop.door === 2) quad(inner, [[b1, 0.15, G], [4, 0.15, z0], [4, Y1, z0], [b1, Y1, G]], [-0.7, 0, 0.7]);
  s.box(new THREE.Color(inner).multiplyScalar(0.35).getHex(), (b1 - b0) * 0.72, 2.05, 0.02, (b0 + b1) / 2, 1.2, G + 0.02); s.box(frame, (b1 - b0) * 0.82, 0.07, 0.04, (b0 + b1) / 2, 2.26, G + 0.025); s.box(LAMP, 0.4, 0.03, 0.06, (b0 + b1) / 2, Y1 - 0.1, G + 0.25);
  const leaf = (x0: number, x1: number, y0: number, y1: number, d = 0.055) => s.box(frame, x1 - x0, y1 - y0, d, (x0 + x1) / 2, (y0 + y1) / 2, -0.11); // montante fijo, peinazos y larguero con tirador
  leaf(g0, g1, 2.94, 3.06, 0.09); leaf(g0, g1, 3.56, Y1); leaf(g0, g0 + 0.085, 0.16, Y1); leaf(g1 - 0.085, g1, 0.16, Y1); leaf(g0, g1, 0.17, 0.44); leaf(g0, g1, 2.84, 2.93);
  const hx = g1 - 0.15; s.rod(STEEL, [hx, 1.0, -0.035], [hx, 1.72, -0.035], 0.014, 8); for (const y of [1.06, 1.66]) s.rod(STEEL, [hx, y, -0.1], [hx, y, -0.035], 0.009, 6); s.box(PAPER, 0.3, 0.2, 0.006, g0 + 0.3, 1.78, -0.085); s.box(0x8a2a22, 0.24, 0.045, 0.004, g0 + 0.3, 1.82, -0.081); for (const y of [1.76, 1.725]) s.box(0x3a3a3a, 0.2, 0.012, 0.004, g0 + 0.3, y, -0.081);
  const g = merged(s.list), p = g.attributes.position, c = g.attributes.color;
  // luz propia ya cocida: más clara bajo los focos y cerca del cristal, más oscura al fondo, en las esquinas y a ras de suelo
  for (let i = 0; i < p.count; i++) { const x = p.getX(i), y = p.getY(i), z = p.getZ(i), side = clamp((4 + z - Math.abs(x)) / 0.5, 0, 1), q = (0.52 + 0.48 * clamp(1 + z / D, 0, 1)) * (0.6 + 0.4 * clamp((y - Y0) / 0.5, 0, 1)) * (0.72 + 0.28 * side) * (0.84 + 0.16 * clamp((y - Y0) / 2.4, 0, 1)); c.setXYZ(i, c.getX(i) * q, c.getY(i) * q, c.getZ(i) * q); }
  return g;
}
/** Cristales de los escaparates de un local. */
export const panes = (door: 0 | 1 | 2): G => { const [a, b] = gateOf(door); return merged([...baysOf(door).map(([p, q]) => new THREE.PlaneGeometry(q - p, 3.12).translate((p + q) / 2, 2.07, -0.012)), new THREE.PlaneGeometry(b - a, 3.5).translate((a + b) / 2, 1.93, -0.11)]); };
