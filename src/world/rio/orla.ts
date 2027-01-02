/** La orla de Copacabana: calçadão de ondas, quioscos, puesto de salvamento, redes de vóley, sombrillas y cocoteros. */
import * as THREE from 'three';
import type { Batcher } from '../batch';
import { frame, toWorld, type Frame, type P } from '../geo';
import { merged } from '../props';
import { C, Corrida, Lado } from './fachadas';
import { GRADAS } from './ipanema';
import { MALHA, NOMES, NOMES_IPA, ONDA } from './texturas';
import type { Rio } from './zona';

const CURB = 0.15, BRANCO = C(0xf4f1ea);
type Geo = THREE.BufferGeometry;
const pinta = (g: Geo, h: number) => { const c = new THREE.Color(h), n = g.attributes.position.count, a = new Float32Array(n * 3); for (let i = 0; i < n; i++) c.toArray(a, i * 3); g.setAttribute('color', new THREE.BufferAttribute(a, 3)); return g; };
const cx = (h: number, w: number, a: number, d: number, x: number, y: number, z: number, rx = 0, ry = 0) => { const g = new THREE.BoxGeometry(w, a, d); if (rx) g.rotateX(rx); if (ry) g.rotateY(ry); return pinta(g.translate(x, y, z), h); };
const cil = (h: number, r0: number, r1: number, a: number, x: number, y: number, z: number, s = 8) => pinta(new THREE.CylinderGeometry(r0, r1, a, s).translate(x, y, z), h);

/** El pavimento: la onda sigue los metros recorridos, así que dobla con la bahía sin cortarse. */
export function calcadao(R: Rio, B: Batcher) {
  // un dedo por debajo de la calzada buena: solo asoma donde no la había
  R.remendo.forEach((q, i) => B.get('lot', q[0][0], q[0][1]).poly(q, -0.022 - (i % 2) * 0.002, 1 / 9, C(0xffffff)));
  const faixa = (w: Rio['orla'][number]['w'], t0: number, t1: number, k: 0 | 1): P => { const [i, o] = k ? [w.b, w.c] : [w.a, w.d], t = (k ? t1 : t0) / 11; return [i[0] + (o[0] - i[0]) * t, i[1] + (o[1] - i[1]) * t]; };
  for (const { w, s0, s1, areia, ipa } of R.orla) {
    if (ipa) continue;
    const q = (mat: string, t0: number, t1: number, y: number, uv: (s: number, t: number) => [number, number], c: THREE.Color) => { const a = faixa(w, t0, t0, 0), b = faixa(w, t0, t0, 1), cc = faixa(w, t1, t1, 1), d = faixa(w, t1, t1, 0); B.frame = null; B.get(mat, a[0], a[1]).quad([d[0], y, d[1]], [cc[0], y, cc[1]], [b[0], y, b[1]], [a[0], y, a[1]], [0, 1, 0], [...uv(s0, t1), ...uv(s1, t1), ...uv(s1, t0), ...uv(s0, t0)], c); };
    q('ondas', 0.42, 10.62, CURB, (s, t) => [s / ONDA[0], t / ONDA[1]], C(0xffffff)); const lis = (s: number, t: number): [number, number] => [s / 2.4, t / 2.4];
    q('pedra', 0, 0.42, CURB, lis, C(0xd8d3c8)); q('pedra', 10.62, 11, CURB, lis, C(0xd8d3c8));
    if (areia) { const l = new Lado(B, w.d, w.c); l.caixa('reboco', 0, l.L, -0.35, CURB + 0.02, -0.06, 0.16, C(0xe6e1d5), true, false); }
  }
}

/** Losa de canto redondo: la cubierta de los quioscos. */
function laje(B: Batcher, f: Frame, rx: number, rz: number, y0: number, y1: number, mat: string, c: THREE.Color) {
  const n = 28, q: P[] = Array.from({ length: n }, (_, i) => { const a = -(i / n) * Math.PI * 2, e = 0.55, s = Math.sin(a), k = Math.cos(a); return toWorld(f, Math.sign(k) * Math.abs(k) ** e * rx, Math.sign(s) * Math.abs(s) ** e * rz); });
  new Corrida(B, [...q, q[0]]).faixa(mat, c, -0.3, 0, y0, y1, { topo: false, base: false, testas: false }); B.frame = null; B.get(mat, f.x, f.z).poly(q, y1, 0.3, c);
  const m = B.get(mat, f.x, f.z), i = m.pos.length / 3; for (const [x, z] of q) { m.pos.push(x, y0, z); m.nor.push(0, -1, 0); m.uv.push(x * 0.3, z * 0.3); m.col.push(c.r * 0.9, c.g * 0.9, c.b * 0.9); } for (let k = 1; k < n - 1; k++) m.idx.push(i, i + k + 1, i + k);
}

