/** Calzadas, bordillos, aceras, marcas viales y semáforos sobre la red de calles. */
import * as THREE from 'three';
import { patch } from '../render/materials';
import type { Batch, Batcher } from './batch';
import { area, clip, dist, frame, type P } from './geo';
import { isHilly, isOut as outside, type Edge, type Spot } from './network';
import { CURB, type CityPlan, type PropAt } from './plan';
import * as Props from './props';
import type { Pbr } from './textures';

const C = (h: number) => new THREE.Color(h), WHITE = C(0xffffff);
export const roadMeshes: THREE.Mesh[] = [];
const S: Spot = { x: 0, z: 0, hx: 0, hz: 1, y: 0 };

/** Franja que sigue un tramo entre dos distancias laterales; `f` recibe las cuatro esquinas de cada pieza. */
function along(p: CityPlan, e: Edge, s0: number, s1: number, o0: number, o1: number, step: number, f: (a: P, b: P, c: P, d: P, s: number, y0: number, y1: number) => void) {
  const cuts = [s0, ...(e.pts.length > 2 ? Array.from({ length: Math.max(0, Math.ceil((s1 - s0) / step) - 1) }, (_, k) => s0 + ((s1 - s0) * (k + 1)) / Math.ceil((s1 - s0) / step)) : []), s1]; let a: P | null = null, b: P | null = null, was = s0, y = 0;
  for (const s of cuts) { p.net.at(e, s, 0, S); const l: P = [S.x - S.hz * o0, S.z + S.hx * o0], r: P = [S.x - S.hz * o1, S.z + S.hx * o1]; if (a && b) f(a, b, r, l, was, y, S.y!); a = l; b = r; was = s; y = S.y!; }
}

