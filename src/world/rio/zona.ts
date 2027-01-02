/**
 * Río, primera línea de Copacabana: qué solares se rehacen, cómo se reparten y por dónde va el paseo.
 * Aquí solo hay datos: el dibujo está en `edificios.ts` y `orla.ts`. El plano general se genera entero, como siempre, y esto
 * sustituye después lo que cae dentro de la zona: así el resto del mapa sale idéntico, pieza a pieza.
 */
import { corcovado, type Corcovado } from './corcovado';
import type { Box } from '../../core/collision';
import { makeRng } from '../../core/util';
import { area, centroid, dist, frame, inside, segDist, signed, toLocal, toWorld, type Frame, type P } from '../geo';
import type { Block, CityPlan, PropAt } from '../plan';
import { ipanema, type Ipanema } from './ipanema';
import { limitePraia } from './limite';
import { praiaNorte } from './praia';

const CURB = 0.15;
/** Suelo de la primera planta: los locales miden 4,75 m y encima va la marquesina. */
export const BASE = 4.97;
/** De suelo a suelo. */
export const PE = 3.05;

export type Familia = 'deco' | 'fita' | 'pastilha' | 'brise' | 'varanda' | 'granito' | 'hotel' | /* Ipanema */ 'lamina' | 'ripado' | 'curvo' | 'portico' | 'painel' | 'jardineira' | 'janelao';
/** Tramo de fachada a la calle: polilínea con la calle a la derecha de quien la recorre de espaldas al edificio. */
export interface Predio {
  /** Contorno en sentido antihorario; `rua[i]` dice si el lado i→i+1 da a la calle. */
  q: P[]; rua: boolean[];
  fam: Familia; n: number; h: number;
  /** Color principal, de detalle y de zócalo. */
  cor: number; cor2: number; cor3: number;
  /** Carpintería: 0 aluminio, 1 blanca, 2 bronce, 3 madera. */
  tom: 0 | 1 | 2 | 3;
  cobertura: 0 | 1 | 2;
  nome: number; seed: number;
  /** Lo que da al mar: punto hacia el que mira la fachada noble. */
  mar: P;
  /** Solo en Ipanema: los lados que dan a un jardín, sin comercio. */
  ipa?: { verde: { a: P; b: P }[]; porta?: P };
}
type Passo = CityPlan['walks'][number];
export interface Rio {
  predios: Predio[];
  /** Manzanas rehechas: fuera edificios, patios y árboles viejos. */
  quadras: Block[];
  /** Isleta de la avenida: conserva su forma y su gente, con el mismo mosaico. */
  ilha: Block | undefined;
  /** Aceras del paseo, encadenadas de sur a norte, con los metros recorridos hasta cada una. */
  orla: { w: Passo; s0: number; s1: number; areia: boolean; ipa?: boolean }[];
  arvores: PropAt[]; coqueiros: PropAt[]; bancos: PropAt[]; barracas: PropAt[]; cadeiras: PropAt[]; mesas: PropAt[];
  /** Farolas que caen en el calçadão. */
  postes: PropAt[];
  quiosques: Frame[]; posto: Frame | null; redes: Frame[];
  /** Calzada que faltaba detrás del tramo cosido. */
  remendo: P[][];
  /** Aparcados de antes del cambio: los reparten al azar más sitios y el orden no puede moverse. */
  carros: CityPlan['parked'];
  /** ¿Lo viejo que cae aquí deja de dibujarse? */
  solar: (x: number, z: number) => boolean;
  quadra: (x: number, z: number) => boolean;
  calcadao: (x: number, z: number) => boolean;
  /** La otra primera línea, con sus propias listas. */
  ipanema: Ipanema;
  /** La cima del Cristo. */
  corcovado: Corcovado;
}