function quiosque(B: Batcher, f: Frame, k: number) {
  const y = CURB, W = new Lado(B, toWorld(f, -3.1, 1.5), toWorld(f, 3.1, 1.5)), T = new Lado(B, toWorld(f, 3.1, -1.5), toWorld(f, -3.1, -1.5)), E = new Lado(B, toWorld(f, 3.1, 1.5), toWorld(f, 3.1, -1.5)), O = new Lado(B, toWorld(f, -3.1, -1.5), toWorld(f, -3.1, 1.5)), MAD = C(0xb07b4c), INOX = C(0xc9cdcf);
  laje(B, { ...f }, 5.6, 4.1, y, y + 0.13, 'madera', C(0xa88560));
  for (const l of [W, T, E, O]) { l.muro('madera', 0, l.L, y + 0.13, y + 1.12, 0, MAD); l.caixa('pedra', -0.14, l.L + 0.14, y + 1.12, y + 1.2, -0.3, 0.3, C(0xefe9dd)); l.muro('reboco', 0, l.L, y + 2.6, y + 3.1, 0, BRANCO); l.vidro(0.1, l.L - 0.1, y + 1.2, y + 2.6, -0.05, 7, 1, 0.03 + k * 0.01); for (const u of [0.05, l.L - 0.05]) l.caixa('metal', u - 0.05, u + 0.05, y + 1.2, y + 2.6, -0.06, 0.04, INOX); }
  for (const l of [W, T]) l.letra('letraluz', l.L / 2, y + 2.66, 0.02, 4.4, 0.38, k ? 18 : 17, C(0xffffff)); for (const l of [W, T]) l.muro('reboco', 0.02, l.L - 0.02, y + 2.6, y + 3.1, 0.008, C(k ? 0x1f7a5c : 0x2a6f95));
  // pies inclinados y cubierta volada de dos hojas
  for (const [x, z] of [[-4.5, 2.7], [4.5, 2.7], [-4.5, -2.7], [4.5, -2.7]]) { const g = new THREE.CylinderGeometry(0.07, 0.07, 3.1, 10), m = new THREE.Matrix4().makeRotationFromEuler(new THREE.Euler(z > 0 ? -0.1 : 0.1, 0, x > 0 ? 0.12 : -0.12)).setPosition(x, 1.65, z); B.frame = f; B.get('metal', 0, 0).add(g, m, C(0xf0eee8)); }
  laje(B, f, 5.5, 3.9, y + 3.12, y + 3.34, 'reboco', BRANCO); laje(B, f, 3.9, 2.5, y + 3.34, y + 3.62, 'reboco', C(0xe9e4d8));
  B.frame = f; B.get('warm', 0, 0).box(-2.6, 3.22, 1.9, 2.6, 3.26, 2.1, 1, BRANCO); B.frame = null;
}

/** Puesto de salvamento: torre blanca de hormigón con la cabina volada hacia el agua. */
function posto(B: Batcher, f: Frame, o = { c: C(0x2f6f92), posto: 16, guarda: 19, n: NOMES.length, metal: 'metal' }) {
  const L = (x0: number, z0: number, x1: number, z1: number) => new Lado(B, toWorld(f, x0, z0), toWorld(f, x1, z1)), caixa = (x0: number, x1: number, z0: number, z1: number, y0: number, y1: number, mat: string, c: THREE.Color) => { B.frame = f; B.get(mat, 0, 0).box(x0, y0, z0, x1, y1, z1, 0.33, c); };
  caixa(-2.2, 2.2, -1.7, 1.5, -1.5, 2.9, 'reboco', BRANCO); caixa(-2.24, 2.24, -1.74, 1.54, -1.5, 1.1, 'pastilha', o.c); caixa(-2.9, 2.9, -2.1, 2.7, 2.9, 3.15, 'reboco', BRANCO);
  caixa(-1.9, 1.9, -1.6, 1.5, 3.15, 4.05, 'reboco', BRANCO); caixa(-2.6, 2.6, -2.2, 2.6, 5.35, 5.6, 'reboco', BRANCO); caixa(-0.9, 0.9, -1.7, -0.5, 5.6, 6.9, 'reboco', BRANCO);
  for (const l of [L(-1.9, 1.5, 1.9, 1.5), L(1.9, -1.6, -1.9, -1.6), L(1.9, 1.5, 1.9, -1.6), L(-1.9, -1.6, -1.9, 1.5)]) { l.vidro(0, l.L, 4.05, 5.35, 0, 2, 1, 0.07); }
  for (const l of [L(-2.9, 2.7, 2.9, 2.7), L(2.9, 2.7, 2.9, -2.1), L(-2.9, -2.1, -2.9, 2.7)]) { l.muro('rail', 0, l.L, 3.15, 4.1, -0.05, C(0xe9eef0)); }
  const t = L(2.2, -1.7, -2.2, -1.7), m = L(-2.2, 1.5, 2.2, 1.5), v = L(0.9, -1.7, -0.9, -1.7); for (const l of [t, m]) { l.letra('letra', l.L / 2, 1.65, 0.03, 3.9, 0.95, o.posto, C(0xc8261e), o.n); } v.letra('letra', 0.9, 6.0, 0.03, 1.75, 0.4, o.guarda, C(0xc8261e), o.n); t.vidro(0.4, 1.3, -0.4, 1.0, 0.06, 7, 0, 0.5); t.vidro(3.1, 4, -0.4, 1.0, 0.06, 7, 0, 0.6);
  B.frame = f; const met = B.get(o.metal, 0, 0); met.add(new THREE.CylinderGeometry(0.035, 0.05, 4.2, 8), new THREE.Matrix4().makeTranslation(2.1, 7.6, 1.9), C(0xe6e8ea)); met.box(2.14, 9, 1.88, 3.3, 9.6, 1.91, 1, C(0xd8231f)); B.frame = null;
}

