/** Mallas del campo: quitamiedos, cultivos, pasarelas, señales, faro, lago y río. */
import * as THREE from 'three';
import { makeRng } from '../core/util';
import { patch } from '../render/materials';
import type { Batcher } from './batch';
import { wooded, type Crop } from './country';
import { frame, hash, toWorld, type P } from './geo';
import { shrub } from './flora';
import * as Kit from './kit';
import type { CityPlan, PropAt } from './plan';
import * as Props from './props';
import { dune, FLOWS, marsh, mesa, POOLS, quarryAt } from './relief';
import * as Tex from './textures';

const C = (h: number) => new THREE.Color(h), V = THREE.Vector3;
type Scatter = (list: PropAt[], g: THREE.BufferGeometry, m: THREE.Material, far: number, cast?: boolean, tints?: number[]) => void;
type Add = (m: THREE.Mesh, far: number) => void;

/** Tarjetas de ramas: centro, eje hacia fuera, ancho y largo. */
function cards(list: { p: THREE.Vector3; u: THREE.Vector3; v: THREE.Vector3; w: number; l: number; k: number }[]): THREE.BufferGeometry {
  const pos: number[] = [], nor: number[] = [], uv: number[] = [], col: number[] = [], idx: number[] = [], q = new V(), n = new V();
  for (const { p, u, v, w, l, k } of list) { const b = pos.length / 3; for (const [a, e] of [[0, -1], [1, -1], [1, 1], [0, 1]]) { q.copy(p).addScaledVector(u, a * l).addScaledVector(v, (e * w) / 2); pos.push(q.x, q.y, q.z); n.set(q.x, 1.4, q.z).normalize(); nor.push(n.x, n.y, n.z); uv.push(a, (e + 1) / 2); const c = k * (0.62 + 0.38 * a); col.push(c, c, c); } idx.push(b, b + 1, b + 2, b, b + 2, b + 3); }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2)); g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3)); g.setIndex(idx); return g;
}
export function pine(seed: number, low = false): { wood: THREE.BufferGeometry; leaves: THREE.BufferGeometry } {
  const rng = makeRng(seed), H = 10.5, L: Parameters<typeof cards>[0] = [], rows = low ? 5 : 12;
  for (let r = 0; r < rows; r++) { const t = r / (rows - 0.4), y = 3.3 + t * (H - 3.4), len = (2.75 * (1 - t) ** 0.85 + 0.35) * (low ? 1.12 : 1), n = low ? 3 : Math.round(7 - t * 3), a0 = rng.range(0, 6.28); for (let i = 0; i < n; i++) { const a = a0 + (i / n) * 6.283 + rng.range(-0.2, 0.2), d = low ? -0.42 : -0.3 - 0.25 * (1 - t) + rng.range(-0.1, 0.1), u = new V(Math.cos(a) * Math.cos(d), Math.sin(d), Math.sin(a) * Math.cos(d)), v = new V(-Math.sin(a), 0, Math.cos(a)).applyAxisAngle(u, rng.range(-0.35, 0.35)); L.push({ p: new V(0, y + (low ? 0.35 : 0), 0), u, v, w: len * (low ? 1.9 : 0.95), l: len, k: 0.62 + 0.45 * t }); } }
  for (const a of [0, 1.57]) L.push({ p: new V(0, H - 1.7, 0), u: new V(0, 1, 0), v: new V(Math.cos(a), 0, Math.sin(a)), w: 0.95, l: 2, k: 1.05 });
  const wood = pineTrunk(H, low, seed); return { wood, leaves: cards(L) };
}
/** Tronco que se ensancha en las raíces y se tuerce un poco, con muñones de ramas secas. */
function pineTrunk(H: number, low: boolean, seed: number): THREE.BufferGeometry {
  const g = new THREE.CylinderGeometry(1, 1, 1, low ? 4 : 9, low ? 1 : 9, true), p = g.attributes.position, c = new Float32Array(p.count * 3);
  for (let i = 0; i < p.count; i++) { const t = (p.getY(i) + 0.5) ** 1.5, y = t * H - 0.3, a = Math.atan2(p.getZ(i), p.getX(i)), h = Math.max(0, y), r = (0.235 - 0.185 * t) * (1 + Math.exp(-h / 0.22) * (0.35 + 0.6 * Math.max(0, Math.cos(a * 5 + seed)) ** 2) + 0.07 * Math.sin(a * 3 + y * 1.7)), k = Math.min(1, 0.55 + h * 0.5); p.setXYZ(i, Math.cos(a) * r + Math.sin(y * 0.5 + seed) * 0.05 * Math.min(1, h), y, Math.sin(a) * r + Math.cos(y * 0.43 + seed) * 0.05 * Math.min(1, h)); c.set([0.98 * k, 0.74 * k, 0.6 * k], i * 3); }
  const uv = g.attributes.uv; for (let i = 0; i < uv.count; i++) uv.setXY(i, uv.getX(i) * 2, uv.getY(i) ** 1.5 * 7); g.setAttribute('color', new THREE.BufferAttribute(c, 3)); g.computeVertexNormals(); return g;
}
/** Pino de lejos: ramas y tronco en una sola malla. */
export function pineFar(): THREE.BufferGeometry {
  const { leaves } = pine(501, true), t = new THREE.PlaneGeometry(0.42, 4).translate(0, 1.6, 0), c = new Float32Array(12); for (let i = 0; i < 4; i++) c.set([0.55, 0.36, 0.3], i * 3); t.setAttribute('color', new THREE.BufferAttribute(c, 3)); const uv = t.attributes.uv; for (let i = 0; i < uv.count; i++) uv.setXY(i, 0.3 + uv.getX(i) * 0.04, 0.49 + uv.getY(i) * 0.02); return Props.merged([leaves, t, t.clone().rotateY(1.57)]);
}
function rock(): THREE.BufferGeometry {
  const g = new THREE.IcosahedronGeometry(1, 2), p = g.attributes.position, v = new V(); for (let i = 0; i < p.count; i++) { v.fromBufferAttribute(p, i); const n = 1 + 0.2 * Math.sin(v.x * 3.1 + v.y * 2.3) + 0.16 * Math.sin(v.z * 4.3 - v.x * 2.7) + 0.08 * Math.sin(v.y * 9 + v.z * 7); v.multiplyScalar(n); p.setXYZ(i, v.x, v.y * 0.72 + 0.2, v.z * 0.86); }
  const uv = g.attributes.uv; for (let i = 0; i < uv.count; i++) uv.setXY(i, uv.getX(i) * 3, uv.getY(i) * 2); g.computeVertexNormals(); return g;
}
const bush = () => shrub(83, 1.05, 1.15, 0.95, 30, 1);
const strip = (w: number, h: number, both: boolean) => { const one = () => { const g = new THREE.PlaneGeometry(w, h).translate(0, h / 2, 0), n = g.attributes.normal; for (let i = 0; i < n.count; i++) n.setXYZ(i, 0, 1, 0); return g; }; return both ? Props.merged([one(), one().rotateY(Math.PI / 2)]) : one(); };