export function roadSurface(p: CityPlan, B: Batcher, group: THREE.Group, asphalt: Pbr, earth: Pbr, each: (m: THREE.Mesh) => void) {
  const road = patch(new THREE.MeshStandardMaterial({ map: asphalt.map, normalMap: asphalt.normalMap, roughnessMap: asphalt.orm, roughness: 1, normalScale: new THREE.Vector2(0.9, 0.9) }), 'road');
  // los cascos se cortan en losas para que la interpolación de la niebla sea precisa y se descarten fuera de cámara
  const T = 96, tiles = new Map<string, { q: P[]; y: number[] | null }[]>(), put = (q: P[], y: number[] | null = null, dirt = false) => { const cx = q.reduce((s, v) => s + v[0], 0) / q.length, cz = q.reduce((s, v) => s + v[1], 0) / q.length, k = `${Math.floor(cx / T / 5)},${Math.floor(cz / T / 5)}${dirt ? 't' : ''}`; tiles.has(k) ? tiles.get(k)!.push({ q, y }) : tiles.set(k, [{ q, y }]); };
  for (const O of p.towns) {
    const x0 = Math.min(...O.map((v) => v[0])), x1 = Math.max(...O.map((v) => v[0])), z0 = Math.min(...O.map((v) => v[1])), z1 = Math.max(...O.map((v) => v[1]));
    for (let x = x0; x < x1; x += T) for (let z = z0; z < z1; z += T) { let q = clip(O, -1, 0, -x); q = clip(q, 1, 0, x + T); q = clip(q, 0, -1, -z); q = clip(q, 0, 1, z + T); if (q.length > 2 && Math.abs(area(q)) > 0.5) put(q); }
  }
  const disc = (x: number, z: number, r: number, y = 0, dirt = false) => put(Array.from({ length: 40 }, (_, k): P => { const a = (-k / 40) * 6.28319; return [x + Math.cos(a) * r, z + Math.sin(a) * r]; }), Array(40).fill(y), dirt);
  for (const e of p.net.edges) if (e.out || outside(e)) along(p, e, 0, e.len, -e.w / 2, e.w / 2, e.out ? 9 : 5, (a, b, c, d, _s, y0, y1) => put([a, d, c, b], [y0, y1, y1, y0], e.kind === 'pista'));
  for (const n of p.net.nodes) { const es = n.es.map((i) => p.net.edges[i]).filter((e) => e.out || outside(e)), w = Math.max(0, ...es.map((e) => e.w)); if (!w || es.some((e) => e.kind === 'autopista') || (n.es.length === 2 && es[0].y)) continue; const e = es[0]; disc(n.x, n.z, w / 2 - 0.02, e.y ? (e.a === n.id ? e.y[0] : e.y[e.y.length - 1]) : 0, es.every((q) => q.kind === 'pista')); }
  for (const { p: [x, z], e } of p.out.bulbs) disc(x, z, 9, e.y ? e.y[e.y.length - 1] : 0);
  const dirt = patch(new THREE.MeshStandardMaterial({ map: earth.map, normalMap: earth.normalMap, roughness: 1, color: 0xd6cfc0, polygonOffset: true, polygonOffsetFactor: -1, polygonOffsetUnits: -2 }), 'soil');
  for (const [key, l] of tiles) {
    const pos: number[] = [], idx: number[] = [];
    for (const { q, y } of l) { const i = pos.length / 3; q.forEach(([x, z], k) => pos.push(x, y ? y[k] : 0, z)); for (const [a, b, c] of THREE.ShapeUtils.triangulateShape(q.map(([x, z]) => new THREE.Vector2(x, z)), [])) { const up = (q[b][0] - q[a][0]) * (q[c][1] - q[a][1]) - (q[b][1] - q[a][1]) * (q[c][0] - q[a][0]) < 0; idx.push(i + a, i + (up ? b : c), i + (up ? c : b)); } }
    const g = new THREE.BufferGeometry(), n = pos.length / 3, nor = new Float32Array(n * 3), uv = new Float32Array(n * 2); for (let i = 0; i < n; i++) { nor[i * 3 + 1] = 1; uv[i * 2] = pos[i * 3] / 9; uv[i * 2 + 1] = -pos[i * 3 + 2] / 9; }
    g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('normal', new THREE.BufferAttribute(nor, 3)); g.setAttribute('uv', new THREE.BufferAttribute(uv, 2)); g.setIndex(idx); g.computeBoundingSphere();
    const m = new THREE.Mesh(g, key.endsWith('t') ? dirt : road); m.receiveShadow = true; m.matrixAutoUpdate = false; group.add(m); if (m.material === road) roadMeshes.push(m); each(m);
  }

  // rodadura: una franja por calle, de bordillo a bordillo
  p.net.edges.forEach((e, i) => {
    if (e.kind === 'pista') return; const s0 = e.sa, s1 = e.len - e.sb, h = e.w / 2, L = s1 - s0; if (L < 6) return;
    const tone = ((Math.sin(i * 12.9898 + 4.1) * 43758.5453) % 1 + 1) % 1, [c1, c2] = e.oneway ? [0.001, 0] : e.kind === 'autopista' ? [2.1, 5.6] : e.lanes === 2 ? [1.95, 5.6] : [Math.min(1.9, h / 2), 0];
    const col = new THREE.Color().setRGB(Math.round(h * 10) + Math.min(0.98, tone), e.out || outside(e) ? -c1 : c1, c2, THREE.LinearSRGBColorSpace);
    along(p, e, s0, s1, -h, h, 8, (a, b, c, d, s, y0, y1) => { const q = s - s0, r = q + dist(a, d); B.get('rodada', a[0], a[1]).quad([a[0], y0 + 0.004, a[1]], [d[0], y1 + 0.004, d[1]], [c[0], y1 + 0.004, c[1]], [b[0], y0 + 0.004, b[1]], [L, 0, 0], [-h, q, -h, r, h, r, h, q], col); });
  });

  // manzanas: losa y bordillo
  const kerb = C(0xb9b5ac);
  for (const b of p.blocks) {
    const cx = (b.x0 + b.x1) / 2, cz = (b.z0 + b.z1) / 2, n = b.kerb.length, cb = B.get('concrete', cx, cz); if (b.type === 'D') { B.get('lot', cx, cz).poly(b.kerb, CURB, 1 / 9, C(0xe9e4da)); b.kerb.forEach((a, i) => { const q = b.kerb[(i + 1) % n]; cb.wall(a[0], a[1], q[0], q[1], -4, CURB, 0, 0, dist(a, q) / 3, 1.4, C(0x8f8b82)); }); continue; }
    const inner = b.kerb.map((v, i): P => { const a = b.kerb[(i + n - 1) % n], q = b.kerb[(i + 1) % n], l = dist(a, q) || 1; return [v[0] + ((q[1] - a[1]) / l) * 0.28, v[1] - ((q[0] - a[0]) / l) * 0.28]; });
    const mosaico = p.rio.quadras.includes(b) || b === p.rio.ilha; B.get(mosaico ? 'manchas' : 'paving', cx, cz).poly(inner, CURB, mosaico ? 1 / 9 : 1 / 5, WHITE); if (b.type === 'I') B.get('lot', cx, cz).poly(b.lot, CURB + 0.012, 1 / 9, C(0xd9d4ca));
    b.kerb.forEach((a, i) => {
      const k = (i + 1) % n, q = b.kerb[k], ia = inner[i], iq = inner[k];
      cb.wall(a[0], a[1], q[0], q[1], -0.02, CURB, 0, 0, dist(a, q) / 2, 0.08, kerb);
      cb.quad([a[0], CURB, a[1]], [q[0], CURB, q[1]], [iq[0], CURB, iq[1]], [ia[0], CURB, ia[1]], [0, 1, 0], [a[0] / 2, a[1] / 2, q[0] / 2, q[1] / 2, iq[0] / 2, iq[1] / 2, ia[0] / 2, ia[1] / 2], kerb);
    });
  }
  // aceras del borde: a→b es el bordillo y d→c el lado de fuera
  for (const w of p.walks) {
    const { a, b, c, d } = w, mx = (a[0] + c[0]) / 2, mz = (a[1] + c[1]) / 2, k = B.get('concrete', mx, mz);
    if (!p.rio.orla.some((o) => o.w === w)) B.get('paving', mx, mz).poly([a, b, c, d], CURB, 1 / 5, WHITE); k.wall(b[0], b[1], a[0], a[1], -0.02, CURB, 0, 0, 2.5, 0.08, kerb);
    if (w.end0) k.wall(a[0], a[1], d[0], d[1], w.sea ? -4 : -0.4, CURB, 0, 0, 2, 0.2, kerb); if (w.end1) k.wall(c[0], c[1], b[0], b[1], w.sea ? -4 : -0.4, CURB, 0, 0, 2, 0.2, kerb);
    k.wall(d[0], d[1], c[0], c[1], w.sea ? -4 : -0.4, CURB, 0, 0, w.sea ? 1.7 : 2.5, w.sea ? 1.4 : 0.25, w.sea ? C(0x8f8b82) : kerb);
    if (w.sea) { // muro del malecón y barandilla
      const l = dist(d, c), f = frame(d[0], d[1], Math.atan2(-(c[1] - d[1]), c[0] - d[0])); B.frame = f; B.get('concrete', l / 2, 0).box(-0.02, CURB, -0.45, l + 0.02, CURB + 0.42, 0, 1 / 3, C(0xcfcabd)); B.get('rail', l / 2, 0).wall(0, -0.22, l, -0.22, CURB + 0.42, CURB + 1.12, 0, 0, l / 1.2, 1, C(0xdfe3e6)); B.frame = null;
    }
  }
  roadEnds(p, B);
  // arcenes de tierra que cosen la calzada con el terreno, y tableros de los puentes
  const soil = C(0xbdb8a4), slab = C(0xb4afa5);
  for (const e of p.net.edges) if (isHilly(e)) for (const sd of [-1, 1]) {
    const o = (sd * e.w) / 2, out = sd * (e.w / 2 + (e.kind === 'pista' ? 0.7 : 1.7));
    const cut = (n: number, s: number) => (p.net.nodes[n].es.some((i) => !isHilly(p.net.edges[i])) ? s : 0); // en un cruce con la ciudad no hay arcén
    along(p, e, cut(e.a, e.sa), e.len - cut(e.b, e.sb), Math.min(o, out), Math.max(o, out), 6, (a, b, c, d, s0, y0, y1) => {
      const i = e.cum.findIndex((q) => q > s0 + 0.1), deck = !!e.deck && i > 0 && (e.deck[i - 1] || e.deck[i]), [i0, i1, o1, o0] = sd > 0 ? [a, d, c, b] : [b, c, d, a]; // interior y exterior del arcén
      if (deck) { const k = B.get('concrete', i0[0], i0[1]), t = 1.15, l = dist(i0, i1) / 3; if (sd > 0) fascia(k, i0, i1, y0, y1, t, l, slab); else fascia(k, i1, i0, y1, y0, t, l, slab); return; }
      const h0 = Math.min(p.land.height(...o0), y0 - 0.06) - 0.12, h1 = Math.min(p.land.height(...o1), y1 - 0.06) - 0.12, k = B.get('path', i0[0], i0[1]), v = (q: P) => [q[0] / 3, -q[1] / 3];
      if (sd > 0) k.quad([i0[0], y0 - 0.005, i0[1]], [o0[0], h0, o0[1]], [o1[0], h1, o1[1]], [i1[0], y1 - 0.005, i1[1]], [0, 1, 0], [...v(i0), ...v(o0), ...v(o1), ...v(i1)], soil); else k.quad([o0[0], h0, o0[1]], [i0[0], y0 - 0.005, i0[1]], [i1[0], y1 - 0.005, i1[1]], [o1[0], h1, o1[1]], [0, 1, 0], [...v(o0), ...v(i0), ...v(i1), ...v(o1)], soil);
    });
  }
  bridges(p, B, slab);
}
/** Canto de un tablero, visto desde fuera, de A a B. */
function fascia(k: Batch, a: P, b: P, y0: number, y1: number, t: number, l: number, col: THREE.Color) { const d = dist(a, b) || 1, tx = (b[0] - a[0]) / d, tz = (b[1] - a[1]) / d; k.quad([b[0], y1 - t, b[1]], [a[0], y0 - t, a[1]], [a[0], y0, a[1]], [b[0], y1, b[1]], [-tz, 0, tx], [0, 0, l, 0, l, 0.4, 0, 0.4], col); }
/** Cara inferior, pilares y estribos. */
function bridges(p: CityPlan, B: Batcher, col: THREE.Color) {
  for (const e of p.net.edges) if (e.deck) {
    const on = (s: number) => { const i = Math.max(1, e.cum.findIndex((q) => q >= s)); return e.deck![i - 1] || e.deck![i]; }; let s0 = 0; while (s0 < e.len) {
      while (s0 < e.len && !on(s0)) s0 += 1; if (s0 >= e.len) break; let s1 = s0; while (s1 < e.len && on(s1)) s1 += 1; const h = e.w / 2;
      along(p, e, s0, s1, -h, h, 6, (a, b, c, d, _s, y0, y1) => B.get('concrete', a[0], a[1]).quad([d[0], y1 - 1.15, d[1]], [c[0], y1 - 1.15, c[1]], [b[0], y0 - 1.15, b[1]], [a[0], y0 - 1.15, a[1]], [0, -1, 0], [0, 0, e.w / 3, 0, e.w / 3, 2, 0, 2], C(0x8d887e)));
      const n = Math.max(1, Math.round((s1 - s0) / 26)); // pilares: solo donde no hay calzada ni cauce debajo
      for (let i = 0; i <= n; i++) { p.net.at(e, s0 + ((s1 - s0) * i) / n, 0, S); const { x, z, hx, hz } = S, y = S.y! - 1.1, a = Math.atan2(hx, hz), end = i === 0 || i === n, g = Math.min(p.land.height(x, z), p.land.height(x + hx * 5, z + hz * 5), p.land.height(x - hx * 5, z - hz * 5)) - 1.5; if (!end && (p.land.water(x, z) < 4 || p.land.paved(x, z, y - 2.5))) continue; B.frame = frame(x, z, a); if (end) B.get('concrete', 0, 0).box(-h, g, -0.6, h, y, 0.6, 1 / 3, col); else for (const u of [-h * 0.55, h * 0.55]) B.get('concrete', 0, 0).box(u - 0.55, g, -0.55, u + 0.55, y, 0.55, 1 / 3, col); B.frame = null; }
      s0 = s1 + 1;
    }
  }
}
function roadEnds(p: CityPlan, B: Batcher) {
  for (const e of p.out.ends) {
    const f = frame(e.x - e.hx * 3, e.z - e.hz * 3, Math.atan2(e.hx, e.hz)), h = e.w / 2 + 1.5; f.y = p.land.ground(f.x, f.z); B.frame = f; const c = B.get('concrete', 0, 0), n = Math.round((2 * h) / 2.2);
    for (let i = 0; i < n; i++) { const x0 = -h + (2 * h * i) / n + 0.04, x1 = -h + (2 * h * (i + 1)) / n - 0.04, col = C(i % 2 ? 0xe9e6de : 0xc8371f); c.box(x0, -0.05, -0.32, x1, 0.32, 0.32, 0.5, col, false); c.box(x0, 0.32, -0.16, x1, 1, 0.16, 0.5, col, false); }
    B.frame = null;
  }
}