export function construcoes(R: Rio, B: Batcher) {
  R.quiosques.forEach((f, k) => quiosque(B, f, k)); if (R.posto) posto(B, R.posto);
  detalhes(R, B);
  for (const f of R.redes) { B.frame = f; const m = B.get('metal', 0, 0); for (const x of [-4.6, 4.6]) m.add(new THREE.CylinderGeometry(0.05, 0.06, 3.2, 8), new THREE.Matrix4().makeTranslation(x, 1, 0), C(0x3b6ea5)); const r = B.get('rede', 0, 0); r.wall(-4.55, 0, 4.55, 0, 1.45, 2.43, 0, 0, 23, 2.5, BRANCO); const fita = B.get('reboco', 0, 0); fita.box(-4.55, 2.4, -0.02, 4.55, 2.47, 0.02, 1, C(0xf0d23c)); for (const [x0, x1, z0, z1] of [[-4, 4, -8, -7.95], [-4, 4, 7.95, 8], [-4, -3.95, -8, 8], [3.95, 4, -8, 8]]) fita.box(x0, -0.12, z0, x1, 0.035, z1, 1, C(0x2b64b0), false); B.frame = null; }
}

/** Vida menuda del paseo. Todo cuelga de algo que ya estaba o no levanta un palmo: no hay colisiones nuevas. */
function detalhes(R: Rio, B: Batcher) {
  const M = (x: number, y: number, z: number, rx = 0, ry = 0, rz = 0, s = 1) => new THREE.Matrix4().compose(new THREE.Vector3(x, y, z), new THREE.Quaternion().setFromEuler(new THREE.Euler(rx, ry, rz)), new THREE.Vector3(s, s, s));
  // papeleras naranjas abrazadas a las farolas
  for (const a of R.postes) { B.frame = { ...frame(a.x, a.z, a.r), y: CURB }; const m = B.get('reboco+', 0, 0), l = C(0xe06a1c); m.add(new THREE.CylinderGeometry(0.19, 0.15, 0.52, 12), M(0, 0.98, -0.27), l); m.add(new THREE.CylinderGeometry(0.2, 0.2, 0.05, 12), M(0, 1.26, -0.27), C(0xb9500f)); B.get('metal+', 0, 0).box(-0.03, 0.8, -0.14, 0.03, 1.2, -0.06, 1, C(0x3a3d40)); }
  R.quiosques.forEach((f, k) => {
    // pizarra con la carta en los dos costados
    for (const [a, b] of [[toWorld(f, 3.1, 1.5), toWorld(f, 3.1, -1.5)], [toWorld(f, -3.1, -1.5), toWorld(f, -3.1, 1.5)]] as [P, P][]) { const l = new Lado(B, a, b), u = l.L / 2; l.caixa('madera', u - 0.95, u + 0.95, CURB + 1.24, CURB + 2.52, -0.03, 0.05, C(0x8a5c36)); l.muro('reboco', u - 0.88, u + 0.88, CURB + 1.3, CURB + 2.46, 0.056, C(0x1d2a26)); [20, 21, 22, 23, 24].forEach((i, n) => l.letra('letra', u, CURB + 2.2 - n * 0.215, 0.062, n ? 1.66 : 1.5, n ? 0.17 : 0.2, i, C(n ? 0xf3ecd8 : 0xf2c14a))); }
    B.frame = f; const v = B.get('reboco+', 0, 0), coco = new THREE.SphereGeometry(0.1, 8, 6);
    for (let i = 0; i < 14; i++) v.add(coco, M(-2.5 + (i % 5) * 0.2 + (i > 9 ? 0.1 : 0) + k * 3.4, CURB + 1.3 + (i > 9 ? 0.16 : 0), 1.52 + (i > 9 ? 0 : Math.floor(i / 5) * 0.19 - 0.1)), C([0x5f8f38, 0x6f9a3c, 0x4f7d31][i % 3]));
    // guirnalda de bombillas bajo el vuelo de la cubierta
    const w = B.get('warm', 0, 0); for (let i = 0; i < 30; i++) { const a = (i / 30) * 6.283, s = Math.sin(a), c = Math.cos(a), x = Math.sign(c) * Math.abs(c) ** 0.55 * 5.1, z = Math.sign(s) * Math.abs(s) ** 0.55 * 3.55, y = 3.06 - (i % 3 ? 0.07 : 0); w.box(x - 0.035, y, z - 0.035, x + 0.035, y + 0.08, z + 0.035, 1, BRANCO); }
  });
  if (R.posto) { // ducha y tablas, pegadas a los costados del puesto
    B.frame = R.posto; const m = B.get('metal+', 0, 0), v = B.get('reboco+', 0, 0), A = C(0xc9cfd2); m.add(new THREE.CylinderGeometry(0.045, 0.045, 2.3, 8), M(2.42, 1.15, 0.5), A); m.box(2.36, 2.24, 0.1, 2.48, 2.3, 0.9, 1, A); for (const z of [0.15, 0.85]) m.add(new THREE.CylinderGeometry(0.1, 0.05, 0.07, 10), M(2.42, 2.2, z), A); v.box(2.24, 0, -0.1, 2.62, 0.06, 1.1, 1, C(0xd9d5ca));
    const t = new THREE.SphereGeometry(1, 14, 10).scale(0.03, 1.08, 0.26); [0xf2c230, 0xf4f1ea, 0x1f8a9a].forEach((c, i) => v.add(t, M(-2.42, 1.02, -1 + i * 0.68, 0, 0, -0.12), C(c)));
  }
  // cangas y balones en la arena, junto a las sombrillas
  R.barracas.forEach((a, i) => { if (i % 3) return; const r = a.r + 2.1, x = a.x + Math.sin(r) * 2.1, z = a.z + Math.cos(r) * 2.1, [c1, c2] = [[0x1f8f86, 0xf3e6c4], [0xd8452f, 0xf6efe0], [0x2f5fa8, 0xf2c94c], [0xc8447a, 0xf7ead2]][(i / 3) % 4]; B.frame = { ...frame(x, z, r), y: a.y }; const v = B.get('reboco+', 0, 0); for (let k = 0; k < 7; k++) v.box(-0.5 + k / 7, -0.06, -0.85, -0.5 + (k + 1) / 7, 0.03, 0.85, 1, C(k % 2 ? c2 : c1), false); if (i % 9 === 0) v.add(new THREE.SphereGeometry(0.11, 10, 8), M(1.1, 0.11, 0.5), C(0xf5f4ef)); });
  B.frame = null;
}

