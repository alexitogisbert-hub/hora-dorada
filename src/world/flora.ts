/**
 * Vegetación procedural. Cada árbol nace de un esqueleto de ramas que se bifurcan y se afinan; de él salen tres mallas:
 * entera (raíces, ramillas y hojas), media (mismas ramas gruesas, la mitad de hojas más grandes) y lejana.
 */
import * as THREE from 'three';
import { clamp, makeRng, type Rng } from '../core/util';
import { merged } from './props';

const V = THREE.Vector3;
type Vec = THREE.Vector3;
export interface Plant { wood: THREE.BufferGeometry; leaves: THREE.BufferGeometry }
export interface Form { near: Plant; mid: Plant; far: THREE.BufferGeometry | null }
/** Casillas del atlas de hojas (`Tex.leafAtlas`). */
const BROAD = 0, GLOSSY = 1, FEATHER = 2, BLOOM = 3;
/** Punto opaco y blanco del atlas, para pintar troncos lejanos con el mismo material. */
const SOLID = [0.008, 0.992];

/** Malla en construcción. */
class Soup {
  pos: number[] = []; nor: number[] = []; uv: number[] = []; col: number[] = []; idx: number[] = [];
  vert(p: Vec, n: Vec, u: number, v: number, r: number, g = r, b = r) { this.pos.push(p.x, p.y, p.z); this.nor.push(n.x, n.y, n.z); this.uv.push(u, v); this.col.push(r, g, b); return this.pos.length / 3 - 1; }
  build() {
    const g = new THREE.BufferGeometry(); for (const [k, a, n] of [['position', this.pos, 3], ['normal', this.nor, 3], ['uv', this.uv, 2], ['color', this.col, 3]] as const) g.setAttribute(k, new THREE.Float32BufferAttribute(a, n));
    g.setIndex(this.idx); return g;
  }
}

/** Tubo que sigue `pts` con un radio por punto y ángulo; `tone` da el color de la corteza. */
function tube(s: Soup, pts: Vec[], radius: (i: number, a: number) => number, seg: number, tone: (i: number, a: number) => [number, number, number], around = 1) {
  const t = new V(), side = new V(1, 0, 0), up = new V(), p = new V(), n = new V(); let len = 0, first = s.pos.length / 3;
  pts.forEach((c, i) => {
    t.subVectors(pts[Math.min(pts.length - 1, i + 1)], pts[Math.max(0, i - 1)]).normalize(); side.addScaledVector(t, -side.dot(t)); if (side.lengthSq() < 1e-4) side.set(0, 0, 1).addScaledVector(t, -t.z); side.normalize(); up.crossVectors(t, side); if (i) len += c.distanceTo(pts[i - 1]);
    for (let j = 0; j <= seg; j++) { const a = ((j % seg) / seg) * Math.PI * 2; n.copy(side).multiplyScalar(Math.cos(a)).addScaledVector(up, Math.sin(a)); p.copy(c).addScaledVector(n, radius(i, a)); s.vert(p, n, (j / seg) * around, len * 0.8, ...tone(i, a)); }
  });
  for (let i = 0; i < pts.length - 1; i++) for (let j = 0; j < seg; j++) { const a = first + i * (seg + 1) + j, b = a + seg + 1; s.idx.push(a, a + 1, b, b, a + 1, b + 1); }
}
/** Normales según la forma real (raíces, anillos) sin abrir la costura del tubo. */
function shade(s: Soup) { const g = s.build(); g.computeVertexNormals(); return g; }