/** Parte un contorno convexo por la recta a→b: primero, el trozo donde cae `ref`. */
export function corta(q: P[], a: P, b: P, ref: P): [P[], P[]] {
  const s = ([x, z]: P) => (b[0] - a[0]) * (z - a[1]) - (b[1] - a[1]) * (x - a[0]), A: P[] = [], B: P[] = [], up = s(ref) > 0;
  q.forEach((v, i) => {
    const w = q[(i + 1) % q.length], d0 = s(v), d1 = s(w); (d0 > 0 === up ? A : B).push(v);
    if (d0 > 0 !== d1 > 0) { const t = d0 / (d0 - d1), c: P = [v[0] + (w[0] - v[0]) * t, v[1] + (w[1] - v[1]) * t]; A.push(c); B.push([...c]); }
  });
  return [A, B];
}
/** Puntos del solar: metros desde el principio del lado `i` y metros hacia dentro. */
const marca = (q: P[]) => (i: number, t: number, d = 0): P => { const a = q[i % q.length], b = q[(i + 1) % q.length], l = dist(a, b), tx = (b[0] - a[0]) / l, tz = (b[1] - a[1]) / l; return [a[0] + tx * t + tz * d, a[1] + tz * t - tx * d]; };
/** Redondea las esquinas que dan a dos calles. */
export function chaflan(q: P[], rua: boolean[], r: number, n: number): { q: P[]; rua: boolean[] } {
  const o: P[] = [], k: boolean[] = [], N = q.length;
  q.forEach((v, i) => {
    const p = q[(i + N - 1) % N], w = q[(i + 1) % N], in_ = rua[(i + N - 1) % N], out = rua[i];
    const a = dist(p, v), b = dist(v, w), ux = (p[0] - v[0]) / a, uz = (p[1] - v[1]) / a, wx = (w[0] - v[0]) / b, wz = (w[1] - v[1]) / b, ang = Math.acos(Math.max(-1, Math.min(1, ux * wx + uz * wz)));
    if (!in_ || !out || r < 0.1 || ang > 2.8) { o.push(v); k.push(out); return; }
    const t = Math.min(r / Math.tan(ang / 2), a * 0.42, b * 0.42), R = t * Math.tan(ang / 2), L = Math.hypot(ux + wx, uz + wz), h = R / Math.sin(ang / 2), c: P = [v[0] + ((ux + wx) / L) * h, v[1] + ((uz + wz) / L) * h];
    const s: P = [v[0] + ux * t, v[1] + uz * t], e: P = [v[0] + wx * t, v[1] + wz * t], a0 = Math.atan2(s[1] - c[1], s[0] - c[0]); let da = Math.atan2(e[1] - c[1], e[0] - c[0]) - a0; while (da > Math.PI) da -= 2 * Math.PI; while (da < -Math.PI) da += 2 * Math.PI;
    for (let j = 0; j <= n; j++) { o.push([c[0] + Math.cos(a0 + (da * j) / n) * R, c[1] + Math.sin(a0 + (da * j) / n) * R]); k.push(j < n ? true : out); }
  });
  return { q: o, rua: k };
}

/** Contorno metido hacia dentro: `m[i]` metros en cada lado. */
export function recuo(q: P[], m: number[]): P[] {
  const n = q.length, ln = q.map((a, i) => { const b = q[(i + 1) % n], l = dist(a, b), tx = (b[0] - a[0]) / l, tz = (b[1] - a[1]) / l; return { x: a[0] + tz * m[i], z: a[1] - tx * m[i], tx, tz }; });
  return ln.map((B, i) => { const A = ln[(i + n - 1) % n], k = A.tx * B.tz - A.tz * B.tx; if (Math.abs(k) < 1e-3) return [B.x, B.z] as P; const t = ((B.x - A.x) * B.tz - (B.z - A.z) * B.tx) / k; return [A.x + A.tx * t, A.z + A.tz * t] as P; });
}

/** Un punto dentro de cada manzana del piloto. */
const QUADRAS: P[] = [[4204, 3252], [4140, 3307], [4117, 3350], [4102, 3392]];
/** Hasta dónde llega el paseo de ondas. */
const PASEO = { x0: 4068, x1: 4250, z0: 3211, z1: 3462 };

type Ficha = Omit<Predio, 'q' | 'rua' | 'h' | 'seed' | 'mar'> & { r?: number };
const f = (fam: Familia, n: number, cor: number, cor2: number, cor3: number, tom: 0 | 1 | 2 | 3, cobertura: 0 | 1 | 2, nome: number, r = 0): Ficha => ({ fam, n, cor, cor2, cor3, tom, cobertura, nome, r });

