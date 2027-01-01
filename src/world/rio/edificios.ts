/**
 * Arquitectura de Copacabana: siete familias de edificio con su forma de componer la fachada, no una caja con distinta pintura.
 * Todas comparten planta baja (marquesina, portaria con reja, garaje y comercio), medianeras ciegas y cubierta con ático y depósito.
 */
import * as THREE from 'three';
import { makeRng, type Rng } from '../../core/util';
import type { Batcher } from '../batch';
import { centroid, dist, toWorld, type P } from '../geo';
import type { PropAt } from '../plan';
import type { ShopAt } from '../windows';
import { C, Corrida, type Lado, type Vao } from './fachadas';
import { BASE, PE, type Predio } from './zona';

/** Lo que se reparte después como copias: plantas, aparatos, locales. */
export interface Solta { plantas: PropAt[]; folhagem: PropAt[]; acs: PropAt[]; antenas: PropAt[]; pratos: PropAt[]; solar: PropAt[]; lojas: ShopAt[]; portas: { x: number; z: number; nx: number; nz: number; shop: number }[]; toldos: PropAt[]; luz: { x: number; z: number; r: number; c: [number, number, number]; k: number }[] }
export const solta = (): Solta => ({ plantas: [], folhagem: [], acs: [], antenas: [], pratos: [], solar: [], lojas: [], portas: [], toldos: [], luz: [] });
/** Dibuja un local en un tramo de pared: lo pone `city.ts`, que tiene el atlas. */
export type Loja = (l: Lado, u0: number, u1: number, k: number) => void;

interface Ctx { B: Batcher; d: Predio; r: Rng; o: Solta; c1: THREE.Color; c2: THREE.Color; c3: THREE.Color; topo: number; ult: number }
const BRANCO = C(0xf4f1ea), CONCRETO = C(0xc9c4b8), ALU = C(0xb9bdbf), ESCURO = C(0x2a2a2c);
const mk = (u0: number, u1: number, s: number, h: number, p: number, tipo: number, tom: number): Vao => ({ u0, u1, s, h, p, tipo, tom });
/** Reparte n huecos iguales de ancho w a lo largo de L. */
const grade = (L: number, passo: number) => { const n = Math.max(1, Math.round(L / passo)); return { n, m: L / n, c: (i: number) => ((i + 0.5) * L) / n }; };
const planta = (x: Ctx, l: Lado, u: number, w: number, y: number, s: number) => { const [a, b] = l.em(u, w); x.o.plantas.push({ x: a, z: b, y, r: x.r.range(0, 6.28), s: s * x.r.range(0.8, 1.25) }); };
const ac = (x: Ctx, l: Lado, u: number, w: number, y: number) => { const [a, b] = l.em(u, w); x.o.acs.push({ x: a, z: b, y, r: l.f.a, s: 1 }); };
/** Extremos de la esquina curva de una corrida, en metros; null si es recta. */
function curva(R: Corrida): [number, number] | null { let a = -1, b = -1; for (let i = 1; i < R.pts.length; i++) if (R.s[i] - R.s[i - 1] < 2.6) { if (a < 0) a = R.s[i - 1]; b = R.s[i]; } return a < 0 || b - a < 1.5 ? null : [a, b]; }
const plano = (l: Lado) => l.L > 2.6;
/** Pasamanos de tubo y cristal o barrotes sobre una losa. */
const tubo = (R: Corrida, d: number, y: number, c = ALU) => R.faixa('metal+', c, d - 0.045, d, y, y + 0.05, { testas: false });

// ---------------------------------------------------------------- familias

/** Art déco: esquina curva con balcones de obra, fajas que corren por toda la fachada y remate escalonado. */
function deco(x: Ctx, R: Corrida, nobre: boolean) {
  const { d, r, c1, c2 } = x, k = curva(R), az = () => r();
  for (const l of R.lados()) {
    if (!plano(l)) { l.parede('reboco', c1, BASE, d.n, PE, d.h, [mk(0.1, l.L - 0.1, 0.06, 2.3, 0.2, l.L > 1.4 ? 3 : 7, d.tom)], az); continue; }
    const g = grade(l.L, 3.1), V: Vao[] = []; for (let i = 0; i < g.n; i++) { const w = (i + d.seed) % 3 === 1 && l.L > 9 ? 0.5 : 0.82; V.push(mk(g.c(i) - w, g.c(i) + w, 0.88, 2.32, 0.24, 4, d.tom)); }
    l.parede('reboco', c1, BASE, d.n, PE, d.h, V, az);
    for (let i = 1; i < g.n; i++) if (i % 2 === 0 || g.n < 4) { l.caixa('reboco', i * g.m - 0.2, i * g.m + 0.2, BASE, d.h + 0.9, 0, 0.17, c2); l.caixa('reboco', i * g.m - 0.07, i * g.m + 0.07, BASE, d.h + 1.25, 0.17, 0.27, c2); }
    for (let f = 0; f < d.n; f++) for (const v of V) { l.caixa('reboco+', v.u0 - 0.1, v.u1 + 0.1, BASE + f * PE + 0.8, BASE + f * PE + 0.88, 0, 0.14, c2); if (r.chance(0.1)) ac(x, l, (v.u0 + v.u1) / 2, 0, BASE + f * PE + 0.3); }
  }
  for (let f = 0; f < d.n; f++) for (const y of [0.52, 2.5]) R.faixa('reboco', c2, 0, 0.1, BASE + f * PE + y, BASE + f * PE + y + 0.13, { testas: false });
  const pe = k ? R.trecho(k[0] - 1.9, k[1] + 1.9) : null;
  if (pe) for (let f = 1; f < d.n; f++) { // la proa: balcones curvos con tres estrías
    const y = BASE + f * PE; pe.faixa('reboco', c1, 0, 1.25, y - 0.18, y); pe.faixa('reboco', c1, 1.1, 1.25, y, y + 0.92, { base: false, costas: true }); for (const q of [0.18, 0.42, 0.66]) pe.faixa('reboco+', c2, 1.25, 1.3, y + q, y + q + 0.09, { testas: false }); tubo(pe, 1.2, y + 1.02);
  }
  R.faixa('reboco', c2, 0, 0.42, d.h - 0.3, d.h); R.faixa('reboco', c1, -0.25, 0.06, d.h, d.h + 0.95, { base: false, costas: true }); R.faixa('reboco', c2, -0.3, 0.14, d.h + 0.95, d.h + 1.08, {});
  if (pe && nobre) { const T = R.trecho(k![0] - 0.6, k![1] + 0.6); T.faixa('reboco', c1, -0.3, 0.16, d.h + 1.08, d.h + 2.3, { base: false, costas: true }); T.faixa('reboco', c2, -0.35, 0.3, d.h + 2.3, d.h + 2.5); R.trecho(k![0] + 1, k![1] - 1).faixa('reboco', c1, -0.3, 0.12, d.h + 2.5, d.h + 3.3, { base: false, costas: true }); }
}

