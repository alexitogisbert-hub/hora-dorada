/** Geometría del mobiliario urbano y la vegetación. Todo mira hacia +Z salvo que se indique. */
import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';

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
  // de lejos mide menos de un píxel de grueso: basta el trazo
  const longe = merged([new THREE.TubeGeometry(curve, 4, 0.07, 3), boxAt(0.3, 0.1, 0.72, 0, LAMP_H + 0.12, LAMP_ARM + 0.15)]);
  return { pole, head, longe };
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
  const longe = merged([new THREE.CylinderGeometry(0.08, 0.11, 6.2, 4, 1, true).translate(0, 3.1, 0), new THREE.CylinderGeometry(0.05, 0.06, arm, 3, 1, true).rotateZ(Math.PI / 2).translate(-arm / 2, 6, 0), boxAt(0.62, 1.32, 0.26, -arm, 5.75, 0), boxAt(0.3, 0.9, 0.22, 0, 3.1, 0.18)]);
  return { pole, heads, longe };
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
