/** El relieve: monte, acantilados, lago, río y cantera, y el perfil de las carreteras que lo cruzan. */
import { clamp, lerp, smoothstep } from '../core/util';
import { fbm, resample, smooth } from './geo';
import { LAKE, LINES, PEAKS, QUARRY, RIVER, VEGA } from './map';
import { isHilly, type Edge, type Network } from './network';

export const SEA = -1.6;
/** Nivel del campo junto a las carreteras llanas. */
export const FIELD = -0.05;

/** Metros hasta la orilla del lago, negativos dentro. */
export function lakeDist(x: number, z: number): number { const dx = (x - LAKE.x) / LAKE.rx, dz = (z - LAKE.z) / LAKE.rz, a = Math.atan2(dz, dx); return (Math.hypot(dx, dz) / lakeRim(a) - 1) * 165; }
export const lakeRim = (a: number) => 1 + 0.16 * Math.sin(a * 3 + 1) + 0.08 * Math.sin(a * 5);
/** El río, muestreado: punto, altura del agua y media anchura. */
export const river = (() => {
  const pts = resample(smooth(RIVER), 8), n = pts.length - 1; let k = 0; while (k < n && lakeDist(...pts[k]) < 0) k++;
  return pts.map((p, i) => { const t = clamp((i - k) / (n - 12 - k), 0, 1); return { p, y: lerp(LAKE.y - 0.06, SEA + 0.02, 1 - (1 - t) ** 2), w: 6.5 + 9 * smoothstep(0.75, 1, t) + (i < k + 3 ? 2 : 0) }; });
})();
/** Metros hasta la orilla del río (negativos en el agua) y altura del agua en ese punto. */
export function riverAt(x: number, z: number): { d: number; y: number } {
  let b = 0, bd = 1e18; for (let i = 0; i < river.length; i += 4) { const p = river[i].p, d = (p[0] - x) ** 2 + (p[1] - z) ** 2; if (d < bd) { bd = d; b = i; } }
  if (bd > 62500) return { d: Math.sqrt(bd), y: river[b].y }; let y = river[b].y, D = 1e9;
  for (let i = Math.max(1, b - 5); i <= Math.min(river.length - 1, b + 5); i++) { const u = river[i - 1], v = river[i], dx = v.p[0] - u.p[0], dz = v.p[1] - u.p[1], t = clamp(((x - u.p[0]) * dx + (z - u.p[1]) * dz) / (dx * dx + dz * dz), 0, 1), d = Math.hypot(x - u.p[0] - dx * t, z - u.p[1] - dz * t) - lerp(u.w, v.w, t); if (d < D) { D = d; y = lerp(u.y, v.y, t); } }
  return { d: D, y };
}
export const quarryAt = (x: number, z: number) => { const dx = (x - QUARRY.x) / QUARRY.rx, dz = (z - QUARRY.z) / QUARRY.rz; return Math.hypot(dx, dz) * (1 + 0.09 * Math.sin(Math.atan2(dz, dx) * 3 + 0.8)); };
export const marsh = (x: number, z: number) => smoothstep(330, 190, Math.hypot(x - 2860, z - 1085));
export const cliffs = (z: number) => smoothstep(-1090, -1250, z);

