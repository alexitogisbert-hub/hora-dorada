/**
 * Río, primera línea de Ipanema: qué solares se rehacen, el jardín que los separa de la acera y el paseo, que aquí no existía en 138 m.
 * Solo datos; el dibujo está en `edificios.ts` y `orla.ts`. Va después de Copacabana y en listas aparte, para no mover nada de ella.
 * El relieve no se toca: el paseo baja a la arena por unas gradas. Para deshacer la zona basta con quitar la llamada en `zona.ts`.
 */
import { makeRng } from '../../core/util';
import { area, centroid, dist, frame, inside, segDist, signed, toWorld, type Frame, type P } from '../geo';
import { within } from '../../core/collision';
import type { CityPlan, PropAt } from '../plan';
import { BASE, cajas, centro, chaflan, corta, PE, perto, recuo, type Familia, type Predio, type Rio } from './zona';

const CURB = 0.15;
/** Un punto dentro de cada manzana. */
const QUADRAS: P[] = [[4052, 3396], [3999, 3405], [3942, 3408], [3889, 3389]];
/** El paseo que ya había y el hueco hasta el de Copacabana: bordillo y borde de la arena, de oeste a este. */
const PASEO = { x0: 3857, x1: 4072, z0: 3440, z1: 3464 };
/** Por dónde va el bordillo nuevo: el borde de la avenida, con las puntas en las aceras que ya existen. */
const MEIO_FIO: P[] = [[3939.5, 3451.25], [3953, 3451.2], [3967.6, 3451.1], [3984, 3450.75], [3999.9, 3450.4], [4016, 3449.85], [4031.9, 3449.25], [4048, 3448.9], [4061.5, 3448.55]];
/** Gradas que bajan a la arena: cota y vuelo de cada una. Más altas que un pie y más bajas que una rodilla. */
export const GRADAS = [[-0.22, 0.55], [-0.59, 1.1], [-0.96, 1.65]] as const;

export interface Jardim { lote: P[]; /** Lados con murete; `porta`, metros hasta el centro de la entrada. */ muros: { a: P; b: P; porta: number | null }[]; /** Camino de la entrada al portal. */ caminho: P[] | null; tipo: 0 | 1 | 2; cor: number; matas: PropAt[] }
export interface Ipanema {
  /** Aceras de las manzanas: bordillo por fuera, solar por dentro. */
  aceras: { kerb: P[]; lot: P[] }[];
  predios: Predio[]; jardins: Jardim[]; orla: Rio['orla']; remendo: P[][];
  bancos: PropAt[]; barracas: PropAt[]; cadeiras: PropAt[]; mesas: PropAt[]; restinga: PropAt[];
  quiosques: Frame[]; posto: Frame; candeeiros: Frame[]; duchas: Frame[]; bicicletas: Frame;
  /** Cada red, con las cintas del campo ya apoyadas en la pendiente de la playa. */
  redes: { f: Frame; fitas: [number, number, number][][] }[];
}