export function wildMeshes(p: CityPlan, B: Batcher, scatter: Scatter, add: Add, rockP: Tex.Pbr, leafMat: THREE.Material, water: THREE.Texture, kit: THREE.Material) {
  const W = p.wild, card = (t: THREE.Texture, a = 0.4) => patch(new THREE.MeshStandardMaterial({ map: t, alphaTest: a, side: THREE.DoubleSide, roughness: 0.85 }), 'foliage');
  guards(p, B); piers(p, B); fields(p, add); jumps(p, B); for (const l of p.wild.lights) lighthouse(l, B); signs(p, B, add);
  const stone = patch(new THREE.MeshStandardMaterial({ map: rockP.map, normalMap: rockP.normalMap, roughness: 0.95, color: 0xd8d2c8 })); scatter(W.rocks, rock(), stone, 420, true);
  scatter(W.bushes, bush(), leafMat, 150, false); scatter(W.reeds, strip(1.7, 1.7, true), card(Tex.cropRow('junco')), 160, false);
  const crop: [Crop, 'trigo' | 'girasol' | 'vid', number, number][] = [['trigo', 'trigo', 3.3, 1.05], ['girasol', 'girasol', 3.3, 1.85], ['vid', 'vid', 2.05, 1.5]];
  for (const [k, t, w, h] of crop) scatter(W.crops[k], strip(w, h, false), card(Tex.cropRow(t)), 190, false);
  const hay = Kit.tint(new THREE.CylinderGeometry(0.75, 0.75, 1.3, 18).rotateZ(Math.PI / 2).translate(0, 0.72, 0), 0xc9a552); scatter(W.hay, hay, kit, 260, true);
  const scope = Props.merged([Kit.tint(new THREE.CylinderGeometry(0.06, 0.1, 1.15, 8).translate(0, 0.57, 0), 0x4a5a66), Kit.tint(new THREE.BoxGeometry(0.34, 0.24, 0.46).translate(0, 1.3, 0), 0x4a5a66), Kit.tint(new THREE.CylinderGeometry(0.06, 0.07, 0.2, 10).rotateX(Math.PI / 2).translate(-0.09, 1.32, 0.3), 0x1a1c1e), Kit.tint(new THREE.CylinderGeometry(0.06, 0.07, 0.2, 10).rotateX(Math.PI / 2).translate(0.09, 1.32, 0.3), 0x1a1c1e)]); scatter(W.scopes, scope, kit, 120, true);
  return fresh(water, add);
}

