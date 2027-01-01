/** El relieve: sierras, mesetas, morros, ríos, lagos, dunas y humedales, el bioma de cada sitio y el perfil de las carreteras que lo cruzan. */
import { clamp, lerp, smoothstep } from '../core/util';
import { area, fbm, resample, signed, smooth, type P } from './geo';
import { CLIFFS, CORCOVADO, DOMES, DUNES, LAKES, LINES, MARSHES, MESAS, PEAKS, QUARRY, RIVERS, UPLANDS } from './map';
import { isHilly, type Edge, type Network } from './network';

export const SEA = -1.6;
/** Nivel del campo junto a las carreteras llanas. */
export const FIELD = -0.05;

// ---- agua dulce
/** Un río muestreado cada 8 m: punto, altura del agua y media anchura. */
export interface Flow { name: string; tint: number; pts: { p: P; y: number; w: number }[] }
export const FLOWS: Flow[] = RIVERS.map((r) => {
  const n = 14, line = smooth(r.pts, false, n), lev = (i: number) => { if (!r.y) return -1.3; const a = Math.min(r.y.length - 1, Math.floor(i / n)), b = Math.min(r.y.length - 1, a + 1); return lerp(r.y[a], r.y[b], clamp((i / n - a) * 1.6 - 0.3, 0, 1)); };
  const ys = line.map((_, i) => lev(i)), cum = [0]; for (let i = 1; i < line.length; i++) cum.push(cum[i - 1] + Math.hypot(line[i][0] - line[i - 1][0], line[i][1] - line[i - 1][1]));
  const L = cum[cum.length - 1], pts = resample(line, 8); let k = 1;
  return { name: r.name, tint: r.tint, pts: pts.map((p, i) => { const s = (L * i) / (pts.length - 1); while (k < cum.length - 1 && cum[k] < s) k++; const y = lerp(ys[k - 1], ys[k], clamp((s - cum[k - 1]) / (cum[k] - cum[k - 1] || 1), 0, 1)); return { p, y, w: (r.w / 2) * (0.35 + 0.65 * smoothstep(0, 130, s)) }; }) };
});
/** Contornos de los lagos, suavizados. */
export const POOLS = LAKES.map((l) => { const q = smooth(l.pts, true, 6); return { ...l, q: area(q) > 0 ? q : q.reverse() }; });
export interface Water { /** Metros hasta la orilla, negativos dentro. */ d: number; y: number }
const GRID = 64, REACH = 170, segs = new Map<number, [Flow, number][]>(), pools = new Map<number, number[]>(), cellOf = (i: number, j: number) => (i + 64) * 4096 + j + 64;
for (const f of FLOWS) for (let i = 1; i < f.pts.length; i++) { const a = f.pts[i - 1].p, b = f.pts[i].p, R = REACH + 32; for (let u = Math.floor((Math.min(a[0], b[0]) - R) / GRID); u <= Math.floor((Math.max(a[0], b[0]) + R) / GRID); u++) for (let v = Math.floor((Math.min(a[1], b[1]) - R) / GRID); v <= Math.floor((Math.max(a[1], b[1]) + R) / GRID); v++) { const k = cellOf(u, v), l = segs.get(k); l ? l.push([f, i]) : segs.set(k, [[f, i]]); } }
POOLS.forEach((l, n) => { const xs = l.q.map((p) => p[0]), zs = l.q.map((p) => p[1]); for (let u = Math.floor((Math.min(...xs) - REACH) / GRID); u <= Math.floor((Math.max(...xs) + REACH) / GRID); u++) for (let v = Math.floor((Math.min(...zs) - REACH) / GRID); v <= Math.floor((Math.max(...zs) + REACH) / GRID); v++) { const k = cellOf(u, v), t = pools.get(k); t ? t.push(n) : pools.set(k, [n]); } });
/** Distancia a la orilla más próxima (con tope) y altura del agua ahí. */
export function waterAt(x: number, z: number): Water {
  const k = cellOf(Math.floor(x / GRID), Math.floor(z / GRID)); let D = 200, y = -1.3;
  for (const [f, i] of segs.get(k) ?? []) { const u = f.pts[i - 1], v = f.pts[i], dx = v.p[0] - u.p[0], dz = v.p[1] - u.p[1], t = clamp(((x - u.p[0]) * dx + (z - u.p[1]) * dz) / (dx * dx + dz * dz), 0, 1), d = Math.hypot(x - u.p[0] - dx * t, z - u.p[1] - dz * t) - lerp(u.w, v.w, t); if (d < D) { D = d; y = lerp(u.y, v.y, t); } }
  for (const n of pools.get(k) ?? []) { const d = signed(POOLS[n].q, x, z); if (d < D) { D = d; y = POOLS[n].y; } }
  return { d: D, y };
}

