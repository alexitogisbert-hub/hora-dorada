/** Deportivo del jugador (modelo) y coches del tráfico (carrocerías por secciones). Frente = +Z, izquierda = +X. */
import * as THREE from 'three';
import { clamp, lerp } from '../core/util';
import { patch } from '../render/materials';
import { bevelBox } from '../world/kit';
import { merged } from '../world/props';

type Keys = [number, number][];
/** Interpolación cúbica monótona por tramos. */
function curve(k: Keys) {
  const n = k.length, m = new Array<number>(n).fill(0), d: number[] = [];
  for (let i = 0; i < n - 1; i++) d.push((k[i + 1][1] - k[i][1]) / (k[i + 1][0] - k[i][0]));
  for (let i = 1; i < n - 1; i++) m[i] = d[i - 1] * d[i] <= 0 ? 0 : (2 * d[i - 1] * d[i]) / (d[i - 1] + d[i]);
  m[0] = d[0]; m[n - 1] = d[n - 2];
  return (x: number) => {
    x = clamp(x, k[0][0], k[n - 1][0]);
    let i = 0; while (i < n - 2 && x > k[i + 1][0]) i++;
    const h = k[i + 1][0] - k[i][0], t = (x - k[i][0]) / h, t2 = t * t, t3 = t2 * t;
    return (2 * t3 - 3 * t2 + 1) * k[i][1] + (t3 - 2 * t2 + t) * h * m[i] + (-2 * t3 + 3 * t2) * k[i + 1][1] + (t3 - t2) * h * m[i + 1];
  };
}

export interface Spec {
  L: number;
  w: Keys; bottom: Keys; shoulder: Keys; deck: Keys;
  roof: Keys; gBase: Keys; gTop: Keys;
  /** Tramo del techo opaco y tramo de ventanillas laterales. */
  roofZ: [number, number]; sideZ: [number, number];
  wheelF: number; wheelR: number; wheelRad: number; track: number;
}

const sedan: Spec = {
  L: 2.3,
  w: [[-2.3, 0.72], [-2.1, 0.85], [-1.3, 0.9], [0, 0.89], [1.35, 0.9], [2.0, 0.87], [2.3, 0.77]],
  bottom: [[-2.3, 0.36], [-1.9, 0.24], [1.9, 0.22], [2.3, 0.27]],
  shoulder: [[-2.3, 0.86], [-1.6, 0.94], [0, 0.92], [1.3, 0.9], [2.0, 0.83], [2.3, 0.73]],
  deck: [[-2.3, 0.92], [-1.9, 1.03], [-1.3, 1.04], [0.8, 0.98], [1.5, 0.96], [2.0, 0.89], [2.3, 0.77]],
  roof: [[-1.75, 1.0], [-1.0, 1.36], [-0.3, 1.45], [0.25, 1.42], [1.15, 0.95]],
  gBase: [[-1.75, 0.66], [-1, 0.79], [0.3, 0.8], [1.15, 0.7]], gTop: [[-1.75, 0.55], [-0.8, 0.6], [0.2, 0.61], [1.15, 0.62]],
  roofZ: [-0.95, 0.3], sideZ: [-1.15, 0.95], wheelF: 1.4, wheelR: -1.36, wheelRad: 0.325, track: 0.77,
};
const hatch: Spec = {
  ...sedan, L: 2.0,
  w: [[-2.0, 0.76], [-1.8, 0.85], [-1.2, 0.88], [1.2, 0.88], [1.7, 0.86], [2.0, 0.76]],
  bottom: [[-2, 0.36], [-1.7, 0.24], [1.6, 0.22], [2, 0.27]],
  shoulder: [[-2, 0.92], [-1.4, 0.96], [0.2, 0.92], [1.2, 0.91], [1.7, 0.85], [2, 0.75]],
  deck: [[-2, 0.98], [-1.7, 1.02], [0.7, 1.0], [1.3, 0.97], [1.7, 0.91], [2, 0.8]],
  roof: [[-1.92, 1.0], [-1.55, 1.38], [-0.6, 1.5], [0.15, 1.47], [1.0, 0.97]],
  gBase: [[-1.92, 0.7], [-1.2, 0.79], [0.3, 0.79], [1, 0.7]], gTop: [[-1.92, 0.58], [-0.8, 0.62], [0.2, 0.62], [1, 0.62]],
  roofZ: [-1.55, 0.2], sideZ: [-1.25, 0.82], wheelF: 1.24, wheelR: -1.24,
};
const suv: Spec = {
  ...sedan, L: 2.3,
  w: [[-2.3, 0.8], [-2.1, 0.92], [-1.3, 0.95], [1.4, 0.95], [2, 0.93], [2.3, 0.85]],
  bottom: [[-2.3, 0.46], [-1.9, 0.33], [1.9, 0.31], [2.3, 0.36]],
  shoulder: [[-2.3, 1.08], [-1.6, 1.12], [0.2, 1.08], [1.3, 1.05], [2, 1.01], [2.3, 0.92]],
  deck: [[-2.3, 1.12], [-1.9, 1.18], [0.8, 1.17], [1.5, 1.12], [2, 1.07], [2.3, 0.97]],
  roof: [[-2.22, 1.14], [-1.9, 1.6], [-0.8, 1.73], [0.2, 1.7], [1.1, 1.12]],
  gBase: [[-2.22, 0.78], [-1.5, 0.85], [0.3, 0.85], [1.1, 0.78]], gTop: [[-2.22, 0.66], [-0.8, 0.69], [0.2, 0.69], [1.1, 0.7]],
  roofZ: [-1.88, 0.25], sideZ: [-1.95, 0.9], wheelF: 1.4, wheelR: -1.4, wheelRad: 0.38, track: 0.81,
};
const van: Spec = {
  ...sedan, L: 2.55,
  w: [[-2.55, 0.94], [-2.4, 0.97], [1.6, 0.97], [2.2, 0.95], [2.55, 0.88]],
  bottom: [[-2.55, 0.4], [2.1, 0.28], [2.55, 0.32]],
  shoulder: [[-2.55, 1.16], [1.0, 1.14], [1.7, 1.08], [2.2, 1.03], [2.55, 0.92]],
  deck: [[-2.55, 1.18], [1.2, 1.2], [1.8, 1.12], [2.2, 1.08], [2.55, 0.97]],
  roof: [[-2.52, 2.0], [-2.3, 2.12], [0.4, 2.13], [0.9, 2.02], [1.75, 1.16]],
  gBase: [[-2.52, 0.92], [0.8, 0.93], [1.75, 0.82]], gTop: [[-2.52, 0.8], [0.6, 0.8], [1.75, 0.76]],
  roofZ: [-2.6, 0.75], sideZ: [0.0, 1.55], wheelF: 1.62, wheelR: -1.5, wheelRad: 0.36, track: 0.83,
};
export const TRAFFIC_SPECS = [sedan, hatch, suv, van];