/** Altura natural, sin carreteras. `sea`: metros a la costa; `flat`: metros a la calle llana más próxima; `town`: metros al casco. */
export function natural(x: number, z: number, sea: number, flat: number, town: number): number {
  const cl = cliffs(z), near = Math.min(flat, town);
  // costa: playa tendida o acantilado
  let y = sea < 0 ? SEA + Math.max(-6, sea * 0.07) : sea < 42 ? SEA + (FIELD - SEA) * smoothstep(0, 1, sea / 42) * (0.35 + 0.65 * (sea / 42)) + (fbm(x / 13, z / 13, 3) - 0.45) * 0.35 * smoothstep(0, 20, sea) * smoothstep(10, 30, near) : FIELD;
  if (cl > 0) { const q = sea + (fbm(x / 34, z / 34, 3) - 0.5) * 26 * smoothstep(-4, 12, sea); y = lerp(y, q < 0 ? SEA + Math.max(-9, q * 0.4) : SEA + (13 + 16 * fbm(x / 160, z / 160, 2)) * smoothstep(0, 24, q), cl); }
  if (sea < -20) return y;
  y += (fbm(x / 26, z / 26, 3) - 0.35) * 1.3 * smoothstep(14, 46, near) * smoothstep(42, 70, sea);
  const vega = Math.hypot(x - VEGA.x, z - VEGA.z), farm = 1 - 0.72 * smoothstep(1120, 1260, x) * smoothstep(2520, 2380, x) * smoothstep(90, 180, z) * smoothstep(760, 620, z);
  const m = smoothstep(26, 210, flat) * smoothstep(30, 240, town) * smoothstep(60, 260, sea) * smoothstep(VEGA.r - 60, VEGA.r + 190, vega) * farm;
  if (m > 0) { let H = 30 * fbm(x / 230 + 9, z / 230 + 4, 4); for (const [px, pz, ph, pr] of PEAKS) { const q = Math.hypot(x - px, z - pz) / pr; if (q < 2.6) { const r = 1 - Math.abs(2 * fbm(x / 190 + px, z / 190 + pz, 4) - 1); H += ph * Math.exp(-q * q) * (0.55 + 0.75 * r * r); } } y += H * m; }
  // cantera: bancales alrededor de un fondo llano
  const q = quarryAt(x, z); if (q < 2) { y = lerp(QUARRY.rim, y, smoothstep(1.02, 1.7, q)); if (q < 1) { const t = Math.min(1, (1 - q) / 0.42) * 3, k = Math.min(3, Math.floor(t) + smoothstep(0.5, 0.95, t % 1)); y -= (QUARRY.deep * k) / 3; } }
  // valle del río y cubeta del lago
  const l = lakeDist(x, z); if (l < 190) y = l < 0 ? LAKE.y + Math.max(-6, l * 0.22) : lerp(LAKE.y + 1.7 * smoothstep(0, 16, l), y, Math.max(smoothstep(12, 190, l), smoothstep(130, 25, flat)));
  if (x > 2380 && x < 3120 && z > -420 && l > -4) { const r = riverAt(x, z); if (r.d < 150) y = channel(r, y); }
  // marisma: tierra a ras de mar, con charcas donde baja de él
  const w = marsh(x, z) * smoothstep(-10, 30, sea) * (x > 2380 && x < 3120 ? smoothstep(0, 14, riverAt(x, z).d) : 1); if (w > 0) y = lerp(y, SEA - 0.5 + 2.2 * (fbm(x / 24, z / 24, 3) - 0.45) + 1.9 * smoothstep(17, 7, Math.hypot(x - 2822, z - 960)), w);
  return y;
}
/** Cauce: fondo, orillas y ladera hasta la altura `y` del terreno. */
export const channel = (r: { d: number; y: number }, y: number) => (r.d < 0 ? Math.min(y, r.y + Math.max(-2.2, r.d * 0.55)) : lerp(r.y + 1.3 * smoothstep(0, 8, r.d), y, smoothstep(6, 150, r.d)));

/** Cuestas máximas, en metros por metro. */
const SLOPE: Partial<Record<Edge['kind'], number>> = { autopista: 0.05, carretera: 0.092, enlace: 0.085, pista: 0.17, barrio: 0.1 };
/** Líneas del plano que pasan por encima de la A-1. */
const LIFTED = new Set(LINES.map((l, i) => (l.over ? i : -1)).filter((i) => i >= 0));
/** Metros que salva un paso elevado, de calzada a calzada. */
const CLEAR = 6.5;

