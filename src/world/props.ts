/** Geometría del mobiliario urbano y la vegetación. Todo mira hacia +Z salvo que se indique. */
import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { makeRng } from '../core/util';

const V = THREE.Vector3;
export function merged(list: THREE.BufferGeometry[]): THREE.BufferGeometry {
  const clean = list.map((g) => {
    const q = g.index ? g.toNonIndexed() : g;
    for (const k of Object.keys(q.attributes)) if (!['position', 'normal', 'uv', 'color'].includes(k)) q.deleteAttribute(k);
    return q;
  });
  return mergeGeometries(clean)!;
}
export const boxAt = (w: number, h: number, d: number, x = 0, y = 0, z = 0) => new THREE.BoxGeometry(w, h, d).translate(x, y, z);
export const cylAt = (r0: number, r1: number, h: number, x = 0, y = 0, z = 0, seg = 10) => new THREE.CylinderGeometry(r0, r1, h, seg).translate(x, y, z);

export const LAMP_ARM = 1.7;
export const LAMP_H = 7.4;
export function lampPost() {
  const curve = new THREE.CatmullRomCurve3([new V(0, 0.4, 0), new V(0, 5.6, 0), new V(0, 6.9, 0.25), new V(0, LAMP_H + 0.1, 0.95), new V(0, LAMP_H + 0.14, LAMP_ARM)]);
  const pole = merged([
    new THREE.TubeGeometry(curve, 9, 0.065, 5),
    cylAt(0.09, 0.15, 0.9, 0, 0.45, 0, 7),
    boxAt(0.3, 0.1, 0.72, 0, LAMP_H + 0.12, LAMP_ARM + 0.15),
  ]);
  const head = boxAt(0.22, 0.03, 0.6, 0, LAMP_H + 0.055, LAMP_ARM + 0.15);
  return { pole, head };
}

export function trafficLight() {
  const arm = 4.4;
  const pole = merged([
    cylAt(0.08, 0.11, 6.2, 0, 3.1, 0, 10),
    new THREE.CylinderGeometry(0.05, 0.06, arm, 8).rotateZ(Math.PI / 2).translate(-arm / 2, 6, 0),
    boxAt(0.36, 1.05, 0.26, -arm, 5.75, 0), boxAt(0.3, 0.9, 0.22, 0, 3.1, 0.18),
    boxAt(0.62, 1.32, 0.03, -arm, 5.75, -0.12),
  ]);
  const heads: [number, number, number, number][] = [[-arm, 5.75, 0.14, 0.115], [0, 3.1, 0.3, 0.095]];
  return { pole, heads };
}

/** Árbol: tronco con ramas y copa de tarjetas de hojas con normales esféricas. */
export function tree(seed: number) {
  const rng = makeRng(seed);
  const wood: THREE.BufferGeometry[] = [];
  const branch = (pts: THREE.Vector3[], r: number) => {
    const g = new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts), 3, r, 5);
    const p = g.attributes.position; // afinar hacia la punta
    const c = new THREE.CatmullRomCurve3(pts), rings = 4, seg = 6;
    for (let i = 0; i < rings; i++) {
      const q = c.getPointAt(i / 3), k = 1 - (i / 3) * 0.65;
      for (let j = 0; j < seg; j++) { const n = i * seg + j; p.setXYZ(n, q.x + (p.getX(n) - q.x) * k, q.y + (p.getY(n) - q.y) * k, q.z + (p.getZ(n) - q.z) * k); }
    }
    g.computeVertexNormals();
    wood.push(g);
  };
  branch([new V(0, -0.1, 0), new V(0.05, 1.4, 0.03), new V(-0.06, 2.8, 0.05), new V(0.02, 4.4, -0.03)], 0.19);
  const blobs: [THREE.Vector3, number][] = [[new V(0, 5.3, 0), 1.75]];
  for (let k = 0; k < 5; k++) {
    const a = (k / 5) * 6.28 + rng.range(-0.3, 0.3), h = rng.range(3.7, 5), r = rng.range(1.1, 1.65);
    const tip = new V(Math.cos(a) * r, h, Math.sin(a) * r);
    branch([new V(0, 2.3 + k * 0.12, 0), new V(tip.x * 0.4, 2.9 + k * 0.1, tip.z * 0.4), tip], 0.085);
    blobs.push([tip, rng.range(1.15, 1.5)]);
  }
  const pos: number[] = [], nor: number[] = [], uv: number[] = [], col: number[] = [], idx: number[] = [];
  const center = new V(0, 4.5, 0);
  for (const [c, rad] of blobs) for (let i = 0; i < 9; i++) {
    const d = new V(rng.range(-1, 1), rng.range(-0.75, 1), rng.range(-1, 1)).normalize();
    const p = c.clone().addScaledVector(d, rad * rng.range(0.45, 0.85));
    const s = rng.range(0.85, 1.25);
    const nrm = new V(rng.range(-1, 1), rng.range(-0.6, 1), rng.range(-1, 1)).normalize();
    const u = new V(0, 1, 0).cross(nrm).normalize(), v = nrm.clone().cross(u);
    const b = pos.length / 3;
    // sombra interior: las tarjetas de abajo y dentro, más oscuras
    const ao = THREE.MathUtils.clamp(0.42 + (p.y - 3.2) * 0.2 + p.distanceTo(center) * 0.09, 0.35, 1.08);
    for (const [a, e] of [[-1, -1], [1, -1], [1, 1], [-1, 1]]) {
      const q = p.clone().addScaledVector(u, a * s).addScaledVector(v, e * s);
      pos.push(q.x, q.y, q.z);
      const n = q.clone().sub(center).normalize().lerp(new V(0, 1, 0), 0.25).normalize();
      nor.push(n.x, n.y, n.z); uv.push((a + 1) / 2, (e + 1) / 2); col.push(ao, ao, ao);
    }
    idx.push(b, b + 1, b + 2, b, b + 2, b + 3);
  }
  const leaves = new THREE.BufferGeometry();
  leaves.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  leaves.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3));
  leaves.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  leaves.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
  leaves.setIndex(idx);
  return { wood: merged(wood), leaves };
}