// ---- formas del terreno
export const quarryAt = (x: number, z: number) => { const dx = (x - QUARRY.x) / QUARRY.rx, dz = (z - QUARRY.z) / QUARRY.rz; return Math.hypot(dx, dz) * (1 + 0.09 * Math.sin(Math.atan2(dz, dx) * 3 + 0.8)); };
export const marsh = (x: number, z: number) => { let m = 0; for (const [cx, cz, rx, rz] of MARSHES) m = Math.max(m, smoothstep(1, 0.72, Math.hypot((x - cx) / rx, (z - cz) / rz))); return m; };
export const cliffs = (x: number, z: number) => { let c = 0; for (const [cx, cz, r] of CLIFFS) c = Math.max(c, smoothstep(r, r * 0.6, Math.hypot(x - cx, z - cz))); return c; };
const mesaAt = (x: number, z: number, [cx, cz, , r]: (typeof MESAS)[number]) => Math.hypot(x - cx, z - cz) / r + (fbm(x / 44, z / 44, 4) - 0.45) * 0.5;
/** Cuánto de meseta hay en un punto: 1 en lo alto y en las paredes. */
export const mesa = (x: number, z: number) => { let m = 0; for (const q of MESAS) if (Math.abs(x - q[0]) < q[3] * 1.8 && Math.abs(z - q[1]) < q[3] * 1.8) m = Math.max(m, smoothstep(1.3, 0.95, mesaAt(x, z, q))); return m; };
/** Cuánta duna hay y si es de las blancas. */
export function dune(x: number, z: number): { k: number; white: boolean } { let k = 0, white = false; for (const d of DUNES) { const q = smoothstep(1, 0.62, Math.hypot((x - d.x) / d.rx, (z - d.z) / d.rz)); if (q > k) { k = q; white = d.white; } } return { k, white }; }
const crest = (x: number, z: number) => { const u = (x * 0.5 + z * 0.87) / 74 + fbm(x / 120, z / 120, 3) * 2.6, t = u - Math.floor(u); return t < 0.72 ? smoothstep(0, 0.72, t) : 1 - smoothstep(0.72, 1, t); }; // barlovento tendido y sotavento corto

/** Bioma de un punto, cada parte de 0 a 1. Lo que no es nada de esto es cerrado. */
export interface Biome { /** Amazonia. */ rain: number; /** Mata atlántica. */ coast: number; /** Caatinga. */ dry: number; /** Campos del sur. */ pampa: number }
const blob = (x: number, z: number, cx: number, cz: number, rx: number, rz: number) => smoothstep(1, 0.45, Math.hypot((x - cx) / rx, (z - cz) / rz));
export function biome(x: number, z: number): Biome {
  const j = (fbm(x / 190, z / 190, 3) - 0.45) * 260;
  return {
    rain: smoothstep(1760, 1560, z + j + Math.max(0, x - 1900) * 0.34) * smoothstep(3420, 3160, x + j),
    coast: Math.max(blob(x, z, 3650, 2700, 520, 330), blob(x, z, 3480, 3340, 250, 270), blob(x, z, 3880, 3180, 260, 190), blob(x, z, 2920, 4110, 430, 240) * 0.85, blob(x, z, 2560, 3870, 260, 160), blob(x, z, 4560, 2600, 300, 240) * 0.8, blob(x, z, 4620, 2260, 170, 260) * 0.8),
    dry: blob(x, z + j * 0.5, 4480, 1230, 720, 430),
    pampa: smoothstep(3900, 4060, z + j * 0.3) * (1 - blob(x, z, 2920, 4110, 430, 200)),
  };
}

