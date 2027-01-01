/** Traza las ciudades: celdas de Voronoi con tramas distintas por barrio y avenidas curvas. Brasília va aparte, con arcos y radios. */
import { area, centroid, clip, dist, inside, resample, round, segDist, shrink, smooth, type P } from './geo';
import { hash } from './geo';
import { BRASILIA, BSB, type BlockKind, type Town, type Zone } from './map';
import { ashore } from './land';
import type { Edge, Network } from './network';

export interface Block {
  id: number; type: BlockKind;
  /** Bordillo (con esquinas redondeadas) y contorno interior de la acera. */
  kerb: P[]; lot: P[];
  /** Lados rectos del bordillo, sin redondear. */
  sharp: P[];
  x0: number; z0: number; x1: number; z1: number;
  /** Ancho de la acera. */
  walk: number;
  /** Ciudad a la que pertenece (las isletas de carretera, a ninguna). */
  town?: Town;
  /** Isleta de rotonda. */
  isle?: boolean;
}

const WIDTH = { st: 13.4, av: 20.4, pe: 15.2, old: 9.4, round: 12.4 };
interface Cell { v: number[]; type: BlockKind; rnd: boolean }

export function makeBlock(id: number, type: BlockKind, sharp: P[], walk: number): Block {
  const kerb = round(sharp, 4), lot = shrink(sharp, () => walk), xs = kerb.map((p) => p[0]), zs = kerb.map((p) => p[1]);
  return { id, type, kerb, lot, sharp, walk, x0: Math.min(...xs), x1: Math.max(...xs), z0: Math.min(...zs), z1: Math.max(...zs) };
}