// ---------------------------------------------------------------- Ipanema

const PEDRA = C(0xd8d3c8), gira = (x: number, y: number, z: number, rx = 0, ry = 0, rz = 0) => new THREE.Matrix4().makeRotationFromEuler(new THREE.Euler(rx, ry, rz)).setPosition(x, y, z);
/** Paseo de mosaico geométrico, sus gradas hasta la arena y la acera de las cuatro manzanas. */
function calcadaoIpanema(R: Rio, B: Batcher) {
  const I = R.ipanema, k = 1 / MALHA; I.remendo.forEach((q, i) => B.get('lot', q[0][0], q[0][1]).poly(q, -0.022 - (i % 2) * 0.002, 1 / 9, C(0xffffff)));
  for (const { w, s0, s1 } of I.orla) {
    const at = (t: number): [P, P] => [[w.a[0] + (w.d[0] - w.a[0]) * t / 11, w.a[1] + (w.d[1] - w.a[1]) * t / 11], [w.b[0] + (w.c[0] - w.b[0]) * t / 11, w.b[1] + (w.c[1] - w.b[1]) * t / 11]];
    const q = (mat: string, t0: number, t1: number, e: number, c: THREE.Color) => { const [a, b] = at(t0), [d, cc] = at(t1); B.frame = null; B.get(mat, a[0], a[1]).quad([d[0], CURB, d[1]], [cc[0], CURB, cc[1]], [b[0], CURB, b[1]], [a[0], CURB, a[1]], [0, 1, 0], [s0 * e, t1 * e, s1 * e, t1 * e, s1 * e, t0 * e, s0 * e, t0 * e], c); };
    q('malha', 0.42, 10.55, k, C(0xffffff)); q('pedra', 0, 0.42, 1 / 2.4, PEDRA); q('pedra', 10.55, 11, 1 / 2.4, PEDRA);
    const l = new Lado(B, w.d, w.c); let v0 = 0.03, y0 = CURB + 0.004; l.m('pedra').flat(-0.01, -0.02, l.L + 0.01, v0, y0, 1 / 2.4, PEDRA); GRADAS.forEach(([y, v], i) => { l.muro('reboco', -0.01, l.L + 0.01, y, y0, v0, C(0xddd6c6)); l.m('reboco').flat(-0.01, v0, l.L + 0.01, v, y, 1 / 3, C(0xe9e3d5)); v0 = v; y0 = y; if (i === GRADAS.length - 1) l.muro('reboco', -0.01, l.L + 0.01, -2.4, y, v, C(0xddd6c6)); });
  }
  const fim = I.orla[I.orla.length - 1].w, ini = I.orla[0].w; for (const [p, q, s] of [[fim.b, fim.c, 1], [ini.a, ini.d, -1]] as [P, P, number][]) { const l = s > 0 ? new Lado(B, q, p) : new Lado(B, p, q), lado = s > 0 ? -1 : 1; GRADAS.forEach(([y, v]) => { const m = l.m('reboco'); if (lado < 0) m.wall(-v, 0, 0, 0, -2.4, y, 0, 0, v / 3, 1, C(0xddd6c6)); else m.wall(l.L, 0, l.L + v, 0, -2.4, y, 0, 0, v / 3, 1, C(0xddd6c6)); }); }
  // la junta con el paseo vecino: una banda de granito, para que los dos dibujos no se toquen
  B.frame = null; const t = new Lado(B, fim.c, fim.b); t.m('pedra').flat(0.42, -0.5, t.L - 0.3, 0, CURB + 0.006, 1 / 2.4, C(0xbdb5a6));
  for (const { kerb, lot } of I.aceras) { const g = [...kerb, ...lot], V2 = (q: P[]) => q.map(([x, z]) => new THREE.Vector2(x, z)), m = B.get('malha', kerb[0][0], kerb[0][1]), i = m.pos.length / 3; for (const [x, z] of g) { m.pos.push(x, CURB + 0.012, z); m.nor.push(0, 1, 0); m.uv.push(x * k, -z * k); m.col.push(1, 1, 1); } for (const [a, b, c] of THREE.ShapeUtils.triangulateShape(V2(kerb), [V2(lot)])) { const up = (g[b][0] - g[a][0]) * (g[c][1] - g[a][1]) - (g[b][1] - g[a][1]) * (g[c][0] - g[a][0]) < 0; m.idx.push(i + a, i + (up ? b : c), i + (up ? c : b)); } }
}