interface Card { p: Vec; out: Vec; roll: number; w: number; l: number; cell: number }
/** Ramillete de hojas: nace en `p` y crece hacia `out`. Las normales siguen la copa, no la tarjeta. */
function leaf(s: Soup, c: Card, mid: Vec, R: number, size: number, tint: [number, number, number]) {
  const side = new V(0, 1, 0).cross(c.out); if (side.lengthSq() < 1e-3) side.set(1, 0, 0); side.normalize().applyAxisAngle(c.out, c.roll);
  const u0 = (c.cell % 2) * 0.5, v0 = c.cell < 2 ? 0.5 : 0, q = new V(), n = new V(), b = s.pos.length / 3, face = new V().crossVectors(side, c.out);
  for (const [a, e] of [[-1, 0], [1, 0], [1, 1], [-1, 1]]) {
    // la punta cae un poco: la tarjeta no queda plana
    q.copy(c.p).addScaledVector(side, a * c.w * 0.5 * size).addScaledVector(c.out, (e - 0.06) * c.l * size).addScaledVector(face, e * 0.08 * size); q.y -= e * 0.07 * size;
    n.subVectors(q, mid).divideScalar(R); const d = n.length(); n.normalize().lerp(face, 0.22 * Math.sign(face.dot(n) || 1)); n.y += 0.22; n.normalize();
    // dentro y debajo de la copa llega menos luz
    const ao = clamp(0.3 + d * 0.55 + (q.y - mid.y) * 0.07, 0.3, 1.12); s.vert(q, n, u0 + 0.025 + ((a + 1) / 2) * 0.45, v0 + e * 0.5, ao * tint[0], ao * tint[1], ao * tint[2]);
  }
  s.idx.push(b, b + 1, b + 2, b, b + 2, b + 3);
}

interface Kind {
  /** Altura de la cruz, radio del tronco, inclinación. */ fork: number; r: number; lean: number;
  /** Ramas principales, secundarias por rama y ramillas por secundaria. */ n: [number, number, number]; len: [number, number, number];
  /** Ángulo de salida de las principales y fuerza con que buscan la luz. */ open: number; rise: number; flat: number;
  cell: number; leaf: number; per: number; bloom: number; tint: [number, number, number]; bark: [number, number, number]; roots: number; patchy: number;
}
const KINDS: Record<string, Kind> = {
  // plátano de sombra: alto, copa abierta y corteza clara a manchas
  platano: { fork: 2.7, r: 0.19, lean: 0.14, n: [5, 4, 3], len: [2.25, 1.25, 0.6], open: 0.72, rise: 0.5, flat: 0, cell: BROAD, leaf: 1.02, per: 3, bloom: 0, tint: [1, 1, 0.95], bark: [1.28, 1.2, 1.02], roots: 4, patchy: 0.5 },
  // laurel de Indias: tronco grueso con raíces, copa baja, densa y oscura
  laurel: { fork: 1.95, r: 0.25, lean: 0.1, n: [6, 4, 3], len: [1.75, 1.05, 0.5], open: 0.95, rise: 0.42, flat: 0, cell: GLOSSY, leaf: 0.92, per: 4, bloom: 0, tint: [0.92, 0.95, 0.9], bark: [1.02, 0.98, 0.94], roots: 7, patchy: 0.15 },
  // jacarandá: ramas largas y copa de parasol con flor lila
  jacaranda: { fork: 2.3, r: 0.155, lean: 0.34, n: [4, 4, 3], len: [2.5, 1.35, 0.62], open: 0.85, rise: 0.3, flat: 0.62, cell: FEATHER, leaf: 1.12, per: 4, bloom: 0.3, tint: [0.72, 0.8, 0.76], bark: [0.86, 0.78, 0.68], roots: 5, patchy: 0.1 },
  // amendoeira-da-praia: pisos casi horizontales de hoja grande y brillante
  amendoeira: { fork: 2.5, r: 0.2, lean: 0.16, n: [6, 4, 3], len: [2.3, 1.25, 0.55], open: 1.18, rise: 0.22, flat: 0.5, cell: GLOSSY, leaf: 1.08, per: 4, bloom: 0, tint: [1.08, 1.06, 0.78], bark: [0.92, 0.88, 0.82], roots: 5, patchy: 0.2 },
  // mangle: tronco corto sobre raíces en arco
  mangle: { fork: 1.9, r: 0.13, lean: 0.25, n: [5, 3, 3], len: [1.5, 1, 0.5], open: 0.95, rise: 0.35, flat: 0.25, cell: GLOSSY, leaf: 0.95, per: 3, bloom: 0, tint: [1.02, 1.02, 0.85], bark: [0.95, 0.84, 0.74], roots: 4, patchy: 0.1 },
};
export type TreeKind = keyof typeof KINDS;

const turn = (d: Vec, rng: Rng, a: number) => { const ax = new V(rng.range(-1, 1), rng.range(-1, 1), rng.range(-1, 1)).cross(d).normalize(); return d.applyAxisAngle(ax, a); };

