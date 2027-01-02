/**
 * Kit de fachadas con volumen: los huecos están rehundidos, las losas vuelan y los antepechos tienen canto, así que las sombras
 * y los brillos salen solos. `Lado` trabaja en las medidas de una pared plana (u a lo largo, w hacia la calle) y `Corrida`
 * recorre varias seguidas, esquinas curvas incluidas.
 */
import * as THREE from 'three';
import type { Batch, Batcher } from '../batch';
import { dist, frame, toWorld, type Frame, type P } from '../geo';
import { NOMES } from './texturas';

export const C = (h: number, k = 1) => new THREE.Color(h).multiplyScalar(k);
/** Repeticiones de textura por metro de cada material. */
const ESC: Record<string, number> = { reboco: 1 / 3, pastilha: 1 / 0.8, pedra: 1 / 2.4, concrete: 0.4, cobogo: 1 / 1.2, madera: 1 / 1.6 };
const esc = (m: string) => ESC[m.replace('+', '')] ?? 1;

export interface Vao { u0: number; u1: number; /** Alféizar y dintel sobre el suelo de la planta. */ s: number; h: number; p: number; tipo: number; tom: number }

export class Lado {
  readonly f: Frame; readonly L: number;
  constructor(readonly B: Batcher, readonly a: P, readonly b: P) { this.L = dist(a, b); const tx = (b[0] - a[0]) / this.L, tz = (b[1] - a[1]) / this.L; this.f = frame(a[0], a[1], Math.atan2(-tz, tx)); }
  m(mat: string): Batch { this.B.frame = this.f; return this.B.get(mat, this.L / 2, 0); }
  /** Punto del mundo a u metros y w hacia fuera. */
  em(u: number, w: number): P { return toWorld(this.f, u, w); }
  muro(mat: string, u0: number, u1: number, y0: number, y1: number, w: number, c: THREE.Color) { if (u1 - u0 < 0.01 || y1 - y0 < 0.01) return; const e = esc(mat); this.m(mat).wall(u0, w, u1, w, y0, y1, u0 * e, y0 * e, u1 * e, y1 * e, c); }
  /** Prisma pegado a la pared: todas las caras menos la trasera. */
  caixa(mat: string, u0: number, u1: number, y0: number, y1: number, w0: number, w1: number, c: THREE.Color, topo = true, base = true) {
    const m = this.m(mat), e = esc(mat); m.wall(u0, w1, u1, w1, y0, y1, u0 * e, y0 * e, u1 * e, y1 * e, c); m.wall(u0, w0, u0, w1, y0, y1, w0 * e, y0 * e, w1 * e, y1 * e, c); m.wall(u1, w1, u1, w0, y0, y1, w0 * e, y0 * e, w1 * e, y1 * e, c);
    if (topo) m.flat(u0, w0, u1, w1, y1, e, c); if (base) m.flat(u0, w0, u1, w1, y0, e, c, true);
  }
  vidro(u0: number, u1: number, y0: number, y1: number, w: number, tipo: number, tom: number, azar: number) {
    this.m('janela').wall(u0, w, u1, w, y0, y1, 0, 0, 1, 1, new THREE.Color(azar * 0.98 + 0.01, (u1 - u0) / 8, tipo + 8 * tom + Math.min(0.99, (y1 - y0) / 8)));
  }
  /** Cristal visto de costado (el lateral de un balcón cerrado): `dir` +1 mira hacia u creciente. */
  vidroLado(u: number, w0: number, w1: number, y0: number, y1: number, dir: 1 | -1, tipo: number, tom: number, azar: number) {
    const c = new THREE.Color(azar * 0.98 + 0.01, (w1 - w0) / 8, tipo + 8 * tom + Math.min(0.99, (y1 - y0) / 8)), m = this.m('janela'); if (dir > 0) m.wall(u, w1, u, w0, y0, y1, 0, 0, 1, 1, c); else m.wall(u, w0, u, w1, y0, y1, 0, 0, 1, 1, c);
  }
  /** Hueco rehundido: cristal al fondo, jambas, dintel y alféizar. */
  vao(mat: string, c: THREE.Color, v: Vao, y: number, azar: number) {
    const { u0, u1, p } = v, y0 = y + v.s, y1 = y + v.h, q = this.m(mat), e = esc(mat); this.vidro(u0, u1, y0, y1, -p, v.tipo, v.tom, azar);
    q.wall(u0, 0, u0, -p, y0, y1, 0, y0 * e, p * e, y1 * e, c); q.wall(u1, -p, u1, 0, y0, y1, 0, y0 * e, p * e, y1 * e, c); q.flat(u0, -p, u1, 0, y1, e, c, true); q.flat(u0, -p, u1, 0, y0, e, c);
  }
  /** Muro entero con sus huecos repetidos planta a planta. Los paños van de suelo a techo: sin juntas en T. `tem` salta huecos. */
  parede(mat: string, c: THREE.Color, y0: number, n: number, pe: number, topo: number, vaos: Vao[], azar: () => number, peitoril?: { mat: string; c: THREE.Color }, tem?: (k: number, i: number) => boolean) {
    const V = [...vaos].sort((a, b) => a.u0 - b.u0); let u = 0; for (const v of V) { this.muro(mat, u, v.u0, y0, topo, 0, c); u = v.u1; } this.muro(mat, u, this.L, y0, topo, 0, c);
    V.forEach((v, i) => {
      let y = y0; for (let k = 0; k < n; k++) { const fl = y0 + k * pe; if (tem && !tem(k, i)) continue; const pm = peitoril ?? { mat, c }; this.muro(y > y0 || k === 0 ? pm.mat : mat, v.u0, v.u1, y, fl + v.s, 0, pm.c); this.vao(mat, c, v, fl, azar()); y = fl + v.h; }
      this.muro(mat, v.u0, v.u1, y, topo, 0, c);
    });
  }
  /** Rótulo: fila `i` del atlas de nombres. */
  letra(mat: string, u: number, y: number, w: number, larg: number, alt: number, i: number, c: THREE.Color, filas = NOMES.length) { const v1 = 1 - i / filas, v0 = v1 - 1 / filas; this.m(mat).wall(u - larg / 2, w, u + larg / 2, w, y, y + alt, 0, v0, 1, v1, c); }
}