export function buildTown(net: Network, T: Town, blocks: Block[], typ: (x: number, z: number, t: BlockKind, r: number) => BlockKind) {
  const outline = resample(smooth(T.out, true, 10).concat([T.out[0]]), 34).slice(0, -1), O = area(outline) > 0 ? outline : outline.reverse();
  const R = (a: number, b: number) => hash(a + T.seed * 13.7, b - T.seed * 5.1), av = T.av.map((p) => smooth(p, false, 12)), avS = T.av.map((p) => resample(smooth(p, false, 12), 6));
  const S: { p: P; t?: BlockKind; rnd?: boolean }[] = [];
  const far = (q: Zone, x: number, z: number) => Math.hypot(q.c[0] - x, q.c[1] - z) / (q.w ?? 1), zone = (x: number, z: number): Zone => T.zones.reduce((a, b) => (far(b, x, z) < far(a, x, z) ? b : a));
  const add = (x: number, z: number, m: number) => { if (!inside(O, x, z) || T.set?.some((q) => Math.hypot(q.p[0] - x, q.p[1] - z) < q.r) || S.some((q) => (q.p[0] - x) ** 2 + (q.p[1] - z) ** 2 < m * m)) return; S.push({ p: [x, z] }); };
  for (const r of T.round ?? []) S.push({ p: r, t: 'Z', rnd: true });
  for (const q of T.set ?? []) S.push({ p: q.p, t: q.t });
  for (const p of avS) {
    const q = resample(p, zone(p[0][0], p[0][1]).s * 0.98);
    for (let i = 0; i < q.length - 1; i++) { const x = (q[i][0] + q[i + 1][0]) / 2, z = (q[i][1] + q[i + 1][1]) / 2, l = dist(q[i], q[i + 1]) || 1, nx = -(q[i + 1][1] - q[i][1]) / l, nz = (q[i + 1][0] - q[i][0]) / l, o = zone(x, z).s * 0.46; for (const e of [-1, 1]) add(x + nx * o * e, z + nz * o * e, o * 1.45); }
  }
  const nearAv = (x: number, z: number, r: number) => avS.some((p) => p.some((q) => (q[0] - x) ** 2 + (q[1] - z) ** 2 < r * r));
  for (const q of T.zones) {
    const put = (x: number, z: number) => { if (zone(x, z) === q && !nearAv(x, z, q.s * 0.38)) add(x, z, q.s * 0.74); };
    if (q.k === 'polar') for (let r = q.r0 ?? q.s * 1.1, k = 0; r < 900; r += q.s * 0.98, k++) { const n = Math.max(5, Math.round((6.283 * r) / (q.s * 1.12))), ph = R(k, 3) * 6; for (let i = 0; i < n; i++) { const a = ((i + ph + (R(i, k) - 0.5) * 0.25) / n) * 6.283, w = r + (R(k, i) - 0.5) * q.s * 0.15; put(q.o![0] + Math.cos(a) * w, q.o![1] + Math.sin(a) * w); } }
    else { const c = Math.cos(q.a!), e = Math.sin(q.a!), J = q.k === 'jit' ? 0.7 : 0.12; for (let i = -9; i < 10; i++) for (let j = -9; j < 10; j++) { const u = (i + (q.k === 'brick' && j & 1 ? 0.5 : 0) + (R(i, j) - 0.5) * J) * q.s * 1.12, v = (j + (R(j, i + 40) - 0.5) * J) * q.s * 0.92, b = u * u * 0.0009 * (q.k === 'brick' ? 1 : 0); put(q.c[0] + c * u - e * (v + b), q.c[1] + e * u + c * (v + b)); } }
  }

  // ---- celdas
  const all = S.map((s) => s.p), V: P[] = [], hashV = new Map<string, number[]>();
  const vid = (p: P) => { const i = Math.round(p[0] / 3), j = Math.round(p[1] / 3); for (let a = -1; a < 2; a++) for (let b = -1; b < 2; b++) for (const k of hashV.get(`${i + a},${j + b}`) ?? []) if (dist(V[k], p) < 1.6) return k; V.push(p); const key = `${i},${j}`; hashV.has(key) ? hashV.get(key)!.push(V.length - 1) : hashV.set(key, [V.length - 1]); return V.length - 1; };
  let cells: Cell[] = [];
  S.forEach((s, i) => {
    let q = O;
    for (const o of all.map((p, k) => [p, k, (p[0] - s.p[0]) ** 2 + (p[1] - s.p[1]) ** 2] as const).filter((o) => o[1] !== i && o[2] < 300 * 300).sort((a, b) => a[2] - b[2])) {
      const nx = o[0][0] - s.p[0], nz = o[0][1] - s.p[1]; q = clip(q, nx, nz, ((o[0][0] + s.p[0]) * nx + (o[0][1] + s.p[1]) * nz) / 2); if (q.length < 3) break;
    }
    if (q.length >= 3) cells.push({ v: q.map(vid), type: s.t ?? typ(s.p[0], s.p[1], zone(s.p[0], s.p[1]).t, R(i, 77)), rnd: !!s.rnd });
  });
  const tidy = () => { for (const c of cells) c.v = c.v.filter((k, i) => k !== c.v[(i + 1) % c.v.length]); cells = cells.filter((c) => new Set(c.v).size > 2); };
  /** Mete en cada lado los cruces de los vecinos que caen encima. */
  const split = () => { const used = [...new Set(cells.flatMap((c) => c.v))]; for (const c of cells) { const o: number[] = []; c.v.forEach((a, i) => { const b = c.v[(i + 1) % c.v.length], A = V[a], B = V[b], l = dist(A, B); o.push(a); const on = used.filter((k) => k !== a && k !== b && !c.v.includes(k) && segDist(V[k][0], V[k][1], A, B) < 1.5).map((k) => [dist(A, V[k]), k]).filter(([d]) => d < l).sort((x, y) => x[0] - y[0]); for (const [, k] of on) o.push(k); }); c.v = o; } };
  tidy(); split();
  // junta los cruces demasiado próximos
  const min = (p: P) => (zone(p[0], p[1]).t === 'O' ? 20 : 27);
  for (let guard = 0; guard < 4000; guard++) {
    let best = 1e9, x = -1, y = -1;
    for (const c of cells) for (let i = 0; i < c.v.length; i++) { const a = c.v[i], b = c.v[(i + 1) % c.v.length], l = dist(V[a], V[b]) / min(V[a]); if (l < 1 && l < best) { best = l; x = a; y = b; } }
    if (x < 0) break;
    { const rim = (k: number) => +(O.some((p, i) => segDist(V[k][0], V[k][1], p, O[(i + 1) % O.length]) < 1)); const [rx, ry] = [rim(x), rim(y)], t = rx === ry ? 0.5 : rx ? 0 : 1; V[x] = [V[x][0] + (V[y][0] - V[x][0]) * t, V[x][1] + (V[y][1] - V[x][1]) * t]; }
    for (const c of cells) c.v = c.v.map((k) => (k === y ? x : k)); tidy();
  }
  // rotondas: sus cruces, sobre una circunferencia
  const arcs = new Map<string, P[]>(), ringKeys = new Map<string, [number, number]>();
  for (const c of cells) if (c.rnd) {
    const m = centroid(c.v.map((k) => V[k])), r = Math.max(30, c.v.reduce((s, k) => s + dist(V[k], m), 0) / c.v.length);
    for (const k of c.v) { const d = dist(V[k], m) || 1; V[k] = [m[0] + ((V[k][0] - m[0]) / d) * r, m[1] + ((V[k][1] - m[1]) / d) * r]; }
    if (area(c.v.map((k) => V[k])) < 0) c.v.reverse();
    c.v.forEach((a, i) => { const b = c.v[(i + 1) % c.v.length], p0 = Math.atan2(V[a][1] - m[1], V[a][0] - m[0]); let d = Math.atan2(V[b][1] - m[1], V[b][0] - m[0]) - p0; while (d > 0) d -= 2 * Math.PI; const n = Math.max(3, Math.ceil(-d / 0.16)); arcs.set(key(a, b), Array.from({ length: n + 1 }, (_, k): P => [m[0] + Math.cos(p0 + (d * k) / n) * r, m[1] + Math.sin(p0 + (d * k) / n) * r])); ringKeys.set(key(a, b), [a, b]); });
  }
  // ---- avenidas
  const adj = links(tally(cells));
  const avenue = new Set<string>(), near = (p: P) => [...adj.keys()].reduce((x, y) => (dist(V[y], p) < dist(V[x], p) ? y : x));
  av.forEach((line, li) => {
    const pts = avS[li], dev = (p: P) => pts.reduce((m, q) => Math.min(m, dist(p, q)), 1e9), loop = dist(pts[0], pts[pts.length - 1]) < 2, stops = (loop ? [0, 0.25, 0.5, 0.75, 1] : [0, 0.5, 1]).map((t) => near(pts[Math.round(t * (pts.length - 1))])); void line;
    for (let q = 0; q < stops.length - 1; q++) {
      const D = new Map<number, number>([[stops[q], 0]]), from = new Map<number, number>(), open = new Set([stops[q]]), done = new Set<number>();
      while (open.size) { const n = [...open].reduce((a, b) => (D.get(b)! < D.get(a)! ? b : a)); open.delete(n); done.add(n); if (n === stops[q + 1]) break; for (const m of adj.get(n)!) { if (done.has(m)) continue; const mid: P = [(V[n][0] + V[m][0]) / 2, (V[n][1] + V[m][1]) / 2], d = D.get(n)! + dist(V[n], V[m]) * (1 + (dev(mid) / 11) ** 2); if (d < (D.get(m) ?? 1e9)) { D.set(m, d); from.set(m, n); open.add(m); } } }
      for (let n = stops[q + 1]; from.has(n) && n !== stops[q]; n = from.get(n)!) avenue.add(key(n, from.get(n)!));
    }
  });
  const width = (k: string, a: number, b: number, n: number): Partial<Edge> & { w: number } => {
    const m: P = [(V[a][0] + V[b][0]) / 2, (V[a][1] + V[b][1]) / 2], z = zone(m[0], m[1]);
    if (ringKeys.has(k)) return { w: WIDTH.round, lanes: 1, oneway: true, kind: 'avenida' };
    if (T.small && n === 1) return { w: 11, lanes: 1, out: { side: 1, w: 3 } };
    if (T.small && avenue.has(k)) return { w: WIDTH.st, lanes: 1, parking: true };
    if (avenue.has(k)) return { w: WIDTH.av, lanes: 2, parking: true, kind: 'avenida' };
    if (n === 1) { return { w: WIDTH.pe, lanes: 2, kind: 'avenida', out: { side: 1, w: T.front && ashore(m[0], m[1]) < 110 ? 11 : 4 } }; }
    if (z.t === 'O') return { w: WIDTH.old, lanes: 1 };
    return { w: WIDTH.st, lanes: 1, parking: z.t !== 'I' };
  };
  layout(net, T, blocks, V, cells, width, arcs, ringKeys); return O;
}