export function tree(kind: TreeKind, seed: number): Form {
  const k = KINDS[kind], rng = makeRng(seed), limbs: { pts: Vec[]; r0: number; r1: number; lv: number }[] = [], cards: Card[] = [];
  const grow = (from: Vec, dir: Vec, len: number, r0: number, lv: number) => {
    const n = lv === 1 ? 5 : lv === 2 ? 3 : 2, pts = [from.clone()], d = dir.clone(), p = from.clone(), r1 = r0 * (lv === 3 ? 0.35 : 0.42);
    for (let i = 0; i < n; i++) { turn(d, rng, rng.range(0.06, lv === 1 ? 0.26 : 0.34)); d.y += (k.rise * (lv === 1 ? 1 - k.flat * (i / n) * 1.7 : 0.4 - k.flat * 0.5)) / n; d.normalize(); p.addScaledVector(d, len / n); pts.push(p.clone()); }
    limbs.push({ pts, r0, r1, lv });
    if (lv === 3) { for (let c = 0; c < k.per; c++) { const o = turn(d.clone(), rng, rng.range(0.25, 1.15)); o.y += 0.1; o.normalize(); cards.push({ p: pts[c ? n - 1 : n].clone().addScaledVector(d, rng.range(-0.1, 0.1)), out: o, roll: rng.range(0, 3.14), w: k.leaf * rng.range(0.85, 1.2), l: k.leaf * rng.range(0.9, 1.3), cell: rng.chance(k.bloom) ? BLOOM : k.cell }); } return; }
    const m = k.n[lv], a0 = rng.range(0, 6.28), ref = new V(0, 1, 0).cross(d).normalize(); if (ref.lengthSq() < 0.5) ref.set(1, 0, 0);
    for (let c = 0; c < m; c++) {
      // la última continúa la rama; las demás salen repartidas a lo largo y alrededor
      const t = c === m - 1 ? 1 : 0.38 + (0.55 * (c + rng.range(0, 0.8))) / m, x = t * n, i = Math.min(n - 1, Math.floor(x)), at = pts[i].clone().lerp(pts[i + 1], x - i), base = pts[i + 1].clone().sub(pts[i]).normalize();
      const o = base.clone().applyAxisAngle(ref, c === m - 1 ? rng.range(-0.2, 0.2) : rng.range(0.55, 1)).applyAxisAngle(base, a0 + c * 2.4); if (k.flat) o.y *= 1 - k.flat * 0.5; o.normalize();
      grow(at, o, k.len[lv] * rng.range(0.7, 1.2) * (1.12 - 0.3 * t), (r0 + (r1 - r0) * t) * (c === m - 1 ? 0.95 : 0.7), lv + 1);
    }
  };
  // tronco: curva suave, más anillos junto al suelo para las raíces
  const la = rng.range(0, 6.28), bend = rng.range(-0.1, 0.1), ys = [-0.14, 0, 0.07, 0.16, 0.3, 0.55, 0.95, 1.5, 2.05, 2.6, 3.2].filter((y) => y < k.fork - 0.15).concat(k.fork), axis = (y: number) => { const t = y / k.fork, q = k.lean * t * t + bend * Math.sin(t * 3.1); return new V(Math.cos(la) * q, y, Math.sin(la) * q); };
  const trunk = ys.map(axis), phase = rng.range(0, 6.28), lump = rng.range(0, 6.28);
  const flare = (y: number, a: number) => { const lobe = Math.max(0, Math.cos(a * k.roots + phase + Math.sin(a * 2 + lump) * 0.7)) ** 1.6, h = Math.max(0, y); return 1 + 0.16 * Math.exp(-h / 0.7) + (0.2 + 1.35 * lobe * (0.65 + 0.35 * Math.sin(a + lump))) * Math.exp(-h / 0.19) + 0.06 * Math.sin(a * 3 + h * 2.1 + lump) + 0.04 * Math.sin(a * 2 - h * 4.3) - 0.24 * (h / k.fork); };
  const a1 = rng.range(0, 6.28);
  for (let c = 0; c < k.n[0]; c++) { const a = a1 + (c / k.n[0]) * 6.283 + rng.range(-0.35, 0.35), o = k.open * rng.range(0.7, 1.15) * (c === 0 ? 0.3 : 1), y = k.fork - (c === 0 ? 0 : rng.range(0, 0.55)); grow(axis(y), new V(Math.cos(a) * Math.sin(o), Math.cos(o), Math.sin(a) * Math.sin(o)), k.len[0] * rng.range(0.82, 1.15), k.r * (c === 0 ? 0.66 : rng.range(0.42, 0.56)), 1); }
  if (kind === 'mangle') for (let c = 0; c < 8; c++) { const a = (c / 8) * 6.283 + rng.range(-0.3, 0.3), R = rng.range(0.55, 1.15), y = rng.range(0.55, 1.15), d = (x: number, h: number) => new V(Math.cos(a) * x, h, Math.sin(a) * x); limbs.push({ pts: [axis(y), d(R * 0.5, y * 0.92), d(R * 0.86, y * 0.5), d(R, -0.5)], r0: 0.055, r1: 0.035, lv: 1 }); }

  const mid = new V(); cards.forEach((c) => mid.add(c.p)); mid.divideScalar(cards.length); mid.y -= 0.35; let R = 0; cards.forEach((c) => { R += c.p.distanceTo(mid); }); R = (R / cards.length) * 1.3;
  const tone = (y: number, a: number, i: number): [number, number, number] => { const patch = k.patchy * (Math.sin(a * 2 + i * 1.9 + lump) * Math.sin(i * 2.7 + a) > 0.15 ? 0.34 : -0.16), q = clamp(0.5 + y * 0.9, 0.5, 1) * (0.94 + patch + 0.08 * Math.sin(a * 3 + i)), moss = 0.16 * clamp(1 - y / 0.9, 0, 1); return [k.bark[0] * q * (1 - moss), k.bark[1] * q, k.bark[2] * q * (1 - moss * 1.4)]; };
  const make = (full: boolean): Plant => {
    const w = new Soup(), l = new Soup(), T = full ? trunk : [0, 2, 5, ys.length - 1].map((i) => trunk[Math.min(i, trunk.length - 1)]), Y = T.map((p) => p.y);
    tube(w, T, (i, a) => k.r * (full ? flare(Y[i], a) : 1 + 0.55 * Math.exp(-Math.max(0, Y[i]) / 0.15) - 0.24 * (Y[i] / k.fork)), full ? 14 : 6, (i, a) => tone(Y[i], full ? a : 0, i), 2);
    for (const b of limbs) { if (!full && b.lv === 3) continue; const pts = full || b.lv === 1 ? b.pts : [b.pts[0], b.pts[b.pts.length - 1]], n = pts.length - 1; tube(w, pts, (i) => b.r0 + (b.r1 - b.r0) * (i / n), full ? [0, 7, 5, 3][b.lv] : [0, 5, 3][b.lv], (i) => tone(3, 0, i + b.lv), 1); }
    cards.forEach((c, i) => { if (full || i % 2 === 0) leaf(l, c, mid, R, full ? 1 : 1.38, [k.tint[0] * (0.9 + 0.2 * Math.sin(i * 7.3)), k.tint[1] * (0.94 + 0.12 * Math.sin(i * 3.1)), k.tint[2]]); });
    return { wood: shade(w), leaves: l.build() };
  };
  const f = new Soup(), step = Math.ceil(cards.length / 11); for (let i = 1; i < cards.length; i += step) { const c = cards[i], o = { ...c, p: c.p.clone().lerp(mid, 0.25).addScaledVector(c.out, -0.9), w: 1, l: 1 }; leaf(f, o, mid, R, 2.5, k.tint); }
  trunkFar(f, k.r, k.fork + 0.8, k.bark);
  return { near: make(true), mid: make(false), far: f.build() };
}
function trunkFar(f: Soup, r: number, h: number, bark: [number, number, number]) {
  const up = new V(0, 0.5, 0.8); for (const [x, z] of [[1, 0], [0, 1]]) { const b = f.pos.length / 3; for (const [s, y] of [[-1, 0], [1, 0], [1, h], [-1, h]]) f.vert(new V(x * s * r, y, z * s * r), up, SOLID[0], SOLID[1], 0.23 * bark[0], 0.18 * bark[1], 0.14 * bark[2]); f.idx.push(b, b + 1, b + 2, b, b + 2, b + 3); }
}

