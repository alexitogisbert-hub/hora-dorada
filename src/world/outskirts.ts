/** Carreteras de las afueras: se cruzan entre sí, con las ciudades y con los ramales de las urbanizaciones. */
import { dist, hash, inside, resample, signed, smooth, type P } from './geo';
import { ashore } from './land';
import { LINES, RINGS, WELDS, type Line, type Look } from './map';
import type { Edge, Network, Node } from './network';
import { smoothstep } from '../core/util';
import { dune, marsh, waterAt } from './relief';
import { type Block, makeBlock } from './town';

/** Enlace de autopista: cruce (en planta) y los dos tramos que pasan uno sobre otro. */
export interface Interchange { x: number; z: number; tx: number; tz: number }
export interface Outskirts { links: Interchange[]; /** Fondos de saco: centro y, en ladera, la calle que acaba ahí. */ bulbs: { p: P; e: Edge }[]; ends: { x: number; z: number; hx: number; hz: number; w: number }[]; houses: Lot[]; /** Caravanas: el eje z mira a su calle. */ units: Lot[] }
/** `y`: altura de la parcela en los pueblos de ladera; la pone el terreno. */
export interface Lot { x: number; z: number; a: number; k: number; look?: Look; high?: Edge; y?: number }

const SPEC = { ronda: { w: 17.6, lanes: 2 }, carretera: { w: 9.6, lanes: 1 }, barrio: { w: 8.2, lanes: 1 }, autopista: { w: 19, lanes: 2 }, pista: { w: 5.4, lanes: 1 } } as const;
const RAMP = { w: 7, lanes: 1, kind: 'enlace', oneway: true } as const;

/** Parte un tramo en dos y devuelve el cruce nuevo (o el del extremo, si está casi encima). */
function cut(net: Network, e: Edge, x: number, z: number, snap = 16): number {
  const L = [0]; for (let i = 1; i < e.pts.length; i++) L.push(L[i - 1] + dist(e.pts[i - 1], e.pts[i])); let bi = 1, bt = 0, bd = 1e9;
  for (let i = 1; i < e.pts.length; i++) { const a = e.pts[i - 1], b = e.pts[i], dx = b[0] - a[0], dz = b[1] - a[1], t = Math.max(0, Math.min(1, ((x - a[0]) * dx + (z - a[1]) * dz) / (dx * dx + dz * dz || 1))), d = Math.hypot(x - a[0] - dx * t, z - a[1] - dz * t); if (d < bd) { bd = d; bi = i; bt = t; } }
  const s = L[bi - 1] + (L[bi] - L[bi - 1]) * bt; if (s < snap) return e.a; if (L[L.length - 1] - s < snap) return e.b;
  const a = e.pts[bi - 1], b = e.pts[bi], p: P = [a[0] + (b[0] - a[0]) * bt, a[1] + (b[1] - a[1]) * bt], n = net.node(...p), rest = [p, ...e.pts.slice(bi)].filter((q, i, l) => i === 0 || dist(q, l[i - 1]) > 0.5), head = [...e.pts.slice(0, bi), p].filter((q, i, l) => i === 0 || i === l.length - 1 || dist(q, l[i + 1]) > 0.5);
  const { id: _, a: _a, b: end, pts: _p, cum: _c, len: _l, ...spec } = e; net.edge(n, end, rest, { ...spec }); e.dead = false; e.b = n; e.pts = head; return n;
}
const cross = (a: P, b: P, c: P, d: P): P | null => { const rx = b[0] - a[0], rz = b[1] - a[1], sx = d[0] - c[0], sz = d[1] - c[1], k = rx * sz - rz * sx; if (Math.abs(k) < 1e-9) return null; const t = ((c[0] - a[0]) * sz - (c[1] - a[1]) * sx) / k, u = ((c[0] - a[0]) * rz - (c[1] - a[1]) * rx) / k; return t >= 0 && t <= 1 && u >= 0 && u <= 1 ? [a[0] + rx * t, a[1] + rz * t] : null; };