type Ficha = { fam: Familia; n: number; cores: [number, number, number]; tom: 0 | 1 | 2 | 3; cob: 0 | 1 | 2; r?: number; /** Metros de jardín al mar y a las calles laterales. */ mar?: number; lado?: number; muro?: 0 | 1 | 2 };
const V = (x: number): [P, P] => [[x, 3300], [x, 3500]], H = (z: number): [P, P] => [[3800, z], [4100, z]];
/** Reparto de cada manzana, decidido a mano: delante, jardín y terrazas; detrás, comercio. */
function lotes(k: number, L: P[]): [P[], Ficha][] {
  if (k === 0) { const [s, r] = corta(L, ...H(3402), [4053, 3415]), [m, n] = corta(r, ...H(3385), [4053, 3393]); return [
    [s, { fam: 'lamina', n: 7, cores: [0xf6f3ec, 0xd9c8ab, 0xb58a62], tom: 2, cob: 2, mar: 4.6, lado: 2.4, muro: 0 }],
    [m, { fam: 'janelao', n: 6, cores: [0xd8b596, 0xf5efe3, 0x9a7450], tom: 2, cob: 1 }],
    [n, { fam: 'painel', n: 5, cores: [0xf1eee6, 0x3f7f9c, 0x3f4a50], tom: 0, cob: 1, r: 1.6 }]]; }
  if (k === 1) { const [s, n] = corta(L, ...H(3404.5), [3999, 3415]), [sw, se] = corta(s, ...V(3999.3), [3985, 3415]), [nw, ne] = corta(n, ...V(3998), [3985, 3395]); return [
    [sw, { fam: 'portico', n: 6, cores: [0xd3c3a5, 0xf3eee2, 0x8a7355], tom: 2, cob: 1, mar: 4.6, lado: 2.4, muro: 1 }],
    [se, { fam: 'ripado', n: 8, cores: [0xd9a98a, 0xefe3d2, 0x4a3d34], tom: 2, cob: 2, mar: 4.6, lado: 2.4, muro: 2 }],
    [nw, { fam: 'painel', n: 7, cores: [0xf4efe2, 0xd9a441, 0x4b4238], tom: 0, cob: 1 }],
    [ne, { fam: 'janelao', n: 5, cores: [0x9fb3a6, 0xf2eee3, 0xa07c58], tom: 1, cob: 1, r: 1.8 }]]; }
  if (k === 2) { const [s, n] = corta(L, ...H(3408.5), [3948, 3418]); return [
    [s, { fam: 'curvo', n: 6, cores: [0xfaf7f0, 0xcdbfa8, 0xa98259], tom: 2, cob: 1, r: 4.5, mar: 4.4, lado: 2.6, muro: 0 }],
    [n, { fam: 'jardineira', n: 7, cores: [0xb9b2a6, 0xd8cfbf, 0x9b7a58], tom: 2, cob: 1 }]]; }
  const corte = (x: number): [P, P] => [[x + 12.3, 3290], [x - 12.3, 3490]], [o, r] = corta(L, ...corte(3882), [3874, 3388]), [m, e] = corta(r, ...corte(3895.5), [3888, 3391]); return [
    [o, { fam: 'jardineira', n: 5, cores: [0xa9b59e, 0xefe7d8, 0xa98259], tom: 2, cob: 1, mar: 3.4, lado: 2, muro: 1 }],
    [m, { fam: 'lamina', n: 7, cores: [0xefe9df, 0x8fa39a, 0xb08c66], tom: 0, cob: 1, mar: 3.4, muro: 2 }],
    [e, { fam: 'ripado', n: 6, cores: [0xf7f4ec, 0xb9917a, 0x5a4034], tom: 1, cob: 1, mar: 3.2, lado: 2, muro: 0 }]];
}

/** Trozos de murete de un lado, con el hueco de la entrada. */
export const TRECHO = 2.4;
export const trechos = (a: P, b: P, porta: number | null): [number, number][] => { const L = dist(a, b); return porta === null ? [[0, L]] : [[0, porta - TRECHO / 2], [porta + TRECHO / 2, L]]; };

