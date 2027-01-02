/**
 * Cima del Corcovado: la estatua con su pedestal, el mirador, la escalinata, la parada de coches, el quiosco de recuerdos y la mata atlántica.
 * El terreno, la carretera y su barrera final no se tocan: todo se apoya en la ladera tal como es.
 * De lejos solo queda la estatua, en una malla que cambia de nivel con la distancia; lo demás deja de dibujarse a `CORTE` metros.
 */
import * as THREE from 'three';
import type { Box } from '../../core/collision';
import { clamp, makeRng } from '../../core/util';
import type { Batch, Batcher } from '../batch';
import * as Flora from '../flora';
import { dist, frame, toLocal, toWorld, type Frame, type P } from '../geo';
import type { CityPlan, PropAt } from '../plan';
import { Lado } from './fachadas';
import { NOMES_COR } from './texturas';

/** Centro de la estatua y hacia dónde mira. Movida un metro al este ya asoma en más puntos de la arena de Copacabana. */
const CX = 3896, CZ = 3166, RUMO = Math.PI / 3, PISO = 83.2, RAIO = 11, PEDESTAL = 4.9;
/** Escalinata y mirador bajo, en metros delante de la estatua. */
const N_DEG = 20, ESPELHO = 0.18, PISADA = 0.34, Z0 = 10.6, Z1 = Z0 + N_DEG * PISADA, BAIXO = PISO - N_DEG * ESPELHO, ZB = Z1 + 1.4, RB = 7;
/** Distancias (m) a las que cambia la estatua y a la que desaparece la obra. */
const PERTO = 70, CORTE = 230;
const C = (h: number, k = 1) => new THREE.Color(h).multiplyScalar(k);
const F0: Frame = { ...frame(CX, CZ, RUMO), y: 0 };
/** Pasarela de la explanada al rellano donde acaba la carretera. */
const PONTE = (() => { const a = Math.atan2(3879.5 - CX, 3169.5 - CZ); return { f: { ...frame(CX, CZ, a), y: 0 } as Frame, w0: 10.4, w1: 16.4, h: 2.1, ang: a - RUMO }; })();

interface Guarda { a: P; b: P; ya: number; yb: number }
export interface Corcovado { guardas: Guarda[]; luzes: { x: number; y: number; z: number }[]; quiosque: Frame; piso: { q: P[]; y: number[]; vaga: boolean }[]; vagas: Frame[]; placas: Frame[]; pilotes: P[]; matas: PropAt[]; fetos: PropAt[]; copas: PropAt[]; flores: PropAt[]; palmitos: PropAt[]; plano: CityPlan }

/** Rellano natural: borde por el que se cae la ladera, de norte a sur y de vuelta a la pasarela. */
const BORDA: P[] = [[3857.3, 3152], [3857.3, 3158], [3857.5, 3164], [3858.6, 3169], [3860.6, 3172], [3863.4, 3174.9], [3866.2, 3177.9], [3869, 3180.6], [3872.2, 3183.3], [3874.6, 3181], [3877.2, 3178.6], [3879.8, 3176.2], [3881, 3174.4], [3880.5, 3171.35]];