/** Mata con volumen: ramilletes que salen de varios pies hacia fuera, más bajos y oscuros por dentro. */
export function shrub(seed: number, rx: number, ry: number, rz: number, n: number, cell = GLOSSY, y0 = 0): THREE.BufferGeometry {
  const rng = makeRng(seed), s = new Soup(), mid = new V(0, y0 + ry * 0.25, 0), size = Math.min(rx, rz) * 0.95 + ry * 0.25;
  for (let i = 0; i < n; i++) {
    const a = i * 2.4 + rng.range(-0.4, 0.4), e = Math.sqrt((i + 0.5) / n), h = 1 - e * e * 0.75, tall = rng.range(0.78, 1.18), out = new V(Math.cos(a) * e, 0.35 + h * 0.9, Math.sin(a) * e).normalize();
    leaf(s, { p: new V(Math.cos(a) * e * rx * 0.72, y0 + ry * h * 0.45 * tall, Math.sin(a) * e * rz * 0.72), out, roll: rng.range(0, 3.14), w: rng.range(0.85, 1.2), l: rng.range(0.85, 1.25) * tall, cell }, mid, Math.max(rx, ry) * 1.05, size, [1, 1, 0.95]);
  }
  return s.build();
}
/** Hojas que sobresalen de un seto recortado, a lo largo de X. */
export function hedgeTuft(seed: number, depth: number): THREE.BufferGeometry {
  const rng = makeRng(seed), s = new Soup(), mid = new V(0, -0.5, 0);
  for (let i = 0; i < 18; i++) {
    const side = i < 7 ? 0 : i % 2 ? 1 : -1, x = ((i * 0.618) % 1) * 0.96 - 0.48, out = side ? new V(rng.range(-0.5, 0.5), rng.range(0.5, 1), side * 0.9) : new V(rng.range(-0.5, 0.5), 1, rng.range(-0.5, 0.5));
    leaf(s, { p: new V(x, side ? -rng.range(0.1, 1) : rng.range(-0.1, 0.02), side ? side * (depth / 2 - 0.03) : rng.range(-0.16, 0.16)), out: out.normalize(), roll: side ? rng.range(-0.5, 0.5) : rng.range(0, 3.14), w: rng.range(0.34, 0.5), l: rng.range(0.2, 0.34), cell: GLOSSY }, mid, 0.7, 1, [0.95, 1, 0.88]);
  }
  return s.build();
}
/** Mata de hierba: hojas curvadas en tres planos abiertos, no una cruz plana. */
export function tuft(w: number, h: number, seed: number): THREE.BufferGeometry {
  const rng = makeRng(seed), s = new Soup(), up = new V(0, 1, 0);
  for (let k = 0; k < 3; k++) { const a = (k / 3) * 3.14 + rng.range(-0.25, 0.25), dx = Math.cos(a), dz = Math.sin(a), lean = rng.range(0.12, 0.3) * (k % 2 ? 1 : -1), H = h * rng.range(0.75, 1.15), b = s.pos.length / 3; for (let i = 0; i < 3; i++) { const t = i / 2, o = lean * h * t * t * 2; for (const e of [-1, 1]) { const c = 0.55 + 0.5 * t; s.vert(new V((dx * e * w) / 2 - dz * o, H * t - 0.02, (dz * e * w) / 2 + dx * o), up, (e + 1) / 2, t, c); } if (i < 2) { const q = b + i * 2; s.idx.push(q, q + 1, q + 2, q + 2, q + 1, q + 3); } } }
  return s.build();
}