/** Modernista: cada planta es una losa blanca que vuela y detrás todo es cristal, panel de color y persianas. */
function fita(x: Ctx, R: Corrida, nobre: boolean) {
  const { d, r, c1, c2 } = x, V = 1.5, az = () => r();
  if (!nobre) { pastilhas(x, R, false); return; }
  const lados = R.lados();
  for (const l of lados) {
    if (!plano(l)) { l.parede('reboco', c1, BASE, d.n, PE, d.h, [mk(0.03, l.L - 0.03, 0.04, 2.5, 0.05, 3, d.tom)], az); continue; }
    const g = grade(l.L, 6.4), vs: Vao[] = []; for (let i = 0; i < g.n; i++) { const a = i * g.m, flip = (i + d.seed) % 2, w = Math.min(3.9, g.m * 0.58), b0 = flip ? a + g.m - 0.35 - w : a + 0.35, p0 = flip ? a + 0.4 : b0 + w + 0.35, p1 = flip ? b0 - 0.35 : a + g.m - 0.4; vs.push(mk(b0, b0 + w, 0.04, 2.5, 0.08, 3, d.tom)); if (p1 - p0 > 0.8) vs.push(mk(p0, Math.min(p1, p0 + 1.5), 0.95, 2.5, 0.08, 0, d.tom)); }
    l.parede('reboco', c2, BASE, d.n, PE, d.h, vs, az);
    for (let f = 0; f < d.n; f++) for (let i = 0; i < g.n; i++) {
      const y = BASE + f * PE, a = i * g.m, b = a + g.m, e = r(); if (i) l.caixa('reboco', a - 0.08, a + 0.08, y, y + PE - 0.18, 0, V - 0.14, c1, false, false);
      if (e < 0.2) { l.vidro(a + 0.1, b - 0.1, y + 0.5, y + PE - 0.18, V - 0.1, 6, d.tom, r()); } // terraza cerrada por el vecino
      else if (e < 0.52) for (let q = 0, n = r.int(1, 3); q < n; q++) planta(x, l, a + r.range(0.5, g.m - 0.5), V - 0.42, y, 0.62);
      else if (e < 0.66) l.caixa('lona', a + 0.15, b - 0.15, y + PE - 0.2 - r.range(0.5, 1.5), y + PE - 0.18, V - 0.2, V - 0.17, r.pick([C(0xe9e0cc), C(0x3f7f86), C(0xc98a4a), C(0xdfe6e2)]), false);
      if (e > 0.9) ac(x, l, a + g.m * 0.5, 0, y + 0.1);
    }
  }
  for (let f = 0; f <= d.n; f++) { const y = BASE + f * PE, u = f === d.n; R.faixa('reboco', c1, 0, V, y - 0.18, y, {}); if (u) break; R.faixa('reboco', c1, V - 0.12, V, y, y + 0.48, { base: false, costas: true }); tubo(R, V - 0.03, y + 0.72); tubo(R, V - 0.03, y + 0.98); }
  R.faixa('reboco', c1, -0.2, 0.05, d.h, d.h + 1, { base: false, costas: true });
}