/** Datos y colisiones. Se llama al final de `rio()`, con el plano ya completo. */
export function corcovado(p: CityPlan): Corcovado {
  const L = p.land, rng = makeRng(7301), chao = (x: number, z: number) => L.ground(x, z);
  const caixa = (f: Frame, x0: number, x1: number, z0: number, z1: number, y0: number, y1: number, kind: Box['kind'] = 'step') => p.boxes.push({ f: { ...f, y: 0 }, x0, x1, z0, z1, y0, y1, kind });
  const poste = (x: number, z: number, r: number, y0: number, y1: number, kind: Box['kind'] = 'pole') => p.boxes.push({ x0: x - r, x1: x + r, z0: z - r, z1: z + r, y0, y1, kind });

  // ---- fuera los árboles que caen dentro de la obra, con su colisión
  const naObra = (x: number, z: number, m: number) => { const [u, w] = toLocal(F0, x, z), [a, b] = toLocal(PONTE.f, x, z); return Math.hypot(u, w) < RAIO + m || (Math.abs(u) < RB + m && w > 0 && w < ZB + m) || Math.hypot(u, w - ZB) < RB + m || (Math.abs(a) < PONTE.h + m && b > 0 && b < PONTE.w1 + m) || (x > 3856 - m && x < 3882 + m && z > 3151 - m && z < 3184 + m && chao(x, z) > 80); };
  const fora = p.trees.filter((t) => t.y > 50 && naObra(t.x, t.z, 2)); p.trees = p.trees.filter((t) => !fora.includes(t));
  p.boxes = p.boxes.filter((b) => b.kind !== 'pole' || b.f || !fora.some((t) => dist([(b.x0 + b.x1) / 2, (b.z0 + b.z1) / 2], [t.x, t.z]) < 0.3));

  // ---- macizos: llegan hasta la roca, así que nadie puede quedar atrapado debajo
  const FUNDO = 54;
  for (let w = -RAIO; w < RAIO; w++) { const h = Math.sqrt(RAIO * RAIO - (w + 0.5) ** 2); caixa(F0, -h, h, w, w + 1, FUNDO, PISO); }
  caixa(F0, -4.6, 4.6, 7, Z0, FUNDO, PISO);
  for (let i = 0; i < N_DEG; i++) caixa(F0, -4.6, 4.6, Z0 + i * PISADA, Z0 + (i + 1) * PISADA, FUNDO, PISO - (i + 1) * ESPELHO);
  caixa(F0, -RB, RB, Z1, ZB, FUNDO, BAIXO); for (let w = 0; w < RB; w += 0.7) { const h = Math.sqrt(RB * RB - (w + 0.35) ** 2); caixa(F0, -h, h, ZB + w, ZB + w + 0.7, FUNDO, BAIXO); }
  caixa(PONTE.f, -PONTE.h, PONTE.h, PONTE.w0, PONTE.w1, 76, PISO);
  // pedestal: gradas, cuerpo ochavado y la figura, para que ni la cámara ni nadie la atraviese
  caixa(F0, -3.5, 3.5, -3.5, 3.5, PISO, PISO + 0.34); caixa(F0, -3.05, 3.05, -3.05, 3.05, PISO, PISO + 0.68); caixa(F0, -2.5, 2.5, -2.5, 2.5, PISO, PISO + PEDESTAL, 'wall'); caixa(F0, -1.5, 1.5, -1.2, 1.2, PISO + PEDESTAL, PISO + PEDESTAL + 18, 'wall');

  // ---- barandillas
  const guardas: Guarda[] = [], guarda = (a: P, b: P, ya: number, yb = ya) => { guardas.push({ a, b, ya, yb }); const l = dist(a, b), n = Math.max(1, Math.round(Math.abs(ya - yb) / 0.35)), f = frame(a[0], a[1], Math.atan2(-(b[1] - a[1]), b[0] - a[0])); for (let i = 0; i < n; i++) { const y0 = ya + ((yb - ya) * i) / n, y1 = ya + ((yb - ya) * (i + 1)) / n; caixa(f, (l * i) / n, (l * (i + 1)) / n, -0.16, 0.16, Math.min(y0, y1) - 1.2, Math.max(y0, y1) + 1.22, 'fence'); } };
  const em = (u: number, w: number): P => toWorld(F0, u, w), arco = (t0: number, t1: number, r: number, w: number, y: number, passo: number) => { const n = Math.max(1, Math.round(((t1 - t0) * r) / passo)); for (let i = 0; i < n; i++) { const a = t0 + ((t1 - t0) * i) / n, b = t0 + ((t1 - t0) * (i + 1)) / n; guarda(em(Math.sin(a) * r, w + Math.cos(a) * r), em(Math.sin(b) * r, w + Math.cos(b) * r), y); } };
  const r = RAIO - 0.25, tb = (PONTE.ang + 2 * Math.PI) % (2 * Math.PI), fb = Math.asin((PONTE.h - 0.1) / r), ta = Math.asin(4.45 / r);
  arco(ta, tb - fb, r, 0, PISO, 2.9); arco(tb + fb, 2 * Math.PI - ta, r, 0, PISO, 2.9);
  for (const s of [-1, 1]) { const u = s * 4.45; guarda(em(u, Math.cos(ta) * r), em(u, Z0), PISO); guarda(em(u, Z0), em(u, Z1 + 0.05), PISO, BAIXO); guarda(em(u, Z1 + 0.05), em(s * (RB - 0.25), Z1 + 0.05), BAIXO); guarda(em(s * (RB - 0.25), Z1 + 0.05), em(s * (RB - 0.25), ZB), BAIXO); const v = s * (PONTE.h - 0.15); guarda(toWorld(PONTE.f, v, 10.5), toWorld(PONTE.f, v, PONTE.w1 - 0.1), PISO); }
  arco(-Math.PI / 2, Math.PI / 2, RB - 0.25, ZB, BAIXO, 2.7);
  for (let i = 1; i < BORDA.length; i++) { const a = BORDA[i - 1], b = BORDA[i], n = Math.max(1, Math.round(dist(a, b) / 2.6)), q = (t: number): P => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t]; for (let k = 0; k < n; k++) { const u = q(k / n), v = q((k + 1) / n); guarda(u, v, chao(...u), chao(...v)); } }

  // ---- suelo del rellano: se adapta a la ladera y respeta el asfalto
  const piso: Corcovado['piso'] = [], beira = (z: number) => { for (let i = 1; i < BORDA.length; i++) { const [x0, z0] = BORDA[i - 1], [x1, z1] = BORDA[i]; if (z1 > z0 && z >= z0 && z <= z1) return x0 + ((x1 - x0) * (z - z0)) / (z1 - z0); } return 3872; }, leste = (z: number) => { if (z < 3174.4) return 3881.1; for (let i = BORDA.length - 1; i > 0; i--) { const [x0, z0] = BORDA[i], [x1, z1] = BORDA[i - 1]; if (z >= z0 && z <= z1) return x0 + ((x1 - x0) * (z - z0)) / (z1 - z0); } return 3872.3; };
  const asfalto = (x: number, z: number) => L.paved(x, z), fundo = (x: number, z: number) => asfalto(x, z) && [[1, 0], [-1, 0], [0, 1], [0, -1]].every(([a, b]) => asfalto(x + a * (z < 3166 ? 0.4 : 1), z + b)), E = 0.5, // el arcén que la carretera deja sin asfaltar se cubre por debajo de ella
    faixa = (x0: number, x1: number, z: number) => { if (x1 - x0 < 0.05) return; const q: P[] = [[x0, z + E], [x1, z + E], [x1, z], [x0, z]]; piso.push({ q, y: q.map(([x, w]) => (asfalto(x, w) ? Math.max(chao(x, w) - 0.012, L.height(x, w) + 0.04) : chao(x, w) + 0.06)), vaga: z < 3164.2 }); };
  for (let z = 3152; z < 3183; z += E) {
    const a = beira(z + E / 2), b = z < 3166.5 ? 3868 : leste(z + E / 2); let x0 = a;
    for (let x = a; x < b; x += E) { const n = Math.min(b, x + E), pav = fundo((x + n) / 2, z + E / 2); if (pav) { faixa(x0, x, z); x0 = n; } else if (n - x0 >= 1 || n >= b) { faixa(x0, n, z); x0 = n; } }
  }

  // ---- aparcamiento en batería, junto al arcén y antes de la barrera
  const vagas = [0, 1, 2, 3].map((i): Frame => ({ ...frame(3860.9, 3153.9 + i * 2.75, -Math.PI / 2), y: 0 }));
  for (const f of vagas) { const [x, z] = toWorld(f, 0, 2.55); caixa({ ...frame(x, z, f.a) }, -0.85, 0.85, -0.09, 0.09, chao(x, z) - 0.3, chao(x, z) + 0.13); }
  // ---- quiosco, de espaldas a la ladera
  const quiosque: Frame = { ...frame(3869, 3176.4, Math.PI * 0.75), y: 83.3 }; caixa(quiosque, -2.5, 2.5, -1.25, 1.25, 82, 86.2, 'wall');
  const placas: Frame[] = [{ ...frame(3862.6, 3166.3, Math.PI), y: chao(3862.6, 3166.3) }, { ...frame(3880.1, 3166.6, -Math.PI / 2 - 0.25), y: chao(3880.1, 3166.6) }]; for (const f of placas) caixa(f, -0.95, 0.95, -0.12, 0.12, f.y! - 0.5, f.y! + 2.3, 'fence');

  // ---- pilotes a la entrada de la pasarela: pasa quien va a pie, no un coche
  const pilotes = [-0.68, 0.68].map((u) => toWorld(PONTE.f, u, PONTE.w1 - 0.3)); for (const [x, z] of pilotes) poste(x, z, 0.14, PISO - 1, PISO + 0.85, 'fence');

  // ---- farolas
  const luzes: Corcovado['luzes'] = [], luz = (q: P, y: number) => { luzes.push({ x: q[0], y: y + 3.5, z: q[1] }); poste(q[0], q[1], 0.11, y - 0.5, y + 3.6); };
  for (const t of [0.75, 1.75, 2.9, 4.95, 5.6]) luz(em(Math.sin(t) * (r - 0.75), Math.cos(t) * (r - 0.75)), PISO); for (const s of [-1, 1]) luz(em(s * 6, ZB + 0.3), BAIXO);
  for (const q of [[3860.2, 3166.5], [3865.4, 3175.7], [3876.6, 3177.4], [3858.5, 3156.4], [3879.9, 3173.6]] as P[]) luz(q, chao(...q));

  // ---- mata atlántica: sotobosque apretado en la ladera, palmitos, copas bajas y alguna quaresmeira en flor
  const K: Corcovado = { guardas, luzes, quiosque, piso, vagas, placas, pilotes, matas: [], fetos: [], copas: [], flores: [], palmitos: [], plano: p };
  const livre = (x: number, z: number, m: number) => !naObra(x, z, m) && !asfalto(x, z) && L.fromRoad(x, z) > m * 0.6 + 0.6 && !(x > 3864 && x < 3884 && z > 3150 && z < 3168 && m > 1.2) && p.footSpots.every((s) => dist([s.x, s.z], [x, z]) > 3);
  const longeDe = (l: PropAt[], x: number, z: number, d: number) => l.every((q) => dist([q.x, q.z], [x, z]) > d);
  for (let i = 0; i < 5200; i++) {
    const a = rng.range(0, 6.283), d = 9 + 50 * Math.sqrt(rng()), x = 3884 + Math.cos(a) * d * 1.12, z = 3168 + Math.sin(a) * d, y = chao(x, z), t = rng(); if (y < 52) continue;
    const s = rng.range(0.8, 1.3), q = { x, z, y, r: rng.range(0, 6.283), s }, [u, w] = toLocal(F0, x, z), vista = w > ZB && Math.abs(u) < 16; // delante del mirador bajo nada sube hasta tapar la vista
    if (t < 0.12) { if (K.copas.length < 46 && livre(x, z, 2.6) && y < 78 && longeDe([...K.copas, ...K.flores], x, z, 5) && !(vista && y > 69)) { K.copas.push({ ...q, y: y - 0.2 }); poste(x, z, 0.2, y - 1, y + 4); } }
    else if (t < 0.15) { if (K.flores.length < 9 && livre(x, z, 2.6) && y < 79 && longeDe([...K.copas, ...K.flores], x, z, 6) && !(vista && y > 69)) { K.flores.push({ ...q, y: y - 0.2 }); poste(x, z, 0.2, y - 1, y + 4); } }
    else if (t < 0.22) { if (K.palmitos.length < 22 && livre(x, z, 2) && y < 77 && longeDe([...K.palmitos, ...K.copas], x, z, 3) && !(vista && y > 67)) { K.palmitos.push({ ...q, y: y - 0.2, s: s * 0.85 }); poste(x, z, 0.16, y - 1, y + 5); } }
    else if (t < 0.62) { if (K.matas.length < 330 && livre(x, z, 1.1) && longeDe(K.matas, x, z, 1.7)) K.matas.push({ ...q, y: y - 0.25 }); }
    else if (K.fetos.length < 420 && livre(x, z, 0.5) && longeDe(K.fetos, x, z, 1)) K.fetos.push({ ...q, y: y - 0.08 });
  }
  return K;
}

// ------------------------------------------------------------------ la estatua: un campo de distancias y su malla, a tres resoluciones