const key = (a: number, b: number) => (a < b ? `${a}-${b}` : `${b}-${a}`);
/** Tramos entre celdas y a cuántas toca cada uno. */
const tally = (cells: Cell[]) => { const E = new Map<string, { a: number; b: number; n: number }>(); for (const c of cells) c.v.forEach((a, i) => { const b = c.v[(i + 1) % c.v.length], k = key(a, b), e = E.get(k); if (e) e.n++; else E.set(k, { a, b, n: 1 }); }); return E; };
const links = (E: ReturnType<typeof tally>) => { const adj = new Map<number, number[]>(); for (const e of E.values()) for (const [a, b] of [[e.a, e.b], [e.b, e.a]]) adj.has(a) ? adj.get(a)!.push(b) : adj.set(a, [b]); return adj; };

/** Convierte las celdas en manzanas y sus lados en calles de la red. */
function layout(net: Network, T: Town, blocks: Block[], V: P[], cells: Cell[], width: (k: string, a: number, b: number, n: number) => Partial<Edge> & { w: number }, arcs = new Map<string, P[]>(), ringKeys = new Map<string, [number, number]>()) {
  const E = tally(cells), adj = links(E), spec = new Map([...E].map(([k, e]) => [k, width(k, e.a, e.b, e.n)]));

  // ---- manzanas
  for (const c of cells) {
    let v = c.v; if (area(v.map((k) => V[k])) < 0) v = v.slice().reverse();
    const pts: P[] = [], d: number[] = [];
    v.forEach((a, i) => { const b = v[(i + 1) % v.length], k = key(a, b), w = spec.get(k)!.w / 2, arc = arcs.get(k); let q: P[] = [V[a], V[b]]; if (arc) q = dist(arc[0], V[a]) < 0.01 ? arc : arc.slice().reverse(); for (let s = 0; s < q.length - 1; s++) { pts.push(q[s]); d.push(w); } });
    const sharp = shrink(pts, (i) => d[i]); if (sharp.length < 3 || area(sharp) < 60) continue;
    const old = c.type === 'O' || !!T.small, b = makeBlock(blocks.length, area(sharp) < (old ? 330 : 700) && c.type !== 'G' ? 'Z' : c.type, sharp, old ? 2.6 : 4);
    if (b.lot.length < 3 || area(b.kerb) < 150) continue; // una astilla entre dos calles se queda en asfalto
    b.town = T; if (c.rnd) b.isle = true; blocks.push(b);
  }

  // ---- a la red: los codos del perímetro no son cruces
  const keep = new Map<number, number>(), deg = (k: number) => adj.get(k)!.length, idOf = (k: number) => { if (!keep.has(k)) keep.set(k, net.node(...V[k])); return keep.get(k)!; }, seen = new Set<string>();
  for (const [k, e] of E) {
    if (seen.has(k)) continue;
    const s = spec.get(k)!, ring = ringKeys.get(k); if (ring) { seen.add(k); const arc = arcs.get(k)!; net.edge(idOf(ring[0]), idOf(ring[1]), arc, s); continue; }
    const line = [e.a, e.b]; seen.add(k);
    for (const end of [0, 1]) for (;;) { const h = end ? line[line.length - 1] : line[0], p = end ? line[line.length - 2] : line[1]; if (deg(h) !== 2 || line[0] === line[line.length - 1]) break; const n = adj.get(h)!.find((q) => q !== p)!, kk = key(h, n); if (seen.has(kk) || spec.get(kk)!.w !== s.w || spec.get(kk)!.out?.w !== s.out?.w) break; seen.add(kk); end ? line.push(n) : line.unshift(n); }
    // el lado exterior queda siempre a la derecha de los tramos del perímetro
    if (s.out) { const own = cells.find((c) => c.v.some((x, i) => (x === e.a && c.v[(i + 1) % c.v.length] === e.b) || (x === e.b && c.v[(i + 1) % c.v.length] === e.a)))!, m = centroid(own.v.map((q) => V[q])), a = V[line[0]], b = V[line[1]]; if ((b[0] - a[0]) * (m[1] - a[1]) - (b[1] - a[1]) * (m[0] - a[0]) > 0) line.reverse(); }
    net.edge(idOf(line[0]), idOf(line[line.length - 1]), line.map((q) => V[q]), s);
  }
}