/** Años cincuenta: paño liso de pastilha, correderas apaisadas enmarcadas en hormigón y una columna de baños. */
function pastilhas(x: Ctx, R: Corrida, nobre: boolean) {
  const { d, r, c1, c2 } = x, mat = d.fam === 'pastilha' || d.fam === 'varanda' ? 'pastilha' : 'reboco', az = () => r(), base = d.fam === 'fita' ? c1 : d.fam === 'granito' || d.fam === 'hotel' ? c2 : c1, tom = d.tom;
  for (const l of R.lados()) {
    if (!plano(l)) { l.parede(mat, base, BASE, d.n, PE, d.h, l.L > 0.9 ? [mk(0.1, l.L - 0.1, 0.95, 2.35, 0.14, 7, tom)] : [], az); continue; }
    const g = grade(l.L, 3.65), banho = (i: number) => g.n > 3 && i % 4 === (d.seed % 3) + 1, V: Vao[] = [];
    for (let i = 0; i < g.n; i++) { const c = g.c(i), w = Math.min(1.3, g.m / 2 - 0.35); if (banho(i)) { V.push(mk(c - 0.95, c - 0.35, 1.5, 2.3, 0.14, 5, tom), mk(c + 0.35, c + 0.95, 1.5, 2.3, 0.14, 5, tom)); } else V.push(mk(c - w, c + w, 0.95, 2.35, 0.16, 1, tom)); }
    l.parede(mat, base, BASE, d.n, PE, d.h, V, az, d.fam === 'pastilha' && nobre ? { mat: 'pastilha', c: c2 } : undefined);
    if (d.fam === 'pastilha' && nobre) for (let i = 0; i <= g.n; i++) l.caixa('reboco', Math.max(0, i * g.m - 0.14), Math.min(l.L, i * g.m + 0.14), BASE, d.h, 0, 0.3, BRANCO, false);
    for (let f = 0; f < d.n; f++) V.forEach((v) => {
      const y = BASE + f * PE; if (v.tipo === 5) return; const m = nobre ? 'reboco' : 'reboco+', t = 0.1, w = nobre ? 0.24 : 0.12;
      if (nobre || d.fam !== 'fita') { l.caixa(m, v.u0 - t, v.u1 + t, y + v.s - t, y + v.s, 0, w, BRANCO); l.caixa(m, v.u0 - t, v.u1 + t, y + v.h, y + v.h + t, 0, w, BRANCO); } if (nobre) { l.caixa(m, v.u0 - t, v.u0, y + v.s, y + v.h, 0, w, BRANCO, false, false); l.caixa(m, v.u1, v.u1 + t, y + v.s, y + v.h, 0, w, BRANCO, false, false); }
      if (r.chance(nobre ? 0.3 : 0.42)) ac(x, l, v.u0 + 0.5 + r() * (v.u1 - v.u0 - 1), 0, y + 0.16);
    });
  }
  for (let f = 1; f <= d.n; f++) if (nobre || f % 3 === 0) R.faixa('reboco', nobre ? BRANCO : base, 0, nobre ? 0.32 : 0.08, BASE + f * PE - 0.16, BASE + f * PE, { testas: false });
  R.faixa('reboco', BRANCO, -0.2, 0.2, d.h, d.h + 0.95, { base: true, costas: true });
}

/** Trópico contra el sol: costillas, lamas horizontales y una torre de cobogó para la escalera. */
function brise(x: Ctx, R: Corrida, nobre: boolean) {
  const { d, r, c1, c2 } = x, V = nobre ? 0.72 : 0.5, az = () => r(), LAMA = C(d.cor2, 1);
  for (const l of R.lados()) {
    if (!plano(l)) { l.parede('reboco', c1, BASE, d.n, PE, d.h, [], az); continue; }
    const g = grade(l.L, 2.95), esc = nobre && g.n > 3 ? (d.seed % 2 ? 1 : g.n - 2) : -1, W: Vao[] = [], col: number[] = []; for (let i = 0; i < g.n; i++) { if (i === esc) continue; col.push(i); W.push(mk(i * g.m + 0.1, (i + 1) * g.m - 0.1, 0.86, 2.62, 0.1, 1, d.tom)); }
    l.parede('reboco', c1, BASE, d.n, PE, d.h, W, az, { mat: 'pastilha', c: c2 });
    for (let i = 0; i <= g.n; i++) { const u = i * g.m; l.caixa('reboco', Math.max(0, u - 0.07), Math.min(l.L, u + 0.07), BASE, d.h, 0, V, c1, false); if (nobre && i < g.n && i !== esc) l.caixa('reboco', u + g.m / 2 - 0.04, u + g.m / 2 + 0.04, BASE, d.h, V * 0.45, V, c1, false); }
    if (esc >= 0) { l.muro('cobogo', esc * g.m + 0.07, (esc + 1) * g.m - 0.07, BASE, d.h, V - 0.1, BRANCO); l.muro('reboco', esc * g.m, (esc + 1) * g.m, BASE, d.h, 0.01, C(0x6b665c)); }
    if (nobre) for (let f = 0; f < d.n; f++) for (const i of col) { // lamas: cada vecino las tiene a su manera
      const e = r(); if (e > 0.62) continue; const a = i * g.m + 0.08, b = a + g.m - 0.16, y = BASE + f * PE, n = e < 0.3 ? 5 : 3, m = l.m('metal'); for (let q = 0; q < n; q++) { const yy = y + PE - 0.42 - q * 0.33; m.quad([a, yy - 0.11, V - 0.04], [b, yy - 0.11, V - 0.04], [b, yy + 0.1, V - 0.3], [a, yy + 0.1, V - 0.3], [0, 0.78, 0.62], [0, 0, 3, 0, 3, 0.3, 0, 0.3], LAMA); m.quad([b, yy - 0.13, V - 0.05], [a, yy - 0.13, V - 0.05], [a, yy + 0.08, V - 0.31], [b, yy + 0.08, V - 0.31], [0, -0.78, -0.62], [0, 0, 3, 0, 3, 0.3, 0, 0.3], LAMA); }
    } else for (let f = 0; f < d.n; f++) for (const i of col) if (r.chance(0.3)) ac(x, l, (i + 0.5) * g.m, 0, BASE + f * PE + 0.15);
  }
  for (let f = 0; f <= d.n; f++) R.faixa('reboco', c1, 0, V + 0.06, BASE + f * PE - 0.2, BASE + f * PE, {});
  R.faixa('reboco', c1, -0.2, 0.1, d.h, d.h + 1, { base: false, costas: true });
}