/** Reparto de cada solar. Cada edificio está decidido a mano: la primera línea es una composición, no un sorteo. */
function solares(k: number, L: P[]): [P[], Ficha][] {
  const m = marca(L), c = corta;
  if (k === 0) { // manzana norte, estrecha: tres edificios de calle a calle
    const i = L.findIndex((v, j) => dist(v, L[(j + 1) % L.length]) > 24 && v[1] > 3270 && v[0] > 4200), a = m(i, 13.5), b = m(i, 27.5), dx = -0.99, dz = 0.02;
    const [sul, resto] = c(L, a, [a[0] + dx * 30, a[1] + dz * 30], [4203, 3270]), [meio, norte] = c(resto, b, [b[0] + dx * 30, b[1] + dz * 30], [4204, 3255]);
    return [[sul, f('fita', 12, 0xf3f0e8, 0x7fa9a6, 0x3b3a38, 0, 2, 0, 3.4)], [meio, f('pastilha', 10, 0xd9c7a4, 0xa9714b, 0x5b4636, 0, 1, 1)], [norte, f('varanda', 13, 0xe9e6de, 0xb9b2a4, 0x46423d, 0, 1, 2)]];
  }
  if (k === 1) { // la manzana grande: tres fachadas al mar y dos detrás
    const [leste, oeste] = c(L, m(0, 0, 14.5), m(0, 40, 14.5), m(0, 24, 4)), ref = m(0, 8, 5);
    const [s, r1] = c(leste, m(0, 18.5), m(0, 18.5, 20), ref), [e2, e3] = c(r1, m(0, 33.5), m(0, 33.5, 20), m(0, 26, 5));
    const [n4, s5] = c(oeste, m(0, 27, 14.5), m(2, 17), m(1, 24, 4));
    return [[s, f('deco', 11, 0xf1e3c4, 0xfaf3e2, 0x3f2f28, 3, 0, 3, 5.2)], [e2, f('fita', 12, 0xf7f5ef, 0xc98b5a, 0x53504b, 2, 2, 4)], [e3, f('brise', 12, 0xe6e2d8, 0x4f7d86, 0x3a3f42, 0, 1, 5)],
      [n4, f('pastilha', 9, 0xbfd0c4, 0xeee9dc, 0x4c5a52, 1, 1, 6)], [s5, f('deco', 5, 0xe9b79a, 0xf7ead8, 0x6a4636, 3, 0, 7, 2.6)]];
  }
  if (k === 2) { // cuatro parcelas de calle a calle; la punta mira a la playa
    const dir = (t: number): [P, P] => { const a = m(0, t); return [a, [m(0, t, 40)[0], m(0, t, 40)[1]]]; }, [p1, x1] = c(L, ...dir(34), m(0, 42, 3)), [p2, x2] = c(x1, ...dir(23), m(0, 28, 3)), [p3, p4] = c(x2, ...dir(11.5), m(0, 17, 3));
    return [[p1, f('granito', 13, 0x8d6a55, 0xe9e4da, 0x2e2724, 2, 2, 8, 2.2)], [p2, f('varanda', 11, 0xe7d9bd, 0x8f9a86, 0x4a3f36, 0, 1, 9)], [p3, f('pastilha', 12, 0xa9c2cf, 0xf2efe6, 0x3d4a52, 0, 1, 10)], [p4, f('deco', 8, 0xf4ead2, 0xd9c39b, 0x4d3a2e, 3, 0, 11, 3)]];
  }
  const [ponta, r1] = c(L, m(1, 24), m(1, 24, 40), m(1, 40, 1)), [p2, p3] = c(r1, m(1, 11.5), m(1, 11.5, 40), m(1, 18, 3)); // la punta entre dos avenidas: el hotel
  return [[ponta, f('hotel', 14, 0xfaf8f3, 0xe7e1d4, 0x2b3236, 2, 1, 12, 4.6)], [p2, f('granito', 11, 0xb7aa98, 0xf4f0e6, 0x3b3530, 0, 1, 13)], [p3, f('brise', 12, 0xefe9dc, 0xb5563c, 0x443c37, 1, 1, 14, 1.2)]];
}