/** Quiosco de Ipanema: caja de listones, barra corrida y una cubierta plana que se dobla hacia arriba por los dos lados. */
function quiosqueIpanema(B: Batcher, f: Frame, k: number) {
  const y = CURB, MAD = C(0xb5a795, 1.25), W = new Lado(B, toWorld(f, -3.1, 1.5), toWorld(f, 3.1, 1.5)), T = new Lado(B, toWorld(f, 3.1, -1.5), toWorld(f, -3.1, -1.5)), E = new Lado(B, toWorld(f, 3.1, 1.5), toWorld(f, 3.1, -1.5)), O = new Lado(B, toWorld(f, -3.1, -1.5), toWorld(f, -3.1, 1.5)), COR = C(k ? 0x6a2f6b : 0x1e6f8a), n = NOMES_IPA.length;
  for (const l of [W, T, E, O]) {
    for (let u = 0; u < l.L - 0.02; u += 0.21) l.muro('madera', u, Math.min(l.L, u + 0.19), y, y + 1.06, u % 0.42 < 0.2 ? 0.02 : 0, MAD); l.muro('reboco', 0, l.L, y, y + 1.06, -0.02, C(0x3c2c20)); l.caixa('pedra', -0.2, l.L + 0.2, y + 1.06, y + 1.13, -0.3, 0.38, C(0xf3eee4)); l.vidro(0.1, l.L - 0.1, y + 1.13, y + 2.5, -0.08, 7, 1, 0.04); l.muro('reboco', 0, l.L, y + 2.5, y + 3.05, 0, COR);
    for (const u of [0.05, l.L - 0.05]) l.caixa('reboco', u - 0.05, u + 0.05, y + 1.13, y + 2.5, -0.08, 0.03, BRANCO);
  }
  for (const l of [W, T]) l.letra('letraluz', l.L / 2, y + 2.58, 0.02, 4.4, 0.4, 15 + k, C(0xffffff), n);
  for (const l of [E, O]) { const u = l.L / 2; l.caixa('madera', u - 0.95, u + 0.95, y + 1.24, y + 2.46, -0.03, 0.05, C(0x8a5c36)); l.muro('reboco', u - 0.88, u + 0.88, y + 1.3, y + 2.4, 0.056, C(0x1d2a26)); [17, 18, 19, 20, 21].forEach((i, j) => l.letra('letra', u, y + 2.14 - j * 0.205, 0.062, j ? 1.66 : 1.4, j ? 0.17 : 0.2, i, C(j ? 0xf3ecd8 : 0x8fd6c4), n)); }
  B.frame = f; const m = B.get('reboco', 0, 0), pl = (x0: number, x1: number, y0: number, y1: number) => { const Z = 3.3, e = 0.2, c = C(0xfaf7f0), [nx, ny] = [-(y1 - y0), x1 - x0].map((v) => v / Math.hypot(x1 - x0, y1 - y0)); m.quad([x0, y0 + e, Z], [x1, y1 + e, Z], [x1, y1 + e, -Z], [x0, y0 + e, -Z], [nx, ny, 0], [0, 0, 1, 0, 1, 2, 0, 2], c); B.get('madera', 0, 0).quad([x0, y0, -Z], [x1, y1, -Z], [x1, y1, Z], [x0, y0, Z], [-nx, -ny, 0], [0, 0, 2, 0, 2, 4, 0, 4], MAD); m.quad([x0, y0, Z], [x1, y1, Z], [x1, y1 + e, Z], [x0, y0 + e, Z], [0, 0, 1], [0, 0, 1, 0, 1, 0.1, 0, 0.1], c); m.quad([x1, y1, -Z], [x0, y0, -Z], [x0, y0 + e, -Z], [x1, y1 + e, -Z], [0, 0, -1], [0, 0, 1, 0, 1, 0.1, 0, 0.1], c); };
  pl(-5.3, 0, y + 3.75, y + 3.06); pl(0, 5.3, y + 3.06, y + 3.75); m.wall(5.3, 3.3, 5.3, -3.3, y + 3.75, y + 3.95, 0, 0, 2, 0.1, C(0xfaf7f0)); m.wall(-5.3, -3.3, -5.3, 3.3, y + 3.75, y + 3.95, 0, 0, 2, 0.1, C(0xfaf7f0));
  const p = B.get('aco', 0, 0), g = new THREE.CylinderGeometry(0.055, 0.055, 3.5, 8); for (const x of [-4.4, 4.4]) for (const z of [-2.4, 2.4]) p.add(g, gira(x, y + 1.75, z, 0, 0, x > 0 ? -0.06 : 0.06), C(0xf0eee8)); B.get('warm', 0, 0).box(-2.9, y + 3.0, 1.7, 2.9, y + 3.04, 1.85, 1, BRANCO); B.get('warm', 0, 0).box(-2.9, y + 3.0, -1.85, 2.9, y + 3.04, -1.7, 1, BRANCO);
  const v = B.get('reboco+', 0, 0), fruta = new THREE.SphereGeometry(0.095, 8, 6); for (let i = 0; i < 15; i++) v.add(fruta, gira(-2.6 + (i % 5) * 0.19 + k * 3.9, y + 1.22 + (i > 9 ? 0.15 : 0), 1.66 - Math.floor((i % 10) / 5) * 0.19), C([0xe39a2d, 0x6f9a3c, 0xd9662e][i % 3])); B.frame = null;
}