export function ipanema(p: CityPlan, R: Rio): Ipanema {
  const rng = makeRng(3391), quadras = QUADRAS.map(([x, z]) => p.blocks.find((b) => inside(b.kerb, x, z))!), L = p.land;
  const solar = (x: number, z: number) => quadras.some((b) => perto(b, x, z) && signed(b.lot, x, z) < 0.35);
  const caixa = (f: Frame, x0: number, x1: number, z0: number, z1: number, y0: number, y1: number, kind: 'wall' | 'fence' | 'pole' = 'wall') => p.boxes.push({ f, x0, x1, z0, z1, y0, y1, kind });
  const poste = (x: number, z: number, r: number, h: number, kind: 'pole' | 'fence' = 'pole') => p.boxes.push({ x0: x - r, x1: x + r, z0: z - r, z1: z + r, y0: -2, y1: h, kind });
  const ao = (a: P, b: P) => frame(a[0], a[1], Math.atan2(-(b[1] - a[1]), b[0] - a[0]));

  // los encargos se sortean sobre esta lista: un punto que hoy está tapado no puede reaparecer al quitar lo que lo tapaba, o cambiarían en toda la ciudad
  p.footSpots = p.footSpots.filter((q) => !(perto({ x0: 3840, x1: 4080, z0: 3360, z1: 3480 }, q.x, q.z) && p.boxes.some((b) => b.y1 > q.y + 0.45 && b.y0 < q.y + 1.7 && within(b, q.x, q.z, 0.35))));

  // ---- fuera lo viejo: edificios, patios y lo que colgaba de ellos
  p.boxes = p.boxes.filter((b) => { const [x, z] = centro(b); return !(solar(x, z) && !(b.kind === 'pole' && !quadras.some((q) => signed(q.lot, x, z) < 0))); });
  for (const k of ['doors', 'shutters', 'lamps', 'acs', 'dumpsters'] as const) p.alley[k] = p.alley[k].filter((a) => !solar(a.x, a.z));
  const antes = R.solar; R.solar = (x, z) => antes(x, z) || solar(x, z);

  // ---- edificios y jardines
  const predios: Predio[] = [], jardins: Jardim[] = [], palma = (x: number, z: number, y: number, s: number) => { const q = { x, z, y, r: rng.range(0, 6.28), s }; poste(x, z, 0.2, 6); if (x < 4000) R.coqueiros.push(q); else p.palms.push(q); };
  quadras.forEach((b, k) => {
    const lot = area(b.lot) > 0 ? b.lot : [...b.lot].reverse();
    for (const [q0, f] of lotes(k, lot)) {
      const q1 = q0.filter((v, i) => dist(v, q0[(i + 1) % q0.length]) > 0.3), N = q1.length, at = (i: number) => q1[(i + N) % N];
      const rua = q1.map((v, i) => { const w = at(i + 1); return lot.some((a, j) => { const c = lot[(j + 1) % lot.length]; return segDist(v[0], v[1], a, c) < 0.05 && segDist(w[0], w[1], a, c) < 0.05; }); });
      const mar = (nx: number, nz: number) => nz > 0.8 && Math.abs(nx) < 0.6, m = q1.map((v, i) => { const w = at(i + 1), l = dist(v, w), nx = -(w[1] - v[1]) / l, nz = (w[0] - v[0]) / l; return !rua[i] || nz < -0.5 ? 0 : mar(nx, nz) ? f.mar ?? 0 : f.lado ?? 0; });
      const q2 = recuo(q1, m), g = chaflan(q2, rua, f.r ?? 0, 6), c = centroid(q2), [cor, cor2, cor3] = f.cores, com = m.some((v) => v > 0);
      const ipa: NonNullable<Predio['ipa']> = { verde: q2.flatMap((v, i) => (m[i] > 0 ? [{ a: v, b: q2[(i + 1) % N] }] : [])) }; predios.push({ ...g, fam: f.fam, n: f.n, h: BASE + f.n * PE + 0.2, cor, cor2, cor3, tom: f.tom, cobertura: f.cob, nome: predios.length, seed: predios.length * 41 + 907, mar: [c[0], c[1] + 40], ipa });
      p.boxes.push(...cajas(g.q, g.rua, BASE + f.n * PE + 0.2)); g.q.forEach((v, i) => { const w = g.q[(i + 1) % g.q.length]; if (g.rua[i] && dist(v, w) > 0.1) caixa(ao(v, w), 0, dist(v, w), -0.6, 0, 0, BASE + f.n * PE + 0.2); }); // las rodajas dejan escalones en los lados torcidos
      if (!com) continue;
      const j: Jardim = { lote: q1, muros: [], caminho: null, tipo: f.muro ?? 0, cor: cor3, matas: [] }; jardins.push(j);
      q1.forEach((v, i) => {
        const w = at(i + 1), prev = (i + N - 1) % N; if (m[i] > 0) { const l = dist(v, w), frente = m[i] === f.mar, porta = frente ? l * (0.34 + 0.32 * rng()) : null; j.muros.push({ a: v, b: w, porta });
          if (porta !== null) { const t: P = [(w[0] - v[0]) / l, (w[1] - v[1]) / l], n: P = [t[1], -t[0]], em = (u: number, d: number): P => [v[0] + t[0] * u + n[0] * d, v[1] + t[1] * u + n[1] * d]; j.caminho = [em(porta - 1, 0), em(porta + 1, 0), em(porta + 1, m[i]), em(porta - 1, m[i])]; ipa.porta = em(porta, m[i]);
            for (const u of [porta - 3.4, porta + 3.6]) if (u > 2.6 && u < l - 2.6 && m[i] > 3) palma(...em(u, 1.5), CURB, rng.range(0.82, 1));
            for (let u = 1; u < l - 0.6; u += rng.range(0.9, 1.7)) if (Math.abs(u - porta) > 1.7) { const [x, z] = em(u, m[i] - rng.range(0.5, 0.9)); j.matas.push({ x, z, y: CURB + 0.02, r: rng.range(0, 6.28), s: rng.range(0.8, 1.35) }); } } }
        // donde acaba el jardín y el edificio vuelve a la acera, el murete gira y cierra
        if (rua[i] && rua[prev] && m[i] > 0 !== m[prev] > 0) j.muros.push(m[i] > 0 ? { a: q2[i], b: v, porta: null } : { a: v, b: q2[i], porta: null });
      });
      for (const s of j.muros) { const F = ao(s.a, s.b); for (const [u0, u1] of trechos(s.a, s.b, s.porta)) if (u1 - u0 > 0.1) caixa(F, u0, u1, -0.32, 0, 0, 1.35); }
    }
  });

  // ---- paseo: el hueco entre las dos aceras
  const velho = p.walks.filter((w) => perto(PASEO, (w.a[0] + w.c[0]) / 2, (w.a[1] + w.c[1]) / 2) && dist(w.a, w.d) > 9 && !R.orla.some((o) => o.w === w)).sort((a, b) => a.a[0] - b.a[0]), W = velho[velho.length - 1], E = R.orla[0].w;
  const dentro = [W.b, ...MEIO_FIO, E.a], fora = dentro.map((v, i): P => { if (!i) return W.c; if (i === dentro.length - 1) return E.d; const a = dentro[i - 1], b = dentro[i + 1], l = dist(a, b); return [v[0] - ((b[1] - a[1]) / l) * 11, v[1] + ((b[0] - a[0]) / l) * 11]; }), novo: Rio['orla'][number]['w'][] = [];
  for (let i = 0; i < dentro.length - 1; i++) { const n = Math.max(1, Math.round(dist(dentro[i], dentro[i + 1]) / 5)), mix = (u: P, v: P, t: number): P => [u[0] + (v[0] - u[0]) * t, u[1] + (v[1] - u[1]) * t]; for (let k = 0; k < n; k++) novo.push({ a: mix(dentro[i], dentro[i + 1], k / n), b: mix(dentro[i], dentro[i + 1], (k + 1) / n), c: mix(fora[i], fora[i + 1], (k + 1) / n), d: mix(fora[i], fora[i + 1], k / n), sea: false, end0: false, end1: false }); }
  W.end1 = false; p.walks.push(...novo);
  let s = 0; const orla = [...velho, ...novo].map((w) => { const l = (dist(w.a, w.b) + dist(w.d, w.c)) / 2, o = { w, s0: s, s1: s + l, areia: true, ipa: true }; s += l; return o; }); R.orla.push(...orla); const Lt = s;
  const calcadao = (x: number, z: number) => perto(PASEO, x, z) && orla.some(({ w }) => inside([w.a, w.b, w.c, w.d], x, z));
  // media avenida no tenía asfalto: se dibuja por debajo del bueno
  const remendo = [W, ...novo].map(({ a, b }): P[] => [[b[0] + 0.3, b[1] + 0.3], [a[0] - 0.3, a[1] + 0.3], [a[0] - 0.3, 3436], [b[0] + 0.3, 3436]]);
  for (const { w } of orla) { const F = ao(w.d, w.c), l = dist(w.d, w.c); GRADAS.forEach(([y, v], i) => caixa(F, -0.02, l + 0.02, i ? GRADAS[i - 1][1] : 0, v, -3, y)); }

  // ---- mobiliario, en metros desde el extremo oeste
  const em = (m: number, d: number) => { const o = orla.find((q) => m >= q.s0 && m < q.s1)!, t = (m - o.s0) / (o.s1 - o.s0), { a, b, c, d: e } = o.w, i: P = [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t], f: P = [e[0] + (c[0] - e[0]) * t, e[1] + (c[1] - e[1]) * t], k = d / 11; return { x: i[0] + (f[0] - i[0]) * k, z: i[1] + (f[1] - i[1]) * k, a: Math.atan2(f[0] - i[0], f[1] - i[1]) }; };
  const nochao = (x: number, z: number) => calcadao(x, z), tira = <T extends { x: number; z: number }>(l: T[]) => l.filter((q) => !nochao(q.x, q.z));
  const palmas = p.palms.filter((q) => nochao(q.x, q.z)), sobra = [...palmas, ...p.benches.filter((q) => nochao(q.x, q.z)), ...p.lamps.filter((q) => nochao(q.x, q.z))];
  p.boxes = p.boxes.filter((b) => { const c = centro(b); return !sobra.some((q) => dist(c, [q.x, q.z]) < 0.5); }); p.palms = tira(p.palms); p.benches = tira(p.benches); p.lamps = tira(p.lamps);
  p.parasols = p.parasols.filter((q) => !(q.x > PASEO.x0 - 4 && q.x < 4068 && q.z > 3446 && q.z < 3485));
  const planta = (m: number, d: number, y?: number) => { const q = em(m, d); return { ...frame(q.x, q.z, q.a), y: y ?? L.height(q.x, q.z) }; };
  const I: Ipanema = { aceras: quadras.map((b) => ({ kerb: recuo(area(b.kerb) > 0 ? b.kerb : [...b.kerb].reverse(), b.kerb.map(() => 0.28)), lot: area(b.lot) > 0 ? b.lot : [...b.lot].reverse() })), predios, jardins, orla, remendo, bancos: [], barracas: [], cadeiras: [], mesas: [], restinga: [], quiosques: [planta(Lt * 0.29, 7.2, CURB), planta(Lt * 0.72, 7.2, CURB)], posto: planta(Lt * 0.5, 17.2, 0), candeeiros: [], duchas: [planta(Lt * 0.4, 10.3, CURB), planta(Lt * 0.84, 10.3, CURB)], bicicletas: planta(Lt * 0.13, 2.1, CURB), redes: [] };
  for (const q of I.quiosques) { caixa(q, -3.1, 3.1, -1.5, 1.5, 0, 3.4); for (const [x, z, a] of [[-6.4, 0.2, 0.3], [-5.6, 2.5, 1.2], [6.3, 0.1, 0.8], [5.5, 2.6, 2], [-1.9, 3.1, 0.5], [2, 3, 1.6]] as const) { const [X, Z] = toWorld(q, x, z); I.mesas.push({ x: X, z: Z, y: CURB, r: q.a + a, s: 1 }); poste(X, Z, 0.4, CURB + 0.75, 'fence'); } }
  caixa(I.posto, -2.6, 2.6, -2, 2, -3, 6.5); for (const q of I.duchas) poste(q.x, q.z, 0.14, 2.6); caixa(I.bicicletas, -3.3, 3.3, -0.9, 0.9, 0, 1.15, 'fence');
  const ocupa: [number, number][] = [[Lt * 0.29, 9], [Lt * 0.72, 9], [Lt * 0.13, 4.6], [Lt * 0.4, 1.6], [Lt * 0.84, 1.6]], livre = (m: number, g: number) => ocupa.every(([a, r]) => Math.abs(m - a) > r + g);
  // los semáforos se plantan al dibujar las calles: aquí se calcula dónde caerán, para no poner nada encima
  const sinais: P[] = [], S = { x: 0, z: 0, hx: 0, hz: 1 }; for (const n of p.net.nodes) if (n.lights && Math.abs(n.x - 3965) < 130 && Math.abs(n.z - 3440) < 40) for (const id of n.es) { const e = p.net.edges[id], fim = e.b === n.id, d = fim ? 1 : -1, o = e.w / 2 + 0.7; p.net.at(e, fim ? e.len - e.sb - 5.6 : e.sa + 5.6, 0, S); sinais.push([S.x - S.hz * d * o, S.z + S.hx * d * o]); }
  const sinal = (x: number, z: number, r: number) => sinais.some((v) => dist(v, [x, z]) < r);
  for (let m = 9; m < Lt - 4; m += 24) { let u = m, q = planta(u, 1.1, CURB); while ((sinal(q.x, q.z, 3.5) || !livre(u, -2)) && u < Lt - 5) q = planta((u += 1), 1.1, CURB); I.candeeiros.push(q); poste(q.x, q.z, 0.12, 7); }
  for (let m = 6; m < Lt - 4; m += 13.5) if (livre(m, 1.4)) { const q = em(m, 9.3); I.bancos.push({ x: q.x, z: q.z, y: CURB, r: q.a, s: 1 }); poste(q.x, q.z, 0.45, CURB + 0.85, 'fence'); }
  // palmeras en grupos de dos o tres, no en fila
  for (let m = 15, i = 0; m < Lt - 5; i++) { const n = 2 + (i % 2); for (let k = 0; k < n; k++) { const u = m + k * rng.range(2.6, 3.6), d = k % 2 ? 4.6 : 2.9; if (u > Lt - 4) break; const q = em(u, d); if (!livre(u, 0) || sinal(q.x, q.z, 3) || I.candeeiros.some((c) => dist([c.x, c.z], [q.x, q.z]) < 1.6)) continue; palma(q.x, q.z, CURB, rng.range(0.9, 1.15)); } m += rng.range(15, 21); }

  // ---- playa: campos de red, corros de sombrillas y mata de restinga al pie de las gradas
  for (const m of [0.2, 0.62, 0.9]) {
    const q = em(Lt * m, 11), d = 20.5, x = q.x + Math.sin(q.a) * (d - 11), z = q.z + Math.cos(q.a) * (d - 11), f: Frame = { ...frame(x, z, q.a + Math.PI / 2), y: L.height(x, z) }, fitas = ([[[-4, -8], [4, -8]], [[-4, 8], [4, 8]], [[-4, -8], [-4, 8]], [[4, -8], [4, 8]]] as [P, P][]).map(([a, b]) => Array.from({ length: 9 }, (_, i): [number, number, number] => { const [X, Z] = toWorld(f, a[0] + ((b[0] - a[0]) * i) / 8, a[1] + ((b[1] - a[1]) * i) / 8); return [X, L.height(X, Z), Z]; }));
    I.redes.push({ f, fitas }); for (const k of [-4.6, 4.6]) { const [X, Z] = toWorld(f, k, 0); poste(X, Z, 0.08, 2); }
  }
  const areia = (x: number, z: number, r: number) => { const y = L.height(x, z); return y < 0 && y > -1.32 && !calcadao(x, z) && I.barracas.every((q) => dist([q.x, q.z], [x, z]) > r) && I.redes.every((q) => dist([q.f.x, q.f.z], [x, z]) > 9.5) && dist([I.posto.x, I.posto.z], [x, z]) > 5; };
  for (let i = 0; i < 1200 && I.barracas.length < 44; i++) {
    const q = em(rng.range(3, Lt - 3), 11), d = rng.range(4.5, 17), x = q.x + Math.sin(q.a) * d, z = q.z + Math.cos(q.a) * d; if (!areia(x, z, rng.chance(0.6) ? 3.1 : 6)) continue;
    I.barracas.push({ x, z, y: L.height(x, z), r: rng.range(0, 6.28), s: rng.range(0.92, 1.08) });
    for (let c = 0, n = rng.int(1, 3); c < n; c++) { const a = q.a + (c - (n - 1) / 2) * 0.8 + rng.range(-0.15, 0.15), cx = x + Math.sin(a) * 1.25, cz = z + Math.cos(a) * 1.25; I.cadeiras.push({ x: cx, z: cz, y: L.height(cx, cz), r: a, s: 1 }); }
  }
  for (let m = 4; m < Lt - 3; m += rng.range(1.1, 2.2)) { if (Math.sin(m * 0.19) + Math.sin(m * 0.083 + 1) < 0.35) continue; const q = em(m, 11), d = rng.range(2.1, 3.3), x = q.x + Math.sin(q.a) * d, z = q.z + Math.cos(q.a) * d; if (areia(x, z, 1.6)) I.restinga.push({ x, z, y: L.height(x, z) - 0.06, r: rng.range(0, 6.28), s: rng.range(0.7, 1.25) }); }
  return I;
}