/** El mismo árbol para verlo de lejos: tronco simple y unas pocas tarjetas grandes. */
export function treeFar(seed: number): THREE.BufferGeometry {
  const full = tree(seed).leaves, P = full.attributes.position, N = full.attributes.normal, n = P.count / 4, pos: number[] = [], nor: number[] = [], uv: number[] = [], col: number[] = [], idx: number[] = [], c = new V(), v = new V();
  for (let q = 0; q < n; q += 6) {
    c.set(0, 0, 0); for (let k = 0; k < 4; k++) c.add(v.fromBufferAttribute(P, q * 4 + k)); c.multiplyScalar(0.25); const b = pos.length / 3;
    for (let k = 0; k < 4; k++) { v.fromBufferAttribute(P, q * 4 + k).sub(c).multiplyScalar(2.05).add(c); pos.push(v.x, v.y, v.z); nor.push(N.getX(q * 4 + k), N.getY(q * 4 + k), N.getZ(q * 4 + k)); uv.push(k === 0 || k === 3 ? 0 : 1, k < 2 ? 0 : 1); const l = 0.62 + (c.y - 3.4) * 0.14; col.push(l, l, l); }
    idx.push(b, b + 1, b + 2, b, b + 2, b + 3);
  }
  const b = pos.length / 3; for (const [x, z] of [[-0.17, 0], [0.17, 0], [0, -0.17], [0, 0.17]]) for (const y of [0, 3.6]) { pos.push(x, y, z); nor.push(0, 0.5, 0.8); uv.push(0.5, 0.5); col.push(0.42, 0.3, 0.22); }
  idx.push(b, b + 2, b + 3, b, b + 3, b + 1, b + 4, b + 6, b + 7, b + 4, b + 7, b + 5);
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2)); g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3)); g.setIndex(idx); return g;
}

/** Matas de jardinera con las mismas tarjetas de hojas que los árboles. */
export function shrub(): THREE.BufferGeometry {
  const rng = makeRng(77), list: THREE.BufferGeometry[] = [];
  for (let k = 0; k < 9; k++) {
    const g = new THREE.PlaneGeometry(0.62, 0.62).rotateX(rng.range(-0.8, 0.2)).rotateY(rng.range(0, 6.28)).translate(rng.range(-0.55, 0.55), rng.range(0.72, 0.95), rng.range(-0.14, 0.14));
    const p = g.attributes.position, n = g.attributes.normal, c = new Float32Array(p.count * 3), v = new V();
    for (let i = 0; i < p.count; i++) { v.set(p.getX(i) * 0.6, 0.6, p.getZ(i) * 2).normalize(); n.setXYZ(i, v.x, v.y, v.z); c.fill(0.55 + (p.getY(i) - 0.5) * 0.7, i * 3, i * 3 + 3); }
    g.setAttribute('color', new THREE.BufferAttribute(c, 3)); list.push(g);
  }
  return merged(list);
}