/** Miradores: cajas acristaladas que salen y entran, con el antepecho de pastilha y el vidrio verde de las terrazas cerradas. */
function varanda(x: Ctx, R: Corrida, nobre: boolean) {
  const { d, r, c1, c2 } = x, az = () => r(); if (!nobre) { pastilhas(x, R, false); return; }
  for (const l of R.lados()) {
    if (!plano(l)) { l.parede('pastilha', c1, BASE, d.n, PE, d.h, [], az); continue; }
    let n = Math.max(1, Math.round(l.L / 3.3)); if (n % 2 === 0) n += n * 3.3 > l.L ? -1 : 1; const larg = (l.L / n) * 1.16, fino = n > 1 ? (l.L - larg * ((n + 1) / 2)) / ((n - 1) / 2) : 0, V = 1.05, caixas: [number, number][] = [], vs: Vao[] = []; let u = 0;
    for (let i = 0; i < n; i++) { const w = i % 2 ? fino : n === 1 ? l.L : larg; if (i % 2) { vs.push(mk(u + 0.3, u + w - 0.3, 0.95, 2.4, 0.18, i % 4 === 1 ? 0 : 1, d.tom)); } else caixas.push([u + 0.12, u + w - 0.12]); u += w; }
    l.parede('pastilha', c1, BASE, d.n, PE, d.h, vs, az, { mat: 'pastilha', c: c2 });
    for (const [a, b] of caixas) { for (let f = 0; f < d.n; f++) {
      const y = BASE + f * PE, e = r(), t = e < 0.16; l.caixa('reboco', a - 0.1, b + 0.1, y - 0.2, y, 0, V + 0.1, BRANCO); l.caixa('pastilha', a, b, y, y + 0.92, 0, V, C(d.cor2)); l.caixa('reboco+', a - 0.03, b + 0.03, y + 0.92, y + 0.99, 0, V + 0.05, BRANCO);
      if (t) { l.caixa('reboco', a, a + 0.14, y + 0.99, y + PE - 0.2, V - 0.2, V, BRANCO, false, false); l.caixa('reboco', b - 0.14, b, y + 0.99, y + PE - 0.2, V - 0.2, V, BRANCO, false, false); l.vidro(a + 0.1, b - 0.1, y + 0.99, y + PE - 0.2, 0.02, 2, d.tom, r()); planta(x, l, (a + b) / 2 + r.range(-0.9, 0.9), V - 0.35, y + 0.5, 0.6); }
      else { l.vidro(a + 0.02, b - 0.02, y + 0.99, y + PE - 0.2, V - 0.05, 6, d.tom, r()); l.vidroLado(a + 0.02, 0, V - 0.05, y + 0.99, y + PE - 0.2, -1, 6, d.tom, r()); l.vidroLado(b - 0.02, 0, V - 0.05, y + 0.99, y + PE - 0.2, 1, 6, d.tom, r()); }
    } l.caixa('reboco', a - 0.1, b + 0.1, BASE + d.n * PE - 0.2, d.h + 0.95, 0, V + 0.1, BRANCO); }
    for (let f = 0; f < d.n; f++) vs.forEach((v) => { const y = BASE + f * PE; l.caixa('reboco+', v.u0 - 0.08, v.u1 + 0.08, y + v.s - 0.09, y + v.s, 0, 0.16, BRANCO); if (r.chance(0.35)) ac(x, l, (v.u0 + v.u1) / 2, 0, y + 0.2); });
  }
  R.faixa('reboco', BRANCO, -0.2, 0.08, d.h, d.h + 0.95, { base: false, costas: true });
}