function guards(p: CityPlan, B: Batcher) {
  const steel = C(0xc3c8cb), post = C(0x8f959a), con = C(0xcac5ba), top = C(0xdfe3e6);
  for (const g of p.wild.guards) {
    const l = Math.hypot(g.b[0] - g.a[0], g.b[2] - g.a[2]), f = frame(g.a[0], g.a[2], Math.atan2(-(g.b[2] - g.a[2]), g.b[0] - g.a[0])); B.frame = f; const y0 = g.a[1], y1 = g.b[1];
    const beam = (m: string, h0: number, h1: number, t0: number, t1: number, col: THREE.Color, k = 1) => { const q = B.get(m, l / 2, 0); q.quad([0, y0 + h0, t0], [l, y1 + h0, t0], [l, y1 + h1, t1], [0, y0 + h1, t1], [0, 0, 1], [0, 0, l * k, 0, l * k, (h1 - h0) * k, 0, (h1 - h0) * k], col); q.quad([l, y1 + h0, -t0], [0, y0 + h0, -t0], [0, y0 + h1, -t1], [l, y1 + h1, -t1], [0, 0, -1], [0, 0, l * k, 0, l * k, (h1 - h0) * k, 0, (h1 - h0) * k], col); q.quad([0, y0 + h1, t1], [l, y1 + h1, t1], [l, y1 + h1, -t1], [0, y0 + h1, -t1], [0, 1, 0], [0, 0, l * k, 0, l * k, 0.1, 0, 0.1], col); };
    if (g.kind === 'valla') { beam('metal', 0.42, 0.56, 0.035, 0.055, steel); beam('metal', 0.56, 0.6, 0.02, 0.02, post); beam('metal', 0.6, 0.76, 0.055, 0.035, steel); for (const t of [0.25, 0.75]) B.get('metal', l / 2, 0).box(l * t - 0.05, y0 + (y1 - y0) * t - 0.9, -0.05, l * t + 0.05, y0 + (y1 - y0) * t + 0.72, 0.05, 1, post, false); }
    else if (g.kind === 'mediana') { beam('concrete', -0.05, 0.26, 0.3, 0.17, con, 1 / 3); beam('concrete', 0.26, 0.85, 0.17, 0.09, con, 1 / 3); }
    else { beam('concrete', -0.1, 0.55, 0.14, 0.14, con, 1 / 3); beam('metal', 0.84, 0.92, 0.04, 0.04, top); for (const t of [0.2, 0.7]) B.get('metal', l / 2, 0).box(l * t - 0.03, y0 + (y1 - y0) * t + 0.5, -0.03, l * t + 0.03, y0 + (y1 - y0) * t + 0.86, 0.03, 1, top, false); }
  }
  B.frame = null;
}
function piers(p: CityPlan, B: Batcher) {
  for (const q of p.wild.piers) {
    B.frame = { ...q.f, y: q.y }; const h = q.w / 2, n = Math.max(1, Math.round(q.l / 0.32)), w = B.get('madera', 0, q.l / 2); for (let i = 0; i < n; i++) { const z = (i * q.l) / n, k = 0.78 + 0.3 * Math.abs(Math.sin(i * 12.9 + q.f.x)); w.box(-h, -0.07, z + 0.015, h, 0, z + q.l / n - 0.015, 0.6, C(0xb59a78).multiplyScalar(k), false); }
    for (const s of [-1, 1]) w.box(s * h - 0.08, -0.28, 0, s * h + 0.08, -0.07, q.l, 0.6, C(0x7d684e)); for (let z = 0.3; z < q.l; z += 3.2) for (const s of [-1, 1]) w.box(s * h - 0.1, -4.5, z - 0.1, s * h + 0.1, q.rail ? 1.08 : 0.42, z + 0.1, 0.6, C(0x6e5a44), false);
    if (q.rail) { const r = (x0: number, z0: number, x1: number, z1: number) => { w.box(x0, 1, z0, x1, 1.08, z1, 0.6, C(0x8d755a), false); w.box(x0, 0.5, z0, x1, 0.56, z1, 0.6, C(0x8d755a), false); }; for (const s of [-1, 1]) r(s * h - 0.05, 0, s * h + 0.05, q.l); r(-h, q.l - 0.05, h, q.l + 0.05); }
  }
  B.frame = null;
}
/** Parcelas pegadas al terreno, con surcos a lo largo de la hilera. */
function fields(p: CityPlan, add: Add) {
  const t = Tex.furrows(), L = p.land, col: Record<Crop, number> = { trigo: 0xd9bc7c, girasol: 0x9a8658, surcos: 0xffffff, vid: 0xc9a77c, pasto: 0xd8cf86 };
  const mats = new Map<Crop, THREE.Material>(); for (const f of p.wild.fields) {
    const U = 4, nx = Math.ceil(f.w / U), nz = Math.ceil(f.d / U), pos: number[] = [], uv: number[] = [], nor: number[] = [], idx: number[] = []; for (let j = 0; j <= nz; j++) for (let i = 0; i <= nx; i++) { const u = -f.w / 2 + (f.w * i) / nx, v = -f.d / 2 + (f.d * j) / nz, [x, z] = toWorld(f.f, u, v), e = i === 0 || j === 0 || i === nx || j === nz; pos.push(x, L.height(x, z) + (e ? -0.1 : 0.09), z); nor.push(0, 1, 0); uv.push(u / 5.6, v / 5.6); if (i < nx && j < nz) { const a = j * (nx + 1) + i, b = a + 1, c = a + nx + 1; idx.push(a, c, b, b, c, c + 1); } }
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2)); g.setIndex(idx); g.computeVertexNormals(); g.computeBoundingSphere();
    let m = mats.get(f.crop); if (!m) mats.set(f.crop, (m = patch(new THREE.MeshStandardMaterial({ map: t, color: col[f.crop], roughness: 1 }), 'soil'))); const q = new THREE.Mesh(g, m); q.receiveShadow = true; q.matrixAutoUpdate = false; add(q, 1000);
  }
}
/** Rampas de tierra con frente de tablones. */
function jumps(p: CityPlan, B: Batcher) {
  for (const k of p.land.kicks) {
    B.frame = { ...frame(k.x, k.z, Math.atan2(k.s, k.c)), y: k.y }; const m = B.get('path', 0, 0), w = B.get('madera', 0, 0), n = 8, y = (t: number) => k.h * t ** 1.35, col = C(0xd2b48c);
    for (let i = 0; i < n; i++) { const a = i / n, b = (i + 1) / n, z0 = a * k.l, z1 = b * k.l; m.quad([-k.w, y(a), z0], [-k.w, y(b), z1], [k.w, y(b), z1], [k.w, y(a), z0], [0, 1, 0], [0, z0 / 3, 0, z1 / 3, k.w / 1.5, z1 / 3, k.w / 1.5, z0 / 3], col); for (const s of [-1, 1]) m.quad([s * k.w, y(a), z0], [s * k.w, y(b), z1], [s * (k.w + 1.1), -0.5, z1], [s * (k.w + 1.1), -0.5, z0], [s * 0.8, 0.6, 0], [z0 / 3, 0, z1 / 3, 0, z1 / 3, 0.7, z0 / 3, 0.7], col); }
    for (let i = 0; i < 9; i++) { const x = -k.w + (i * 2 * k.w) / 9; w.box(x + 0.02, -0.5, k.l - 0.1, x + (2 * k.w) / 9 - 0.02, k.h + 0.03, k.l + 0.04, 0.6, C(i % 2 ? 0xa98a63 : 0x957852), false); }
  }
  B.frame = null;
}
function lighthouse({ x, z, y }: { x: number; z: number; y: number }, B: Batcher) {
  const N = 24; B.frame = { x, z, y, c: 1, s: 0, a: 0 }; const con = B.get('concrete', 0, 0), metal = B.get('metal', 0, 0), warm = B.get('warm', 0, 0);
  const ring = (b: typeof con, y0: number, r0: number, y1: number, r1: number, col: THREE.Color) => { for (let i = 0; i < N; i++) { const a = (i / N) * 6.28319, c = ((i + 1) / N) * 6.28319, q = (t: number, r: number, h: number) => [Math.sin(t) * r, h, Math.cos(t) * r]; b.quad(q(a, r0, y0), q(c, r0, y0), q(c, r1, y1), q(a, r1, y1), [Math.sin((a + c) / 2), 0.05, Math.cos((a + c) / 2)], [(i * 1.2) / 3, y0 / 3, ((i + 1) * 1.2) / 3, y0 / 3, ((i + 1) * 1.2) / 3, y1 / 3, (i * 1.2) / 3, y1 / 3], col); } };
  const R = (h: number) => 3 - h * 0.052; ring(con, -3, 4, 0.5, 4, C(0xb8b2a6)); ring(con, 0.5, 4, 0.5, 0, C(0xb8b2a6)); for (let k = 0; k < 5; k++) ring(con, 0.5 + k * 4.6, R(0.5 + k * 4.6), 0.5 + (k + 1) * 4.6, R(0.5 + (k + 1) * 4.6), C(k % 2 ? 0xb23a2c : 0xf3f0e8));
  ring(con, 23.3, 1.8, 23.5, 3, C(0xe6e2d8)); ring(con, 23.5, 3, 23.8, 3, C(0xe6e2d8)); ring(con, 23.8, 3, 23.8, 0, C(0xd2cdc2)); for (let i = 0; i < 16; i++) { const a = (i / 16) * 6.283; metal.box(Math.sin(a) * 2.85 - 0.03, 23.8, Math.cos(a) * 2.85 - 0.03, Math.sin(a) * 2.85 + 0.03, 24.9, Math.cos(a) * 2.85 + 0.03, 1, C(0x2c2f33), false); } ring(metal, 24.85, 2.88, 24.92, 2.88, C(0x2c2f33));
  ring(warm, 24.2, 1, 26.4, 1, C(0xffffff)); for (let i = 0; i < 8; i++) { const a = (i / 8) * 6.283; metal.box(Math.sin(a) * 1.35 - 0.04, 23.8, Math.cos(a) * 1.35 - 0.04, Math.sin(a) * 1.35 + 0.04, 26.8, Math.cos(a) * 1.35 + 0.04, 1, C(0x2c2f33), false); } ring(metal, 26.8, 1.7, 28.6, 0.05, C(0xa8362a)); metal.box(-1, 0.5, R(1.5) - 0.12, 1, 3, R(1.5) + 0.06, 1, C(0x3a4650), false);
  B.frame = null;
}
function signs(p: CityPlan, B: Batcher, add: Add) {
  for (const s of p.wild.signs) {
    const w = s.big ? 5.6 : 2.7, h = s.big ? 2.4 : 1.05, y0 = s.big ? 2.6 : 1.9; B.frame = { ...s.f, y: s.y }; const m = B.get('metal', 0, 0); for (const u of s.big ? [-2.2, 2.2] : [0]) m.box(u - 0.07, -0.8, -0.14, u + 0.07, y0 + h - 0.1, -0.02, 1, C(0x8d9398), false); m.box(-w / 2, y0, -0.03, w / 2, y0 + h, 0.03, 1, C(0x9aa0a4), false); B.frame = null;
    const t = Tex.roadSign(s.text, s.sub, s.big), q = new THREE.Mesh(new THREE.PlaneGeometry(w, h), patch(new THREE.MeshStandardMaterial({ map: t, emissiveMap: t, emissive: 0xffffff, emissiveIntensity: 0.1, roughness: 0.35 }))); q.position.set(s.f.x + s.f.s * 0.045, s.y + y0 + h / 2, s.f.z + s.f.c * 0.045); q.rotation.y = s.f.a; q.updateMatrix(); q.matrixAutoUpdate = false; q.geometry.applyMatrix4(q.matrix); q.matrix.identity(); add(q, 380);
  }
}
const spots = [[0, 0], [1.6, 0], [-1.6, 0], [0, 1.6], [0, -1.6]];
/** Matas de hierba alrededor de la cámara: siempre las mismas en cada sitio, recolocadas al moverse. */
export function meadow(p: CityPlan, group: THREE.Group): (x: number, z: number, y: number) => void {
  const CELL = 1.45, R = 40, MAX = 2600, L = p.land, g = Props.merged([strip(1.15, 0.5, true)]), m = new THREE.InstancedMesh(g, patch(new THREE.MeshStandardMaterial({ map: Tex.grassBlades(), alphaTest: 0.35, side: THREE.DoubleSide, roughness: 0.9 }), 'foliage'), MAX);
  m.frustumCulled = false; m.receiveShadow = true; m.count = 0; m.layers.set(1); group.add(m); const M = new THREE.Matrix4(), Q = new THREE.Quaternion(), A = new V(), S = new V(), Y = new V(0, 1, 0), c = new THREE.Color(); m.setColorAt(0, c); let lx = 1e9, lz = 1e9;
  return (x, z, y) => {
    if (Math.hypot(x - lx, z - lz) < 8) return; lx = x; lz = z; let n = 0; const near = p.wild.fields.filter((f) => Math.hypot(f.f.x - x, f.f.z - z) < R + (f.w + f.d) / 2);
    const edge = [-60, -30, 0, 30, 60].some((u) => [-60, -30, 0, 30, 60].some((v) => L.inTown(x + u, z + v)));
    if (y - L.height(x, z) < 45) for (let j = Math.floor((z - R) / CELL); j <= (z + R) / CELL; j++) for (let i = Math.floor((x - R) / CELL); i <= (x + R) / CELL && n < MAX; i++) {
      const a = hash(i, j), b = hash(j + 7, i - 3), px = (i + a) * CELL, pz = (j + b) * CELL, d = Math.hypot(px - x, pz - z), k = hash(i + 31, j - 11); if (d > R || k > 0.72) continue;
      if (L.fromRoad(px, pz) < 4 || L.inTown(px, pz) || L.water(px, pz) < 9 || L.coast(px, pz) < 48 || dune(px, pz).k > 0.2 || mesa(px, pz) > 0.5) continue; const h = L.height(px, pz); if (Math.abs(L.height(px + 2, pz) - h) + Math.abs(L.height(px, pz + 2) - h) > 1.1 || wooded(px, pz, h) > 0.45 || quarryAt(px, pz) < 1.12 || marsh(px, pz) > 0.3) continue;
      if (near.some((f) => { const dx = px - f.f.x, dz = pz - f.f.z; return Math.abs(dx * f.f.c - dz * f.f.s) < f.w / 2 && Math.abs(dx * f.f.s + dz * f.f.c) < f.d / 2; })) continue;
      if (L.block(px, pz) || (!edge && L.paved(px, pz)) || (edge && spots.some(([u, v]) => L.paved(px + u, pz + v) || L.block(px + u, pz + v) || L.inTown(px + u, pz + v)))) continue; const s = (0.55 + k * 0.9) * Math.min(1, (R - d) / 9); M.compose(A.set(px, h - 0.04, pz), Q.setFromAxisAngle(Y, a * 6.28), S.set(s, s * (0.8 + b * 0.5), s)); m.setMatrixAt(n, M); m.setColorAt(n++, c.setRGB(1.12 + b * 0.35, 1.2, 0.95 - b * 0.2));
    }
    m.count = n; m.visible = n > 0; m.instanceMatrix.needsUpdate = true; m.instanceColor!.needsUpdate = true;
  };
}
/** Láminas de ríos y lagos; la misma ondulación que el mar, a otra escala. Cada uno con el color de su agua. */
function fresh(normal: THREE.Texture, add: Add): THREE.Texture {
  const t = normal.clone(); t.repeat.set(1, 1); t.needsUpdate = true; const mats = new Map<number, THREE.Material>();
  const water = (tint: number) => { let m = mats.get(tint); if (!m) mats.set(tint, (m = patch(new THREE.MeshStandardMaterial({ color: tint, roughness: 0.09, metalness: 0.12, normalMap: t, normalScale: new THREE.Vector2(0.4, 0.4), transparent: true, opacity: 0.94, polygonOffset: true, polygonOffsetFactor: 1, polygonOffsetUnits: 8 })))); return m; };
  const make = (pos: number[], idx: number[], tint: number, name: string) => { const g = new THREE.BufferGeometry(), n = pos.length / 3, nor = new Float32Array(n * 3), uv = new Float32Array(n * 2); for (let i = 0; i < n; i++) { nor[i * 3 + 1] = 1; uv[i * 2] = pos[i * 3] / 11; uv[i * 2 + 1] = -pos[i * 3 + 2] / 11; } g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('normal', new THREE.BufferAttribute(nor, 3)); g.setAttribute('uv', new THREE.BufferAttribute(uv, 2)); g.setIndex(idx); g.computeBoundingSphere(); const m = new THREE.Mesh(g, water(tint)); m.name = name; m.receiveShadow = true; m.matrixAutoUpdate = false; add(m, 1600); };
  for (const l of POOLS) { const o = l.q.map(([x, z], i) => { const a = l.q[(i + l.q.length - 1) % l.q.length], b = l.q[(i + 1) % l.q.length], d = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1; return new THREE.Vector2(x - ((b[1] - a[1]) / d) * 3, z + ((b[0] - a[0]) / d) * 3); }), pos = o.flatMap((v) => [v.x, l.y - 0.01, v.y]), idx = THREE.ShapeUtils.triangulateShape(o, []).flatMap(([a, b, c]) => ((o[b].x - o[a].x) * (o[c].y - o[a].y) - (o[b].y - o[a].y) * (o[c].x - o[a].x) < 0 ? [a, b, c] : [a, c, b])); make(pos, idx, l.tint, l.name); }
  // un afluente se corta al llegar al cauce en el que desemboca: dos láminas a la misma altura parpadearían
  const under = (k: number, [x, z]: P) => FLOWS.slice(0, k).some((o) => o.pts.some((q) => Math.hypot(q.p[0] - x, q.p[1] - z) < q.w * 0.7));
  for (const [k, f] of FLOWS.entries()) { const cutAt = f.pts.findIndex((q) => under(k, q.p)), river = cutAt < 0 ? f.pts : cutAt < f.pts.length / 2 ? f.pts.slice(f.pts.length - [...f.pts].reverse().findIndex((q) => under(k, q.p))) : f.pts.slice(0, cutAt + 1), n = river.length, C0 = 138; for (let s = 0; s < n - 1; s += C0) { const P: number[] = [], I: number[] = []; for (let i = s; i <= Math.min(n - 1, s + C0); i++) { const a = river[Math.max(0, i - 1)].p, b = river[Math.min(n - 1, i + 1)].p, l = Math.hypot(b[0] - a[0], b[1] - a[1]), tx = (b[0] - a[0]) / l, tz = (b[1] - a[1]) / l, w = river[i].w + 3, q = river[i], y = q.y - 0.02 - 0.05 * k; P.push(q.p[0] + tz * w, y, q.p[1] - tx * w, q.p[0] - tz * w, y, q.p[1] + tx * w); if (i > s) { const v = (i - s) * 2; I.push(v - 2, v - 1, v, v, v - 1, v + 1); } } make(P, I, f.tint, f.name); } }
  return t;
}