const smin = (a: number, b: number, k: number) => { const h = Math.max(k - Math.abs(a - b), 0) / k; return Math.min(a, b) - h * h * k * 0.25; }, smax = (a: number, b: number, k: number) => -smin(-a, -b, k);
const elip = (x: number, y: number, z: number, a: number, b: number, c: number) => { const k = Math.hypot(x / a, y / b, z / c), q = Math.hypot(x / (a * a), y / (b * b), z / (c * c)); return q < 1e-6 ? -Math.min(a, b, c) : (k * (k - 1)) / q; };
const capsula = (x: number, y: number, z: number, a: number[], b: number[], r0: number, r1 = r0) => { const u = b[0] - a[0], v = b[1] - a[1], w = b[2] - a[2], t = clamp(((x - a[0]) * u + (y - a[1]) * v + (z - a[2]) * w) / (u * u + v * v + w * w), 0, 1); return Math.hypot(x - a[0] - u * t, y - a[1] - v * t, z - a[2] - w * t) - (r0 + (r1 - r0) * t); };
const caixote = (x: number, y: number, z: number, a: number, b: number, c: number, r: number) => { const u = Math.abs(x) - a + r, v = Math.abs(y) - b + r, w = Math.abs(z) - c + r; return Math.hypot(Math.max(u, 0), Math.max(v, 0), Math.max(w, 0)) + Math.min(Math.max(u, v, w), 0) - r; };
const tabela = (T: number[][], y: number, k: number) => { if (y <= T[0][0]) return T[0][k]; for (let i = 1; i < T.length; i++) if (y <= T[i][0]) { const t = (y - T[i - 1][0]) / (T[i][0] - T[i - 1][0]), e = t * t * (3 - 2 * t); return T[i - 1][k] + (T[i][k] - T[i - 1][k]) * e; } return T[T.length - 1][k]; };
const rampa = (a: number, b: number, v: number) => { const t = clamp((v - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); };
/** Túnica: altura, media anchura, medio fondo. */
const CORPO = [[0, 1.78, 1.38], [1, 1.66, 1.28], [5, 1.5, 1.14], [9.2, 1.44, 1.08], [11.4, 1.5, 1.1], [13.6, 1.78, 1.18], [15.2, 1.72, 1.02], [16, 1.05, 0.78], [16.7, 0.5, 0.5]];
/** Manga: a qué altura van el hombro y el vuelo que cuelga, según se aleja del cuerpo. */
const MANGA = [[0.6, 15.85, 12.2], [1.8, 15.82, 12.7], [3.2, 15.66, 13.5], [5, 15.5, 13.86], [6.3, 15.42, 13.62], [7.05, 15.38, 13.3]];
function tunica(x: number, y: number, z: number) {
  const ax = Math.abs(x), a = tabela(CORPO, y, 1), b = tabela(CORPO, y, 2), ang = Math.atan2(x / a, z / b), baixo = 1 - rampa(7.5, 11.5, y), alto = 1 - baixo;
  // abajo la tela cae en pliegues verticales, hondos en el bajo; arriba el manto cruza el pecho hacia el hombro izquierdo
  const cae = baixo * (0.1 + 0.05 * (1 - y / 11)) * (Math.sin(ang * 8 + 0.9 * Math.sin(y * 0.33 + 1)) + 0.45 * Math.sin(ang * 17 + y * 0.28)), diag = y - x * 0.95, cruza = alto * (0.03 + 0.014 * Math.sin(x * 1.9 + y * 1.3)) * (Math.sin(diag * 3.3 + 0.9 * Math.sin(ang * 2 + y * 0.5)) + 0.6 * Math.sin(diag * 7.1 + x * 1.3)) * rampa(-0.3, 0.4, z) * (1 - rampa(15.2, 15.9, y)), borda = 0.13 * rampa(10.05, 9.9, diag - 0.35 * Math.sin(ang * 2)) * rampa(5.2, 6.4, diag) * (0.55 + 0.45 * rampa(-0.4, 0.5, z));
  let d = (Math.hypot(x / a, z / b) - 1) * Math.min(a, b) * 0.86 - cae - cruza - borda; d = Math.max(d, -y, y - 16.7);
  { const t = tabela(MANGA, ax, 1), v = tabela(MANGA, ax, 2) + 0.09 * Math.sin(ax * 5.2) * rampa(0.6, 2, ax), cy = (t + v) / 2, hy = (t - v) / 2, w = 0.94 - 0.055 * ax, k = Math.hypot((y - cy) / hy, z / w), m = (k - 1) * Math.min(hy, w) * 0.86 - 0.055 * Math.sin(ax * 3.1 - (y - t) * 2.3 + (z > 0 ? 0 : 1)) * rampa(t, t - 0.9, y) * rampa(0.6, 2, ax); d = smin(d, smax(Math.max(m, ax - 7.02), -Math.max(m + 0.3, 6.35 - ax), 0.08), 0.75); }
  return d;
}
const antebraco = (ax: number, y: number, z: number) => capsula(ax, y, z, [4.6, 14.85, 0], [7.4, 14.82, 0.03], 0.42, 0.27);
/** Mano abierta, con la palma al frente y el pulgar arriba. */
function mao(ax: number, y: number, z: number, gordo = 0) {
  let d = smin(antebraco(ax, y, z), caixote(ax - 7.72, y - 14.82, z - 0.05, 0.42, 0.37, 0.14, 0.12), 0.25);
  for (let i = 0; i < 4; i++) { const v = (i - 1.5) * 0.19; d = smin(d, capsula(ax, y, z, [8.02, 14.82 + v, 0.05], [8.52 + [0.1, 0.24, 0.28, 0.14][i], 14.82 + v * 1.3, 0.13], 0.092, 0.07), 0.05); }
  return smin(d, capsula(ax, y, z, [7.5, 15.08, 0.08], [7.98, 15.48, 0.2], 0.11, 0.08), 0.12) - gordo;
}
/** Cabeza algo inclinada: pelo largo con raya en medio, barba y rasgos sobrios, como pide la escala. */
function cabeca(x: number, y0: number, z0: number) {
  const c = Math.cos(0.2), s = Math.sin(0.2), y1 = y0 - 16.6, z1 = z0 - 0.02, y = y1 * c + z1 * s, z = z1 * c - y1 * s, ax = Math.abs(x); // origen en el cuello
  let d = smin(elip(ax, y - 1.16, z - 0.06, 0.56, 0.86, 0.7), capsula(ax, y, z, [0, -1, -0.1], [0, 0.6, 0], 0.5, 0.42), 0.25); // cráneo y cuello
  d = smin(d, elip(ax, y - 0.62, z - 0.42, 0.4, 0.42, 0.34) - 0.02 * Math.sin(x * 16 + y * 5), 0.16); // barba
  d = smin(d, capsula(ax, y, z, [0.05, 1.32, 0.69], [0.36, 1.3, 0.56], 0.085, 0.06), 0.1); // cejas
  d = smax(d, -elip(ax - 0.215, y - 1.17, z - 0.77, 0.15, 0.1, 0.16), 0.08); d = smin(d, elip(ax - 0.215, y - 1.165, z - 0.6, 0.12, 0.075, 0.1), 0.03); // órbitas y párpados
  d = smin(d, capsula(ax, y, z, [0, 1.27, 0.7], [0, 0.97, 0.87], 0.065, 0.095), 0.07); d = smin(d, capsula(ax, y, z, [0, 0.84, 0.78], [0.2, 0.76, 0.69], 0.06, 0.05), 0.05); // nariz y bigote
  const onda = 0.035 * Math.sin(y * 8 + ax * 5 + Math.atan2(z, ax) * 3) + 0.02 * Math.sin(Math.atan2(z, ax) * 15 + y * 3); // mechones
  let h = elip(ax, y - 1.3, z + 0.12, 0.72, 0.82, 0.84); h = smin(h, capsula(ax, y, z, [0.55, 1.2, 0], [0.66, -0.1, 0.12], 0.3, 0.33), 0.25); h = smin(h, elip(ax, y - 0.3, z + 0.42, 0.78, 1.1, 0.4), 0.3) - onda;
  h = smax(h, -elip(ax, y - 0.86, z - 1.0, 0.43, 0.84, 0.74), 0.1); h = smax(h, 0.03 - Math.hypot(ax, Math.max(0, 2.02 - y) * 0.8), 0.09); // la cara abierta y la raya
  return smin(d, h, 0.07);
}
type Campo = (x: number, y: number, z: number) => number;
/** Malla de un campo de distancias («surface nets»): un vértice por celda cortada, normales del propio campo y sombra de contacto cocida. */
function malhar(B: Batch, f: Campo, lo: number[], hi: number[], e: number, cor: (x: number, y: number, z: number) => THREE.Color) {
  const n = lo.map((v, i) => Math.ceil((hi[i] - v) / e) + 1), [nx, ny, nz] = n, D = new Float32Array(nx * ny * nz), V = new Int32Array(nx * ny * nz).fill(-1), I = (i: number, j: number, k: number) => i + nx * (j + ny * k), q = [0, 0, 0], h = e * 0.35; let vi = B.pos.length / 3;
  for (let k = 0; k < nz; k++) for (let j = 0; j < ny; j++) for (let i = 0; i < nx; i++) D[I(i, j, k)] = f(lo[0] + i * e, lo[1] + j * e, lo[2] + k * e);
  for (let k = 0; k < nz - 1; k++) for (let j = 0; j < ny - 1; j++) for (let i = 0; i < nx - 1; i++) {
    let m = 0; q[0] = q[1] = q[2] = 0;
    for (let a = 0; a < 3; a++) for (let c = 0; c < 4; c++) { const o = [0, 0, 0]; o[(a + 1) % 3] = c & 1; o[(a + 2) % 3] = c >> 1; const d0 = D[I(i + o[0], j + o[1], k + o[2])]; o[a] = 1; const d1 = D[I(i + o[0], j + o[1], k + o[2])]; if (d0 < 0 === d1 < 0) continue; o[a] = d0 / (d0 - d1); q[0] += o[0]; q[1] += o[1]; q[2] += o[2]; m++; }
    if (!m) continue; const x = lo[0] + (i + q[0] / m) * e, y = lo[1] + (j + q[1] / m) * e, z = lo[2] + (k + q[2] / m) * e; let a = f(x + h, y, z) - f(x - h, y, z), b = f(x, y + h, z) - f(x, y - h, z), c = f(x, y, z + h) - f(x, y, z - h); const l = Math.hypot(a, b, c) || 1; a /= l; b /= l; c /= l;
    const s = 0.16, ao = clamp(0.35 + 0.65 * (f(x + a * s, y + b * s, z + c * s) / s), 0.45, 1) * (0.86 + 0.14 * clamp(b + 0.7, 0, 1)), t = cor(x, y, z), g = B.f!;
    B.pos.push(g.x + x * g.c + z * g.s, y + g.y!, g.z - x * g.s + z * g.c); B.nor.push(a * g.c + c * g.s, b, c * g.c - a * g.s); B.uv.push((Math.abs(c) >= Math.abs(a) ? x : z) / 1.5, (Math.abs(b) > 0.8 ? z : y) / 1.5); B.col.push(t.r * ao, t.g * ao, t.b * ao); V[I(i, j, k)] = vi++;
  }
  for (let k = 1; k < nz - 1; k++) for (let j = 1; j < ny - 1; j++) for (let i = 1; i < nx - 1; i++) {
    const d = D[I(i, j, k)] < 0, lado = (o: boolean, a: number, b: number, c: number, g: number) => { if (a < 0 || b < 0 || c < 0 || g < 0) return; if (o) B.idx.push(a, b, c, a, c, g); else B.idx.push(a, c, b, a, g, c); };
    if (d !== D[I(i + 1, j, k)] < 0) lado(d, V[I(i, j - 1, k - 1)], V[I(i, j, k - 1)], V[I(i, j, k)], V[I(i, j - 1, k)]);
    if (d !== D[I(i, j + 1, k)] < 0) lado(d, V[I(i - 1, j, k - 1)], V[I(i - 1, j, k)], V[I(i, j, k)], V[I(i, j, k - 1)]);
    if (d !== D[I(i, j, k + 1)] < 0) lado(d, V[I(i - 1, j - 1, k)], V[I(i, j - 1, k)], V[I(i, j, k)], V[I(i - 1, j, k)]);
  }
}
/** Tramos del índice de la malla: [cerca, media, lejos]. */
const NIVEIS: [number, number][] = [[0, 0], [0, 0], [0, 0]];
const SABAO = C(0xcfd0c4), manchada = (x: number, y: number, z: number) => C(0xcfd0c4).multiplyScalar(0.95 + 0.05 * Math.sin(x * 1.7 + y * 0.9) * Math.sin(y * 0.6 - z * 2.1));
function estatua(B: Batch) {
  B.f = { ...F0, y: PISO + PEDESTAL }; const marco = (i: number, f: () => void) => { const a = B.idx.length; f(); NIVEIS[i] = [a, B.idx.length - a]; };
  marco(0, () => {
    malhar(B, tunica, [-7.45, -0.2, -1.95], [7.45, 16.9, 1.95], 0.165, manchada); malhar(B, cabeca, [-1.2, 15.5, -1.25], [1.2, 19.15, 1.35], 0.07, manchada);
    malhar(B, (x, y, z) => mao(x, y, z), [6.3, 14.2, -0.5], [9, 15.75, 0.55], 0.065, manchada); malhar(B, (x, y, z) => mao(-x, y, z), [-9, 14.2, -0.5], [-6.3, 15.75, 0.55], 0.065, manchada);
  });
  marco(1, () => malhar(B, (x, y, z) => Math.min(tunica(x, y, z), cabeca(x, y, z), mao(Math.abs(x), y, z, 0.06)), [-9.3, -0.4, -2], [9.3, 19.4, 2], 0.4, manchada));
  marco(2, () => { // silueta: seis anillos para la túnica, dos brazos de cuatro caras, la cabeza y el bastión que la sostiene
    const anel = (Q: [number, number, number, number, number][], n: number, c: THREE.Color) => { const i0 = B.pos.length / 3; Q.forEach(([cx, y, a, b, cz]) => { for (let i = 0; i < n; i++) { const t = (i / n) * 6.2832, x = cx + Math.sin(t) * a, z = cz + Math.cos(t) * b, g = B.f!; B.pos.push(g.x + x * g.c + z * g.s, y + g.y!, g.z - x * g.s + z * g.c); const u = Math.sin(t), w = Math.cos(t); B.nor.push(u * g.c + w * g.s, 0.05, w * g.c - u * g.s); B.uv.push((t * a) / 1.5, y / 1.5); B.col.push(c.r, c.g, c.b); } }); for (let j = 0; j < Q.length - 1; j++) for (let i = 0; i < n; i++) { const a = i0 + j * n + i, b = i0 + j * n + ((i + 1) % n); B.idx.push(a, b, b + n, a, b + n, a + n); } };
    const K = SABAO.clone().multiplyScalar(0.9); anel([[0, 0, 1.78, 1.38, 0], [0, 5, 1.55, 1.2, 0], [0, 11.4, 1.55, 1.15, 0], [0, 14, 1.9, 1.15, 0], [0, 15.8, 1.2, 0.85, 0], [0, 16.6, 0.72, 0.62, 0], [0, 17.9, 0.78, 0.9, 0.06], [0, 18.85, 0.25, 0.3, 0.1]], 6, K);
    for (const s of [-1, 1]) { const P0: [number, number, number][] = [[1, 15.85, 12.4], [3.2, 15.66, 13.5], [7, 15.4, 13.3], [7.05, 15.12, 14.5], [8.8, 15.05, 14.6]]; P0.forEach(([x, t, b], i) => { if (!i) return; const [x0, t0, b0] = P0[i - 1], w0 = i > 3 ? 0.18 : 0.8 - i * 0.08, w1 = i > 2 ? 0.16 : 0.72 - i * 0.08, n = s > 0 ? 1 : -1, qd = (a: number[], bb: number[], c: number[], d: number[], nn: number[]) => B.quad(...((n > 0 ? [a, bb, c, d] : [bb, a, d, c]) as [number[], number[], number[], number[]]), nn, [0, 0, 1, 0, 1, 1, 0, 1], K); qd([s * x0, b0, w0], [s * x, b, w1], [s * x, t, w1], [s * x0, t0, w0], [0, 0, 1]); qd([s * x, b, -w1], [s * x0, b0, -w0], [s * x0, t0, -w0], [s * x, t, -w1], [0, 0, -1]); qd([s * x0, t0, w0], [s * x, t, w1], [s * x, t, -w1], [s * x0, t0, -w0], [0, 1, 0]); qd([s * x0, b0, -w0], [s * x, b, -w1], [s * x, b, w1], [s * x0, b0, w0], [0, -1, 0]); }); }
    const g = B.f!; B.f = { ...F0, y: 0 }; anel([[0, PISO, 3, 3, 0], [0, PISO + PEDESTAL, 2.7, 2.7, 0]], 6, C(0x6d6a66)); anel([[0, 66, RAIO + 0.3, RAIO + 0.3, 0], [0, PISO, RAIO, RAIO, 0]], 10, C(0x8d867a)); B.f = g;
  });
}

// ------------------------------------------------------------------ materiales

const MAX_LUZ = 14, uLamp = { value: Array.from({ length: MAX_LUZ }, () => new THREE.Vector3(0, -999, 0)) };
/** Focos al pie, a los lados y delante, y dos en la espalda: alumbran de abajo arriba, así que mandan las normales que miran al suelo y al frente. */
const uFoco = { value: [[-7.5, 8], [7.5, 8], [-10, -1], [10, -1], [-4, -9.5], [4, -9.5]].map(([u, w]) => { const [x, z] = toWorld(F0, u, w); return new THREE.Vector3(x, PISO + 1, z); }) };
/** Añade luz propia de noche a un material ya preparado, sin tocar el sistema compartido. */
function acende(m: THREE.MeshStandardMaterial, nome: string, glsl: string, uniforms: Record<string, THREE.IUniform>) {
  const antes = m.onBeforeCompile; m.customProgramCacheKey = () => 'corco-' + nome;
  m.onBeforeCompile = (sh, r) => { antes.call(m, sh, r); Object.assign(sh.uniforms, uniforms); sh.fragmentShader = sh.fragmentShader.replace('#include <fog_pars_fragment>', '#include <fog_pars_fragment>\nuniform vec3 uLamp[' + MAX_LUZ + ']; uniform vec3 uFoco[6];').replace('#include <emissivemap_fragment>', '#include <emissivemap_fragment>\nif (uNight > 0.01) { vec3 gP = vFogRay + cameraPosition, gN = inverseTransformDirection(normal, viewMatrix);\n' + glsl + '\n}'); };
  return m;
}
const FAROL = `float gL = 0.0; for (int i = 0; i < ${MAX_LUZ}; i++) { vec3 d = uLamp[i] - gP; float q = dot(d, d); gL += max(dot(gN, d / sqrt(q)) * 0.85 + 0.15, 0.0) / (1.0 + q * 0.16); } totalEmissiveRadiance += diffuseColor.rgb * vec3(1.0, 0.74, 0.46) * (gL * uNight * 1.9);`;
const FOCOS = `float gL = 0.0; for (int i = 0; i < 6; i++) { vec3 d = uFoco[i] - gP; float q = length(d); gL += max(dot(gN, d / q) * 0.8 + 0.2, 0.0) * (i < 4 ? 1.0 : 0.55) / (1.0 + q * q * 0.0035); } totalEmissiveRadiance += diffuseColor.rgb * vec3(1.0, 0.95, 0.86) * (gL * uNight * 0.66);`;

/** Según lo lejos que esté la cámara, qué trozo de la malla se dibuja; con un recorte negativo, three ni siquiera emite la orden. */
function aDistancia(m: THREE.Material, niveis: () => [number, number][] | null) {
  m.onBeforeRender = (_r, _s, cam, g, o) => { const e = cam.matrixWorld.elements, d = Math.hypot(e[12] - CX, e[13] - 90, e[14] - CZ), N = niveis(); o.castShadow = d < CORTE; if (!N) return d > CORTE ? g.setDrawRange(0, -1) : g.setDrawRange(0, Infinity); const q = N[d < PERTO ? 0 : d < CORTE ? 1 : 2]; g.setDrawRange(q[0], q[1]); };
  return m;
}
/** `patch` llega de fuera para preparar cada material con la atmósfera del juego. */
export function materiaisCorcovado(patch: <T extends THREE.Material>(m: T, k?: 'night') => T, tex: { sabao: THREE.MeshStandardMaterialParameters; cantaria: THREE.MeshStandardMaterialParameters; laje: THREE.MeshStandardMaterialParameters; nomes: THREE.Texture }): Record<string, THREE.Material> {
  const std = (p: THREE.MeshStandardMaterialParameters) => patch(new THREE.MeshStandardMaterial({ metalness: 0, roughness: 1, vertexColors: true, ...p })), U = { uLamp, uFoco }, obra = () => null;
  return {
    cristo: aDistancia(acende(std(tex.sabao), 'cristo', FOCOS, U), () => NIVEIS), cantaria: aDistancia(acende(std(tex.cantaria), 'obra', FAROL, U), obra), laje: aDistancia(acende(std(tex.laje), 'obra', FAROL, U), obra),
    pintado: aDistancia(acende(std({ roughness: 0.6, metalness: 0.12, side: THREE.DoubleSide }), 'obra', FAROL, U), obra),
    letreiro: aDistancia(acende(std({ map: tex.nomes, alphaTest: 0.35, roughness: 0.6 }), 'letra', FAROL, U), obra), lanterna: aDistancia(patch(new THREE.MeshStandardMaterial({ color: 0xfff1da, emissive: 0xffdca6, emissiveIntensity: 3.2, roughness: 0.4 }), 'night'), obra),
  };
}

// ------------------------------------------------------------------ obra

/** Metros por repetición: sillería y losa, 2,4. */
const E = 1 / 2.4, PEDRA = C(0xb9ae9c), CLARA = C(0xd9d2c4), LAJE = C(0xcfc6b6), ESCURA = C(0x4a4a4b), FERRO = C(0x2f3a36);
function macico(B: Batcher, p: CityPlan) {
  const chao = (q: P) => p.land.ground(q[0], q[1]), lj = () => B.get('laje', CX, CZ);
  /** Muro que baja hasta la roca, con pilastras, banda y cornisa. */
  const muro = (a: P, b: P, y: number, pil: boolean) => {
    const l = new Lado(B, a, b), m = (u0: number, u1: number, y0: number, y1: number, w: number, c: THREE.Color) => l.m('cantaria').wall(u0, w, u1, w, y0, y1, u0 * E, y0 * E, u1 * E, y1 * E, c), fundo = Math.min(chao(a), chao(b), chao(l.em(l.L / 2, 0.4))) - 1.2; if (fundo > y) return;
    m(0, l.L, fundo, y - 0.1, 0, PEDRA); for (const [y0, y1, w, c] of [[y - 0.42, y + 0.02, 0.26, CLARA], [y - 3.1, y - 2.85, 0.12, CLARA]] as const) { if (y0 < fundo + 0.5) continue; m(-0.04, l.L + 0.04, y0, y1, w, c); l.m('cantaria').flat(-0.04, 0, l.L + 0.04, w, y1, E, c); l.m('cantaria').flat(-0.04, 0, l.L + 0.04, w, y0, E, c, true); }
    if (pil) { const t = l.L / 2; for (const [h, w] of [[0.42, 0.34]]) { m(t - h, t + h, fundo, y - 0.42, w, CLARA); const q = l.m('cantaria'); q.wall(t - h, 0, t - h, w, fundo, y - 0.42, 0, fundo * E, w * E, y * E, CLARA); q.wall(t + h, w, t + h, 0, fundo, y - 0.42, 0, fundo * E, w * E, y * E, CLARA); } }
  };
  const em = (u: number, w: number): P => toWorld(F0, u, w), arco = (n: number, t0: number, t1: number, r: number, w: number) => Array.from({ length: n + 1 }, (_, i): P => { const t = t0 + ((t1 - t0) * i) / n; return em(Math.sin(t) * r, w + Math.cos(t) * r); });
  const ta = Math.asin(4.6 / RAIO), roda = arco(30, ta, 2 * Math.PI - ta, RAIO, 0), ponta = arco(10, -Math.PI / 2, Math.PI / 2, RB, ZB);
    for (let i = 0; i < roda.length - 1; i++) muro(roda[i], roda[i + 1], PISO, i % 3 === 1); const baixa = [em(-RB, Z1), ...ponta, em(RB, Z1)]; for (let i = 0; i < baixa.length - 1; i++) muro(baixa[i], baixa[i + 1], BAIXO, i % 2 === 1);
  for (const s of [-1, 1]) { const a = em(s * RB, Z1), b = em(s * 4.6, Z1); if (s < 0) muro(b, a, BAIXO, false); else muro(a, b, BAIXO, false); }
  // losas: la explanada va en corona y disco para que el dibujo siga el círculo
  B.frame = { ...F0 }; const disco = (q: P[], y: number, c: THREE.Color) => lj().fan(q, y, E, c), circ = (r: number, n: number): P[] => Array.from({ length: n }, (_, i) => { const t = (i / n) * 6.28318; return [Math.sin(t) * r, Math.cos(t) * r]; }); disco(circ(RAIO + 0.05, 48), PISO, LAJE); disco([[-4.6, 8], [-4.6, Z0], [4.6, Z0], [4.6, 8]], PISO + 0.002, LAJE);
  for (const [r0, r1, c] of [[5.1, 5.45, ESCURA], [9.1, 9.3, ESCURA], [5.45, 9.1, C(0xb7ab97)]] as const) { const A = circ(r0, 48), D = circ(r1, 48); for (let i = 0; i < 48; i++) { const j = (i + 1) % 48, Y = PISO + 0.006, [a, b, c2, d] = [A[i], A[j], D[j], D[i]]; lj().quad([d[0], Y, d[1]], [c2[0], Y, c2[1]], [b[0], Y, b[1]], [a[0], Y, a[1]], [0, 1, 0], [d, c2, b, a].flatMap(([x, z]) => [x * E, -z * E]), c === ESCURA ? c : i % 2 ? c : C(0xc6bba8)); } }
  for (let i = 0; i < N_DEG; i++) { const z = Z0 + i * PISADA, y = PISO - i * ESPELHO; lj().wall(-4.6, z, 4.6, z, y - ESPELHO, y, 0, 0, 9.2 * E, ESPELHO * E, C(0x9c9384)); lj().flat(-4.6, z, 4.6, z + PISADA, y - ESPELHO, E, i % 2 ? LAJE : CLARA); lj().flat(-4.6, z + PISADA - 0.05, 4.6, z + PISADA - 0.01, y - ESPELHO + 0.002, E, ESCURA); }
  lj().flat(-RB, Z1 - 0.01, RB, ZB, BAIXO, E, LAJE); disco(Array.from({ length: 21 }, (_, i): P => { const t = -Math.PI / 2 + (i / 20) * Math.PI; return [Math.sin(t) * (RB + 0.04), ZB + Math.cos(t) * (RB + 0.04)]; }), BAIXO, LAJE);
  for (const s of [-1, 1]) { // zancas de la escalinata hasta la roca
    for (let i = 0; i < 5; i++) { const z0 = 9.4 + (i * (Z1 - 9.4)) / 5, z1 = 9.4 + ((i + 1) * (Z1 - 9.4)) / 5, y = (z: number) => (z < Z0 ? PISO : PISO - ((z - Z0) / PISADA) * ESPELHO), g = Math.min(chao(em(s * 4.6, z0)), chao(em(s * 4.6, z1))) - 1.2, b = B.get('cantaria', 0, 0), u = s * 4.62, A = [u, g, z0], D = [u, g, z1], U1 = [u, y(z1), z1], U0 = [u, y(z0), z0], t = [z0, g, z1, g, z1, y(z1), z0, y(z0)].map((v) => v * E); if (s < 0) b.quad(A, D, U1, U0, [-1, 0, 0], t, PEDRA); else b.quad(D, A, U0, U1, [1, 0, 0], [t[2], t[3], t[0], t[1], t[6], t[7], t[4], t[5]], PEDRA); } }
  B.frame = { ...PONTE.f }; B.get('laje', 0, 0).flat(-PONTE.h, PONTE.w0 - 0.5, PONTE.h, PONTE.w1, PISO + 0.003, E, LAJE); B.get('cantaria', 0, 0).box(-PONTE.h, 78, PONTE.w0, PONTE.h, PISO - 0.002, PONTE.w1, E, PEDRA);
}
function pedestal(B: Batcher) {
  B.frame = { ...F0, y: PISO }; const m = B.get('laje', 0, 0), oit = (h: number, k: number): P[] => [[-h, -k], [-k, -h], [k, -h], [h, -k], [h, k], [k, h], [-k, h], [-h, k]];
  const prisma = (h0: number, h1: number, y0: number, y1: number, c: THREE.Color, k = 0.62) => { const A = oit(h0, h0 * k), D = oit(h1, h1 * k); for (let i = 0; i < 8; i++) { const j = (i + 1) % 8, a = A[i], b = A[j], t = D[i], s = D[j], l = dist(a, b), nx = (a[1] - b[1]) / l, nz = (b[0] - a[0]) / l; m.quad([b[0], y0, b[1]], [a[0], y0, a[1]], [t[0], y1, t[1]], [s[0], y1, s[1]], [-nx, 0, -nz], [0, y0 * E, l * E, y0 * E, l * E, y1 * E, 0, y1 * E], c); } m.poly(D, y1, E, c); };
  m.box(-3.5, 0, -3.5, 3.5, 0.34, 3.5, E, CLARA); m.box(-3.05, 0.34, -3.05, 3.05, 0.68, 3.05, E, CLARA); prisma(2.62, 2.5, 0.68, 1.2, C(0x35363a)); prisma(2.4, 2.25, 1.2, 4.3, C(0x47484c)); prisma(2.35, 2.55, 4.3, 4.55, C(0x35363a)); prisma(2.55, 2.55, 4.55, 4.75, C(0x35363a)); prisma(2.1, 2, 4.75, PEDESTAL, CLARA);
  // capilla bajo la estatua: arco de piedra y portón cerrado, a la espalda
  const c = B.get('cantaria', 0, 0); for (const s of [-1, 1]) c.box(s * 0.72, 0.68, -2.62, s * 1, 2.7, -2.2, E, CLARA); c.box(-1.1, 2.7, -2.66, 1.1, 2.98, -2.2, E, CLARA); m.box(-0.72, 0.68, -2.5, 0.72, 2.7, -2.4, E, C(0x5a3a22)); m.box(-0.03, 0.68, -2.52, 0.03, 2.7, -2.49, E, C(0x2b1c10)); B.frame = null;
  const a = toWorld(F0, 1, -2.48), b = toWorld(F0, -1, -2.48), l = new Lado(B, a, b), y = PISO; l.f.y = 0; l.letra('letreiro', 1, y + 2.99, 0.05, 1.9, 0.19, 4, C(0xe6dfcf), NOMES_COR.length);
  const f = new Lado(B, toWorld(F0, -2, 2.42), toWorld(F0, 2, 2.42)); f.letra('letreiro', 2, y + 2.55, 0.02, 3.3, 0.36, 0, C(0xd9c48e), NOMES_COR.length);
}
/** Piezas sin textura: barandillas, farolas, quiosco y género. Van en una sola malla. */
function miudezas(K: Corcovado, B: Batcher, p: CityPlan, v: Batch) {
  const M = new THREE.Matrix4(), un = C(0xffffff);
  for (const { a, b, ya, yb } of K.guardas) { // pilarote, bordillo y tres barras
    const l = dist(a, b), f: Frame = { ...frame(a[0], a[1], Math.atan2(-(b[1] - a[1]), b[0] - a[0])), y: 0 }; B.frame = f; const c = B.get('cantaria', 0, 0); c.box(-0.17, ya - 0.5, -0.17, 0.17, ya + 1.12, 0.17, E, CLARA); c.box(-0.21, ya + 1.12, -0.21, 0.21, ya + 1.2, 0.21, E, PEDRA); if (Math.abs(ya - yb) < 1) c.box(0.17, Math.min(ya, yb) - 0.6, -0.11, l - 0.17, (ya + yb) / 2 + 0.26, 0.11, E, PEDRA);
    v.f = f; for (const h of [0.5, 0.76, 1.04]) { const r = h > 1 ? 0.045 : 0.026, A = ya + h, D = yb + h; for (const [n, q] of [[[0, 0, 1], [[0, A - r, r], [l, D - r, r], [l, D + r, r], [0, A + r, r]]], [[0, 0, -1], [[l, D - r, -r], [0, A - r, -r], [0, A + r, -r], [l, D + r, -r]]], [[0, 1, 0], [[0, A + r, r], [l, D + r, r], [l, D + r, -r], [0, A + r, -r]]]] as [number[], number[][]][]) v.quad(q[0], q[1], q[2], q[3], n, [0, 0, 1, 0, 1, 1, 0, 1], FERRO); }
  }
  B.frame = null; v.f = null;
  for (const { x, y, z } of K.luzes) { const q = (g: THREE.BufferGeometry, h: number, c: THREE.Color) => v.add(g, M.makeTranslation(x, y + h, z), c); q(new THREE.CylinderGeometry(0.045, 0.07, 3.3, 8), -1.85, FERRO); q(new THREE.CylinderGeometry(0.12, 0.15, 0.3, 8), -3.35, FERRO); q(new THREE.ConeGeometry(0.26, 0.16, 10), 0.26, FERRO); B.get('lanterna', x, z).add(new THREE.CylinderGeometry(0.17, 0.11, 0.32, 10), M.makeTranslation(x, y, z), un); }
  // focos de la estatua
  for (const q of uFoco.value) { const f: Frame = { ...frame(q.x, q.z, Math.atan2(CX - q.x, CZ - q.z)), y: PISO }; v.f = f; v.box(-0.28, 0, -0.16, 0.28, 0.12, 0.16, 1, FERRO); v.add(new THREE.BoxGeometry(0.5, 0.34, 0.24), M.makeRotationX(-0.8).setPosition(0, 0.34, 0), FERRO); B.frame = f; B.get('lanterna', 0, 0).add(new THREE.BoxGeometry(0.42, 0.26, 0.02), M.makeRotationX(-0.8).setPosition(0, 0.34 + 0.13 * Math.sin(0.8), 0.13 * Math.cos(0.8)), un); } B.frame = null; v.f = null;
  // suelo del rellano y rayas de las plazas
  for (const { q, y, vaga } of K.piso) { const m = B.get('laje', q[0][0], q[0][1]), a = q.map(([x, z], i) => [x, y[i], z]); m.quad(a[0], a[1], a[2], a[3], [0, 1, 0], q.flatMap(([x, z]) => [x * E, -z * E]), vaga ? C(0x8f8a82) : LAJE); }
  const risca = (f: Frame, x0: number, x1: number, z0: number, z1: number) => { const n = Math.max(1, Math.ceil(Math.abs(z1 - z0))); for (let i = 0; i < n; i++) { const a = z0 + ((z1 - z0) * i) / n, b = z0 + ((z1 - z0) * (i + 1)) / n, c = ([[x0, b], [x1, b], [x1, a], [x0, a]] as P[]).map(([x, z]) => { const [X, Z] = toWorld(f, x, z); return [X, p.land.ground(X, Z) + 0.075, Z]; }); v.quad(c[0], c[1], c[2], c[3], [0, 1, 0], [0, 0, 1, 0, 1, 1, 0, 1], C(0xe9e6dc)); } };
  K.vagas.forEach((f, i) => { risca(f, 1.3, 1.42, -2.5, 2.5); if (i === 3) risca(f, -1.45, -1.33, -2.5, 2.5); const [x, z] = toWorld(f, 0, 2.55); v.f = { ...frame(x, z, f.a), y: p.land.ground(x, z) }; v.box(-0.85, -0.05, -0.09, 0.85, 0.13, 0.09, 1, C(0xd8b13a)); v.f = null; });
  for (const [x, z] of K.pilotes) { B.get('cantaria', x, z).add(new THREE.CylinderGeometry(0.13, 0.16, 0.9, 10), M.makeTranslation(x, PISO + 0.4, z), CLARA); B.get('cantaria', x, z).add(new THREE.SphereGeometry(0.14, 10, 6), M.makeTranslation(x, PISO + 0.86, z), PEDRA); }
  // paneles de la parada y del mirador
  K.placas.forEach((f, k) => { const g = { ...f }; v.f = g; for (const s of [-0.85, 0.85]) v.box(s - 0.05, -0.4, -0.05, s + 0.05, 2.25, 0.05, 1, C(0x6a4a30)); v.box(-0.95, 1.05, -0.06, 0.95, 2.1, 0.06, 1, C(0x22493a)); v.f = null; const l = new Lado(B, toWorld(f, -0.95, 0.065), toWorld(f, 0.95, 0.065)), t = new Lado(B, toWorld(f, 0.95, -0.065), toWorld(f, -0.95, -0.065)); for (const o of [l, t]) [[1, 2, 3], [5, 6, 7]][k].forEach((n, i) => o.letra('letreiro', 0.95, f.y! + 1.78 - i * 0.29, 0.004, 1.8, i ? 0.19 : 0.25, n, C(i ? 0xf1ecdc : 0xf2cf6b), NOMES_COR.length)); });
  quiosque(K.quiosque, B, v);
}
function quiosque(f: Frame, B: Batcher, v: Batch) {
  const M = new THREE.Matrix4(), MAD = C(0x8a5a35), CL = C(0xb98a58), VERDE = C(0x1f5c48), rng = makeRng(7302), cx = (x0: number, y0: number, z0: number, x1: number, y1: number, z1: number, c: THREE.Color) => v.box(x0, y0, z0, x1, y1, z1, 1, c); v.f = f;
  // caja de listones, abierta por delante sobre un mostrador
  cx(-2.5, -0.9, -1.25, 2.5, 0.06, 1.25, C(0x7c7468)); cx(-2.5, 0.06, -1.2, 2.5, 2.6, -1.175, MAD); cx(-2.5, 0.06, 1.04, 2.5, 0.98, 1.07, MAD); for (const s of [-1, 1]) cx(s * 2.475 - 0.01, 0.06, -1.2, s * 2.475 + 0.01, 2.6, 1.06, MAD); for (let x = -2.5; x < 2.49; x += 0.25) { const c = CL.clone().multiplyScalar(0.86 + 0.24 * rng()); cx(x, 0.06, -1.25, x + 0.235, 2.6, -1.19, c); cx(x, 0.06, 1.06, x + 0.235, 0.98, 1.14, c); } for (const s of [-1, 1]) for (let z = -1.2; z < 1.05; z += 0.25) cx(s * 2.5 - 0.03, 0.06, z, s * 2.5 + 0.03, 2.6, z + 0.235, CL.clone().multiplyScalar(0.86 + 0.24 * rng()));
  cx(-2.62, 0.98, 0.86, 2.62, 1.05, 1.36, MAD); for (const x of [-2.5, 2.5]) cx(x - 0.07, 0, 1.06, x + 0.07, 2.6, 1.2, MAD); cx(-2.6, 2.28, 1.1, 2.6, 2.86, 1.2, VERDE);
  // cubierta a un agua con vuelo sobre el público
  v.quad([-2.95, 3.06, 2.05], [2.95, 3.06, 2.05], [2.95, 2.72, -1.6], [-2.95, 2.72, -1.6], [0, 1, 0], [0, 0, 1, 0, 1, 1, 0, 1], C(0x9a4a2c)); v.quad([-2.95, 2.62, -1.6], [2.95, 2.62, -1.6], [2.95, 2.96, 2.05], [-2.95, 2.96, 2.05], [0, -1, 0], [0, 0, 1, 0, 1, 1, 0, 1], CL); v.quad([-2.95, 2.96, 2.05], [2.95, 2.96, 2.05], [2.95, 3.06, 2.05], [-2.95, 3.06, 2.05], [0, 0, 1], [0, 0, 1, 0, 1, 1, 0, 1], MAD); for (const s of [-1, 1]) { const q = [[s * 2.95, 2.96, 2.05], [s * 2.95, 2.62, -1.6], [s * 2.95, 2.72, -1.6], [s * 2.95, 3.06, 2.05]]; if (s < 0) q.reverse(); v.quad(q[0], q[1], q[2], q[3], [s, 0, 0], [0, 0, 1, 0, 1, 1, 0, 1], MAD); } v.quad([2.95, 2.62, -1.6], [-2.95, 2.62, -1.6], [-2.95, 2.72, -1.6], [2.95, 2.72, -1.6], [0, 0, -1], [0, 0, 1, 0, 1, 1, 0, 1], MAD);
  // baldas del fondo y su género: estatuillas, imanes, tazas y gorras
  const mini = (x: number, y: number, z: number, h: number, c: THREE.Color) => { cx(x - h * 0.13, y, z - h * 0.11, x + h * 0.13, y + h * 0.18, z + h * 0.11, C(0x3a3a3c)); cx(x - h * 0.075, y + h * 0.18, z - h * 0.06, x + h * 0.075, y + h * 0.86, z + h * 0.06, c); cx(x - h * 0.4, y + h * 0.66, z - h * 0.04, x + h * 0.4, y + h * 0.78, z + h * 0.04, c); cx(x - h * 0.05, y + h * 0.84, z - h * 0.05, x + h * 0.05, y + h, z + h * 0.05, c); };
  for (const y of [1.15, 1.55, 1.95]) cx(-2.4, y - 0.03, -1.18, 0.5, y, -0.88, MAD); const PD = [C(0xd9d8cc), C(0xc9a24a), C(0xe8e6df), C(0x5b7f78)];
  for (let i = 0; i < 9; i++) mini(-2.2 + i * 0.3, 1.15, -1.02, 0.3, PD[i % 4]); for (let i = 0; i < 12; i++) v.add(new THREE.CylinderGeometry(0.045, 0.04, 0.1, 10), M.makeTranslation(-2.25 + i * 0.22, 1.6, -1.02), C([0xffffff, 0xe3b431, 0x2a7f5a, 0x2b5ea8][i % 4])); for (let i = 0; i < 8; i++) { v.add(new THREE.SphereGeometry(0.1, 10, 6, 0, 6.3, 0, 1.6), M.makeTranslation(-2.2 + i * 0.34, 1.96, -1.04), C([0x2a7f5a, 0xe3b431, 0x2b5ea8, 0xf3f1ea][i % 4])); }
  for (let i = 0; i < 6; i++) mini(-2.3 + i * 0.27, 1.05, 1.08, [0.34, 0.26, 0.2][i % 3], PD[(i + 1) % 4]); cx(-0.45, 1.05, 0.95, 0.35, 1.62, 1, C(0xe9e4d6)); for (let i = 0; i < 20; i++) cx(-0.41 + (i % 5) * 0.15, 1.1 + Math.floor(i / 5) * 0.13, 1, -0.31 + (i % 5) * 0.15, 1.19 + Math.floor(i / 5) * 0.13, 1.012, C([0xd8432f, 0xf1c232, 0x1f7f8e, 0x2f8f5b, 0xe9772b][(i * 3) % 5])); // imanes
  for (let i = 0; i < 4; i++) { const c = C([0x1f9a63, 0x2b6fc0, 0xf1c232, 0xd8432f][i]), x = -2.53, z = -0.95 + i * 0.5; for (let k = 0; k < 5; k++) cx(x - 0.03, 1.0 + k * 0.24, z, x - 0.012, 1.24 + k * 0.24, z + 0.42, k % 2 ? C(0xf4f1e6) : c); } // cangas colgadas del lateral
  cx(1.35, 1.05, 0.92, 1.85, 1.36, 1.22, C(0x2f3335)); // caja registradora
  cx(0.75, 1.16, -1.17, 2.35, 2.24, -1.13, C(0x1d2a26)); B.frame = f; B.get('lanterna', 0, 0).box(-2.3, 2.5, -0.1, 2.3, 2.54, 0.02, 1, C(0xffffff)); v.f = null; B.frame = null;
  const l = (z: number, x0: number, x1: number) => { const s = new Lado(B, toWorld(f, x0, z), toWorld(f, x1, z)); s.f.y = f.y; return s; }, n = NOMES_COR.length; l(1.205, -2.6, 2.6).letra('letreiro', 2.6, 2.36, 0.002, 4.9, 0.42, 8, C(0xf6ecd2), n);
  const q = l(-1.12, 0.75, 2.35); [9, 10, 11, 12].forEach((i, k) => q.letra('letreiro', 0.8, 2.0 - k * 0.24, 0.002, 1.56, 0.17, i, C(k % 2 ? 0xf3ecd8 : 0xf2cf6b), n));
  // pizarra de precios delante, a la altura de los ojos
  const [px, pz] = toWorld(f, 3.25, 1.5), g: Frame = { ...frame(px, pz, f.a + 0.15), y: f.y }; v.f = g; for (const s of [1, -1]) v.add(new THREE.BoxGeometry(1.3, 1.55, 0.04), M.makeRotationX(-0.16 * s).setPosition(0, 0.79, 0.14 * s), MAD); v.add(new THREE.BoxGeometry(1.18, 1.4, 0.02), M.makeRotationX(-0.16).setPosition(0, 0.81, 0.16), C(0x1d2a26)); v.f = null;
  B.frame = g; const m = B.get('letreiro', 0, 0); [13, 9, 10, 11, 12, 14, 15].forEach((i, k) => { const y0 = 1.3 - k * 0.175, h = k ? 0.145 : 0.16, zz = (y: number) => 0.172 + (0.81 - y) * 0.161 + 0.004, v1 = 1 - i / n, v0 = v1 - 1 / n; m.quad([-0.57, y0, zz(y0)], [0.57, y0, zz(y0)], [0.57, y0 + h, zz(y0 + h)], [-0.57, y0 + h, zz(y0 + h)], [0, 0.16, 0.987], [0, v0, 1, v0, 1, v1, 0, v1], C(k ? 0xf3ecd8 : 0xf2cf6b)); }); B.frame = null;
}

/** Monta lo fijo. */
export function erguerCorcovado(K: Corcovado, B: Batcher) {
  const p = K.plano, v = B.get('pintado', CX, CZ); K.luzes.slice(0, MAX_LUZ - 1).forEach((q, i) => uLamp.value[i].set(q.x, q.y, q.z)); const [qx, qz] = toWorld(K.quiosque, 0, 0.2); uLamp.value[K.luzes.length].set(qx, K.quiosque.y! + 2.3, qz); B.frame = null; estatua(B.get('cristo', CX, CZ)); macico(B, p); pedestal(B); miudezas(K, B, p, v); B.frame = v.f = null;
}
type Espalha = (l: PropAt[], g: THREE.BufferGeometry, mat: 'liso' | 'kit' | 'folha' | 'lona', far: number, sombra?: boolean, tints?: number[], size?: number) => void;
export function espalharCorcovado(K: Corcovado, put: Espalha) {
  // los lotes ocupan unos 60 m de radio: con estas distancias no llegan a dibujarse desde Copacabana ni desde el Centro
  const L = 400, tronco = (h: number, r: number, c: number) => { const g = new THREE.CylinderGeometry(r * 0.6, r, h, 7).translate(0, h / 2, 0), n = g.attributes.position.count, k = C(c), a = new Float32Array(n * 3); for (let i = 0; i < n; i++) k.toArray(a, i * 3); g.setAttribute('color', new THREE.BufferAttribute(a, 3)); return g; };
  put(K.matas, Flora.shrub(7310, 1.25, 1.5, 1.2, 15, 1), 'folha', 100, true, [0xffffff, 0xdcecc4, 0xc4dcb4, 0xeef0c0], L); put(K.fetos, Flora.shrub(7311, 0.75, 0.55, 0.75, 11, 2), 'folha', 75, false, [0xffffff, 0xe2f0c0, 0xcfe6b8], L);
  put(K.copas, Flora.tree('laurel', 7312).mid.leaves, 'folha', 120, true, [0xffffff, 0xd8e8c0, 0xeaf0c8], L); put(K.copas, tronco(3.2, 0.2, 0x6b5a48), 'liso', 120, true, undefined, L);
  put(K.flores, Flora.tree('jacaranda', 7313).mid.leaves, 'folha', 120, true, undefined, L); put(K.flores, tronco(3.4, 0.16, 0x77685a), 'liso', 120, true, undefined, L);
  const c = Flora.palm('washingtonia', 7314).mid, t = c.wood; put(K.palmitos, c.leaves, 'folha', 120, true, undefined, L); put(K.palmitos, t, 'liso', 120, true, [0xa39a8a, 0x8f8878], L);
}