export function palm() {
  const trunk = new THREE.TubeGeometry(new THREE.CatmullRomCurve3([new V(0, 0, 0), new V(0.15, 2.5, 0), new V(0.1, 5, 0.1), new V(-0.1, 7.2, 0.1)]), 12, 0.17, 8);
  const pos: number[] = [], nor: number[] = [], uv: number[] = [], col: number[] = [], idx: number[] = [];
  const top = new V(-0.1, 7.2, 0.1), rng = makeRng(5);
  for (let k = 0; k < 22; k++) {
    const a = (k / 22) * 6.28 * 2.62, lift = rng.range(0.0, 1.5), len = rng.range(2.3, 3.2), seg = 5;
    const dir = new V(Math.cos(a), 0, Math.sin(a)), side = new V(-dir.z, 0, dir.x);
    const b = pos.length / 3;
    for (let i = 0; i <= seg; i++) {
      const t = i / seg, w = 0.5;
      const c = top.clone().addScaledVector(dir, t * len * (1 - 0.22 * t)); c.y += lift * t * 1.6 - (1.5 + lift) * t * t * 1.35;
      for (const s of [-1, 1]) {
        pos.push(c.x + side.x * w * s, c.y, c.z + side.z * w * s);
        nor.push(dir.x * 0.3, 0.9, dir.z * 0.3); uv.push(t, (s + 1) / 2); const v = 0.7 + 0.3 * t; col.push(v, v, v);
      }
      if (i < seg) { const n = b + i * 2; idx.push(n, n + 2, n + 1, n + 1, n + 2, n + 3); }
    }
  }
  const leaves = new THREE.BufferGeometry();
  leaves.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  leaves.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3));
  leaves.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  leaves.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
  leaves.setIndex(idx);
  return { wood: merged([trunk]), leaves };
}

const tinted = (g: THREE.BufferGeometry, hex: number) => {
  const c = new THREE.Color(hex), n = g.attributes.position.count, a = new Float32Array(n * 3);
  for (let i = 0; i < n; i++) { a[i * 3] = c.r; a[i * 3 + 1] = c.g; a[i * 3 + 2] = c.b; }
  g.setAttribute('color', new THREE.BufferAttribute(a, 3));
  return g;
};

export function bench() {
  const w = 0x7a4e2c, m = 0x24262a;
  return merged([
    ...[-0.18, 0, 0.18].map((z) => tinted(boxAt(1.9, 0.05, 0.14, 0, 0.46, z), w)),
    ...[0.66, 0.84].map((y) => tinted(boxAt(1.9, 0.13, 0.04, 0, y, -0.3), w)),
    ...[-0.8, 0.8].flatMap((x) => [tinted(boxAt(0.06, 0.46, 0.5, x, 0.23, 0), m), tinted(boxAt(0.06, 0.55, 0.05, x, 0.68, -0.27), m)]),
  ]);
}
export const bin = () => merged([tinted(cylAt(0.24, 0.2, 0.85, 0, 0.45, 0, 14), 0x2f3a36), tinted(cylAt(0.27, 0.27, 0.08, 0, 0.9, 0, 14), 0x15181a)]);
export const hydrant = () => merged([
  tinted(cylAt(0.12, 0.14, 0.55, 0, 0.28, 0, 12), 0xa8241c), tinted(new THREE.SphereGeometry(0.13, 12, 8).translate(0, 0.57, 0), 0xa8241c),
  tinted(new THREE.CylinderGeometry(0.06, 0.06, 0.42, 8).rotateZ(Math.PI / 2).translate(0, 0.4, 0), 0xc9c4b8),
]);
export const bollard = () => merged([tinted(cylAt(0.075, 0.09, 0.85, 0, 0.42, 0, 10), 0x222529), tinted(cylAt(0.083, 0.083, 0.09, 0, 0.72, 0, 10), 0xd8d4c8), tinted(new THREE.SphereGeometry(0.078, 10, 6).translate(0, 0.85, 0), 0x222529)]);

export function fountain(r: number) {
  const L = (pts: [number, number][]) => new THREE.LatheGeometry(pts.map(([x, y]) => new THREE.Vector2(x, y)), 40);
  const stone = 0xb9b0a0;
  return {
    stone: merged([
      tinted(L([[r + 0.3, 0], [r + 0.3, 0.5], [r + 0.42, 0.55], [r + 0.42, 0.7], [r - 0.1, 0.7], [r - 0.1, 0.2]]), stone),
      tinted(L([[0.5, 0], [0.3, 0.6], [0.22, 1.5], [0.5, 1.75], [1.3, 2.0], [1.35, 2.1], [0.4, 1.95], [0.14, 2.6], [0, 2.95]]), stone),
    ]),
    water: new THREE.CircleGeometry(r, 40).rotateX(-Math.PI / 2).translate(0, 0.52, 0),
  };
}