/** Cajas de choque de un contorno: rodajas paralelas a su lado más largo de calle. */
export function cajas(q: P[], rua: boolean[], y1: number): Box[] {
  let i = 0, best = 0; q.forEach((v, k) => { const l = dist(v, q[(k + 1) % q.length]); if (rua[k] && l > best) { best = l; i = k; } });
  const a = q[i], b = q[(i + 1) % q.length], F = frame(a[0], a[1], Math.atan2(-(b[1] - a[1]), b[0] - a[0])), L = q.map(([x, z]) => toLocal(F, x, z)), us = L.map((v) => v[0]), u0 = Math.min(...us), u1 = Math.max(...us), n = Math.ceil((u1 - u0) / 0.8), o: Box[] = [];
  const faixa = (u: number): [number, number] => { let lo = 1e9, hi = -1e9; L.forEach((v, k) => { const w = L[(k + 1) % L.length]; if ((v[0] - u) * (w[0] - u) > 0 || v[0] === w[0]) return; const z = v[1] + ((w[1] - v[1]) * (u - v[0])) / (w[0] - v[0]); lo = Math.min(lo, z); hi = Math.max(hi, z); }); return [lo, hi]; };
  for (let k = 0; k < n; k++) {
    const x0 = u0 + ((u1 - u0) * k) / n, x1 = u0 + ((u1 - u0) * (k + 1)) / n, [z0, z1] = faixa((x0 + x1) / 2), p = o[o.length - 1]; if (z1 - z0 < 0.3) continue;
    if (p && Math.abs(p.z0 - z0) < 0.06 && Math.abs(p.z1 - z1) < 0.06) p.x1 = x1; else o.push({ x0, x1, z0, z1, y0: 0, y1, kind: 'wall', f: F });
  }
  return o;
}

export const centro = (b: Box): P => { const x = (b.x0 + b.x1) / 2, z = (b.z0 + b.z1) / 2; return b.f ? toWorld(b.f, x, z) : [x, z]; };
export const perto = (q: { x0: number; x1: number; z0: number; z1: number }, x: number, z: number) => x > q.x0 && x < q.x1 && z > q.z0 && z < q.z1;