function paint(g: THREE.BufferGeometry, hex: number, k = 1) {
  const c = new THREE.Color(hex).multiplyScalar(k), n = g.attributes.position.count, a = new Float32Array(n * 3);
  for (let i = 0; i < n; i++) { a[i * 3] = c.r; a[i * 3 + 1] = c.g; a[i * 3 + 2] = c.b; }
  g.setAttribute('color', new THREE.BufferAttribute(a, 3));
  return g;
}

/** Malla de una rejilla de puntos [fila][columna], con espejo opcional en X. */
function grid(rows: THREE.Vector3[][], mirror = true, flip = false): THREE.BufferGeometry[] {
  const make = (s: number) => {
    const pos: number[] = [], uv: number[] = [], idx: number[] = [], n = rows[0].length;
    rows.forEach((r, i) => r.forEach((p, j) => { pos.push(p.x * s, p.y, p.z); uv.push(j / (n - 1), i / (rows.length - 1)); }));
    for (let i = 0; i < rows.length - 1; i++) for (let j = 0; j < n - 1; j++) {
      const a = i * n + j, b = a + 1, c = a + n, d = c + 1;
      if ((s > 0) !== flip) idx.push(a, b, c, b, d, c); else idx.push(a, c, b, b, c, d);
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
    g.setIndex(idx); g.computeVertexNormals();
    return g;
  };
  return mirror ? [make(1), make(-1)] : [make(1)];
}

/** Cuánto sobresalen paragolpes delantero y trasero. */
const BULGE = 0.1;

class Loft {
  private f; private zs: number[] = [];
  constructor(readonly s: Spec, stations: number, private low = false) {
    this.f = { w: curve(s.w), b: curve(s.bottom), s: curve(s.shoulder), d: curve(s.deck), r: curve(s.roof), gb: curve(s.gBase), gt: curve(s.gTop) };
    const R = s.wheelRad + 0.065, set = new Set<number>();
    for (let i = 0; i <= stations; i++) set.add(lerp(-s.L, s.L, i / stations));
    for (const zw of [s.wheelF, s.wheelR]) for (let k = 0, n = low ? 5 : 12; k <= n; k++) set.add(zw - Math.cos((k / n) * Math.PI) * R);
    for (const e of [0.03, 0.08]) { set.add(s.L - e); set.add(-s.L + e); }
    this.zs = [...set].sort((a, b) => a - b).filter((z, i, a) => i === 0 || z - a[i - 1] > 0.004);
  }
  /** Punto de la sección: índice 0..8 desde los bajos hasta el eje del capó. */
  section(z: number): THREE.Vector3[] {
    const { s, f } = this, R = s.wheelRad + 0.065, w = f.w(z), ys = f.s(z), yd = f.d(z);
    let y0 = f.b(z), flare = 0;
    for (const zw of [s.wheelF, s.wheelR]) {
      const dz = Math.abs(z - zw);
      if (dz < R) y0 = Math.max(y0, s.wheelRad + 0.02 + Math.sqrt(R * R - dz * dz));
      flare = Math.max(flare, 0.022 * Math.exp(-((dz / 0.5) ** 2)));
    }
    y0 = Math.min(y0, ys - 0.05);
    const W = w + flare, h = ys - y0, V = (x: number, y: number) => new THREE.Vector3(x, y, z);
    return [
      V(W * 0.955, y0), V(W * 0.99, y0 + h * 0.16), V(W * 0.985, y0 + h * 0.45), V(W, y0 + h * 0.78), V(W * 0.965, ys),
      V(W * 0.86, lerp(ys, yd, 0.5)), V(W * 0.62, lerp(ys, yd, 0.83)), V(W * 0.32, lerp(ys, yd, 0.97)), V(0, yd),
    ];
  }
  at(z: number, i: number, out = 0): THREE.Vector3 {
    const p = this.section(z), k = clamp(Math.floor(i), 0, 7), a = p[k].clone().lerp(p[k + 1], i - k);
    if (out) {
      const t = p[k + 1].clone().sub(p[k]), q = this.section(z + 0.02), u = q[k].clone().lerp(q[k + 1], i - k).sub(a);
      a.addScaledVector(t.cross(u).normalize().multiplyScalar(-1), -out);
    }
    return a;
  }
  /** Parche que sigue la superficie (faros, juntas, entradas de aire). */
  patch(z0: number, z1: number, i0: number, i1: number, out: number, nz = 6, ni = 4, skew = 0) {
    const rows: THREE.Vector3[][] = [];
    for (let a = 0; a <= nz; a++) { const r: THREE.Vector3[] = []; for (let b = 0; b <= ni; b++) r.push(this.at(lerp(z0, z1, a / nz) + skew * (b / ni), lerp(i0, i1, b / ni), out)); rows.push(r); }
    return grid(rows, true, true);
  }
  /** Sección suavizada: dos puntos más por tramo, con arista viva en la línea de hombros. */
  private fine(z: number) {
    const p = this.section(z); if (this.low) return [p.slice(0, 5), p.slice(4)];
    const up = (a: THREE.Vector3[]) => { const c = new THREE.CatmullRomCurve3(a, false, 'centripetal'), n = (a.length - 1) * 2; return [...Array(n + 1)].map((_, i) => { const q = c.getPoint(i / n); q.z = z; return q; }); };
    return [up(p.slice(0, 5)), up(p.slice(4))];
  }
  body() {
    const S = this.zs.map((z) => this.fine(z)), out = [...grid(S.map((p) => p[0]), true, true), ...grid(S.map((p) => p[1]), true, true)];
    // morro y zaga: casquetes abombados que cierran la sección
    for (const front of [true, false]) {
      const z = front ? this.s.L : -this.s.L, [a, b] = this.fine(z), half = [...[0, 0.35, 0.7].map((k) => new THREE.Vector3(a[0].x * k, a[0].y, z)), ...a, ...b.slice(1)], y0 = half[0].y, y1 = half[half.length - 1].y, cy = (y0 + y1) / 2;
      const loop = half.concat(half.slice(1, -1).reverse().map((v) => new THREE.Vector3(-v.x, v.y, v.z))), ring = [...loop, loop[0]], rows: THREE.Vector3[][] = [];
      for (const k of this.low ? [1, 0.9, 0.6, 0] : [1, 0.985, 0.94, 0.86, 0.72, 0.5, 0.25, 0]) rows.push(ring.map((v) => new THREE.Vector3(v.x * k, cy + (v.y - cy) * k, z + (front ? 1 : -1) * BULGE * Math.sqrt(1 - k ** 4))));
      out.push(...grid(rows, false, front));
    }
    return out;
  }
  greenhouse() {
    const { s, f } = this, a = s.roof[0][0], b = s.roof[s.roof.length - 1][0], N = this.low ? 8 : 26;
    const cut = [...Array(N + 1)].map((_, i) => lerp(a, b, i / N));
    for (const z of [...s.roofZ, ...s.sideZ]) if (z > a && z < b) cut.push(z);
    cut.sort((x, y) => x - y);
    const zs = cut.filter((z, i) => i === 0 || z - cut[i - 1] > 0.004);
    const sec = (z: number) => {
      const yr = f.r(z), yb = Math.min(f.s(z) - 0.03, yr - 0.01), wb = Math.min(f.gb(z), f.w(z) * 0.9), wt = Math.min(f.gt(z), wb), V = (x: number, y: number) => new THREE.Vector3(x, y, z);
      return [V(wb, yb), V(lerp(wb, wt, 0.42) + 0.022, lerp(yb, yr, 0.5)), V(wt + 0.012, yr - 0.045), V(wt * 0.84, yr - 0.008), V(wt * 0.45, yr + 0.012), V(0, yr + 0.018)];
    };
    const range = (z0: number, z1: number, i0: number, i1: number, off = 0) => {
      const r = zs.filter((z) => z >= z0 - 1e-6 && z <= z1 + 1e-6).map((z) => sec(z).slice(i0, i1 + 1).map((p) => (off ? new THREE.Vector3(p.x + off, p.y + off * 0.6, p.z) : p)));
      return r.length > 1 ? grid(r, true, true) : [];
    };
    const [r0, r1] = [Math.max(a, s.roofZ[0]), s.roofZ[1]], [w0, w1] = s.sideZ;
    const glass = [...range(w0, w1, 0, 2), ...range(r1, b, 2, 5), ...range(a, r0, 2, 5), ...range(w1, b, 0, 2)];
    const body = [...range(r0, r1, 2, 5), ...range(a, w0, 0, 2)];
    // montante A
    const pil = zs.filter((z) => z >= r1 - 0.01 && z <= b).map((z) => { const p = sec(z)[2]; return [new THREE.Vector3(p.x + 0.012, p.y - 0.035, z), new THREE.Vector3(p.x + 0.006, p.y + 0.022, z), new THREE.Vector3(p.x - 0.05, p.y + 0.045, z)]; });
    if (pil.length > 1) body.push(...grid(pil, true, true));
    // montante central, entre las dos ventanillas
    const zb = w0 < -0.5 ? -0.24 : NaN, post: THREE.BufferGeometry[] = [];
    if (zb === zb) post.push(...grid([zb - 0.05, zb + 0.04].map((z) => sec(z).slice(0, 3).map((p) => new THREE.Vector3(p.x + 0.004, p.y, z))), true, true));
    return { glass, body, post };
  }
}

/** Rueda con eje en X y cara exterior hacia +X. */
/** `longe`: la que se ve desde más de 45 m, unos pocos píxeles; solo la cara de fuera. */
export function wheelGeometry(rad: number, width: number, spokes: number, rimHex: number, detailed: boolean, longe = false) {
  const seg = detailed ? 36 : 10, hw = width / 2;
  const lathe = (pts: [number, number][], hex: number) => paint(new THREE.LatheGeometry(pts.map(([r, x]) => new THREE.Vector2(r, x)), seg).rotateZ(-Math.PI / 2), hex);
  const rr = rad * 0.72;
  const list = [
    // neumático: flanco abombado, hombro y canales de la banda de rodadura
    lathe(detailed ? [[rr, -hw * 0.9], [rad * 0.86, -hw * 1.04], [rad * 0.955, -hw * 0.94], [rad, -hw * 0.74], [rad, -hw * 0.38], [rad * 0.975, -hw * 0.36], [rad * 0.975, -hw * 0.28], [rad, -hw * 0.26], [rad, hw * 0.26], [rad * 0.975, hw * 0.28], [rad * 0.975, hw * 0.36], [rad, hw * 0.38], [rad, hw * 0.74], [rad * 0.955, hw * 0.94], [rad * 0.86, hw * 1.04], [rr + 0.012, hw * 0.93], [rr, hw * 0.96]]
      : longe ? [[rad * 0.97, -hw], [rad, hw * 0.72], [rr, hw * 0.96]] : [[rr, -hw], [rad * 0.94, -hw], [rad, -hw * 0.72], [rad, hw * 0.72], [rad * 0.94, hw], [rr, hw * 0.96]], 0x0d0d0f),
    lathe(longe ? [[rr + 0.004, hw * 0.98], [rr - 0.03, hw * 0.3]] : [[rr + 0.004, hw * 0.98], [rr - 0.016, hw * 0.92], [rr - 0.03, hw * 0.3], [rr - 0.03, -hw]], rimHex),
    lathe([[rr - 0.02, -hw * 0.25], [0.001, -hw * 0.25]], 0x070708),
  ];
  if (detailed) {
    list.push(lathe([[rad * 0.6, hw * 0.02], [rad * 0.6, hw * 0.12], [rad * 0.3, hw * 0.12]], 0x8c8f92), lathe([[rad * 0.3, hw * 0.13], [rad * 0.28, hw * 0.3], [0.03, hw * 0.3]], 0x2a2c2f)); // disco y campana
    list.push(lathe([[rr + 0.012, hw * 0.94], [rr + 0.014, hw * 1.02], [rr - 0.012, hw * 1.03], [rr - 0.02, hw * 0.93]], 0xc9ccd0)); // labio pulido
    for (let i = 0; i < 24; i++) { const a = (i / 24) * 6.2832, q = rad * (i % 2 ? 0.52 : 0.42); list.push(paint(new THREE.CylinderGeometry(0.0055, 0.0055, 0.004, 5).rotateZ(-Math.PI / 2).translate(hw * 0.13, Math.cos(a) * q, Math.sin(a) * q), 0x101112)); } // taladros del disco
    for (let i = 0; i < 5; i++) { const a = ((i + 0.5) / 5) * 6.2832; list.push(paint(new THREE.CylinderGeometry(0.0085, 0.01, 0.022, 6).rotateZ(-Math.PI / 2).translate(hw * 0.74, Math.cos(a) * 0.052, Math.sin(a) * 0.052), 0x3a3c40)); } // tornillos
  }
  for (let i = 0; i < spokes; i++) {
    const a = (i / spokes) * Math.PI * 2;
    for (const d of detailed ? [-0.11, 0.11] : [0]) {
      if (longe) { list.push(paint(new THREE.PlaneGeometry(0.07, rr * 0.98).rotateY(Math.PI / 2).translate(hw * 0.62 + 0.015, rr * 0.5, 0).rotateX(a), rimHex)); continue; }
      if (!detailed) { list.push(paint(new THREE.BoxGeometry(0.03, rr * 0.98, 0.07).translate(hw * 0.62, rr * 0.5, 0).rotateX(a), rimHex)); continue; }
      // radio biselado que se ensancha hacia el buje y sale hacia fuera en el labio
      const g = bevelBox(0.034, rr * 0.92, 0.036, 0.009, 0, rr * 0.5, 0), p = g.attributes.position;
      for (let q = 0; q < p.count; q++) { const t = p.getY(q) / rr; p.setZ(q, p.getZ(q) * (1.45 - 0.75 * t)); p.setX(q, p.getX(q) + hw * (0.5 + 0.3 * t * t)); }
      list.push(paint(g.rotateX(a + d), rimHex));
    }
  }
  if (!longe) list.push(lathe([[0.05, hw * 0.55], [0.05, hw * 0.86], [0.001, hw * 0.88]], rimHex));
  return merged(list);
}

const PIPE_Z = -2.06;

/** Matrícula española: franja azul, cuatro cifras y tres consonantes. */
function drawPlate(x: CanvasRenderingContext2D, text: string, X: number, Y: number) {
  x.save(); x.translate(X, Y);
  x.fillStyle = '#e9e8e2'; x.fillRect(0, 0, 512, 110); x.strokeStyle = '#16171a'; x.lineWidth = 5; x.strokeRect(4, 4, 504, 102);
  x.fillStyle = '#1b3f8f'; x.fillRect(7, 7, 46, 96); x.fillStyle = '#f0c419'; for (let k = 0; k < 12; k++) x.fillRect(29 + Math.cos(k * 0.524) * 14, 33 + Math.sin(k * 0.524) * 14, 3, 3);
  x.fillStyle = '#fff'; x.font = '800 28px Overpass'; x.textAlign = 'center'; x.fillText('E', 30, 92);
  x.fillStyle = '#17181b'; x.font = '600 84px Overpass'; x.textBaseline = 'middle'; x.fillText(text, 282, 64, 420);
  x.restore();
}
function plates(texts: string[], cols: number) {
  const rows = Math.ceil(texts.length / cols), k = cols > 1 ? 0.5 : 1, c = document.createElement('canvas'); c.width = 512 * k * cols; c.height = (cols > 1 ? 128 : 110) * k * rows;
  const x = c.getContext('2d')!; x.scale(k, k);
  texts.forEach((t, i) => { const X = (i % cols) * 512, Y = Math.floor(i / cols) * 128; if (cols > 1) { x.save(); x.translate(X, Y); x.scale(1, 128 / 110); drawPlate(x, t, 0, 0); x.restore(); } else drawPlate(x, t, X, Y); });
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 8;
  return t;
}
/** Atlas de 4 × 8 matrículas para el tráfico. */
export function plateAtlas() {
  const L = 'BCDFGHJKLMNPRSTVWXYZ';
  return plates([...Array(32)].map((_, i) => { const n = (i * 7919 + 2311) % 10000, q = i * 37 + 11; return `${String(n).padStart(4, '0')} ${L[(q >> 5) % 6 + 5]}${L[q % 20]}${L[(q * 7) % 20]}`; }), 4);
}

export interface PlayerCarModel {
  root: THREE.Group;
  body: THREE.Group;
  wheels: { steer: THREE.Group; spin: THREE.Group; side: number }[];
  paint: THREE.MeshPhysicalMaterial;
  tail: THREE.MeshStandardMaterial;
  reverse: THREE.MeshStandardMaterial;
  head: THREE.MeshStandardMaterial;
  neon: THREE.Mesh;
  flames: THREE.Mesh[];
}

/** Ruedas del deportivo: radio, vía y ejes medidos sobre el modelo. */
export const SPORT_WHEEL = { rad: 0.36, track: 0.847, front: 1.413, rear: -1.442 };

export function buildPlayerCar(parts: Map<string, THREE.BufferGeometry>): PlayerCarModel {
  const paintMat = new THREE.MeshPhysicalMaterial({ color: 0xb3121d, metalness: 0.55, roughness: 0.34, clearcoat: 1, clearcoatRoughness: 0.03, envMapIntensity: 0.75, side: THREE.DoubleSide });
  paintMat.userData.dirt = 0.3; patch(paintMat, 'paint');
  const std = (o: THREE.MeshStandardMaterialParameters) => new THREE.MeshStandardMaterial({ vertexColors: true, ...o });
  const gloss = new THREE.MeshPhysicalMaterial({ vertexColors: true, metalness: 0.2, roughness: 0.3, clearcoat: 1, clearcoatRoughness: 0.04, side: THREE.DoubleSide });
  const glass = new THREE.MeshPhysicalMaterial({ color: 0x0b1114, metalness: 0.1, roughness: 0.02, transparent: true, opacity: 0.52, envMapIntensity: 1.5, side: THREE.DoubleSide, depthWrite: false });
  const trim = std({ roughness: 0.62, metalness: 0.15, side: THREE.DoubleSide }), interior = std({ roughness: 0.8, side: THREE.DoubleSide });
  const metal = std({ roughness: 0.22, metalness: 1 }), rimDark = std({ roughness: 0.34, metalness: 0.75, side: THREE.DoubleSide }), rubber = std({ roughness: 0.88 });
  const tail = new THREE.MeshStandardMaterial({ color: 0x3a0306, emissive: 0xff1410, emissiveIntensity: 1, roughness: 0.3, side: THREE.DoubleSide });
  const reverse = new THREE.MeshStandardMaterial({ color: 0x444444, emissive: 0xffffff, emissiveIntensity: 0, roughness: 0.3, side: THREE.DoubleSide });
  const head = new THREE.MeshStandardMaterial({ color: 0x8d949a, emissive: 0xeaf3ff, emissiveIntensity: 2, roughness: 0.1, side: THREE.DoubleSide });

  const root = new THREE.Group(), body = new THREE.Group();
  root.add(body);
  const add = (k: string, m: THREE.Material, to: THREE.Object3D = body, cast = true) => { const q = new THREE.Mesh(parts.get(k)!, m); q.castShadow = cast; q.receiveShadow = true; to.add(q); return q; };
  add('paint', paintMat); add('gloss', gloss); add('trim', trim); add('interior', interior, body, false);
  add('mirror', new THREE.MeshStandardMaterial({ color: 0xd5dade, metalness: 1, roughness: 0.03 }), body, false);
  add('head', head, body, false); add('tail', tail, body, false); add('reverse', reverse, body, false);
  add('signal', new THREE.MeshStandardMaterial({ color: 0x4a1c04, roughness: 0.3 }), body, false);
  const pl = parts.get('plate')!, pb = new THREE.Box3().setFromBufferAttribute(pl.attributes.position as THREE.BufferAttribute);
  const plate = new THREE.Mesh(new THREE.PlaneGeometry(0.52, 0.112).rotateY(Math.PI).translate(0, (pb.min.y + pb.max.y) / 2, pb.min.z - 0.004), new THREE.MeshStandardMaterial({ map: plates(['4471 LVN'], 1), roughness: 0.45 }));
  body.add(plate);
  const pipes = [-1, 1].flatMap((s) => [0, 0.105].map((o) => paint(new THREE.CylinderGeometry(0.042, 0.042, 0.16, 20, 1, true).rotateX(Math.PI / 2).translate(s * (0.42 + o), 0.3, PIPE_Z), 0xb9bcc0)));
  const pm = new THREE.Mesh(merged(pipes), new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.2, metalness: 1, side: THREE.DoubleSide })); pm.castShadow = true; body.add(pm);
  add('glass', glass, body, false).renderOrder = 1;

  const W = SPORT_WHEEL;
  const wheels = [[W.front, 1], [W.front, -1], [W.rear, 1], [W.rear, -1]].map(([z, side]) => {
    const steer = new THREE.Group(), spin = new THREE.Group(), flip = new THREE.Group(), fixed = new THREE.Group();
    steer.position.set(side * W.track, W.rad, z);
    if (side < 0) flip.rotation.y = fixed.rotation.y = Math.PI;
    add('tyre', rubber, flip); add('rim', metal, flip, false); add('rimDark', rimDark, flip); add('disc', metal, flip, false);
    add('caliper', std({ roughness: 0.4 }), fixed, false);
    spin.add(flip); steer.add(spin, fixed); body.add(steer); // van con la carrocería: la suspensión solo las sube y las baja
    return { steer, spin, side };
  });

  // neón de los bajos: halo aditivo sobre el suelo
  const nm = new THREE.ShaderMaterial({
    transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, uniforms: { uCol: { value: new THREE.Color(0) }, uK: { value: 0 } },
    vertexShader: 'varying vec2 v; void main(){ v = uv * 2.0 - 1.0; gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.0); }',
    fragmentShader: 'uniform vec3 uCol; uniform float uK; varying vec2 v; void main(){ vec2 q = max(abs(v) - vec2(0.42, 0.62), 0.0); float d = length(q * vec2(1.0, 1.5)); float a = pow(max(1.0 - d * 1.75, 0.0), 2.2); gl_FragColor = vec4(uCol * a * uK, 1.0); }',
  });
  const neon = new THREE.Mesh(new THREE.PlaneGeometry(3.6, 6.4).rotateX(-Math.PI / 2), nm);
  neon.position.y = 0.035; neon.renderOrder = 3; neon.visible = false;
  root.add(neon);

  const fm = new THREE.ShaderMaterial({
    transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide,
    vertexShader: 'varying float t; void main(){ t = uv.y; gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.0); }',
    fragmentShader: 'varying float t; void main(){ vec3 c = mix(vec3(0.3,0.7,3.5), vec3(3.2,1.3,0.4), 1.0 - t); gl_FragColor = vec4(c * pow(t, 1.6) * 1.8, 1.0); }',
  });
  const flames = [-0.48, 0.48].map((x) => {
    const f = new THREE.Mesh(new THREE.CylinderGeometry(0.055, 0.005, 0.8, 12, 1, true).translate(0, -0.4, 0).rotateX(Math.PI / 2), fm);
    f.position.set(x, 0.3, PIPE_Z - 0.08); f.visible = false; body.add(f); return f;
  });
  return { root, body, wheels, paint: paintMat, tail, reverse, head, neon, flames };
}