/** Setenta y ochenta: pilares de granito, terrazas hondas con baranda de vidrio y jardineras que se descuelgan. */
function granito(x: Ctx, R: Corrida, nobre: boolean) {
  const { d, r, c1, c2 } = x, az = () => r(), V = 1.35; if (!nobre) { pastilhas(x, R, false); return; }
  for (const l of R.lados()) {
    if (!plano(l)) { l.parede('pedra', c1, BASE, d.n, PE, d.h, [], az); continue; }
    const g = grade(l.L, 5.2), pil = 0.55, vs: Vao[] = []; for (let i = 0; i < g.n; i++) vs.push(mk(i * g.m + pil, (i + 1) * g.m - pil, 0.03, 2.55, 0.1, 3, d.tom));
    l.parede('reboco', c2, BASE, d.n, PE, d.h, vs, az);
    for (let i = 0; i <= g.n; i++) { const a = Math.max(0, i * g.m - pil), b = Math.min(l.L, i * g.m + pil); l.caixa('pedra', a, b, BASE, d.h + 0.9, 0, V - 0.35, c1); }
    for (let f = 0; f < d.n; f++) for (let i = 0; i < g.n; i++) {
      const y = BASE + f * PE, a = i * g.m + pil, b = (i + 1) * g.m - pil; l.caixa('reboco', a, b, y - 0.2, y, 0, V, c2); l.caixa('reboco', a - 0.25, b + 0.25, y - 0.3, y + 0.2, V, V + 0.42, c2); l.muro('guarda', a, b, y + 0.2, y + 1.02, V + 0.05, BRANCO); l.caixa('metal+', a, b, y + 1.02, y + 1.07, V + 0.02, V + 0.08, C(0x5d4a38));
      if (r.chance(0.62)) for (let q = a + 0.4; q < b; q += r.range(0.7, 1.1)) { const [X, Z] = l.em(q, V + 0.3); x.o.folhagem.push({ x: X, z: Z, y: y + 0.12, r: l.f.a + r.range(-0.3, 0.3), s: r.range(0.75, 1.2) }); }
      if (r.chance(0.14)) l.vidro(a, b, y, y + PE - 0.3, V - 0.3, 6, 2, r());
    }
  }
  R.faixa('reboco', c2, 0, V + 0.42, d.h - 0.3, d.h + 0.12, {}); R.faixa('reboco', c2, -0.2, 0.05, d.h, d.h + 1, { base: false, costas: true });
}

/** El hotel de la punta: las terrazas ondulan como el pavimento del paseo. */
function hotel(x: Ctx, R: Corrida, nobre: boolean) {
  const { d, r, c1, c2 } = x, az = () => r(), fina = R.fina(0.85), onda = (f: number) => (s: number) => { const bordo = Math.min(1, s / 2.5, (R.L - s) / 2.5); return 1.25 + (0.5 * Math.sin((s / 8.6) * Math.PI * 2 + (f % 2) * 0) + 0.12 * Math.sin(f * 0.9)) * bordo; };
  for (const l of R.lados()) {
    if (!plano(l)) { l.parede('reboco', c2, BASE, d.n, PE, d.h, [mk(0.02, l.L - 0.02, 0.04, 2.6, 0.04, 7, 2)], az); continue; }
    const g = grade(l.L, 4.1), vs: Vao[] = []; for (let i = 0; i < g.n; i++) vs.push(mk(i * g.m + 0.14, (i + 1) * g.m - 0.14, 0.04, 2.6, 0.06, 7, 2)); l.parede('reboco', c2, BASE, d.n, PE, d.h, vs, az);
    for (let f = 0; f < d.n; f++) for (let i = 1; i < g.n; i++) l.caixa('reboco', i * g.m - 0.06, i * g.m + 0.06, BASE + f * PE, BASE + (f + 1) * PE - 0.2, 0, 0.74, c1, false, false);
  }
  for (let f = 0; f <= d.n; f++) { const y = BASE + f * PE, o = onda(f); fina.faixa('reboco', c1, 0, o, y - 0.22, y, {}); if (f === d.n) break; fina.faixa('reboco', c1, (s) => o(s) - 0.14, o, y, y + 0.5, { base: false, costas: true }); fina.faixa('metal+', ALU, (s) => o(s) - 0.09, (s) => o(s) - 0.04, y + 0.92, y + 0.97, { testas: false }); }
  for (let f = 0; f < d.n; f++) fina.faixa('guarda', BRANCO, 0, (s) => onda(f)(s) - 0.07, BASE + f * PE + 0.5, BASE + f * PE + 0.92, { topo: false, base: false, testas: false });
  R.faixa('reboco', c1, -0.25, 0.1, d.h, d.h + 1.3, { base: false, costas: true }); void nobre;
}

const FAM = { deco, fita, pastilha: pastilhas, brise, varanda, granito, hotel };

// ---------------------------------------------------------------- planta baja