export function orlaIpanema(R: Rio, B: Batcher) {
  const I = R.ipanema; calcadaoIpanema(R, B); I.quiosques.forEach((f, k) => quiosqueIpanema(B, f, k)); posto(B, I.posto, { c: C(0xd9762b), posto: 13, guarda: 14, n: NOMES_IPA.length, metal: 'aco' });
  const W = C(0xf0eee8), haste = new THREE.CylinderGeometry(0.06, 0.1, 7.4, 10), A = C(0xc9cfd2);
  // farola de dos brazos: el alto alumbra la calle y el bajo, el paseo
  for (const f of I.candeeiros) { B.frame = f; const m = B.get('aco', 0, 0), w = B.get('warm', 0, 0); m.add(haste, gira(0, 3.7, 0), W); m.box(-0.07, 7.25, -2.1, 0.07, 7.36, 0.1, 1, W); m.box(-0.06, 4.7, -0.1, 0.06, 4.79, 1.5, 1, W); w.box(-0.14, 7.2, -2.15, 0.14, 7.25, -1.35, 1, BRANCO); w.box(-0.12, 4.65, 0.85, 0.12, 4.7, 1.5, 1, BRANCO); const v = B.get('reboco+', 0, 0); v.add(new THREE.CylinderGeometry(0.19, 0.15, 0.52, 12), gira(0, 0.98, 0.27), C(0xe06a1c)); v.add(new THREE.CylinderGeometry(0.2, 0.2, 0.05, 12), gira(0, 1.26, 0.27), C(0xb9500f)); }
  for (const f of I.duchas) { B.frame = f; const m = B.get('metal+', 0, 0); m.add(new THREE.CylinderGeometry(0.05, 0.05, 2.35, 8), gira(0, 1.18, 0), A); m.box(-0.45, 2.3, -0.03, 0.45, 2.36, 0.03, 1, A); for (const x of [-0.42, 0.42]) m.add(new THREE.CylinderGeometry(0.1, 0.05, 0.07, 10), gira(x, 2.27, 0), A); }
  { // hilera de bicicletas de alquiler en su anclaje
    B.frame = I.bicicletas; const m = B.get('metal+', 0, 0), aro = new THREE.TorusGeometry(0.33, 0.022, 5, 18), t = (x: number, a: [number, number], b: [number, number], c: THREE.Color) => { const l = Math.hypot(b[0] - a[0], b[1] - a[1]); m.add(new THREE.CylinderGeometry(0.02, 0.02, l, 6), gira(x, (a[1] + b[1]) / 2, (a[0] + b[0]) / 2, Math.atan2(b[0] - a[0], b[1] - a[1])), c); }; m.box(-3.3, 0, -0.95, 3.3, 0.09, -0.75, 1, C(0x6d7376));
    for (let i = 0; i < 7; i++) { const x = -2.9 + i * 0.96, c = C(0xe8692a), N = C(0x25282a); for (const z of [-0.52, 0.52]) m.add(aro, gira(x, 0.35, z, 0, Math.PI / 2), N); t(x, [-0.52, 0.35], [-0.18, 0.82], c); t(x, [-0.18, 0.82], [0.38, 0.84], c); t(x, [0.38, 0.9], [0.52, 0.35], c); t(x, [-0.05, 0.33], [0.38, 0.8], c); t(x, [-0.52, 0.35], [-0.05, 0.33], c); t(x, [-0.05, 0.33], [-0.22, 0.95], c); m.box(x - 0.07, 0.94, -0.36, x + 0.07, 1, -0.1, 1, N); m.box(x - 0.27, 0.99, 0.36, x + 0.27, 1.02, 0.4, 1, N); m.box(x - 0.04, 0.05, -0.9, x + 0.04, 0.7, -0.82, 1, W); }
  }
  for (const { f, fitas } of I.redes) { B.frame = f; const m = B.get('aco', 0, 0); for (const x of [-4.6, 4.6]) m.add(new THREE.CylinderGeometry(0.05, 0.06, 3.6, 8), gira(x, 0.8, 0), C(0xe2b23a)); const v = B.get('reboco+', 0, 0); for (const s of [1, -1]) { for (let x = -4.5; x < 4.55; x += 0.3) v.wall(s * (x - 0.011), 0, s * (x + 0.011), 0, 1.45, 2.43, 0, 0, 0, 0, BRANCO); for (let y = 1.45; y < 2.4; y += 0.19) v.wall(s * -4.55, 0, s * 4.55, 0, y, y + 0.022, 0, 0, 0, 0, BRANCO); } B.get('reboco', 0, 0).box(-4.55, 2.4, -0.02, 4.55, 2.47, 0.02, 1, C(0xe8692a)); B.frame = null; for (const t of fitas) for (let i = 1; i < t.length; i++) { const a = t[i - 1], b = t[i], l = Math.hypot(b[0] - a[0], b[2] - a[2]), x = (-(b[2] - a[2]) / l) * 0.035, z = ((b[0] - a[0]) / l) * 0.035; B.get('reboco+', a[0], a[2]).quad([a[0] + x, a[1] + 0.03, a[2] + z], [b[0] + x, b[1] + 0.03, b[2] + z], [b[0] - x, b[1] + 0.03, b[2] - z], [a[0] - x, a[1] + 0.03, a[2] - z], [0, 1, 0], [0, 0, 0, 0, 0, 0, 0, 0], C(0xe8692a)); } }
  // pareos y una tabla clavada en la arena de vez en cuando
  const tab = new THREE.SphereGeometry(1, 12, 8).scale(0.24, 1.05, 0.03); I.barracas.forEach((a, i) => { if (i % 3) return; const r = a.r + 2.1, [c1, c2] = [[0x23302f, 0xf3ead6], [0xd9762b, 0xf6efe0], [0x1e6f8a, 0xe9dcb4]][(i / 3) % 3], F = { ...frame(a.x + Math.sin(r) * 2, a.z + Math.cos(r) * 2, r), y: a.y }; B.frame = F; const v = B.get('reboco+', 0, 0); v.box(-0.5, -0.06, -0.85, 0.5, 0.03, 0.85, 1, C(c2), false); for (let k = 0; k < 4; k++) v.box(-0.4, 0.03, -0.75 + k * 0.4, 0.4, 0.036, -0.55 + k * 0.4, 1, C(c1), false); if (i % 9 === 0) v.add(tab, gira(1.3, 0.75, 0.3, 0.12, 0.5), C([0xf2c230, 0xf4f1ea, 0x1f8a9a][(i / 9) % 3])); });
  B.frame = null;
}