/** Triángulos y rayas pintadas: siempre a partir de la distancia recorrida y la separación al eje. */
export function markings(p: CityPlan, B: Batcher) {
  const W = C(0xe8e6df), Y = 0.012, net = p.net;
  const line = (e: Edge, off: number, s0: number, s1: number, w: number, step = 6) => { if (s1 - s0 < 0.3) return; along(p, e, s0, s1, off - w / 2, off + w / 2, step, (a, b, c, d, s, y0, y1) => { const l = dist(a, d) * 0.31, u = s * 0.31; B.get('paint', a[0], a[1]).quad([a[0], y0 + Y, a[1]], [b[0], y0 + Y, b[1]], [c[0], y1 + Y, c[1]], [d[0], y1 + Y, d[1]], [0, 1, 0], [0, u, w * 0.31, u, w * 0.31, u + l, 0, u + l], W); }); };
  const dash = (e: Edge, off: number, s0: number, s1: number, len: number, gap: number, w: number) => { for (let q = s0; q < s1 - len; q += len + gap) line(e, off, q, q + len, w, 3); };
  for (const e of net.edges) {
    const ends = [[e.a, e.sa], [e.b, e.sb]].map(([n, s]) => ({ n: net.nodes[n], s })), far = outside(e), big = ends.map((q) => q.n.es.length > 2), near = ends.map((q, i) => (big[i] ? q.s + (far ? 2 : 6.5) : 0)), s0 = near[0], s1 = e.len - near[1], half = e.w / 2;
    if (e.kind === 'pista') continue;
    if (e.kind === 'autopista') { // los carriles no se interrumpen en los enlaces; la línea de la derecha, sí
      const c0 = net.ends(e, e.a), c = net.ends(e, e.b), a = c0 ? e.sa + 5.2 : 0, z = c ? e.len - e.sb - 5.2 : e.len, last = (n: number) => net.nodes[n].es.filter((i) => net.edges[i].kind === 'autopista').length < 2; if (c0) big[0] = false; if (c) { big[1] = false; if (last(e.b)) line(e, half / 2, z, z + 0.45, half - 2, 9); } if (c0 && last(e.a)) line(e, -half / 2, a - 0.45, a, half - 2, 9);
      for (const d of [-1, 1]) { line(e, d * 0.55, a, z, 0.12); dash(e, d * 3.75, a, z, 4, 8, 0.13); line(e, d * (half - 1.7), big[0] ? Math.min(62, e.len * 0.6) : a, big[1] ? e.len - 62 : z, 0.16); } continue;
    }
    if (e.kind === 'barrio') { dash(e, 0, s0, s1, 2, 5, 0.1); continue; }
    if (e.oneway) { const q = e.kind === 'enlace' ? [net.nodes[e.a].es.some((i) => net.edges[i].kind === 'autopista') ? 58 : 14, net.nodes[e.b].es.some((i) => net.edges[i].kind === 'autopista') ? 58 : 14] : [0, 0]; line(e, -half + 0.4, q[0], e.len - q[1], 0.12); line(e, half - 0.4, q[0], e.len - q[1], 0.12); continue; }
    if (e.lanes === 2) { line(e, -0.14, s0, s1, 0.12); line(e, 0.14, s0, s1, 0.12); for (const d of [-1, 1]) dash(e, d * 3.75, s0, s1, 2.6, 4.9, 0.13); } else dash(e, 0, s0, s1, 2.8, 3.7, 0.13);
    if (e.w > 10 || far) for (const d of [-1, 1]) line(e, d * (e.parking && !(e.out && e.out.side === d) ? half - 2.45 : half - 0.35), s0, s1, 0.11);
    if (far) continue;
    // paso de cebra y línea de detención en los cruces de verdad
    const n = Math.floor((e.w - 1.2) / 1.05), room = e.len - e.sa - e.sb > 13;
    ends.forEach((q, i) => {
      if (!big[i] || !room) return; const S0 = (t: number) => (i ? e.len - q.s - t : q.s + t), span = (o: number, t0: number, t1: number, w: number) => line(e, o, Math.min(S0(t0), S0(t1)), Math.max(S0(t0), S0(t1)), w, 9);
      for (let k = 0; k < n; k++) span(-((n - 1) * 1.05) / 2 + k * 1.05, 1.1, 4.1, 0.52);
      const wide = (e.parking ? half - 2.5 : half - 0.4) - 0.3; span((i ? 1 : -1) * (wide / 2 + 0.25), 5.05, 5.5, wide);
    });
  }
  for (const z of p.driftZones) {
    B.frame = z.f; B.get('lot', 0, 0).flat(z.x0, z.z0, z.x1, z.z1, CURB + 0.012, 1 / 9, C(0xf4f0ea)); const pb = B.get('paint', 0, 0), y = CURB + 0.02;
    for (const [za, zb] of [[z.z0 + 0.8, z.z0 + 5.6], [z.z1 - 5.6, z.z1 - 0.8]]) for (let x = z.x0 + 1; x < z.x1; x += 2.7) pb.flat(x - 0.055, za, x + 0.055, zb, y, 0.31, W);
    const k0 = Math.min(1, z.z1 / 21, z.x1 / 30); for (const r of [13 * k0, 21 * k0]) for (let k = 0; k < 40; k += 2) { const a = (k / 40) * 6.2832, a2 = ((k + 1) / 40) * 6.2832, w = 0.09, q = (t: number, rr: number) => [Math.cos(t) * rr * 1.25, y, Math.sin(t) * rr * 0.72]; pb.quad(q(a, r + w), q(a, r - w), q(a2, r - w), q(a2, r + w), [0, 1, 0], [0, 0, 0.1, 0, 0.1, 0.6, 0, 0.6], C(0xffb43d)); }
    B.frame = null;
  }
}

