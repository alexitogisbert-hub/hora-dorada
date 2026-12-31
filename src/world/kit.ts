/**
 * Piezas de superficie dura: cantos biselados con normales ponderadas (las caras quedan planas y solo el bisel
 * redondea la luz), rejillas, lamas, bisagras y tornillería. Cada pieza se instancia muchas veces.
 * Frente = +Z, base en y = 0. El color va por vértice.
 */
import * as THREE from 'three';
import { merged } from './props';

const V = THREE.Vector3;
type G = THREE.BufferGeometry;

/** Caja con aristas y esquinas achaflanadas (44 triángulos). */
export function bevelBox(w: number, h: number, d: number, b: number, x = 0, y = 0, z = 0): G {
  const H = [w / 2, h / 2, d / 2]; b = Math.min(b, H[0] * 0.9, H[1] * 0.9, H[2] * 0.9);
  const pos: number[] = [], nor: number[] = [], uv: number[] = [], idx: number[] = [];
  // un vértice por esquina y eje: cada uno lleva la normal de su cara
  const id = (sx: number, sy: number, sz: number, ax: number) => ((sx > 0 ? 1 : 0) + (sy > 0 ? 2 : 0) + (sz > 0 ? 4 : 0)) * 3 + ax;
  for (let k = 0; k < 8; k++) {
    const s = [k & 1 ? 1 : -1, k & 2 ? 1 : -1, k & 4 ? 1 : -1];
    for (let ax = 0; ax < 3; ax++) {
      const p = s.map((q, i) => q * (H[i] - (i === ax ? 0 : b)));
      pos.push(p[0] + x, p[1] + y, p[2] + z); nor.push(ax === 0 ? s[0] : 0, ax === 1 ? s[1] : 0, ax === 2 ? s[2] : 0);
      uv.push(ax === 0 ? p[2] : p[0], ax === 1 ? p[2] : p[1]);
    }
  }
  const a = new V(), c = new V(), e = new V(), out = new V();
  const tri = (i: number, j: number, k: number) => {
    a.fromArray(pos, i * 3); c.fromArray(pos, j * 3); e.fromArray(pos, k * 3);
    out.set((a.x + c.x + e.x) / 3 - x, (a.y + c.y + e.y) / 3 - y, (a.z + c.z + e.z) / 3 - z).divide(new V(H[0], H[1], H[2]));
    const n = c.clone().sub(a).cross(e.clone().sub(a));
    n.dot(out) > 0 ? idx.push(i, j, k) : idx.push(i, k, j);
  };
  const quad = (i: number, j: number, k: number, l: number) => { tri(i, j, k); tri(i, k, l); };
  for (const s of [-1, 1]) {
    quad(id(s, -1, -1, 0), id(s, 1, -1, 0), id(s, 1, 1, 0), id(s, -1, 1, 0));
    quad(id(-1, s, -1, 1), id(1, s, -1, 1), id(1, s, 1, 1), id(-1, s, 1, 1));
    quad(id(-1, -1, s, 2), id(1, -1, s, 2), id(1, 1, s, 2), id(-1, 1, s, 2));
    for (const t of [-1, 1]) {
      quad(id(s, t, -1, 0), id(s, t, 1, 0), id(s, t, 1, 1), id(s, t, -1, 1));
      quad(id(s, -1, t, 0), id(s, 1, t, 0), id(s, 1, t, 2), id(s, -1, t, 2));
      quad(id(-1, s, t, 1), id(1, s, t, 1), id(1, s, t, 2), id(-1, s, t, 2));
      for (const r of [-1, 1]) tri(id(s, t, r, 0), id(s, t, r, 1), id(s, t, r, 2));
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  g.setIndex(idx);
  return g;
}

export function tint(g: G, hex: number): G {
  const c = new THREE.Color(hex), n = g.attributes.position.count, a = new Float32Array(n * 3);
  for (let i = 0; i < n; i++) { a[i * 3] = c.r; a[i * 3 + 1] = c.g; a[i * 3 + 2] = c.b; }
  g.setAttribute('color', new THREE.BufferAttribute(a, 3));
  return g;
}
const bb = (hex: number, w: number, h: number, d: number, x = 0, y = 0, z = 0, b = 0.02) => tint(bevelBox(w, h, d, b, x, y, z), hex);
const cyl = (hex: number, r0: number, r1: number, h: number, x: number, y: number, z: number, seg = 14, open = false) => tint(new THREE.CylinderGeometry(r0, r1, h, seg, 1, open).translate(x, y, z), hex);
const lathe = (hex: number, pts: [number, number][], seg = 18) => tint(new THREE.LatheGeometry(pts.map(([a, b]) => new THREE.Vector2(a, b)), seg), hex);
const DARK = 0x17191b, STEEL = 0x8b9094, PALE = 0xc9ccca, WHITE = 0xffffff;

/** Climatizadora de azotea: dos ventiladores con rejilla, lamas laterales, zócalo y conducto. */
export function rooftopUnit(): G {
  const p: G[] = [bb(PALE, 2.5, 1.15, 1.5, 0, 0.85, 0, 0.045), bb(DARK, 2.3, 0.14, 1.3, 0, 0.21, 0), bb(STEEL, 0.6, 0.6, 1.1, 1.5, 0.62, 0, 0.03), bb(STEEL, 0.1, 0.72, 1.2, 1.24, 0.62, 0, 0.02)];
  for (const x of [-0.58, 0.58]) {
    p.push(cyl(STEEL, 0.5, 0.54, 0.16, x, 1.5, 0, 24, true), tint(new THREE.CircleGeometry(0.5, 24).rotateX(-Math.PI / 2).translate(x, 1.44, 0), 0x08090a), cyl(DARK, 0.11, 0.11, 0.1, x, 1.49, 0, 12));
    for (let k = 0; k < 5; k++) p.push(tint(new THREE.BoxGeometry(0.4, 0.012, 0.15).rotateX(0.45).translate(0.25, 0, 0).rotateY((k / 5) * 6.283).translate(x, 1.48, 0), 0x2b2e31));
    for (const r of [0.2, 0.34, 0.47]) p.push(tint(new THREE.TorusGeometry(r, 0.009, 4, 24).rotateX(Math.PI / 2).translate(x, 1.585, 0), STEEL));
    for (let k = 0; k < 3; k++) p.push(tint(new THREE.BoxGeometry(0.98, 0.012, 0.012).rotateY((k / 3) * Math.PI).translate(x, 1.585, 0), STEEL));
  }
  for (const s of [-1, 1]) {
    p.push(tint(new THREE.PlaneGeometry(1.5, 0.72).rotateY(s > 0 ? 0 : Math.PI).translate(-0.3, 0.86, s * 0.752), 0x0c0d0e));
    for (let k = 0; k < 9; k++) p.push(tint(new THREE.BoxGeometry(1.5, 0.05, 0.012).rotateX(s * 0.7).translate(-0.3, 0.54 + k * 0.08, s * 0.765), STEEL));
    p.push(bb(PALE, 0.56, 0.82, 0.02, 0.82, 0.84, s * 0.757, 0.012), bb(DARK, 0.05, 0.12, 0.03, 0.6, 0.86, s * 0.772, 0.008));
  }
  for (const x of [-1, 1]) for (const z of [-0.55, 0.55]) p.push(bb(DARK, 0.14, 0.16, 0.14, x, 0.08, z, 0.01));
  return merged(p);
}
/** Extractor de seta. */
export const roofVent = () => merged([
  lathe(STEEL, [[0.3, 0], [0.3, 0.08], [0.2, 0.1], [0.2, 0.62], [0.24, 0.64]]), lathe(STEEL, [[0.42, 0.6], [0.44, 0.64], [0.4, 0.78], [0.2, 0.9], [0.001, 0.92]]), lathe(DARK, [[0.42, 0.6], [0.2, 0.62]]),
]);
/** Tramo de conducto con bridas. */
export const duct = () => merged([
  bb(STEEL, 3.2, 0.5, 0.62, 0, 0.55, 0, 0.02), ...[-1.55, -0.52, 0.52, 1.55].map((x) => bb(PALE, 0.05, 0.6, 0.72, x, 0.55, 0, 0.012)),
  ...[-1.1, 1.1].flatMap((x) => [bb(DARK, 0.06, 0.32, 0.06, x, 0.16, 0.24, 0.008), bb(DARK, 0.06, 0.32, 0.06, x, 0.16, -0.24, 0.008)]), bb(STEEL, 0.5, 0.9, 0.62, 1.85, 0.45, 0, 0.03),
]);
export const dish = () => merged([
  tint(new THREE.SphereGeometry(0.62, 18, 6, 0, 6.2832, 0, 0.75).scale(1, 0.55, 1).rotateX(-2.05).translate(0, 1.02, -0.12), PALE), cyl(STEEL, 0.03, 0.03, 0.95, 0, 0.47, 0, 8), bb(DARK, 0.4, 0.06, 0.4, 0, 0.03, 0, 0.012),
  tint(new THREE.CylinderGeometry(0.014, 0.014, 0.7, 6).rotateX(1.1).translate(0, 1.0, 0.3), STEEL), bb(DARK, 0.09, 0.09, 0.14, 0, 1.16, 0.58, 0.015),
]);
/** Placas solares en bastidor inclinado. */
export function solar(): G {
  const p: G[] = [];
  for (const x of [-1.05, 0, 1.05]) {
    p.push(bb(STEEL, 1.0, 0.05, 1.75, x, 0, 0, 0.008), tint(new THREE.PlaneGeometry(0.93, 1.68).rotateX(-Math.PI / 2).translate(x, 0.0265, 0), 0x07101f));
    for (let k = 1; k < 6; k++) p.push(tint(new THREE.PlaneGeometry(0.93, 0.008).rotateX(-Math.PI / 2).translate(x, 0.028, -0.84 + k * 0.28), 0x6f7a86));
  }
  const top = merged(p).rotateX(0.42).translate(0, 0.62, 0);
  return merged([top, ...[-1.3, 1.3].flatMap((x) => [bb(STEEL, 0.05, 0.92, 0.05, x, 0.46, -0.72, 0.008), bb(STEEL, 0.05, 0.24, 0.05, x, 0.12, 0.72, 0.008)])]);
}
/** Aparato de aire de pared, con ménsulas y tubo de desagüe. */
export function wallAC(): G {
  const p: G[] = [bb(PALE, 0.86, 0.6, 0.32, 0, 0, 0.24, 0.028), tint(new THREE.CircleGeometry(0.235, 20).translate(-0.12, 0, 0.402), 0x090a0b), tint(new THREE.TorusGeometry(0.245, 0.016, 6, 20).translate(-0.12, 0, 0.402), STEEL), tint(new THREE.CircleGeometry(0.06, 10).translate(-0.12, 0, 0.408), STEEL)];
  for (const r of [0.09, 0.15, 0.2]) p.push(tint(new THREE.TorusGeometry(r, 0.005, 3, 16).translate(-0.12, 0, 0.41), STEEL));
  for (let k = 0; k < 6; k++) p.push(tint(new THREE.BoxGeometry(0.17, 0.02, 0.01).translate(0.3, -0.16 + k * 0.065, 0.402), 0x6b7074));
  for (const x of [-0.3, 0.3]) p.push(bb(DARK, 0.04, 0.04, 0.42, x, -0.32, 0.21, 0.006), tint(new THREE.BoxGeometry(0.025, 0.025, 0.45).rotateX(0.75).translate(x, -0.45, 0.16), DARK));
  p.push(tint(new THREE.CylinderGeometry(0.014, 0.014, 1.3, 5).translate(0.36, -0.95, 0.03), PALE));
  return merged(p);
}
/** Contenedor de basura con nervios, tapas y ruedas. */
export function dumpster(): G {
  const c = WHITE, p: G[] = [bb(c, 1.75, 0.95, 0.98, 0, 0.68, 0, 0.05), bb(c, 1.86, 0.08, 1.08, 0, 1.17, 0, 0.025)];
  for (const x of [-0.45, 0.45]) p.push(tint(bevelBox(0.86, 0.06, 1.06, 0.022).rotateX(0.1).translate(x, 1.27, 0), 0x202326), bb(0x202326, 0.3, 0.03, 0.05, x, 1.25, 0.56, 0.01));
  for (const x of [-0.7, -0.35, 0, 0.35, 0.7]) p.push(bb(c, 0.09, 0.8, 0.05, x, 0.68, 0.5, 0.018));
  for (const s of [-1, 1]) p.push(bb(DARK, 0.1, 0.11, 0.7, s * 0.93, 0.95, 0, 0.02), bb(c, 0.05, 0.8, 0.09, s * 0.885, 0.62, 0.25, 0.015), bb(c, 0.05, 0.8, 0.09, s * 0.885, 0.62, -0.25, 0.015));
  for (const x of [-0.68, 0.68]) for (const z of [-0.33, 0.33]) p.push(tint(new THREE.CylinderGeometry(0.09, 0.09, 0.06, 12).rotateZ(Math.PI / 2).translate(x, 0.09, z), 0x0b0b0c), bb(STEEL, 0.1, 0.09, 0.05, x, 0.17, z, 0.008));
  return merged(p);
}
/** Armario eléctrico de acera. */
export function cabinet(): G {
  const p: G[] = [bb(0x7f8a86, 1.1, 1.25, 0.42, 0, 0.75, 0, 0.022), bb(0x55504a, 1.16, 0.14, 0.48, 0, 0.07, 0, 0.015), bb(0x7f8a86, 1.18, 0.05, 0.5, 0, 1.4, 0, 0.018)];
  for (const x of [-0.27, 0.27]) {
    p.push(bb(0x8b9692, 0.5, 1.1, 0.02, x, 0.76, 0.214, 0.008), bb(DARK, 0.03, 0.13, 0.03, x - Math.sign(x) * 0.18, 0.8, 0.232, 0.008));
    for (let k = 0; k < 5; k++) p.push(tint(new THREE.BoxGeometry(0.32, 0.016, 0.012).rotateX(0.6).translate(x, 1.1 + k * 0.035, 0.228), 0x39403e));
    for (const y of [0.35, 1.18]) p.push(bb(STEEL, 0.03, 0.09, 0.03, x + Math.sign(x) * 0.25, y, 0.222, 0.006));
  }
  p.push(tint(new THREE.CircleGeometry(0.085, 3).rotateZ(Math.PI / 2).translate(-0.27, 0.95, 0.227), 0xe2b21c));
  return merged(p);
}
/** Marquesina de autobús. Devuelve estructura, vidrio y panel publicitario por separado. */
export function busShelter() {
  const F = 0x3a3f44, p: G[] = [bb(F, 4.2, 0.12, 1.55, 0, 2.5, 0.05, 0.035), bb(STEEL, 4.0, 0.03, 1.4, 0, 2.425, 0.05, 0.01), bb(0x6d4a2c, 2.2, 0.06, 0.36, -0.4, 0.5, -0.35, 0.02), ...[-1.3, 0.5].map((x) => bb(F, 0.06, 0.46, 0.28, x, 0.24, -0.35, 0.012))];
  for (const x of [-1.95, -0.65, 0.65, 1.95]) p.push(bb(F, 0.075, 2.44, 0.075, x, 1.22, -0.6, 0.014), bb(DARK, 0.17, 0.02, 0.17, x, 0.01, -0.6, 0.005));
  for (const y of [0.35, 2.2]) p.push(bb(F, 3.9, 0.05, 0.05, 0, y, -0.6, 0.01));
  p.push(bb(F, 0.18, 2.1, 1.16, 2.0, 1.12, 0.02, 0.035));
  const ad = [1, -1].map((s) => new THREE.PlaneGeometry(0.98, 1.72).rotateY((s * Math.PI) / 2).translate(2 + s * 0.093, 1.2, 0.02));
  return { frame: merged(p), glass: new THREE.BoxGeometry(3.8, 1.78, 0.012).translate(0, 1.28, -0.6), ad: merged(ad) };
}
/** Aplique de callejón: cuerpo y difusor. */
export const wallLamp = () => ({
  body: merged([bb(DARK, 0.18, 0.24, 0.05, 0, 0, 0.025, 0.012), bb(DARK, 0.06, 0.05, 0.3, 0, 0.06, 0.18, 0.012), lathe(DARK, [[0.05, 0.13], [0.08, 0.1], [0.24, 0], [0.25, -0.02]]).translate(0, 0, 0.34)]),
  head: new THREE.SphereGeometry(0.085, 12, 8).translate(0, -0.02, 0.34),
});
/** Puerta metálica de servicio con marco, bisagras y placa. */
export const serviceDoor = () => merged([
  bb(0x4c5053, 1.24, 2.34, 0.1, 0, 1.17, 0.03, 0.02), bb(WHITE, 1.06, 2.18, 0.05, 0, 1.11, 0.075, 0.018), bb(0x9ba0a2, 1.0, 0.24, 0.012, 0, 0.18, 0.105, 0.004), bb(DARK, 0.05, 0.16, 0.05, 0.42, 1.08, 0.12, 0.012), bb(STEEL, 0.13, 0.025, 0.03, 0.37, 1.1, 0.145, 0.008),
  ...[0.4, 1.15, 1.9].map((y) => bb(DARK, 0.04, 0.14, 0.05, -0.54, y, 0.1, 0.01)), bb(0x9ba0a2, 0.4, 0.5, 0.012, 0, 1.68, 0.103, 0.004),
]);
/** Persiana enrollable con tambor y guías. */
export function shutter(): G {
  const p: G[] = [bb(0x4a4e51, 3.1, 0.36, 0.34, 0, 3.02, 0.16, 0.04), ...[-1.5, 1.5].map((x) => bb(0x4a4e51, 0.1, 2.9, 0.12, x, 1.45, 0.05, 0.015)), bb(DARK, 2.9, 0.1, 0.09, 0, 0.06, 0.06, 0.02)];
  for (let k = 0; k < 15; k++) p.push(bb(WHITE, 2.9, 0.176, 0.05, 0, 0.2 + k * 0.183, 0.045, 0.024));
  return merged(p);
}
/** Jardinera con canto romo. */
export const planter = () => merged([bb(0xa8a298, 1.5, 0.56, 0.62, 0, 0.29, 0, 0.05), bb(0x33261a, 1.36, 0.04, 0.48, 0, 0.555, 0, 0.01), bb(0x8e887e, 1.56, 0.07, 0.68, 0, 0.53, 0, 0.022)]);
/** Aparcabicis en U. */
export const bikeRack = () => merged([-0.7, 0, 0.7].map((x) => tint(new THREE.TubeGeometry(new THREE.CatmullRomCurve3([new V(x, 0, -0.32), new V(x, 0.62, -0.32), new V(x, 0.8, -0.18), new V(x, 0.8, 0.18), new V(x, 0.62, 0.32), new V(x, 0, 0.32)]), 14, 0.026, 7), STEEL)));