/** Distancias que hacen falta para dar altura a un punto: a la costa, a la calle llana más próxima, al casco y a la carretera de monte. */
export interface Around { sea: number; flat: number; town: number; road: number; water: Water }
/** Altura natural, sin desmontes de carretera. */
export function natural(x: number, z: number, { sea, flat, town, road, water }: Around): number {
  const near = Math.min(flat, town), cl = cliffs(x, z);
  // costa: playa tendida o acantilado
  let y = sea < 0 ? SEA + Math.max(-6, sea * 0.07) : sea < 42 ? SEA + (FIELD - SEA) * smoothstep(0, 1, sea / 42) * (0.35 + 0.65 * (sea / 42)) + (fbm(x / 13, z / 13, 3) - 0.45) * 0.35 * smoothstep(0, 20, sea) * smoothstep(10, 30, near) : FIELD;
  if (cl > 0) { const q = sea + (fbm(x / 34, z / 34, 3) - 0.5) * 26 * smoothstep(-4, 12, sea); y = lerp(y, q < 0 ? SEA + Math.max(-9, q * 0.4) : SEA + (11 + 13 * fbm(x / 160, z / 160, 2)) * smoothstep(0, 20, q) * smoothstep(20, 60, near), cl); }
  for (const [cx, cz, h, r] of DOMES) { const q = Math.hypot(x - cx, z - cz) / r; if (q < 1.5) y = Math.max(y, q < 1 ? h * Math.sqrt(1 - q * q * 0.94) : h * 0.245 * (1.5 - q) * 2); }
  if (sea < -20) return y;
  y += (fbm(x / 26, z / 26, 3) - 0.35) * 1.3 * smoothstep(14, 46, near) * smoothstep(42, 70, sea);
  const open = smoothstep(26, 210, flat) * smoothstep(30, 240, town) * smoothstep(60, 260, sea), wet = marsh(x, z), sand = dune(x, z), { rain, dry, pampa } = biome(x, z);
  // lomas: suaves en la selva y en el sertão, redondas en la pampa
  let H = 30 * fbm(x / 230 + 9, z / 230 + 4, 4) * (1 - 0.72 * rain) * (1 - 0.35 * dry) * (1 - 0.45 * pampa) * (1 - wet) * (1 - sand.k * 0.8);
  // las sierras se abren al paso de la carretera en vez de obligarla a escalarlas
  const pass = 0.35 + 0.65 * smoothstep(10, 130, road), gorge = smoothstep(13, 46, road);
  for (const [px, pz, ph, pr] of PEAKS) { const q = Math.hypot(x - px, z - pz) / pr; if (q < 2.6) { const r = 1 - Math.abs(2 * fbm(x / 190 + px, z / 190 + pz, 4) - 1); H += ph * Math.exp(-q * q) * (0.55 + 0.75 * r * r) * pass; } }
  y += H * open;
  const firm = smoothstep(8, 60, near) * smoothstep(10, 60, sea);
  for (const m of MESAS) if (Math.abs(x - m[0]) < m[3] * 2.2 && Math.abs(z - m[1]) < m[3] * 2.2) { const d = mesaAt(x, z, m); y += m[2] * (0.78 * smoothstep(1, 0.8, d) * (0.94 + 0.12 * fbm(x / 60, z / 60, 2)) + 0.22 * smoothstep(1.75, 1, d)) * gorge * firm; }
  { const c = CORCOVADO, r = Math.hypot(x - c.x, z - c.z); if (r < c.r + 30) y = Math.max(y, lerp(y, c.h * clamp((c.r - r) / (c.r - c.top), 0, 1), smoothstep(4, 20, near))); }
  for (const u of UPLANDS) { let d = 1e9; for (let i = 1; i < u.pts.length; i++) { const a = u.pts[i - 1], b = u.pts[i], dx = b[0] - a[0], dz = b[1] - a[1], t = clamp(((x - a[0]) * dx + (z - a[1]) * dz) / (dx * dx + dz * dz), 0, 1); d = Math.min(d, Math.hypot(x - a[0] - dx * t, z - a[1] - dz * t)); } if (d < u.r + u.fade) y = Math.max(y, lerp(y, u.h + y * 0.3, smoothstep(u.r + u.fade, u.r, d) * smoothstep(10, 130, near))); }
  // dunas: crestas asimétricas; en los Lençóis, los valles bajan de la cota del mar y son las lagunas
  if (sand.k > 0) { const d = DUNES.find((q) => q.white === sand.white)!, c = crest(x, z), big = 0.55 + 0.9 * fbm(x / 210 + 5, z / 210, 3), v = d.white ? -3.4 + c * d.h * 1.45 * big : 0.6 + c * d.h * 1.3 * big; y = lerp(y, Math.max(v, SEA - 0.7), sand.k * smoothstep(16, 46, near) * smoothstep(20, 60, sea) * smoothstep(8, 30, road)); }
  // mina: bancales alrededor de un fondo llano
  const q = quarryAt(x, z); if (q < 2) { y = lerp(QUARRY.rim, y, smoothstep(1.02, 1.7, q)); if (q < 1) { const t = Math.min(1, (1 - q) / 0.42) * 3, k = Math.min(3, Math.floor(t) + smoothstep(0.5, 0.95, t % 1)); y -= (QUARRY.deep * k) / 3; } }
  // humedal: tierra a ras de agua, con charcas donde baja de ella
  const w = wet * smoothstep(-10, 30, sea) * smoothstep(20, 90, near) * smoothstep(0, 26, water.d); if (w > 0) y = lerp(y, Math.max(SEA - 0.7, SEA + 0.35 + 3.4 * (fbm(x / 46, z / 46, 3) - 0.47)), w);
  return water.d < 150 ? channel(water, y) : y;
}
/** Cauce: fondo, orillas y ladera hasta la altura `y` del terreno. */
export const channel = (r: Water, y: number) => (r.d < 0 ? Math.min(y, r.y + Math.max(-2.2, r.d * 0.4)) : lerp(Math.min(y, r.y + 1.3 * smoothstep(0, 8, r.d)), y, smoothstep(6, y > r.y + 14 ? 60 : 150, r.d)));