/** Da altura a la vez a todas las carreteras de monte: siguen el terreno sin pasarse de la cuesta máxima de cada tipo y cruzan a nivel. */
export function profile(net: Network, ground: (x: number, z: number) => number, town: (x: number, z: number) => number) {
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
      E.forEach((e, k) => { const g = SLOPE[e.kind]!, a = at[k], step = (i: number, j: number) => { const d = (e.cum[Math.max(i, j)] - e.cum[Math.min(i, j)]) * g, w = up ? v[a[i]] - d : v[a[i]] + d; if (up ? w > v[a[j]] + 1e-4 : w < v[a[j]] - 1e-4) { v[a[j]] = w; moved = true; } }; for (let i = 1; i < a.length; i++) step(i - 1, i); for (let i = a.length - 1; i > 0; i--) step(i, i - 1); });
    }
    return v;
  };
  // se parte del terreno y se reparten las cuestas que se pasan: lo que sobra se quita arriba y se rellena abajo, solo donde hace falta
  const cap = new Float64Array(n).fill(1e9); for (const f of fixed) if (used[f]) cap[f] = 0; spread(cap, false);
  let y = nat.slice(); for (let i = 0; i < n; i++) y[i] = Math.min(y[i], cap[i]);
  const level = (times: number) => { for (let r = 0; r < times; r++) { let worst = 0; E.forEach((e, k) => { const g = SLOPE[e.kind]!, a = at[k]; const fix = (i: number) => { const p = a[i - 1], q = a[i], m = (e.cum[i] - e.cum[i - 1]) * g, d = y[q] - y[p], x = Math.abs(d) - m; if (x <= 0.01) return; worst = Math.max(worst, x); const t = Math.sign(d) * x, u = hold[p] ? 0 : hold[q] ? 1 : 0.5; y[p] += t * u; y[q] -= t * (hold[q] ? 0 : 1 - u); }; if (r & 1) for (let i = a.length - 1; i > 0; i--) fix(i); else for (let i = 1; i < a.length; i++) fix(i); }); if (worst < 0.03) break; } };
  const near: [number, number][][] = Array.from({ length: n }, () => []); E.forEach((e, k) => { for (let i = 1; i < e.pts.length; i++) { if (at[k][i] === at[k][i - 1]) continue; const d = 1 / Math.max(3, e.cum[i] - e.cum[i - 1]); near[at[k][i - 1]].push([at[k][i], d]); near[at[k][i]].push([at[k][i - 1], d]); } });
  const soften = (times: number, floor?: Float64Array) => { for (let r = 0; r < times; r++) { const o = y.slice(); for (let i = 0; i < n; i++) if (used[i] && !hold[i] && near[i].length > 1) { let s = 0, w = 0; for (const [j, d] of near[i]) { s += y[j] * d; w += d; } o[i] = Math.max(floor ? floor[i] : 0, y[i] * 0.4 + (s / w) * 0.6); } y = o; } };
  soften(6); level(1500); soften(8); level(300);

  // puentes: sobre el río y sobre la autopista
  const A = E.map((e, k) => ({ e, k })).filter((q) => q.e.kind === 'autopista'), main = (x: number, z: number) => { let d = 1e9, h = 0; for (const { e, k } of A) for (let i = 1; i < e.pts.length; i++) { const a = e.pts[i - 1], b = e.pts[i], dx = b[0] - a[0], dz = b[1] - a[1], t = clamp(((x - a[0]) * dx + (z - a[1]) * dz) / (dx * dx + dz * dz), 0, 1), q = Math.hypot(x - a[0] - dx * t, z - a[1] - dz * t); if (q < d) { d = q; h = lerp(y[at[k][i - 1]], y[at[k][i]], t); } } return { d, h }; };
  const low = new Float64Array(n).fill(-1e9), over = new Map<number, boolean[]>();
  for (const pass of [0, 1]) E.forEach((e, k) => {
    if ((pass === 0) !== (e.kind === 'autopista')) return; const D = e.deck ?? e.pts.map(() => false);
    e.pts.forEach(([x, z], i) => { if (x > 2500 && x < 3050 && z > -330) { const r = riverAt(x, z); if (r.d < 9) { low[at[k][i]] = Math.max(low[at[k][i]], r.y + 3.4); D[i] = true; } } if (e.kind === 'carretera' && LIFTED.has(e.line)) { const m = main(x, z); if (m.d < 21) { low[at[k][i]] = Math.max(low[at[k][i]], m.h + CLEAR); D[i] = true; } } });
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