// ---------------------------------------------------------------- palmeras

/** Hoja de palma: nervio que se arquea con el peso y dos lados plegados en V. */
function frond(s: Soup, top: Vec, az: number, elev: number, len: number, bend: number, width: number, seg: number, tint: [number, number, number], fold = 0.35) {
  const dir = new V(Math.cos(az), 0, Math.sin(az)), side = new V(-dir.z, 0, dir.x), c = top.clone(), b = s.pos.length / 3, n = new V(), up = new V(), q = new V();
  for (let i = 0; i <= seg; i++) {
    const t = i / seg, e = elev - bend * t ** 1.35; if (i) { c.addScaledVector(dir, (Math.cos(e) * len) / seg); c.y += (Math.sin(e) * len) / seg; }
    up.copy(dir).multiplyScalar(-Math.sin(e)).setY(Math.cos(e)); const w = width, lift = fold * (1 - t * 1.5), l = 0.62 + 0.42 * t;
    for (const e2 of [-1, 0, 1]) { q.copy(c).addScaledVector(side, e2 * w * (1 - Math.abs(lift) * 0.3)).addScaledVector(up, Math.abs(e2) * lift * w); n.copy(up).multiplyScalar(0.85).addScaledVector(side, -e2 * lift * 0.7).addScaledVector(dir, 0.15); n.y = Math.abs(n.y) + 0.25; n.normalize(); s.vert(q, n, t, 0.75 + e2 * 0.25, l * tint[0], l * tint[1], l * tint[2]); }
    if (i < seg) { const k = b + i * 3; s.idx.push(k, k + 3, k + 1, k + 1, k + 3, k + 4, k + 1, k + 4, k + 2, k + 2, k + 4, k + 5); }
  }
}
/** Hoja en abanico con su rabillo. */
function fan(s: Soup, top: Vec, az: number, elev: number, stalk: number, size: number, tint: [number, number, number], droop: number) {
  const dir = new V(Math.cos(az), 0, Math.sin(az)), side = new V(-dir.z, 0, dir.x), at = (e: number, l: number, from: Vec) => from.clone().addScaledVector(dir, Math.cos(e) * l).setY(from.y + Math.sin(e) * l), a = at(elev, stalk, top), m = at(elev - droop, size * 0.55, a), t = at(elev - droop * 2.1, size * 0.5, m), up = new V(-dir.x * Math.sin(elev), Math.abs(Math.cos(elev)) + 0.35, -dir.z * Math.sin(elev)).normalize();
  let b = s.pos.length / 3; for (const [p, v] of [[top, 0.245], [a, 0.255]] as const) for (const e of [-1, 1]) s.vert(p.clone().addScaledVector(side, e * 0.018), up, 0.25 + e * 0.002, v, 0.8 * tint[0], 0.8 * tint[1], 0.6 * tint[2]); s.idx.push(b, b + 1, b + 2, b + 2, b + 1, b + 3);
  b = s.pos.length / 3; [a, m, t].forEach((p, i) => { for (const e of [-1, 0, 1]) { const q = p.clone().addScaledVector(side, e * size * 0.55).addScaledVector(up, (e ? 0.16 : 0) * size - (e && i === 2 ? 0.22 * size : 0)); const l = 0.66 + i * 0.2; s.vert(q, up, 0.25 + e * 0.245, 0.005 + i * 0.245, l * tint[0], l * tint[1], l * tint[2]); } });
  for (let i = 0; i < 2; i++) for (let j = 0; j < 2; j++) { const k = b + i * 3 + j; s.idx.push(k, k + 3, k + 1, k + 1, k + 3, k + 4); }
}
const DRY: [number, number, number] = [1.75, 1.05, 0.85];