/**
 * Brasília: dos alas de supermanzanas entre arcos, cortadas por radios, y el Eje Monumental de oeste a este.
 * Devuelve el contorno del casco.
 */
export function buildBrasilia(net: Network, blocks: Block[]): P[] {
  const [cx, cz] = BSB, RS = [336, 421, 506], AX = 28.5, ED = 72, XS = [3050, 3140], XE = [3500], V: P[] = [], cells: Cell[] = [];
  const vid = (p: P) => { const k = V.findIndex((q) => dist(q, p) < 1); return k >= 0 ? k : V.push(p) - 1; }, deg = (a: number) => (a * Math.PI) / 180, on = (r: number, a: number): P => [cx + Math.cos(a) * r, cz + Math.sin(a) * r];
  /** Trozo de arco, con un punto cada 3° como mucho. */
  const arc = (r: number, a: number, b: number): P[] => { const n = Math.max(1, Math.ceil(Math.abs(b - a) / deg(3.2))); return Array.from({ length: n + 1 }, (_, k) => on(r, a + ((b - a) * k) / n)); };
  const put = (type: BlockKind, ...sides: P[][]) => { const v = sides.flat().map(vid).filter((k, i, l) => k !== l[(i + 1) % l.length]); cells.push({ v, type, rnd: false }); };
  for (const s of [-1, 1]) { // alas: la norte y la sur
    const cut = (r: number) => [Math.asin(ED / r), deg(23.5), deg(34.2), deg(45)].map((a) => a * s), A = RS.map(cut);
    for (let i = 0; i < 2; i++) for (let k = 0; k < 3; k++) put(s > 0 && i === 0 && k === 2 ? 'G' : (k + i) % 3 === 2 ? 'R' : 'S', arc(RS[i], A[i][k], A[i][k + 1]), arc(RS[i + 1], A[i + 1][k + 1], A[i + 1][k]));
  }
  // el eje: césped en medio y una franja edificada a cada lado
  const lines = [...XS.map((x) => (z0: number, z1: number): P[] => [[x, cz + z0], [x, cz + z1]]), ...RS.map((r) => (z0: number, z1: number) => arc(r, Math.asin(z0 / r), Math.asin(z1 / r))), ...XE.map((x) => (z0: number, z1: number): P[] => [[x, cz + z0], [x, cz + z1]])];
  for (let i = 1; i < lines.length; i++) for (const [z0, z1, t] of [[-ED, -AX, 'S'], [-AX, AX, 'E'], [AX, ED, 'S']] as [number, number, BlockKind][]) put(t, lines[i - 1](z0, z1), lines[i](z1, z0));
  const out = (x: number, z: number) => Math.hypot(x - cx, z - cz);
  layout(net, BRASILIA, blocks, V, cells, (_k, a, b, n) => {
    const A = V[a], B = V[b], eixo = Math.abs(out(...A) - RS[1]) < 1 && Math.abs(out(...B) - RS[1]) < 1, axis = Math.abs(Math.abs(A[1] - cz) - AX) < 1 && Math.abs(A[1] - B[1]) < 1;
    return eixo || axis ? { w: WIDTH.av, lanes: 2, kind: 'avenida' } : n === 1 ? { w: WIDTH.pe, lanes: 2, kind: 'avenida', out: { side: 1, w: 4 } } : { w: WIDTH.st, lanes: 1, parking: true };
  });
  // contorno: los lados que tocan a una sola celda, encadenados
  const next = new Map<number, number>(), E = tally(cells); for (const c of cells) { const v = area(c.v.map((k) => V[k])) < 0 ? c.v.slice().reverse() : c.v; v.forEach((a, i) => { const b = v[(i + 1) % v.length]; if (E.get(key(a, b))!.n === 1) next.set(a, b); }); }
  const first = next.keys().next().value!, loop = [first]; for (let k = next.get(first)!; k !== first && loop.length < 999; k = next.get(k)!) loop.push(k);
  return loop.map((k) => V[k]);
}