/** Cuestas máximas, en metros por metro. */
const SLOPE: Partial<Record<Edge['kind'], number>> = { autopista: 0.05, carretera: 0.092, enlace: 0.085, pista: 0.17, barrio: 0.14 };
/** Las líneas empinadas del plano suben más de lo normal. */
const slopeOf = (e: Edge) => (LINES[e.line]?.steep ? 0.2 : SLOPE[e.kind]!);
/** Líneas del plano que pasan por encima de la autopista. */
const LIFTED = new Set(LINES.map((l, i) => (l.over ? i : -1)).filter((i) => i >= 0));
/** Metros que salva un paso elevado, de calzada a calzada. */
const CLEAR = 6.5;

/** Da altura a la vez a todas las carreteras de monte: siguen el terreno sin pasarse de la cuesta máxima de cada tipo y cruzan a nivel. */
export function profile(net: Network, ground: (x: number, z: number) => number, town: (x: number, z: number) => number, coast: (x: number, z: number) => number) {
  const E = net.edges.filter(isHilly), fixed = new Set<number>(); for (const e of net.edges) if (!isHilly(e)) { fixed.add(e.a); fixed.add(e.b); }
  const N = net.nodes.length, at: number[][] = []; let n = N;
  // los puntos pegados a un cruce comparten su altura: el cruce queda a nivel
  const pad = (e: Edge, node: number) => (e.high && e.dead && node === e.b ? 12 : e.kind === 'autopista' || (e.kind === 'enlace' && net.nodes[node].es.some((i) => net.edges[i].kind === 'autopista')) || (net.nodes[node].es.length < 3 && !fixed.has(node)) ? 0.1 : net.nodes[node].es.some((i) => net.edges[i].kind === 'enlace') ? 13 : Math.max(13, (node === e.a ? e.sa : e.sb) + 3)); // hasta que las calzadas dejan de pisarse
  // dentro del casco el suelo es llano: la carretera no empieza a subir hasta que lo deja del todo
  const leave = (e: Edge, node: number, back: boolean) => { let s = pad(e, node); if (fixed.has(node)) for (let k = 0; k < e.pts.length; k++) { const i = back ? e.pts.length - 1 - k : k, [x, z] = e.pts[i]; if (town(x, z) > e.w / 2 + 2) break; s = Math.max(s, (back ? e.len - e.cum[i] : e.cum[i]) + 0.1); } return Math.min(s, e.len * 0.6); };
  for (const e of E) { const pa = leave(e, e.a, false), pb = leave(e, e.b, true); at.push(e.pts.map((_, i) => { const s = e.cum[i], t = e.len - s, s0 = pa > 1 && i && e.kind !== 'enlace' ? e.cum[i - 1] : s, t0 = pb > 1 && e.kind !== 'enlace' && i < e.pts.length - 1 ? e.len - e.cum[i + 1] : t; return i === 0 || (s0 < pa && s <= t) ? e.a : i === e.pts.length - 1 || t0 < pb ? e.b : n++; })); }
  const nat = new Float64Array(n), used = new Uint8Array(n), hold = new Uint8Array(n); E.forEach((e, k) => e.pts.forEach(([x, z], i) => { nat[at[k][i]] = Math.max(0, ground(x, z)); used[at[k][i]] = 1; })); for (const f of fixed) if (used[f]) { nat[f] = 0; hold[f] = 1; }
  /** Extiende un valor por la red perdiendo (o ganando) como mucho la pendiente de cada carretera. */
  const spread = (v: Float64Array, up: boolean) => {
    for (let r = 0, moved = true; moved && r < 200; r++) {
      moved = false;
      E.forEach((e, k) => { const g = slopeOf(e), a = at[k], step = (i: number, j: number) => { const d = (e.cum[Math.max(i, j)] - e.cum[Math.min(i, j)]) * g, w = up ? v[a[i]] - d : v[a[i]] + d; if (up ? w > v[a[j]] + 1e-4 : w < v[a[j]] - 1e-4) { v[a[j]] = w; moved = true; } }; for (let i = 1; i < a.length; i++) step(i - 1, i); for (let i = a.length - 1; i > 0; i--) step(i, i - 1); });
    }
    return v;
  };
  // se parte del terreno y se reparten las cuestas que se pasan: lo que sobra se quita arriba y se rellena abajo, solo donde hace falta
  const cap = new Float64Array(n).fill(1e9); for (const f of fixed) if (used[f]) cap[f] = 0; spread(cap, false);
  let y = nat.slice(); for (let i = 0; i < n; i++) y[i] = Math.min(y[i], cap[i]);
  const level = (times: number) => { for (let r = 0; r < times; r++) { let worst = 0; E.forEach((e, k) => { const g = slopeOf(e), a = at[k]; const fix = (i: number) => { const p = a[i - 1], q = a[i], m = (e.cum[i] - e.cum[i - 1]) * g, d = y[q] - y[p], x = Math.abs(d) - m; if (x <= 0.01) return; worst = Math.max(worst, x); const t = Math.sign(d) * x, u = hold[p] ? 0 : hold[q] ? 1 : 0.5; y[p] += t * u; y[q] -= t * (hold[q] ? 0 : 1 - u); }; if (r & 1) for (let i = a.length - 1; i > 0; i--) fix(i); else for (let i = 1; i < a.length; i++) fix(i); }); if (worst < 0.03) break; } };
  const near: [number, number][][] = Array.from({ length: n }, () => []); E.forEach((e, k) => { for (let i = 1; i < e.pts.length; i++) { if (at[k][i] === at[k][i - 1]) continue; const d = 1 / Math.max(3, e.cum[i] - e.cum[i - 1]); near[at[k][i - 1]].push([at[k][i], d]); near[at[k][i]].push([at[k][i - 1], d]); } });
  const soften = (times: number, floor?: Float64Array) => { for (let r = 0; r < times; r++) { const o = y.slice(); for (let i = 0; i < n; i++) if (used[i] && !hold[i] && near[i].length > 1) { let s = 0, w = 0; for (const [j, d] of near[i]) { s += y[j] * d; w += d; } o[i] = Math.max(floor ? floor[i] : 0, y[i] * 0.4 + (s / w) * 0.6); } y = o; } };
  soften(6); level(1500); soften(8); level(300);

  // puentes: sobre el río y sobre la autopista
  const A = E.map((e, k) => ({ e, k })).filter((q) => q.e.kind === 'autopista'), main = (x: number, z: number) => { let d = 1e9, h = 0; for (const { e, k } of A) for (let i = 1; i < e.pts.length; i++) { const a = e.pts[i - 1], b = e.pts[i], dx = b[0] - a[0], dz = b[1] - a[1], t = clamp(((x - a[0]) * dx + (z - a[1]) * dz) / (dx * dx + dz * dz), 0, 1), q = Math.hypot(x - a[0] - dx * t, z - a[1] - dz * t); if (q < d) { d = q; h = lerp(y[at[k][i - 1]], y[at[k][i]], t); } } return { d, h }; };
  /** Tramos de cada puente largo: dónde empieza cada uno y cuánto mide el puente entero. */
  const along = new Map<Edge, { from: number; len: number }>(); { const by = new Map<number, Edge[]>(); for (const e of E) if (LINES[e.line]?.span) by.has(e.line) ? by.get(e.line)!.push(e) : by.set(e.line, [e]); for (const l of by.values()) { const len = l.reduce((s, e) => s + e.len, 0); let from = 0; for (const e of l) { along.set(e, { from, len }); from += e.len; } } }
  const low = new Float64Array(n).fill(-1e9), over = new Map<number, boolean[]>();
  for (const pass of [0, 1]) E.forEach((e, k) => {
    if ((pass === 0) !== (e.kind === 'autopista')) return; const D = e.deck ?? e.pts.map(() => false);
    e.pts.forEach(([x, z], i) => { { const r = waterAt(x, z), sp = LINES[e.line]?.span; if (sp) { const c = coast(x, z), w = Math.min(r.d, c); if (w < 8) { const t = (e.cum[i] + along.get(e)!.from) / along.get(e)!.len; low[at[k][i]] = Math.max(low[at[k][i]], 1.4 + sp * Math.sin(Math.PI * clamp(t, 0, 1)) ** 2 * smoothstep(8, -60, w)); D[i] = true; } } else if (r.d < 9) { low[at[k][i]] = Math.max(low[at[k][i]], r.y + 1.5 + 1.9 * smoothstep(9, -6, r.d)); D[i] = true; } else if (coast(x, z) < 5) { low[at[k][i]] = Math.max(low[at[k][i]], 1.2); D[i] = true; } } if (e.kind === 'carretera' && LIFTED.has(e.line)) { const m = main(x, z); if (m.d < 21) { low[at[k][i]] = Math.max(low[at[k][i]], m.h + CLEAR); D[i] = true; } } });
    e.deck = D; if (D.some(Boolean)) over.set(k, D);
    if (pass === 0 && over.size) { const f = spread(low.slice(), true); for (let i = 0; i < n; i++) if (used[i] && !hold[i]) y[i] = Math.max(y[i], f[i]); soften(5, low); }
  });
  { const f = spread(low.slice(), true); for (let i = 0; i < n; i++) if (used[i] && !hold[i]) y[i] = Math.max(y[i], f[i]); soften(5, low); }
  E.forEach((e, k) => { if (!e.deck?.some(Boolean)) e.deck = null; e.y = at[k].map((i) => y[i]); });

  // los ramales van a la altura de la autopista mientras la tocan y reparten la cuesta en el resto
  for (const e of E) if (e.kind === 'enlace') {
    const M = e.pts.map(([x, z]) => main(x, z)), n = e.pts.length, rev = M[0].d > M[n - 1].d, k = (i: number) => (rev ? n - 1 - i : i), s = (i: number) => (rev ? e.len - e.cum[k(i)] : e.cum[i]), y1 = e.y![k(n - 1)];
    let j = 0; while (j < n - 3 && M[k(j + 1)].d < 13.5) j++; const s0 = s(j), s1 = e.len - 11;
    for (let i = 0; i < n - 1; i++) { const t = clamp((s(i) - s0) / (s1 - s0), 0, 1); e.y![k(i)] = i <= j ? M[k(i)].h : lerp(M[k(j)].h, y1, lerp(t, smoothstep(0, 1, t), 0.45)); }
  }
}