export interface TrafficModel {
  paint: THREE.BufferGeometry; trim: THREE.BufferGeometry; glass: THREE.BufferGeometry; head: THREE.BufferGeometry; tail: THREE.BufferGeometry;
  /** Ruedas simplificadas para lejos; de cerca se dibujan las del modelo. */
  wheels: THREE.BufferGeometry;
  plates: THREE.BufferGeometry;
  hubs: THREE.Vector3[]; wheelRad: number; driver: THREE.Vector3;
  halfL: number; halfW: number; mass: number;
}

/** Conductor visto a través del cristal. Origen en la base del cuello. */
export function driverGeometry() {
  const skin = 0x6e4a36, hair = 0x1a1310, coat = 0x2c3038, parts: THREE.BufferGeometry[] = [];
  parts.push(paint(new THREE.SphereGeometry(0.105, 14, 10).scale(0.82, 1.1, 0.95).translate(0, 0.17, 0.02), skin), paint(new THREE.CylinderGeometry(0.052, 0.062, 0.12, 10).translate(0, 0.04, 0), skin));
  parts.push(paint(new THREE.SphereGeometry(0.115, 14, 8, 0, 6.284, 0, 1.75).rotateX(-0.42).scale(0.84, 1.1, 0.98).translate(0, 0.185, -0.004), hair));
  parts.push(paint(new THREE.CapsuleGeometry(0.115, 0.22, 4, 12).rotateZ(Math.PI / 2).scale(1, 0.8, 0.85).translate(0, -0.09, 0), coat), paint(new THREE.CylinderGeometry(0.2, 0.17, 0.42, 12).scale(1, 1, 0.6).translate(0, -0.3, 0), coat));
  for (const x of [-1, 1]) parts.push(paint(new THREE.CapsuleGeometry(0.043, 0.3, 3, 8).rotateX(1.15).translate(x * 0.2, -0.24, 0.17), coat));
  return merged(parts);
}