/** Portaria: soportal hondo de piedra con luz cálida, puerta de cristal, jardineras y la reja de la calle. */
function portaria(x: Ctx, l: Lado, u0: number, u1: number) {
  const { d, c3, r } = x, W = 2.2, y0 = 0.15, y1 = 4.1, cm = (u0 + u1) / 2, P = C(0xcdbfa8), m = l.m('pedra'), q = 1 / 2.4;
  l.muro('pedra', u0, u1, y1, 4.77, 0, c3); m.wall(u0, 0, u0, -W, 0, y1, 0, 0, W * q, y1 * q, P); m.wall(u1, -W, u1, 0, 0, y1, 0, 0, W * q, y1 * q, P); m.flat(u0, -W, u1, 0, y0 + 0.02, q, C(0xb9b2a4)); l.m('reboco').flat(u0, -W, u1, 0, y1, 0.3, BRANCO, true);
  l.muro('madera', u0, cm - 1.6, 0, y1, -W, C(0x9a6a44)); l.muro('madera', cm + 1.6, u1, 0, y1, -W, C(0x9a6a44)); l.muro('pedra', cm - 1.6, cm + 1.6, 2.95, y1, -W, c3); l.vidro(cm - 1.6, cm + 1.6, y0, 2.95, -W + 0.01, 3, 2, 0.02); l.caixa('warm', u0 + 0.4, u1 - 0.4, y1 - 0.06, y1 - 0.01, -1.25, -1.05, BRANCO);
  l.letra('letra', cm, 4.17, 0.03, Math.min(u1 - u0 - 0.2, 4.6), 0.46, d.nome, C(0xe8d3a0));
  // reja: dos hojas y paños fijos, con bastidor
  const G = d.tom === 1 ? C(0xf2efe8) : C(0x23211f); l.muro('rail', u0, u1, y0 + 0.1, 2.5, -0.06, G); for (const u of [u0 + 0.03, cm - 0.75, cm + 0.75, u1 - 0.03]) l.caixa('metal', u - 0.035, u + 0.035, y0, 2.56, -0.1, -0.03, G); l.caixa('metal', u0, u1, 2.5, 2.56, -0.1, -0.03, G);
  for (const s of [-1, 1]) { const c = cm + s * ((u1 - u0) / 2 - 0.55); l.caixa('pedra', c - 0.45, c + 0.45, y0, 0.6, -0.95, -0.25, c3); planta(x, l, c, -0.6, 0.52, 1); planta(x, l, c + 0.2, -0.6, 0.55, 0.8); }
  const [a, b] = l.em(cm, 0.6); x.o.luz.push({ x: a, z: b, r: 7, c: [255, 200, 130], k: 0.34 }); void r;
}
/** Garaje: persiana metálica, bandas de aviso y rebaje en la acera. */
function garagem(x: Ctx, l: Lado, u0: number, u1: number) {
  const { c3 } = x, K = C(0x8b9094), m = l.m('metal'); l.muro('pedra', u0, u0 + 0.35, 0, 4.77, 0, c3); l.muro('pedra', u1 - 0.35, u1, 0, 4.77, 0, c3); l.muro('pedra', u0 + 0.35, u1 - 0.35, 3.1, 4.77, 0, c3);
  m.wall(u0 + 0.35, 0, u0 + 0.35, -0.35, 0, 3.1, 0, 0, 0.3, 2, c3); m.wall(u1 - 0.35, -0.35, u1 - 0.35, 0, 0, 3.1, 0, 0, 0.3, 2, c3);
  for (let y = 0.02, i = 0; y < 3.08; y += 0.14, i++) { const k = i % 2 ? 1 : 0.72; l.muro('metal', u0 + 0.35, u1 - 0.35, y, Math.min(3.1, y + 0.14), -0.34 + (i % 2) * 0.03, K.clone().multiplyScalar(k)); }
  for (let i = 0; i < 8; i++) for (const u of [u0 + 0.05, u1 - 0.3]) l.caixa('metal+', u, u + 0.25, 0.2 + i * 0.16, 0.36 + i * 0.16, 0, 0.03, i % 2 ? C(0xe8b21c) : ESCURO, false, false);
  l.letra('letra', (u0 + u1) / 2, 3.32, 0.02, 2.5, 0.3, 15, C(0xf3efe4));
}
/** Reparte los bajos: comercio hacia la avenida, una portaria por edificio y el garaje en la calle de atrás. */
function terreo(x: Ctx, R: Corrida, nobre: boolean, loja: Loja, prox: () => number, feito: { porta: boolean; garagem: boolean }) {
  const { d, c3 } = x, W = R.lados();
  for (const l of W) {
    if (!plano(l)) { l.muro('pedra', 0, l.L, 0, 4.77, 0, c3); continue; }
    const quer: ('porta' | 'garagem')[] = []; if (!feito.porta && l.L > 9) { quer.push('porta'); feito.porta = true; } if (!nobre && !feito.garagem && l.L > 9.5) { quer.push('garagem'); feito.garagem = true; }
    const fixo = quer.reduce((s, q) => s + (q === 'porta' ? 4.6 : 3.9), 0), sobra = l.L - fixo, n = Math.round(sobra / 7.6) || (sobra > 5.4 ? 1 : 0), lw = n ? Math.min(8.6, sobra / n) : 0, resto = sobra - n * lw, ordem: string[] = [...Array(n).fill('loja')]; quer.forEach((q, i) => ordem.splice(q === 'porta' ? Math.ceil(ordem.length / 2) : i ? ordem.length : 0, 0, q));
    let u = resto / 2; if (resto > 0.02) { l.muro('pedra', 0, resto / 2, 0, 4.77, 0, c3); l.muro('pedra', l.L - resto / 2, l.L, 0, 4.77, 0, c3); }
    for (const o of ordem) { const w = o === 'loja' ? lw : o === 'porta' ? 4.6 : 3.9; if (o === 'loja') { loja(l, u, u + w, prox()); if (u > 0.3) l.caixa('pedra', u - 0.16, u + 0.16, 0, 4.77, 0, 0.14, c3); } else if (o === 'porta') portaria(x, l, u, u + w); else garagem(x, l, u, u + w); u += w; }
  }
  // marquesina corrida: sombra para la acera, tan de Río como el pavimento
  const V = d.fam === 'deco' ? 1.3 : 1.75; R.faixa('reboco', d.fam === 'granito' ? x.c2 : BRANCO, 0, V, 4.77, BASE - (d.fam === 'deco' ? 0 : 0.0), {}); R.faixa('reboco+', x.c2, V, V + 0.03, 4.8, 4.94, { testas: false });
}

// ---------------------------------------------------------------- medianeras y cubierta