/** Número fijo o que cambia con los metros recorridos. */
export type Fundo = number | ((s: number) => number);
const val = (d: Fundo, s: number) => (typeof d === 'number' ? d : d(s));
export class Corrida {
  readonly n: P[] = []; readonly s: number[] = [0]; readonly L: number;
  /** ¿La esquina es curva? Entonces la luz resbala por ella. */
  private suave: boolean[] = [];
  constructor(readonly B: Batcher, readonly pts: P[]) {
    const nr = (a: P, b: P): P => { const l = dist(a, b) || 1; return [-(b[1] - a[1]) / l, (b[0] - a[0]) / l]; };
    pts.forEach((p, i) => {
      const A = i ? nr(pts[i - 1], p) : null, D = i < pts.length - 1 ? nr(p, pts[i + 1]) : null; if (i) this.s.push(this.s[i - 1] + dist(pts[i - 1], p));
      if (A && D) { const k = 1 + A[0] * D[0] + A[1] * D[1]; this.n.push([(A[0] + D[0]) / k, (A[1] + D[1]) / k]); this.suave.push(k > 1.8); } else { this.n.push((A ?? D)!); this.suave.push(true); }
    });
    this.L = this.s[pts.length - 1];
  }
  lados(): Lado[] { return this.pts.slice(1).map((b, i) => new Lado(this.B, this.pts[i], b)); }
  ponto(s: number): P { let i = 1; while (i < this.pts.length - 1 && this.s[i] < s) i++; const t = (s - this.s[i - 1]) / (this.s[i] - this.s[i - 1] || 1), a = this.pts[i - 1], b = this.pts[i]; return [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t]; }
  /** El trozo entre dos distancias. */
  trecho(s0: number, s1: number): Corrida { s0 = Math.max(0, s0); s1 = Math.min(this.L, s1); return new Corrida(this.B, [this.ponto(s0), ...this.pts.filter((_, i) => this.s[i] > s0 + 0.05 && this.s[i] < s1 - 0.05), this.ponto(s1)]); }
  /** Igual, pero en pasos cortos: para lo que ondula. */
  fina(passo: number): Corrida { const o: P[] = []; this.pts.slice(1).forEach((b, i) => { const a = this.pts[i], n = Math.max(1, Math.round(dist(a, b) / passo)); for (let k = 0; k < n; k++) o.push([a[0] + ((b[0] - a[0]) * k) / n, a[1] + ((b[1] - a[1]) * k) / n]); }); o.push(this.pts[this.pts.length - 1]); return new Corrida(this.B, o); }
  /** Banda corrida entre dos vuelos y dos alturas: canto, tapa, fondo y testas. `costas` dibuja también la cara de dentro. */
  faixa(mat: string, c: THREE.Color, d0: Fundo, d1: Fundo, y0: number, y1: number, o: { topo?: boolean; base?: boolean; costas?: boolean; testas?: boolean } = {}) {
    const B = this.B, e = esc(mat), { topo = true, base = true, costas = false, testas = true } = o, N = this.pts.length, at = (i: number, d: number): P => [this.pts[i][0] + this.n[i][0] * d, this.pts[i][1] + this.n[i][1] * d]; B.frame = null;
    const D0 = this.s.map((s) => val(d0, s)), D1 = this.s.map((s) => val(d1, s)), I = this.pts.map((_, i) => at(i, D0[i])), O = this.pts.map((_, i) => at(i, D1[i]));
    // la normal del canto sigue la curva real, también cuando el vuelo ondula
    const face = (Q: P[], i: number): P => { const a = Q[i], b = Q[i + 1], l = dist(a, b) || 1; return [-(b[1] - a[1]) / l, (b[0] - a[0]) / l]; }, norma = (Q: P[], i: number, k: number): P => { const v = i + k, F = face(Q, i), G = k ? (v < N - 1 ? face(Q, i + 1) : F) : v > 0 ? face(Q, i - 1) : F; if (!this.suave[v] || F[0] * G[0] + F[1] * G[1] < 0.6) return F; const x = F[0] + G[0], z = F[1] + G[1], l = Math.hypot(x, z) || 1; return [x / l, z / l]; };
    for (let i = 0; i < N - 1; i++) {
      const m = B.get(mat, (O[i][0] + O[i + 1][0]) / 2, (O[i][1] + O[i + 1][1]) / 2), s0 = this.s[i] * e, s1 = this.s[i + 1] * e;
      const quad = (p: number[][], n: number[][], uv: number[]) => { const k = m.pos.length / 3; p.forEach((v, j) => { m.pos.push(...v); m.nor.push(...n[j]); m.col.push(c.r, c.g, c.b); }); m.uv.push(...uv); m.idx.push(k, k + 1, k + 2, k, k + 2, k + 3); };
      const a = O[i], b = O[i + 1], g = I[i], h = I[i + 1], na = norma(O, i, 0), nb = norma(O, i, 1), A3 = [na[0], 0, na[1]], B3 = [nb[0], 0, nb[1]];
      quad([[a[0], y0, a[1]], [b[0], y0, b[1]], [b[0], y1, b[1]], [a[0], y1, a[1]]], [A3, B3, B3, A3], [s0, y0 * e, s1, y0 * e, s1, y1 * e, s0, y1 * e]);
      if (costas) quad([[h[0], y0, h[1]], [g[0], y0, g[1]], [g[0], y1, g[1]], [h[0], y1, h[1]]], [[-nb[0], 0, -nb[1]], [-na[0], 0, -na[1]], [-na[0], 0, -na[1]], [-nb[0], 0, -nb[1]]], [s1, y0 * e, s0, y0 * e, s0, y1 * e, s1, y1 * e]);
      const U = [0, 1, 0], W = [0, -1, 0], w0 = D0[i] * e, w1 = D1[i] * e; if (topo) quad([[a[0], y1, a[1]], [b[0], y1, b[1]], [h[0], y1, h[1]], [g[0], y1, g[1]]], [U, U, U, U], [s0, w1, s1, w1, s1, w0, s0, w0]);
      if (base) quad([[g[0], y0, g[1]], [h[0], y0, h[1]], [b[0], y0, b[1]], [a[0], y0, a[1]]], [W, W, W, W], [s0, w0, s1, w0, s1, w1, s0, w1]);
    }
    if (testas) for (const [i, k] of [[0, 1], [N - 1, -1]] as const) { const m = B.get(mat, O[i][0], O[i][1]), [p, q] = k > 0 ? [I[i], O[i]] : [O[i], I[i]]; m.wall(p[0], p[1], q[0], q[1], y0, y1, 0, 0, dist(p, q) * e, (y1 - y0) * e, c); }
  }
}