/** Un semáforo por llegada. `phase(cruce, tramo)`: 0 rojo, 1 ámbar, 2 verde. */
export type SignalFn = (node: number, edge: number) => 0 | 1 | 2;
export function trafficSignals(p: CityPlan, group: THREE.Group, metal: THREE.Material, scatter: (list: PropAt[], g: THREE.BufferGeometry, m: THREE.Material, longe: THREE.BufferGeometry) => void): (f: SignalFn, x: number, z: number) => void {
  const { pole, heads, longe } = Props.trafficLight(), list: PropAt[] = [], who: { n: number; e: number }[] = [];
  for (const n of p.net.nodes) if (n.lights) for (const id of n.es) {
    const e = p.net.edges[id], end = e.b === n.id; if (e.oneway && !end) continue; const s = end ? e.len - e.sb - 5.6 : e.sa + 5.6; p.net.at(e, s, 0, S); const d = end ? 1 : -1, dx = S.hx * d, dz = S.hz * d, o = e.w / 2 + 0.7;
    list.push({ x: S.x - dz * o, z: S.z + dx * o, r: Math.atan2(-dx, -dz), s: 1, y: CURB }); who.push({ n: n.id, e: id });
    const a = list[list.length - 1]; p.boxes.push({ x0: a.x - 0.14, x1: a.x + 0.14, z0: a.z - 0.14, z1: a.z + 0.14, y0: 0, y1: 6, kind: 'pole' });
  }
  scatter(list, pole, metal, longe);
  // las lentes se agrupan en un puñado de copias que siguen al jugador
  const MAX = 140, per = heads.length * 3, m = new THREE.InstancedMesh(new THREE.CircleGeometry(1, 14), new THREE.MeshBasicMaterial({ toneMapped: false }), MAX * per), e = new THREE.Object3D(), root = new THREE.Object3D(); root.add(e); m.frustumCulled = false; m.count = 0; group.add(m);
  const mats = list.flatMap((a) => { root.position.set(a.x, a.y, a.z); root.rotation.y = a.r; return heads.flatMap(([x, y, z, r]) => [0, 1, 2].map((k) => { e.position.set(x, y + (1 - k) * r * 2.75, z); e.scale.setScalar(r); root.updateMatrixWorld(true); return e.matrixWorld.clone(); })); });
  const on: [number, number, number][] = [[9, 0.5, 0.25], [8, 4.2, 0.3], [0.4, 7, 2.2]], off: [number, number, number][] = [[0.09, 0.01, 0.01], [0.08, 0.05, 0.01], [0.01, 0.07, 0.03]], c = new THREE.Color();
  m.setColorAt(0, c);
  return (phase, x, z) => {
    let q = 0; for (let i = 0; i < list.length && q < MAX * per; i++) {
      const a = list[i]; if (Math.abs(a.x - x) > 330 || Math.abs(a.z - z) > 330 || (Math.hypot(a.x - x, a.z - z) > 330)) continue; const s = phase(who[i].n, who[i].e);
      for (let h = 0; h < per; h++) { m.setMatrixAt(q, mats[i * per + h]); m.setColorAt(q++, c.setRGB(...(h % 3 === s ? on[h % 3] : off[h % 3]))); }
    }
    m.count = q; m.instanceMatrix.needsUpdate = true; m.instanceColor!.needsUpdate = true;
  };
}