/** `datilera`: gruesa, anillada y con hojas largas en arco. `washingtonia`: alta y fina, abanicos y falda de hojas secas. */
export function palm(kind: 'datilera' | 'washingtonia', seed: number): Form {
  const date = kind === 'datilera', rng = makeRng(seed), H = date ? rng.range(5.6, 6.6) : rng.range(8, 9.4), la = rng.range(0, 6.28), lean = date ? rng.range(0.1, 0.35) : rng.range(0.2, 0.65), R = date ? 0.235 : 0.135;
  const axis = (y: number) => { const t = clamp(y / H, 0, 1), q = lean * (t * t * 0.8 + 0.25 * Math.sin(t * 3.14)); return new V(Math.cos(la) * q, y, Math.sin(la) * q); }, top = axis(H);
  const fr: { az: number; e: number; l: number; b: number; w: number; dry: boolean }[] = [], n = date ? 46 : 62;
  for (let i = 0; i < n; i++) { const t = (i + rng.range(-0.8, 0.8)) / n, dry = i > n * (date ? 0.9 : 0.66); fr.push({ az: i * 2.39996 + rng.range(-0.22, 0.22), e: date ? 1.35 - t * 1.75 + rng.range(-0.1, 0.1) : 1.3 - t * 2.1 + rng.range(-0.15, 0.15), l: date ? rng.range(2.5, 3.5) * (0.72 + 0.4 * Math.sin(clamp(t, 0, 1) * 2.6)) : rng.range(0.6, 1.05) * (dry ? 0.45 : 1), b: date ? rng.range(0.9, 1.5) : rng.range(0.35, 0.75), w: date ? rng.range(0.42, 0.55) : rng.range(1.15, 1.5), dry }); }
  const make = (full: boolean): Plant => {
    const w = new Soup(), l = new Soup(), step = full ? 0.125 : 1.6, pts: Vec[] = [], r: number[] = [], t0: number[] = [];
    // anillos: cada hoja caída deja un escalón
    for (let y = -0.12, i = 0; y < H; y += step * (full ? rng.range(0.85, 1.15) : 1), i++) { const base = R * (1 + (date ? 0.3 : 1.05) * Math.exp(-Math.max(0, y) / (date ? 0.3 : 0.42)) - (date ? 0 : 0.3) * (y / H) + (date ? 0.42 * Math.exp(-(H - y) / 0.5) : 0.15 * Math.exp(-(H - y) / 0.6))); if (!full) { pts.push(axis(y)); r.push(base); t0.push(0.9); continue; } pts.push(axis(y), axis(y + step * 0.8)); r.push(base * (date ? 1.035 : 1.012), base * (date ? 0.965 : 0.992)); t0.push(1.02, date ? 0.74 : 0.86); }
    pts.push(axis(H + 0.12)); r.push(R * 0.5); t0.push(0.8);
    const c = date ? [0.86, 0.8, 0.72] : [1.02, 0.97, 0.9]; tube(w, pts, (i, a) => r[i] * (1 + (full ? 0.05 * Math.sin(a * 5 + i * 1.3) : 0)), full ? 11 : 6, (i, a) => { const q = t0[i] * (0.9 + 0.12 * Math.sin(a * 3 + i * 2.1)) * clamp(0.62 + pts[i].y * 0.5, 0.62, 1); return [c[0] * q, c[1] * q, c[2] * q]; }, 2);
    // vainas de hojas cortadas bajo la copa
    if (full && date) for (let i = 0; i < 26; i++) { const a = i * 2.39996, y = H - 0.75 + (i / 26) * 0.7, p = axis(y), o = new V(Math.cos(a), 0, Math.sin(a)), q = p.clone().addScaledVector(o, R * 1.1), e = q.clone().addScaledVector(o, 0.13).setY(y + 0.2); tube(w, [q, e], (k) => (k ? 0.03 : 0.065), 4, (k) => (k ? [1.5, 1.25, 0.9] : [0.7, 0.58, 0.45])); }
    fr.forEach((f, i) => { if (!full && i % 2 && i < n * 0.66) return; const g = 0.86 + 0.24 * Math.sin(i * 5.1), tint: [number, number, number] = f.dry ? DRY : [g * (date ? 1 + (i / n) * 0.22 : 1.15), g * (date ? 1.04 : 1.25), g * (date ? 0.95 : 1.15)], from = top.clone(); from.y -= date ? (i / n) * 0.28 : (f.dry ? 0.25 + ((i / n - 0.66) / 0.34) * 1.35 : (i / n) * 0.45);
      if (date) frond(l, from, f.az, f.e, f.l, f.b, f.w * (full ? 1 : 1.35), full ? 7 : 3, tint); else { const p = axis(from.y).addScaledVector(new V(Math.cos(f.az), 0, Math.sin(f.az)), R * 0.7); fan(l, p, f.az, f.dry ? -1.15 + 0.3 * Math.sin(i) : f.e, f.l, f.w * (full ? 1 : 1.25), tint, f.dry ? 0.12 : f.b * 0.5); } });
    return { wood: shade(w), leaves: l.build() };
  };
  return { near: make(true), mid: make(false), far: null };
}