function empena(x: Ctx, l: Lado) { // ciega casi siempre; a veces, una columna de ventanucos abierta después
  const { d, r } = x, c = C(0xd6cfc1).lerp(x.c1, 0.45).multiplyScalar(0.93), vs: Vao[] = []; if (l.L > 8 && r.chance(0.65)) { const u = l.L * r.range(0.3, 0.68); vs.push(mk(u, u + 0.62, 1.45, 2.25, 0.12, 5, d.tom)); if (r.chance(0.5)) vs.push(mk(u + 1.7, u + 2.7, 1.1, 2.25, 0.12, 0, d.tom)); }
  l.parede('reboco', c, 0, 0, PE, BASE, [], () => 0); l.parede('reboco', c, BASE, d.n, PE, d.h + 0.95, vs, () => r());
  l.caixa('reboco', 0, l.L, d.h + 0.95, d.h + 1.03, -0.26, 0.03, CONCRETO);
}
/** Contorno metido hacia dentro: `m[i]` metros en cada lado. */
function recuo(q: P[], m: number[]): P[] {
  const n = q.length, ln = q.map((a, i) => { const b = q[(i + 1) % n], l = dist(a, b), tx = (b[0] - a[0]) / l, tz = (b[1] - a[1]) / l; return { x: a[0] + tz * m[i], z: a[1] - tx * m[i], tx, tz }; });
  return ln.map((B, i) => { const A = ln[(i + n - 1) % n], k = A.tx * B.tz - A.tz * B.tx; if (Math.abs(k) < 1e-3) return [B.x, B.z] as P; const t = ((B.x - A.x) * B.tz - (B.z - A.z) * B.tx) / k; return [A.x + A.tx * t, A.z + A.tz * t] as P; });
}
function cobertura(x: Ctx, rua: (i: number) => boolean) {
  const { B, d, r, c1, o } = x, q = d.q, N = q.length; B.frame = null; const ce = centroid(q); const LAJE = C([0xe8a98c, 0xffffff, 0xf0ddc8, 0xdba58a][d.seed % 4], 1.15); B.get('gravel', ...ce).poly(q, d.h + 0.01, 1 / 5, LAJE);
  // ático retranqueado: solo desde los lados largos; las esquinas curvas se cierran con una recta
  const longo = q.map((v, i) => ({ v, w: q[(i + 1) % N], rua: rua(i) })).filter((e) => dist(e.v, e.w) > 2.6), m = longo.length, base: P[] = longo.map((e, i) => { const a = longo[(i + m - 1) % m], k = (a.w[0] - a.v[0]) * (e.w[1] - e.v[1]) - (a.w[1] - a.v[1]) * (e.w[0] - e.v[0]); if (Math.abs(k) < 1e-3) return e.v; const t = ((e.v[0] - a.v[0]) * (e.w[1] - e.v[1]) - (e.v[1] - a.v[1]) * (e.w[0] - e.v[0])) / k; return [a.v[0] + (a.w[0] - a.v[0]) * t, a.v[1] + (a.w[1] - a.v[1]) * t]; });
  const topo0 = d.h; let topo = topo0, planta0 = base; const H = 2.95;
  for (let k = 0; k < d.cobertura; k++) {
    const Q = recuo(planta0, longo.map((e) => (e.rua ? 3.1 : 0.0) + (k ? 1.1 : 0))); if (Q.some((v, i) => dist(v, Q[(i + 1) % Q.length]) < 3)) break; const ok = Q.every((v, i) => { const w = Q[(i + 1) % Q.length], e = longo[i]; return (w[0] - v[0]) * (e.w[0] - e.v[0]) + (w[1] - v[1]) * (e.w[1] - e.v[1]) > 0; }); if (!ok) break;
    Q.forEach((v, i) => { const l = new Corrida(B, [v, Q[(i + 1) % Q.length]]).lados()[0], V: Vao[] = []; if (longo[i].rua) { const g = grade(l.L, 3.6); for (let j = 0; j < g.n; j++) V.push(mk(g.c(j) - g.m / 2 + 0.25, g.c(j) + g.m / 2 - 0.25, 0.05, 2.45, 0.1, 3, d.tom)); } l.parede('reboco', c1, topo, 1, H, topo + H, V, () => r());
      if (longo[i].rua) { new Corrida(B, [v, Q[(i + 1) % Q.length]]).faixa('reboco', BRANCO, -0.1, 0.75, topo + H - 0.02, topo + H + 0.16); for (let u = 0.8; u < l.L; u += r.range(1.6, 3.2)) planta(x, l, u, 2.5, topo + 0.05, r.range(0.8, 1.35)); if (l.L > 7 && k === 0) { const a = l.L * r.range(0.08, 0.4), b = a + 4.4; for (const u of [a, b]) l.caixa('madera', u - 0.06, u + 0.06, topo, topo + 2.5, 2.1, 2.22, C(0x8a6242), false); for (let u = a - 0.3; u < b + 0.4; u += 0.45) l.caixa('madera', u - 0.04, u + 0.04, topo + 2.5, topo + 2.62, 0.05, 2.5, C(0x8a6242)); } } });
    B.frame = null; B.get('gravel', ...ce).poly(Q, topo + H + 0.17, 1 / 5, C(0xffffff)); topo += H + 0.16; planta0 = Q;
  }
  // casa de máquinas y caja de agua, siempre arriba del todo
  let li = 0; longo.forEach((e, i) => { if (dist(e.v, e.w) > dist(longo[li].v, longo[li].w)) li = i; }); const e = longo[li], L = new Corrida(B, [e.v, e.w]).lados()[0], cl: P = [(ce[0] - L.f.x) * L.f.c - (ce[1] - L.f.z) * L.f.s, (ce[0] - L.f.x) * L.f.s + (ce[1] - L.f.z) * L.f.c], [u, w] = cl, cz = C(0xd2cdc1), bloco = (a: number, b: number, h0: number, h1: number, s: number, t: number, c: THREE.Color) => { L.m('reboco').box(u + a, h0, w + s, u + b, h1, w + t, 1 / 3, c, false); };
  bloco(-2.3, 1.5, topo, topo + 2.5, -1.9, 1.9, cz); bloco(-2.6, 1.8, topo + 2.5, topo + 2.68, -2.2, 2.2, CONCRETO); bloco(-1.9, 1.1, topo + 2.68, topo + 4.9, -1.6, 1.6, c1.clone().lerp(cz, 0.5)); bloco(-2.05, 1.25, topo + 4.9, topo + 5.05, -1.75, 1.75, CONCRETO);
  for (const s of [-0.22, 0.22]) L.m('metal+').box(u + s, topo, w + 1.92, u + s + 0.04, topo + 5.1, w + 1.96, 1, ESCURO, false);
  const pos = (a: number, s: number): PropAt => { const [X, Z] = toWorld(L.f, u + a, w + s); return { x: X, z: Z, y: topo, r: L.f.a + r.int(0, 3) * 1.5708, s: 1 }; }; o.antenas.push({ ...pos(1, 0.6), y: topo + 5.05, r: r.range(0, 6) }); if (r.chance(0.6)) o.antenas.push({ ...pos(-1.4, -0.9), y: topo + 5.05, r: r.range(0, 6), s: 0.75 });
  for (let i = 0, n = r.int(2, 4); i < n; i++) { const a = 3 + i * 1.5, p = pos(r.chance(0.5) ? a : -a - 0.6, r.range(-1.5, 1.5)); (i % 3 === 2 ? o.pratos : i % 2 ? o.solar : o.pratos).push({ ...p }); }
  x.ult = topo + 5.05;
}