/** Enlace de diamante: la carretera `line` pasa por encima de la autopista y cuatro ramales de un sentido las unen. */
function interchange(net: Network, line: number, L: number, out: Outskirts) {
  const main = net.edges.filter((e) => e.kind === 'autopista'), ax: P[] = []; for (const e of main.slice().sort((a, b) => a.pts[0][0] - b.pts[0][0])) ax.push(...(ax.length ? e.pts.slice(1) : e.pts)); // va de oeste a este
  const minor = net.edges.filter((e) => e.line === line); let X: P | null = null, E = minor[0], ei = 0, ai = 0;
  for (const e of minor) for (let i = 1; i < e.pts.length && !X; i++) for (let k = 1; k < ax.length; k++) { const h = cross(e.pts[i - 1], e.pts[i], ax[k - 1], ax[k]); if (h) { X = h; E = e; ei = i; ai = k; break; } }
  if (!X) throw new Error(`La línea ${line} no cruza la autopista`); const x = X;
  /** Punto a `d` metros del cruce siguiendo una polilínea. */
  const walk = (p: P[], i: number, d: number): { p: P; t: P } => { let a = x, k = d > 0 ? i : i - 1; const st = d > 0 ? 1 : -1; let left = Math.abs(d); for (;;) { const b = p[k], l = dist(a, b); if (l >= left || !p[k + st]) { const f = l ? Math.min(1, left / l) : 0, q = l || 1; return { p: [a[0] + (b[0] - a[0]) * f, a[1] + (b[1] - a[1]) * f], t: [((b[0] - a[0]) / q) * st, ((b[1] - a[1]) / q) * st] }; } left -= l; a = b; k += st; } };
  const t0 = walk(ax, ai, 1).t, at = (d: number, off: number): P => { const { p, t } = walk(ax, ai, d || 0.01); return [p[0] - t[1] * off, p[1] + t[0] * off]; };
  const pick = (p: P, pool: Edge[]) => { let b = pool[0], bd = 1e9; for (const e of pool) for (let i = 1; i < e.pts.length; i++) { const u = e.pts[i - 1], v = e.pts[i], dx = v[0] - u[0], dz = v[1] - u[1], t = Math.max(0, Math.min(1, ((p[0] - u[0]) * dx + (p[1] - u[1]) * dz) / (dx * dx + dz * dz || 1))), d = Math.hypot(p[0] - u[0] - dx * t, p[1] - u[1] - dz * t); if (d < bd) { bd = d; b = e; } } return b; };
  const ends = [-1, 1].map((s) => walk(E.pts, ei, s * 44).p); const right = (p: P) => (p[0] - x[0]) * -t0[1] + (p[1] - x[1]) * t0[0] > 0;
  const T = ends.map((p) => ({ n: cut(net, pick(p, net.edges.filter((e) => e.line === line)), ...p, 14), r: right(p) })), N = [-1, 1].map((s) => cut(net, pick(at(s * L, 0), net.edges.filter((e) => e.kind === 'autopista')), ...at(s * L, 0), 4));
  const xz = (n: number): P => [net.nodes[n].x, net.nodes[n].z];
  for (const { n, r } of T) for (const s of [-1, 1]) {
    const o = r ? 1 : -1, q = resample(smooth([xz(N[s < 0 ? 0 : 1]), at(s * (L - 30), o * 6.4), at(s * (L - 58), o * 11.5), at(s * L * 0.34, o * 26), at(s * 17, o * 39), xz(n)]), 9), leaves = r === s < 0; // sale de la autopista antes del cruce y entra después
    if (leaves) net.edge(N[s < 0 ? 0 : 1], n, q, { ...RAMP }); else net.edge(n, N[s < 0 ? 0 : 1], q.reverse(), { ...RAMP });
  }
  out.links.push({ x: x[0], z: x[1], tx: t0[0], tz: t0[1] });
}