/** Alcorque: marco de piedra y tierra donde el árbol sale de la acera. */
export function treePit(): { frame: THREE.BufferGeometry; soil: THREE.BufferGeometry } {
  const a = 0.62, t = 0.09, bar = (w: number, d: number, x: number, z: number) => new THREE.BoxGeometry(w, 0.1, d).translate(x, -0.02, z);
  const frame = merged([bar(a * 2 + t * 2, t, 0, a + t / 2), bar(a * 2 + t * 2, t, 0, -a - t / 2), bar(t, a * 2, a + t / 2, 0), bar(t, a * 2, -a - t / 2, 0)]), n = frame.attributes.position.count; frame.setAttribute('color', new THREE.BufferAttribute(new Float32Array(n * 3).fill(0.62), 3));
  // tierra algo abombada hacia el tronco
  const soil = new THREE.PlaneGeometry(a * 2, a * 2, 6, 6).rotateX(-Math.PI / 2), p = soil.attributes.position; for (let i = 0; i < p.count; i++) { const d = Math.hypot(p.getX(i), p.getZ(i)); p.setY(i, 0.012 + 0.05 * Math.exp(-d * 3.2) + 0.008 * Math.sin(p.getX(i) * 9 + p.getZ(i) * 7)); } soil.computeVertexNormals(); const uv = soil.attributes.uv; for (let i = 0; i < uv.count; i++) uv.setXY(i, uv.getX(i) * 0.5, uv.getY(i) * 0.5);
  return { frame, soil };
}