/** Rehace la primera línea de Copacabana sobre el plano ya terminado. */
export function rio(p: CityPlan): Rio {
  const quadras = QUADRAS.map(([x, z]) => p.blocks.find((b) => inside(b.kerb, x, z))!), rng = makeRng(2207);
  const solar = (x: number, z: number) => quadras.some((b) => perto(b, x, z) && signed(b.lot, x, z) < 0.35), quadra = (x: number, z: number) => quadras.some((b) => perto(b, x, z) && inside(b.kerb, x, z));
  // ---- edificios
  const predios: Predio[] = [];
  quadras.forEach((b, k) => {
    const lot = area(b.lot) > 0 ? b.lot : [...b.lot].reverse();
    for (const [q0, { r = 0, ...ficha }] of solares(k, lot)) {
      const q1 = q0.filter((v, i) => dist(v, q0[(i + 1) % q0.length]) > 0.05), rua = q1.map((v, i) => { const w = q1[(i + 1) % q1.length]; return lot.some((a, j) => { const c = lot[(j + 1) % lot.length]; return segDist(v[0], v[1], a, c) < 0.05 && segDist(w[0], w[1], a, c) < 0.05; }); });
      const g = chaflan(q1, rua, r, 6), h = BASE + ficha.n * PE + 0.2, c = centroid(q1);
      predios.push({ ...ficha, ...g, h, seed: predios.length * 37 + 11, mar: [c[0] + 40, c[1] + 18] });
    }
  });
  // ---- paseo: se cose el hueco que quedaba en la esquina y se numeran los metros
  const W = p.walks.filter((w) => perto(PASEO, (w.a[0] + w.c[0]) / 2, (w.a[1] + w.c[1]) / 2) && dist(w.a, w.d) > 9 && w.a[0] > 4068), novo: Passo[] = [];
  const liga = (A: Passo, B: Passo) => { // de A.b–A.c hasta B.a–B.d
    const n = Math.max(1, Math.round(dist(A.b, B.a) / 5)), mix = (u: P, v: P, t: number): P => [u[0] + (v[0] - u[0]) * t, u[1] + (v[1] - u[1]) * t]; A.end1 = B.end0 = false;
    for (let i = 0; i < n; i++) novo.push({ a: mix(A.b, B.a, i / n), b: mix(A.b, B.a, (i + 1) / n), c: mix(A.c, B.d, (i + 1) / n), d: mix(A.c, B.d, i / n), sea: false, end0: false, end1: false });
  };
  const fim = W.filter((w) => w.end1), ini = W.filter((w) => w.end0);
  for (const A of fim) { const B = ini.filter((w) => w !== A).sort((u, v) => dist(u.a, A.b) - dist(v.a, A.b))[0]; if (B && dist(B.a, A.b) < 40) liga(A, B); }
  p.walks.push(...novo); const todos = [...W, ...novo], cadeia: Passo[] = []; let cur = todos.find((w) => !todos.some((v) => v !== w && dist(v.b, w.a) < 0.05));
  while (cur) { cadeia.push(cur); const fimDe: P = cur.b; cur = todos.find((w) => !cadeia.includes(w) && dist(w.a, fimDe) < 0.05); }
  let s = 0; const orla = cadeia.map((w) => { const l = (dist(w.a, w.b) + dist(w.d, w.c)) / 2, x = (w.c[0] + w.d[0]) / 2, z = (w.c[1] + w.d[1]) / 2, m: P = [(w.a[0] + w.b[0]) / 2, (w.a[1] + w.b[1]) / 2], k = 2 / dist(m, [x, z]), y = p.land.height(x + (x - m[0]) * k, z + (z - m[1]) * k); const o = { w, s0: s, s1: s + l, areia: Math.abs(y) < 0.45 }; s += l; return o; });
  const calcadao = (x: number, z: number) => perto(PASEO, x, z) && orla.some(({ w }) => inside([w.a, w.b, w.c, w.d], x, z));
  // donde la arena llega a ras, el paseo se abre a la playa: fuera pretil y barrera
  for (const o of orla) if (o.areia) o.w.sea = false;
  const aberto = (b: Box, l = orla) => b.ghost && b.kind === 'fence' && b.y1 === 30 && b.f && l.some((o) => o.areia && dist([b.f!.x, b.f!.z], o.w.d) < 0.05);
  // ---- lo viejo que estorba
  p.boxes = p.boxes.filter((b) => { const [x, z] = centro(b); return !(solar(x, z) && !(b.kind === 'pole' && !quadras.some((q) => signed(q.lot, x, z) < 0))) && !aberto(b) && !(b.y1 < 2 && calcadao(x, z)); });
  for (const d of predios) p.boxes.push(...cajas(d.q, d.rua, d.h));
  const tira = <T extends { x: number; z: number }>(l: T[], f: (x: number, z: number) => boolean) => { const v = l.filter((a) => f(a.x, a.z)); return [v, l.filter((a) => !f(a.x, a.z))] as const; };
  const arvores = p.trees.filter((t) => quadra(t.x, t.z));
  const poste = (x: number, z: number, r: number, h: number, kind: 'pole' | 'fence' = 'pole') => p.boxes.push({ x0: x - r, x1: x + r, z0: z - r, z1: z + r, y0: -2, y1: h, kind });
  // aparcados sobre el hueco del paseo
  const carros = p.parked, fora = carros.filter((c) => calcadao(c.x, c.z)); p.parked = p.parked.filter((c) => !calcadao(c.x, c.z));
  p.boxes = p.boxes.filter((b) => !fora.some((c) => dist(centro(b), [c.x, c.z]) < 0.6));
  for (const k of ['doors', 'shutters', 'lamps', 'acs', 'dumpsters'] as const) p.alley[k] = tira(p.alley[k], solar)[1];
  // ---- mobiliario del paseo, contado en metros desde el extremo sur
  const em = (m: number, d: number): { x: number; z: number; a: number } | null => { const o = orla.find((q) => m >= q.s0 && m < q.s1); if (!o) return null; const t = (m - o.s0) / (o.s1 - o.s0), k = d / 11, { a, b, c, d: e } = o.w, i: P = [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t], f: P = [e[0] + (c[0] - e[0]) * t, e[1] + (c[1] - e[1]) * t]; return { x: i[0] + (f[0] - i[0]) * k, z: i[1] + (f[1] - i[1]) * k, a: Math.atan2(f[0] - i[0], f[1] - i[1]) }; };
  const [velhas, palmas] = tira(p.palms, calcadao); p.palms = palmas; p.benches = tira(p.benches, calcadao)[1];
  const R: Rio = { predios, quadras, ilha: p.blocks[145], orla, arvores, coqueiros: [], bancos: [], barracas: [], cadeiras: [], mesas: [], postes: [], quiosques: [], posto: null, redes: [], remendo: novo.map(({ a, b, c, d }) => { const ux = a[0] - d[0], uz = a[1] - d[1], l = Math.hypot(ux, uz), k = 17 / l, e = 0.3; return [b, a, [a[0] + ux * k + (a[0] - b[0]) * e, a[1] + uz * k + (a[1] - b[1]) * e], [b[0] + (b[0] - c[0]) * (17 / dist(b, c)) + (b[0] - a[0]) * e, b[1] + (b[1] - c[1]) * (17 / dist(b, c)) + (b[1] - a[1]) * e]] as P[]; }), carros, solar, quadra, calcadao, ipanema: null!, corcovado: null! };
  const Lt = s, coco = (x: number, z: number, y: number, k = 1) => R.coqueiros.push({ x, z, y, r: rng.range(0, 6.28), s: k * rng.range(0.86, 1.16) });
  for (const v of velhas) coco(v.x, v.z, CURB);
  // dónde va cada cosa: los quioscos frente a la playa abierta, el posto entre los dos
  const ab = orla.filter((o) => o.areia), m0 = ab.length ? ab[0].s0 : 0, m1 = ab.length ? ab[ab.length - 1].s1 : Lt, ocupa: P[] = [];
  const planta = (m: number, d: number) => { const q = em(m, d); return q ? { ...frame(q.x, q.z, q.a), y: CURB } : null; };
  for (const t of [0.27, 0.74]) { const q = planta(m0 + (m1 - m0) * t, 7.3); if (q) { R.quiosques.push(q); ocupa.push([m0 + (m1 - m0) * t, 9]); } }
  { const o = em(m0 + (m1 - m0) * 0.5, 14.5); if (o) { R.posto = { ...frame(o.x, o.z, o.a), y: p.land.height(o.x, o.z) }; ocupa.push([m0 + (m1 - m0) * 0.5, 6]); } }
  const livre = (m: number, g = 0) => ocupa.every(([a, r]) => Math.abs(m - a) > r + g);
  for (let m = 5; m < Lt - 4; m += 12.5) { // bancos mirando al mar y cocoteros en parejas desiguales
    if (livre(m, 2)) { const q = em(m, 9.1); if (q) { R.bancos.push({ x: q.x, z: q.z, y: CURB, r: q.a, s: 1 }); poste(q.x, q.z, 0.45, CURB + 0.85, 'fence'); } }
  }
  for (let m = 9, i = 0; m < Lt - 6; m += rng.range(8.5, 13), i++) { const d = i % 3 ? 2.5 : 10.1, q = em(m, d); if (!q || !livre(m, -2) || R.coqueiros.some((c) => Math.hypot(c.x - q.x, c.z - q.z) < 4.2) || R.bancos.some((c) => Math.hypot(c.x - q.x, c.z - q.z) < 1.4) || p.lamps.some((c) => Math.hypot(c.x - q.x, c.z - q.z) < 1.3)) continue; coco(q.x, q.z, CURB); poste(q.x, q.z, 0.2, 6); }
  for (const q of R.quiosques) { p.boxes.push({ f: q, x0: -3.1, x1: 3.1, z0: -1.5, z1: 1.5, y0: 0, y1: 3.4, kind: 'wall' }); for (const [x, z, a] of [[-6.1, -0.6, 0.2], [-5.4, 2, 1.1], [6, -0.5, 0.7], [5.6, 2.1, 2.1], [-2, 3.1, 0.4], [2.2, 3, 1.7]] as const) { const [wx, wz] = toWorld(q, x, z); R.mesas.push({ x: wx, z: wz, y: CURB, r: q.a + a, s: 1 }); poste(wx, wz, 0.4, CURB + 0.75, 'fence'); } }
  if (R.posto) p.boxes.push({ f: R.posto, x0: -2.6, x1: 2.6, z0: -2, z1: 2, y0: -1, y1: 7, kind: 'wall' });
  // ---- playa: corros de sombrillas, redes de vóley y cocoteros sueltos en la arena
  const L = p.land, seco = (x: number, z: number, m: number) => { const y = L.height(x, z); return y > -0.75 && y < 0.6 && L.fromRoad(x, z) > 8 && !calcadao(x, z) && L.coast(x, z) > m; };
  const livreAreia = (x: number, z: number, r: number) => [...R.barracas, ...p.parasols].every((q) => Math.hypot(q.x - x, q.z - z) > r) && R.redes.every((q) => Math.hypot(q.x - x, q.z - z) > r + 8) && (!R.posto || Math.hypot(R.posto.x - x, R.posto.z - z) > r + 4);
  p.parasols = p.parasols.filter((q) => !(perto(PASEO, q.x, q.z) && q.z > 3330));
  for (const [t, d] of [[0.16, 24], [0.9, 25]] as const) { const q = em(m0 + (m1 - m0) * t, 11); if (!q) continue; const x = q.x + Math.sin(q.a) * (d - 11), z = q.z + Math.cos(q.a) * (d - 11); if (Math.abs(L.height(x, z)) > 0.7) continue; const a = q.a + Math.PI / 2, g = { ...frame(x, z, a), y: L.height(x, z) }; R.redes.push(g); for (const k of [-4.6, 4.6]) { const [px, pz] = toWorld(g, k, 0); poste(px, pz, 0.08, 2.6); } }
  for (let i = 0; i < 900 && R.barracas.length < 46; i++) {
    const q = em(rng.range(m0 - 8, m1 + 8), 11); if (!q) continue; const d = rng.range(5, 34), x = q.x + Math.sin(q.a) * d + rng.range(-1, 1), z = q.z + Math.cos(q.a) * d, y = L.height(x, z); if (!(y > -0.5 && y < 0.5) || calcadao(x, z) || L.fromRoad(x, z) < 11 || !livreAreia(x, z, rng.chance(0.55) ? 3 : 5.2)) continue;
    const r = rng.range(0, 6.28); R.barracas.push({ x, z, y, r, s: rng.range(0.92, 1.08) });
    for (let c = 0, n = rng.int(1, 3); c < n; c++) { const a = q.a + (c - (n - 1) / 2) * 0.8 + rng.range(-0.15, 0.15), cx = x + Math.sin(a) * 1.25, cz = z + Math.cos(a) * 1.25; R.cadeiras.push({ x: cx, z: cz, y: L.height(cx, cz), r: a, s: 1 }); }
  }
  for (let i = 0, n = 0; i < 300 && n < 9; i++) { const q = em(rng.range(m0, m1), 11); if (!q) continue; const d = rng.range(2.5, 7), x = q.x + Math.sin(q.a) * d, z = q.z + Math.cos(q.a) * d; if (!seco(x, z, 0) && Math.abs(L.height(x, z)) > 0.5) continue; if (!livreAreia(x, z, 2.5) || R.coqueiros.some((c) => Math.hypot(c.x - x, c.z - z) < 5)) continue; coco(x, z, L.height(x, z) - 0.05, 1.05); poste(x, z, 0.2, 6); n++; }
  p.footSpots = p.footSpots.filter((q) => !(solar(q.x, q.z) && q.kind !== 'paseo')).map((q) => (calcadao(q.x, q.z) && p.boxes.some((b) => b.y1 < 9 && dist(centro(b), [q.x, q.z]) < 1) ? { ...q, x: q.x + 1.2 } : q));
  R.postes = p.lamps.filter((q) => calcadao(q.x, q.z));
  praiaNorte(p, R, (l) => { p.boxes = p.boxes.filter((b) => !aberto(b, l)); });
  limitePraia(p, R);
  R.ipanema = ipanema(p, R); R.predios = [...R.predios, ...R.ipanema.predios];
  R.corcovado = corcovado(p);
  return R;
}