export function buildOutskirts(net: Network, towns: P[][], blocks: Block[]): Outskirts {
  const out: Outskirts = { links: [], bulbs: [], ends: [], houses: [], units: [] }, first = net.edges.length;
  /** Engancha un punto a lo que haya ya construido; en el borde de una ciudad, solo a su ronda. */
  const attach = (p: P, r: number): number => {
    const edge = towns.some((t) => Math.abs(signed(t, ...p)) < 24), ok = (e: Edge) => !edge || !!e.out;
    let best = -1, bd = r; net.nodes.forEach((n) => { const d = Math.hypot(n.x - p[0], n.z - p[1]); if (d < bd && net.edges.some((e) => (e.a === n.id || e.b === n.id) && ok(e))) { bd = d; best = n.id; } });
    if (best >= 0 && bd < 24) return best;
    let be: Edge | null = null, d0 = 30; for (const e of net.edges) if (ok(e)) for (let i = 1; i < e.pts.length; i++) { const a = e.pts[i - 1], b = e.pts[i], dx = b[0] - a[0], dz = b[1] - a[1], t = Math.max(0, Math.min(1, ((p[0] - a[0]) * dx + (p[1] - a[1]) * dz) / (dx * dx + dz * dz || 1))), d = Math.hypot(p[0] - a[0] - dx * t, p[1] - a[1] - dz * t); if (d < d0) { d0 = d; be = e; } }
    return be ? cut(net, be, ...p) : best;
  };
  /** Un extremo que cae dentro de una ciudad se corta en su borde. */
  const trim = (pts: P[]) => { const t = towns.find((o) => inside(o, ...pts[pts.length - 1])); if (!t) return; let last = pts[pts.length - 1]; while (pts.length > 2 && inside(t, ...pts[pts.length - 1])) last = pts.pop()!; const a = pts[pts.length - 1]; for (let k = 0, m = t.length - 1; k < t.length; m = k++) { const h = cross(a, last, t[m], t[k]); if (h) { pts.push(h); break; } } };
  /** Lleva el último punto a `q` y reparte el tirón por los 90 m anteriores, para no dejar un quiebro. */
  const bend = (pts: P[], q: P) => { const e = pts[pts.length - 1], dx = q[0] - e[0], dz = q[1] - e[1]; let s = 0, was = e; pts[pts.length - 1] = q; for (let k = pts.length - 2; k > 0; k--) { s += dist(was, pts[k]); was = pts[k]; if (s > 90) break; const w = 1 - smoothstep(0, 90, s); pts[k] = [pts[k][0] + dx * w, pts[k][1] + dz * w]; } while (pts.length > 2 && dist(pts[pts.length - 2], q) < 7) pts.splice(pts.length - 2, 1); };
  const xz = (n: number): P => [net.nodes[n].x, net.nodes[n].z];
  const lay = (pts: P[], spec: Partial<Edge> & { w: number }, shut = false, over = false): { a: number; b: number } => {
    pts.reverse(); trim(pts); pts.reverse(); if (!shut) trim(pts);
    let a = attach(pts[0], 46), b = shut ? -1 : attach(pts[pts.length - 1], 46);
    if (a >= 0) { pts.reverse(); bend(pts, xz(a)); pts.reverse(); } else a = net.node(...pts[0]); if (b >= 0) bend(pts, xz(b)); else b = net.node(...pts[pts.length - 1]);
    // cruces con otras carreteras ya trazadas
    const hits: { i: number; t: number; n: number }[] = [];
    for (let i = 1; i < pts.length; i++) for (const e of net.edges.slice(first)) if (!(over && e.kind === 'autopista')) for (let k = 1; k < e.pts.length; k++) {
      const h = cross(pts[i - 1], pts[i], e.pts[k - 1], e.pts[k]); if (!h || dist(h, pts[0]) < 25 || dist(h, pts[pts.length - 1]) < 25 || hits.some((q) => dist(xz(q.n), h) < 25)) continue;
      hits.push({ i, t: dist(pts[i - 1], h), n: cut(net, e, ...h) }); break;
    }
    // carreteras que terminaban justo por donde pasa esta
    const uses = new Map<number, Edge[]>(); for (const e of net.edges.slice(first)) for (const n of [e.a, e.b]) uses.set(n, [...(uses.get(n) ?? []), e]);
    for (const n of net.nodes) if (uses.get(n.id)?.length === 1 && net.edges.every((e, i) => i >= first || (e.a !== n.id && e.b !== n.id)) && n.id !== a && n.id !== b && dist(xz(n.id), pts[0]) > 25 && dist(xz(n.id), pts[pts.length - 1]) > 25 && hits.every((q) => q.n !== n.id)) for (let i = 1; i < pts.length; i++) { const p = xz(n.id), u = pts[i - 1], v = pts[i], dx = v[0] - u[0], dz = v[1] - u[1], t = ((p[0] - u[0]) * dx + (p[1] - u[1]) * dz) / (dx * dx + dz * dz || 1); if (t >= 0 && t <= 1 && Math.hypot(p[0] - u[0] - dx * t, p[1] - u[1] - dz * t) < 34) { const e = uses.get(n.id)![0], q: P = [u[0] + dx * t, u[1] + dz * t]; if (e.a === n.id) { e.pts.reverse(); bend(e.pts, q); e.pts.reverse(); } else bend(e.pts, q); n.x = q[0]; n.z = q[1]; hits.push({ i, t: dist(u, q), n: n.id }); break; } }
    hits.sort((p, q) => p.i - q.i || p.t - q.t); let from = a, line: P[] = [pts[0]], i = 1;
    for (const h of hits) { while (i < h.i) line.push(pts[i++]); while (line.length > 1 && dist(line[line.length - 1], xz(h.n)) < 6) line.pop(); line.push(xz(h.n)); net.edge(from, h.n, line, { ...spec }); from = h.n; line = [xz(h.n)]; while (i < pts.length - 1 && dist(pts[i], xz(h.n)) < 6) i++; }
    while (i < pts.length) line.push(pts[i++]);
    const last = net.edge(from, b, line, { ...spec, dead: shut || undefined } as Partial<Edge> & { w: number }); if (shut) { const p = line[line.length - 1], q = line[line.length - 2], l = dist(p, q); out.ends.push({ x: p[0], z: p[1], hx: (p[0] - q[0]) / l, hz: (p[1] - q[1]) / l, w: spec.w }); }
    void last; return { a, b };
  };
  // ---- ciudades pegadas: sus rondas comparten un cruce
  for (const p of WELDS) {
    const [A, B] = towns.map((t, i) => [Math.abs(signed(t, ...p)), i]).sort((a, b) => a[0] - b[0]).map((q) => q[1]), on = (i: number) => { let be: Edge | null = null, d0 = 1e9; for (const e of net.edges) if (e.out) { const r = resample(e.pts, 4), m = r[r.length >> 1], own = towns.map((t) => signed(t, ...m)); if (own[i] === Math.min(...own)) for (const q of r) { const d = dist(q, p); if (d < d0) { d0 = d; be = e; } } } return cut(net, be!, ...p); };
    const a = on(A), b = on(B); for (const e of net.edges) { if (e.a === b) { e.a = a; e.pts[0] = xz(a); } if (e.b === b) { e.b = a; e.pts[e.pts.length - 1] = xz(a); } }
  }
  LINES.forEach((L, line) => {
    const pts = resample(smooth(L.pts), L.kind === 'barrio' ? 9 : L.kind === 'pista' ? 8 : 12), as = (k: Line['kind']) => ({ ...SPEC[k], kind: k, line, high: L.high }); if (!L.then) { lay(pts, as(L.kind), L.shut, !!L.over); return; }
    const k = pts.reduce((b, q, i) => (dist(q, L.then!.at) < dist(pts[b], L.then!.at) ? i : b), 0); lay(pts.slice(0, k + 1), as(L.kind)); lay(pts.slice(k), as(L.then.kind), L.shut);
  });
  LINES.forEach((L, line) => { if (L.over) interchange(net, line, L.over, out); });

  // ---- rotondas
  for (const RING of RINGS) {
  const c = net.nodes.reduce((a, b) => (Math.hypot(b.x - RING[0], b.z - RING[1]) < Math.hypot(a.x - RING[0], a.z - RING[1]) ? b : a)), r = 33, m: P = [c.x, c.z], ring: { n: number; g: number }[] = [];
  for (const e of net.edges.filter((q) => q.a === c.id || q.b === c.id)) {
    if (e.a === c.id) e.pts.reverse(); let p = e.pts[e.pts.length - 1]; while (e.pts.length > 1 && dist(e.pts[e.pts.length - 1], m) < r) p = e.pts.pop()!;
    const q = e.pts[e.pts.length - 1], g = Math.atan2(q[1] - m[1], q[0] - m[0]); void p; const at: P = [m[0] + Math.cos(g) * r, m[1] + Math.sin(g) * r], n = net.node(...at); e.pts.push(at);
    if (e.a === c.id) { e.pts.reverse(); e.a = n; } else e.b = n; ring.push({ n, g });
  }
  ring.sort((a, b) => b.g - a.g);
  ring.forEach((q, i) => { const t = ring[(i + 1) % ring.length]; let d = t.g - q.g; if (d >= 0) d -= 2 * Math.PI; const n = Math.ceil(-d / 0.14); net.edge(q.n, t.n, Array.from({ length: n + 1 }, (_, k): P => [m[0] + Math.cos(q.g + (d * k) / n) * r, m[1] + Math.sin(q.g + (d * k) / n) * r]), { w: 12.4, lanes: 1, oneway: true, kind: 'ronda' }); });
  const isle: P[] = Array.from({ length: 40 }, (_, k): P => { const a = (-k / 40) * 2 * Math.PI; return [m[0] + Math.cos(a) * (r - 6.2), m[1] + Math.sin(a) * (r - 6.2)]; }), I = makeBlock(blocks.length, 'P', isle, 1.2); I.isle = true; blocks.push(I);
  }

  // ---- ramales sin salida de las urbanizaciones
  const tiny = new Set(LINES.map((l, i) => (l.tiny ? i : -1)));
  const samples = (e: Edge, st: number) => resample(e.pts, st), roads = net.edges.slice(first).flatMap((e) => samples(e, 8).map((p) => ({ p, e }))); let side = 1, sn = 0;
  /** Sitio donde no se puede construir: agua, humedal o dunas a menos de `d` metros. */
  const sea = (x: number, z: number, d: number) => ashore(x, z) < d || waterAt(x, z).d < d * 0.45 || marsh(x, z) > 0.5 || dune(x, z).k > 0.3;
  const inTown = (x: number, z: number, d: number) => towns.some((t) => inside(t, x, z) || signed(t, x, z) < d);
  for (const base of net.edges.slice(first).filter((e) => e.kind === 'barrio' && !LINES[e.line].bare)) {
    const main = samples(base, 8), cuts: P[] = [];
    const mini = tiny.has(base.line); for (let k = mini ? 3 : 5; k < main.length - (mini ? 2 : 5); k += mini ? 5 : 7) {
      const a = main[k - 1], b = main[k + 1], L = dist(a, b) || 1;
      for (let tr = 0; tr < 2; tr++) {
        side = -side; sn++; const nx = (-(b[1] - a[1]) / L) * side, nz = ((b[0] - a[0]) / L) * side, l = mini ? 45 + hash(sn, 3) * 30 : 75 + hash(sn, 3) * 75, bd = (hash(sn, 7) - 0.5) * (mini ? 24 : 70), p = main[k], T = resample(smooth([p, [p[0] + nx * l * 0.5 - nz * bd * 0.25, p[1] + nz * l * 0.5 + nx * bd * 0.25], [p[0] + nx * l - nz * bd, p[1] + nz * l + nx * bd]]), 8);
        if (T.slice(3).some(([x, z]) => sea(x, z, 62) || inTown(x, z, 34) || (dist([x, z], p) > 36 && roads.some((q) => dist(q.p, [x, z]) < (mini ? 28 : 38)))) || roads.some((q) => dist(q.p, T[T.length - 1]) < (mini ? 30 : 50))) continue;
        cuts.push(p); const n = net.node(...T[T.length - 1]), e = net.edge(-1, n, T, { ...SPEC.barrio, kind: 'barrio', dead: true, line: base.line, high: base.high }); out.bulbs.push({ p: T[T.length - 1], e }); roads.push(...T.map((q) => ({ p: q, e }))); break;
      }
    }
    for (const p of cuts) { const own = net.edges.filter((e) => e.kind === 'barrio' && !e.dead && e.a >= 0).map((e) => [e, Math.min(...e.pts.map((q) => dist(p, q)))] as const).reduce((a, b) => (b[1] < a[1] ? b : a))[0], n = cut(net, own, ...p, 6), e = net.edges.find((q) => q.a === -1 && dist(q.pts[0], p) < 0.01)!; e.a = n; e.pts[0] = xz(n); }
  }
  // ---- parcelas con casa a los dos lados
  const near = roads.map((q) => [q.p, q.e.w / 2] as const);
  for (const e of net.edges.slice(first)) if (e.kind === 'barrio' && !LINES[e.line].bare) {
    const q = samples(e, 4), mini = tiny.has(e.line), list = mini ? out.units : out.houses;
    for (const sd of [-1, 1]) for (let k = 3; k < q.length - (mini ? 1 : 2); k++) {
      const l = dist(q[k - 1], q[k + 1]) || 1, tx = (q[k + 1][0] - q[k - 1][0]) / l, tz = (q[k + 1][1] - q[k - 1][1]) / l, nx = -tz * sd, nz = tx * sd, of = mini ? 10.5 : 17.5, x = q[k][0] + nx * of, z = q[k][1] + nz * of;
      if (sea(x, z, 46) || inTown(x, z, 24) || near.some(([p, w]) => dist(p, [x, z]) < w + (mini ? 5.4 : 11.8)) || list.some((h) => Math.hypot(h.x - x, h.z - z) < (mini ? 13.5 : 21.5)) || out.bulbs.some(({ p }) => dist(p, [x, z]) < (mini ? 15 : 19))) continue;
      list.push({ x, z, a: Math.atan2(-nx, -nz), k: Math.floor(hash(k + sd, e.id) * 1000), look: LINES[e.line]?.look, high: e.high ? e : undefined });
    }
  }
  return out;
}
export type { Node };