/** Coquero de playa: tronco fino que nace torcido y busca la luz, hojas largas que caen y su racimo de cocos. */
export function coqueiro(seed: number): Form {
  const rng = makeRng(seed), H = rng.range(7.6, 10.4), la = rng.range(0, 6.28), lean = rng.range(0.9, 2.3), R = 0.125, n = 27;
  const axis = (y: number) => { const t = clamp(y / H, 0, 1), q = lean * (1 - (1 - t) ** 1.9); return new V(Math.cos(la) * q, y, Math.sin(la) * q); }, top = axis(H);
  const fr = Array.from({ length: n }, (_, i) => { const t = (i + rng.range(-0.6, 0.6)) / n; return { az: i * 2.39996 + rng.range(-0.25, 0.25), e: 1.3 - t * 1.75 + rng.range(-0.12, 0.12), l: rng.range(3.5, 4.5) * (0.74 + 0.32 * Math.sin(clamp(t, 0, 1) * 2.7)), b: rng.range(1.15, 1.85), dry: i > n - 3 }; }), cocos = Array.from({ length: 9 }, () => [rng.range(0, 6.28), rng.range(0.16, 0.34), rng.range(-0.55, -0.22), rng()]);
  const make = (full: boolean): Plant => {
    const w = new Soup(), l = new Soup(), step = full ? 0.34 : 1.7, pts: Vec[] = [], r: number[] = [], t0: number[] = [];
    for (let y = -0.15, i = 0; y < H; y += step, i++) { const b = R * (1 + 1.15 * Math.exp(-Math.max(0, y) / 0.3) - 0.28 * (y / H)); pts.push(axis(y)); r.push(b * (full && i % 2 ? 0.95 : 1.03)); t0.push(full && i % 2 ? 0.78 : 1); }
    pts.push(axis(H + 0.15)); r.push(R * 0.6); t0.push(0.8);
    tube(w, pts, (i) => r[i], full ? 9 : 5, (i, a) => { const q = t0[i] * (0.92 + 0.1 * Math.sin(a * 2 + i * 1.7)) * clamp(0.6 + pts[i].y * 0.5, 0.6, 1); return [1.12 * q, 1.05 * q, 0.95 * q]; }, 1);
    if (full) for (const [a, d, y, c] of cocos) { const p = top.clone().add(new V(Math.cos(a) * d, y, Math.sin(a) * d)), col: [number, number, number] = c < 0.55 ? [0.62, 1.05, 0.3] : [1.5, 1.02, 0.42]; tube(w, [0, 0.07, 0.14, 0.2].map((q) => p.clone().setY(p.y - 0.1 + q)), (i) => [0.05, 0.11, 0.1, 0.02][i], 6, () => col); }
    fr.forEach((f, i) => { if (!full && i % 3 === 2) return; const g = 0.88 + 0.2 * Math.sin(i * 5.1); frond(l, top, f.az, f.e, f.l, f.b, full ? 0.56 : 0.74, full ? 7 : 4, f.dry ? DRY : [g * (0.66 + (i / n) ** 3 * 0.5), g * 0.92, g * 0.55], 0.28); });
    return { wood: shade(w), leaves: l.build() };
  };
  return { near: make(true), mid: make(false), far: null };
}