const ray = new THREE.Raycaster();
/** Con `low`, la versión para lejos: misma silueta con una décima parte de triángulos. */
/** Rotulación y puente de luces del patrullero, sobre la berlina del tráfico. */
export function patrolKit() {
  const s = sedan, L = new Loft(s, 30), flat = (g: THREE.BufferGeometry, uv: (x: number, y: number, z: number) => [number, number]) => { const p = g.attributes.position, u = g.attributes.uv; for (let i = 0; i < p.count; i++) u.setXY(i, ...uv(p.getX(i), p.getY(i), p.getZ(i))); return g; };
  // costados: banda a altura constante, cortada por los pasos de rueda; el texto se lee desde los dos lados
  const side = L.patch(-s.L + 0.05, s.L - 0.05, 0.9, 3.95, 0.004, 60, 8).map((g, i) => flat(g, (_x, y, z) => [(i ? z : -z) / 4.5 + 0.5, 0.5 + clamp((y - 0.4) / 0.54, 0, 1) * 0.5]));
  const hood = L.patch(1.32, 1.98, 5.9, 8, 0.004, 8, 8).map((g) => flat(g, (x, _y, z) => [clamp(0.5 + x / 1.5, 0, 1), clamp((1.98 - z) / 0.66, 0, 1) * 0.24]));
  const boot = L.patch(-2.24, -1.84, 5.9, 8, 0.004, 8, 8).map((g) => flat(g, (x, _y, z) => [clamp(0.5 - x / 1.5, 0, 1), 0.25 + clamp((z + 2.24) / 0.4, 0, 1) * 0.24]));
  const c = document.createElement('canvas'); c.width = 2048; c.height = 512; const g = c.getContext('2d')!, blue = '#10337a';
  g.textAlign = 'center'; g.textBaseline = 'middle';
  g.fillStyle = blue; g.fillRect(0, 70, 2048, 118); g.fillStyle = '#e9d21f'; g.fillRect(0, 196, 2048, 10);
  // damero reflectante en los extremos de la banda
  for (const x0 of [0, 1488]) for (let i = 0; i < 14; i++) for (let j = 0; j < 2; j++) if ((i + j) % 2) { g.fillStyle = '#eef1f3'; g.fillRect(x0 + i * 40, 70 + j * 59, 40, 59); }
  g.fillStyle = blue; g.fillRect(660, 60, 728, 138); g.fillStyle = '#f4f6f7'; g.font = '800 142px Overpass'; g.fillText('POLICÍA', 1024, 138, 660);
  g.fillStyle = blue; g.font = '800 100px Overpass'; for (const y of [336, 462]) g.fillText('POLICÍA', 1024, y, 1500);
  const map = new THREE.CanvasTexture(c); map.colorSpace = THREE.SRGBColorSpace; map.anisotropy = 8;
  const y = 1.505, z = -0.12, box = (w: number, h: number, d: number, x: number, yy: number, zz: number, hex: number, b: number) => paint(bevelBox(w, h, d, b, x, yy, zz), hex);
  const bar = merged([box(1.06, 0.03, 0.2, 0, y - 0.035, z, 0x101113, 0.01), box(0.16, 0.075, 0.2, 0, y + 0.012, z, 0x17181a, 0.015), box(0.05, 0.06, 0.1, 0.42, y - 0.07, z, 0x101113, 0.008), box(0.05, 0.06, 0.1, -0.42, y - 0.07, z, 0x101113, 0.008)]);
  const lens = (m: number) => bevelBox(0.45, 0.075, 0.21, 0.025, m * 0.31, y + 0.014, z);
  return { livery: merged([...side, ...hood, ...boot]), bar, left: lens(1), right: lens(-1), map };
}