/** Levanta un edificio entero. */
export function erguer(B: Batcher, d: Predio, o: Solta, loja: Loja, prox: () => number) {
  const x: Ctx = { B, d, r: makeRng(d.seed * 7919 + 3), o, c1: C(d.cor), c2: C(d.cor2), c3: C(d.cor3), topo: d.h, ult: d.h }, N = d.q.length, feito = { porta: false, garagem: false }, ce = centroid(d.q);
  // corridas: lados de calle seguidos, empezando donde acaba una medianera
  const ini = Math.max(0, d.rua.findIndex((v, i) => v && !d.rua[(i + N - 1) % N])), corridas: P[][] = []; let cur: P[] | null = null;
  for (let j = 0; j < N; j++) { const i = (ini + j) % N, a = d.q[i], b = d.q[(i + 1) % N]; if (!d.rua[i]) { if (cur) { corridas.push(cur); cur = null; } empena(x, new Corrida(B, [a, b]).lados()[0]); continue; } cur ? cur.push(b) : (cur = [a, b]); }
  if (cur) corridas.push(cur);
  // la fachada noble es la que mira al mar; las calles de atrás llevan la versión sencilla
  const nota = corridas.map((c) => { let s = 0; for (let i = 1; i < c.length; i++) { const l = dist(c[i - 1], c[i]), nx = -(c[i][1] - c[i - 1][1]) / l, nz = (c[i][0] - c[i - 1][0]) / l, dx = d.mar[0] - ce[0], dz = d.mar[1] - ce[1]; s += Math.max(0, (nx * dx + nz * dz) / Math.hypot(dx, dz)) * l; } return s; }), best = nota.indexOf(Math.max(...nota));
  corridas.map((c, i) => ({ c, i })).sort((a, b) => nota[b.i] - nota[a.i]).forEach(({ c, i }) => { const R = new Corrida(B, c), nobre = i === best; FAM[d.fam](x, R, nobre); terreo(x, R, nobre || corridas.length === 1, loja, prox, feito); });
  if (d.fam === 'hotel') { const R = new Corrida(B, corridas[best]), l = R.lados().reduce((a, b) => { const g = (q: Lado) => q.L * (Math.sin(q.f.a) * 0.7 + Math.cos(q.f.a) * 0.7 > 0 ? 1 : 0.2); return g(b) > g(a) ? b : a; }); const g = Math.min(l.L * 0.46, 8); l.caixa('reboco', l.L * 0.5 - g, l.L * 0.5 + g, d.h + 1.45, d.h + 3.95, -0.02, 0.1, C(0x0f3d4c)); l.letra('letraluz', l.L * 0.5, d.h + 1.5, 0.12, g * 1.94, 2.35, 12, C(0xffffff)); for (let u = l.L * 0.5 - 6; u < l.L * 0.5 + 6.1; u += 2) l.caixa('metal', u - 0.04, u + 0.04, d.h + 1.2, d.h + 3.9, -0.14, -0.02, ESCURO, false); }
  cobertura(x, (i) => d.rua[i]); B.frame = null;
}