/** Mesa de quiosco con su sombrilla, cuatro sillas y dos cocos. Lona aparte, para teñirla. */
export function mesa(): { resto: Geo; lona: Geo } {
  const q: Geo[] = [cil(0xf1efe9, 0.42, 0.42, 0.04, 0, 0.74, 0, 16), cil(0xd8d6d0, 0.04, 0.04, 0.74, 0, 0.37, 0), cil(0xd8d6d0, 0.26, 0.3, 0.04, 0, 0.03, 0, 12), cil(0xe6e6e2, 0.025, 0.025, 2.5, 0, 1.25, 0, 6)];
  for (let k = 0; k < 4; k++) { const a = (k / 4) * 6.283 + 0.5, x = Math.sin(a) * 0.82, z = Math.cos(a) * 0.82, g = [cx(0xf4f3ef, 0.44, 0.04, 0.44, 0, 0.44, 0), cx(0xf4f3ef, 0.44, 0.42, 0.035, 0, 0.68, 0.21, -0.14), ...[-0.19, 0.19].flatMap((i) => [-0.19, 0.19].map((j) => cx(0xe2e1dc, 0.035, 0.44, 0.035, i, 0.22, j)))]; for (const s of g) q.push(s.rotateY(a).translate(x, 0, z)); }
  for (const [x, z] of [[0.15, 0.1], [-0.18, -0.12]]) q.push(pinta(new THREE.SphereGeometry(0.085, 8, 6).translate(x, 0.83, z), 0x5d8a35), cx(0xf5f5f0, 0.008, 0.16, 0.008, x + 0.02, 0.95, z, 0.2));
  return { resto: merged(q), lona: guarda(1.35, 2.42, 0.42) };
}
/** Lona de sombrilla en gajos; los impares se dejan blancos. */
function guarda(R: number, y: number, h: number, pares = false): Geo {
  const n = 8, q: Geo[] = []; for (let i = 0; i < n; i++) { const a = (i / n) * 6.283, b = ((i + 1) / n) * 6.283, g = new THREE.BufferGeometry(), P = (t: number, r: number, yy: number) => [Math.cos(t) * r, yy, Math.sin(t) * r], A = P(a, R, y - h), D = P(b, R, y - h), M = P(a, R * 0.55, y - h * 0.34), N = P(b, R * 0.55, y - h * 0.34), T = [0, y, 0], F = P(a, R * 1.0, y - h - 0.13), H = P(b, R * 1.0, y - h - 0.13); g.setAttribute('position', new THREE.Float32BufferAttribute([...T, ...N, ...M, ...M, ...N, ...D, ...M, ...D, ...A, ...A, ...D, ...H, ...A, ...H, ...F], 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(new Array(30).fill(0), 2)); g.computeVertexNormals(); if (!pares || i % 2 === 0) q.push(pinta(g, 0xffffff)); }
  return merged(q);
}
export function barraca(): { resto: Geo; lona: Geo } { const inteira = guarda(1.15, 2.05, 0.4), clara = guarda(1.153, 2.053, 0.4, true); return { lona: inteira, resto: merged([pinta(clara, 0xf6f2e6), cil(0xe8e6e0, 0.022, 0.022, 2.3, 0, 0.9, 0, 6), pinta(new THREE.BoxGeometry(0.9, 0.012, 1.7).translate(0.9, 0.012, 0.3), 0xd9c9a4)]) }; }
/** Silla de playa: tubo de aluminio y lona. */
export function cadeira(): { resto: Geo; lona: Geo } {
  const t = 0xcdd1d3, q: Geo[] = []; for (const s of [-0.26, 0.26]) q.push(cx(t, 0.025, 0.025, 0.62, s, 0.22, 0.05, 0.12), cx(t, 0.025, 0.72, 0.025, s, 0.5, -0.32, -0.42), cx(t, 0.025, 0.3, 0.025, s, 0.13, 0.3, 0.3), cx(t, 0.025, 0.3, 0.025, s, 0.12, -0.18, -0.5), cx(0xe7e4dc, 0.045, 0.025, 0.42, s, 0.45, -0.05));
  return { resto: merged(q), lona: merged([cx(0xffffff, 0.5, 0.015, 0.5, 0, 0.225, 0.05, 0.12), cx(0xffffff, 0.5, 0.62, 0.015, 0, 0.52, -0.33, -0.42)]) };
}
/** Aire acondicionado de ventana en su ménsula: lo justo para leerse desde la calle. */
export function arCondicionado(): Geo { return merged([cx(0xe2dfd6, 0.68, 0.46, 0.4, 0, 0.23, 0.2), cx(0x55585a, 0.34, 0.34, 0.01, -0.12, 0.23, 0.405), cx(0x8a8d8e, 0.16, 0.34, 0.01, 0.2, 0.23, 0.405), cx(0x8d8a82, 0.6, 0.03, 0.36, 0, -0.02, 0.18)]); }
export function antena(): Geo { const q = [cil(0x9aa0a3, 0.022, 0.03, 3.6, 0, 1.8, 0, 5)]; for (let i = 0; i < 6; i++) q.push(cx(0xb2b7ba, 1.1 - i * 0.13, 0.014, 0.014, 0, 3.45, -0.55 + i * 0.22)); q.push(cx(0xb2b7ba, 0.016, 0.016, 1.4, 0, 3.45, 0)); return merged(q); }