export function buildTrafficModels(low = false): TrafficModel[] {
  return TRAFFIC_SPECS.map((s, t) => {
    const L = new Loft(s, low ? 8 : 30, low), gh = L.greenhouse(), yb = s.bottom[1][1], last = s.shoulder.length - 1, sh = s.shoulder[0][1], yf = s.shoulder[last][1], wF = s.w[s.w.length - 1][1], wR = s.w[0][1], oF = curve(s.w)(s.L - 0.24) * 0.985, oR = curve(s.w)(-s.L + 0.12) * 0.985;
    const shell = merged(L.body()), probe = new THREE.Mesh(shell, new THREE.MeshBasicMaterial({ side: THREE.DoubleSide }));
    const trim: THREE.BufferGeometry[] = [], head: THREE.BufferGeometry[] = [], tail: THREE.BufferGeometry[] = [];
    const bev = (w: number, h: number, d: number, x: number, y: number, z: number, hex: number, b = 0.01) => paint(bevelBox(w, h, d, b, x, y, z), hex);
    /** Pieza que se amolda al frontal (+1) o a la zaga (−1): rejilla, faro, placa. */
    const onto = (dir: number, x0: number, x1: number, y0: number, y1: number, off: number, hex = 0xffffff, slant = 0, round = 0.25) => {
      const nx = low ? 4 : hex === 0xffffff || x1 - x0 < 0.2 ? 6 : 14, ny = low ? 1 : y1 - y0 < 0.03 ? 1 : 3, rows: THREE.Vector3[][] = [], cx = (x0 + x1) / 2, hw = (x1 - x0) / 2, cy = (y0 + y1) / 2, hh = (y1 - y0) / 2;
      for (let j = 0; j <= ny; j++) rows.push([...Array(nx + 1)].map((_, i) => {
        const u = (i / nx) * 2 - 1, v = (j / ny) * 2 - 1, k = 1 - round * Math.max(0, (Math.abs(u) - 0.7) / 0.3) ** 2, x = cx + u * hw, y = cy + v * hh * k + slant * u * Math.sign(cx || 1);
        ray.set(new THREE.Vector3(x, y, dir * 5), new THREE.Vector3(0, 0, -dir));
        const q = ray.intersectObject(probe)[0]; return new THREE.Vector3(x + Math.sign(x) * off * 0.8, y, (q ? q.point.z : dir * s.L) + dir * off);
      }));
      return paint(grid(rows, false, dir < 0)[0], hex);
    };
    // habitáculo: tapa oscura a la altura de la cintura, salpicadero, asientos y volante
    const g0 = s.roof[0][0], g1 = s.roof[s.roof.length - 1][0], deck = curve(s.deck), gb = curve(s.gBase), floor: THREE.Vector3[][] = [];
    for (let k = 0; k <= (low ? 4 : 12); k++) { const z = lerp(g0 + 0.05, g1 - 0.06, k / (low ? 4 : 12)), w = gb(z) * 0.97; floor.push([w, w * 0.4, 0].map((x) => new THREE.Vector3(x, deck(z) + 0.014, z))); }
    trim.push(...grid(floor, true, true).map((g) => paint(g, 0x0b0b0c)));
    trim.push(...gh.post.map((g) => paint(g, 0x060607)));
    const van_ = t === 3, seatZ = van_ ? 0.55 : -0.12, y = deck(seatZ), sx = van_ ? 0.44 : 0.37;
    if (!low) {
    for (const x of [-sx, sx]) trim.push(bev(0.44, 0.3, 0.13, x, y + 0.09, seatZ - 0.26, 0x1c1d20, 0.05), bev(0.25, 0.15, 0.09, x, y + 0.33, seatZ - 0.29, 0x1c1d20, 0.04));
    if (!van_) for (const x of [-0.36, 0, 0.36]) trim.push(bev(0.23, 0.12, 0.08, x, y + 0.16, s.roofZ[0] + 0.15, 0x1a1b1e, 0.035));
    trim.push(bev(gb(g1 - 0.55) * 1.7, 0.07, 0.34, 0, deck(g1 - 0.55) + 0.04, g1 - 0.55, 0x141517, 0.03), paint(new THREE.TorusGeometry(0.175, 0.014, 6, 20).rotateX(-0.42).translate(sx, y + 0.1, seatZ + 0.42), 0x101113));
    trim.push(bev(0.2, 0.055, 0.02, 0, curve(s.roof)(s.roofZ[1] + 0.12) - 0.09, s.roofZ[1] + 0.1, 0x0c0c0d, 0.01));

    // juntas de puertas, capó y maletero; tiradores; montante central; bajos y pasos de rueda
    const line = (z0: number, z1: number, a: number, b: number, n = 8) => L.patch(z0, z1, a, b, 0.0025, 1, n).map((g) => paint(g, 0x050505));
    const doors = van_ ? [1.05, 0.1] : [0.72, -0.2, s.wheelR + s.wheelRad + 0.12];
    for (const z of doors) trim.push(...line(z, z + 0.008, 0.6, 4));
    for (let k = 1; k < doors.length; k++) trim.push(...L.patch(doors[k], doors[0], 0.55, 0.6, 0.0025, 10, 1).map((g) => paint(g, 0x050505)));
    trim.push(...line(g1 + 0.12, s.L - 0.1, 5.02, 5.06, 1), ...line(s.L - 0.12, s.L - 0.112, 5, 8), ...line(s.L - 0.42, s.L - 0.413, 0.2, 3.1), ...line(-s.L + 0.4, -s.L + 0.407, 0.2, 3.1));
    trim.push(...L.patch(s.wheelR + s.wheelRad + 0.09, s.wheelF - s.wheelRad - 0.09, 0, 0.5, 0.006, 10, 2).map((g) => paint(g, 0x0e0f10)));
    for (const zw of [s.wheelF, s.wheelR]) for (const m of [1, -1]) {
      const rows: THREE.Vector3[][] = [], R = s.wheelRad + 0.066;
      for (let k = 0; k <= 16; k++) { const a = lerp(-0.12, Math.PI + 0.12, k / 16), z = zw + Math.cos(a) * R, yy = s.wheelRad + 0.02 + Math.sin(a) * R, x = L.section(clamp(z, -s.L, s.L))[1].x; rows.push([new THREE.Vector3(m * (x + 0.004), yy + 0.014 * Math.sin(a), z + 0.014 * Math.cos(a)), new THREE.Vector3(m * (x - 0.02), yy, z), new THREE.Vector3(m * (x - 0.26), yy, z)]); }
      trim.push(...grid(rows, false, m > 0).map((g) => paint(g, 0x0a0a0b)));
    }
    for (const z of van_ ? [0.24] : [-0.07, doors[2] + 0.14]) { const q = L.at(z, 3.35, 0.004); for (const x of [-1, 1]) trim.push(bev(0.02, 0.022, 0.17, x * (q.x + 0.006), q.y, z, 0x3c4044, 0.008)); }
    // retrovisores con pie
    for (const x of [-1, 1]) { const z = van_ ? 1.2 : 0.74, q = L.at(z, 4); trim.push(bev(0.17, 0.12, 0.1, x * (q.x + 0.11), q.y + 0.13, z, 0x141518, 0.035), bev(0.1, 0.03, 0.05, x * (q.x + 0.01), q.y + 0.06, z, 0x0d0e0f, 0.01), bev(0.13, 0.09, 0.006, x * (q.x + 0.11), q.y + 0.13, z - 0.052, 0xb9c1c6, 0.002)); }

    }
    // frontal: rejilla, toma inferior, faros en carcasa y placa
    const gy = yf - 0.09, gh2 = t === 2 || van_ ? 0.075 : 0.05;
    trim.push(onto(1, -wF * 0.5, wF * 0.5, gy - gh2, gy + gh2 * 0.8, 0.004, 0x070809));
    if (!low) for (let k = 0; k < 4; k++) { const q = gy - gh2 * 0.72 + k * gh2 * 0.46; trim.push(onto(1, -wF * 0.47, wF * 0.47, q, q + 0.007, 0.012, 0x6f757b)); }
    trim.push(onto(1, -wF * 0.72, wF * 0.72, yb + 0.1, yb + 0.19, 0.006, 0x0a0b0c, 0, 0.4), onto(1, -wF * 0.86, wF * 0.86, yb + 0.07, yb + 0.095, 0.014, 0x17181a), onto(1, -0.05, 0.05, gy - 0.035, gy + 0.035, 0.02, 0xaeb4b9, 0, 1));
    for (const m of [-1, 1]) {
      const a = m * wF * 0.58, b = m * oF, x0 = Math.min(a, b), x1 = Math.max(a, b);
      trim.push(onto(1, x0, x1, gy - 0.055, gy + 0.045, 0.006, 0x24272b, 0.012));
      const c = m * wF * 0.67, d = m * wF * 0.83;
      for (const x of low ? [] : [c, d]) { trim.push(onto(1, x - 0.042, x + 0.042, gy - 0.036, gy + 0.03, 0.011, 0x9aa1a7, 0, 1)); head.push(onto(1, x - 0.028, x + 0.028, gy - 0.026, gy + 0.02, 0.016, 0xffffff, 0, 1)); }
      head.push(onto(1, x0 + 0.012, x1 - 0.012, gy + 0.03, gy + 0.041, 0.015, 0xffffff, 0.012));
    }

    // zaga: pilotos que doblan la esquina, portón, placa y paragolpes
    const ty = sh - 0.1, th = van_ ? 0.17 : t === 2 ? 0.1 : 0.062;
    for (const m of [-1, 1]) { const a = m * wR * 0.52, b = m * oR; const p = Math.min(a, b), q = Math.max(a, b); trim.push(onto(-1, p, q, ty - th, ty + th * 0.75, 0.007, 0x4a0507, 0.008)); for (const [u, v] of [[0.3, 0.52], [-0.12, 0.1]]) tail.push(onto(-1, p + 0.015, q - 0.012, ty + th * u, ty + th * v, 0.012, 0xffffff, 0.008)); trim.push(onto(-1, m > 0 ? wR * 0.56 : -wR * 0.7, m > 0 ? wR * 0.7 : -wR * 0.56, ty - th * 0.8, ty - th * 0.28, 0.013, 0x9a9ea2)); }
    trim.push(onto(-1, -wR * 0.86, wR * 0.86, ty - th - 0.045, ty - th - 0.037, 0.004, 0x050505), onto(-1, -wR * 0.92, wR * 0.92, yb + 0.12, yb + 0.23, 0.008, 0x111214, 0, 0.5));
    if (!low) trim.push(paint(new THREE.CylinderGeometry(0.03, 0.03, 0.14, 10, 1, true).rotateX(Math.PI / 2).translate(-0.45, yb + 0.07, -s.L - 0.05), 0x8c9094));
    trim.push(bev(1.3, 0.34, s.L * 1.7, 0, yb + 0.2, 0, 0x060607, 0.02));
    const zw = g1 - 0.1, yr = curve(s.roof)(zw) + 0.024; if (!low) for (const x of [-0.32, 0.2]) trim.push(bev(0.5, 0.01, 0.012, x, yr, zw, 0x070808, 0.004));
    if (!van_) trim.push(bev(0.05, 0.05, 0.13, 0, curve(s.roof)(s.roofZ[0] + 0.1) + 0.03, s.roofZ[0] + 0.1, 0x101113, 0.018));

    const zAt = (dir: number, yy: number) => { ray.set(new THREE.Vector3(0, yy, dir * 5), new THREE.Vector3(0, 0, -dir)); return (ray.intersectObject(probe)[0]?.point.z ?? dir * s.L) + dir * 0.012; };
    const py = yb + 0.26, qy = ty - th * 0.6, plate = () => new THREE.PlaneGeometry(0.52, 0.112);
    const hubs = [s.wheelF, s.wheelR].flatMap((z) => [1, -1].map((x) => new THREE.Vector3(x * s.track, s.wheelRad, z)));
    const wheels = merged(hubs.map((h) => { const w = wheelGeometry(s.wheelRad, 0.2, 6, 0x85898d, false, low); if (h.x < 0) w.rotateY(Math.PI); return w.translate(h.x, h.y, h.z); }));
    return { plates: merged([plate().translate(0, py, zAt(1, py)), plate().rotateY(Math.PI).translate(0, qy, zAt(-1, qy))]), paint: merged([shell, ...gh.body]), trim: merged(trim), glass: merged(gh.glass), head: merged(head), tail: merged(tail), wheels, hubs, wheelRad: s.wheelRad, driver: new THREE.Vector3(sx, y + 0.18, seatZ - 0.12), halfL: s.L, halfW: 0.93, mass: [1300, 1100, 1700, 1900][t] };
  });
}
