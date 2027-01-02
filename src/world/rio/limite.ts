/**
 * Playa antigua de Copacabana: hasta dónde se puede andar. El dato general de la orilla se quedó unos 40 m corto respecto a la arena que se ve,
 * y cortaba el paso en seco. Aquí se recalcula solo ese límite, midiendo desde la línea real del agua; el relieve, el agua y la espuma usan
 * el dato general y no cambian. Para deshacerlo basta con quitar la llamada en `zona.ts`.
 */
import type { P } from '../geo';
import { NX, OX, OZ, SEA, STEP } from '../land';
import type { CityPlan } from '../plan';
import type { Rio } from './zona';

/** Metros del paseo entre los que se corrige. */
const S0 = 78, S1 = 165;
/** Nudos que se miran: la playa antigua y el agua de delante. */
const CAIXA = { x0: 4136, x1: 4288, z0: 3336, z1: 3480 };
/** `confine` deja meterse estos metros en el agua: en los dos extremos el límite llega a cero justo ahí y empalma con el general. */
const AGUA = 5;

export function limitePraia(p: CityPlan, R: Rio) {
  const L = p.land, o = R.orla, sul = o.find((q) => q.s0 >= S0 - 1)!, norte = [...o].reverse().find((q) => q.s1 <= S1 + 1)!;
  const i0 = Math.ceil((CAIXA.x0 - OX) / STEP), i1 = Math.floor((CAIXA.x1 - OX) / STEP), j0 = Math.ceil((CAIXA.z0 - OZ) / STEP), j1 = Math.floor((CAIXA.z1 - OZ) / STEP);
  // línea del agua: dónde cruza el relieve el nivel del mar
  const agua: P[] = [], X = (i: number) => OX + i * STEP, Z = (j: number) => OZ + j * STEP, H = (i: number, j: number) => L.h[j * NX + i] - SEA;
  for (let j = j0; j < j1; j++) for (let i = i0; i < i1; i++) for (const [a, b] of [[1, 0], [0, 1], [1, 1]]) { const u = H(i, j), v = H(i + a, j + b); if (u > 0 !== v > 0) { const t = u / (u - v); agua.push([X(i) + a * t * STEP, Z(j) + b * t * STEP]); } }
  // metros pasado el corte del paseo `a`→`d`, positivos hacia `ref`
  const corte = (a: P, d: P, ref: P) => { const l = Math.hypot(d[0] - a[0], d[1] - a[1]), nx = -(d[1] - a[1]) / l, nz = (d[0] - a[0]) / l, s = Math.sign((ref[0] - a[0]) * nx + (ref[1] - a[1]) * nz); return (x: number, z: number) => s * ((x - a[0]) * nx + (z - a[1]) * nz); };
  const ao = corte(sul.w.a, sul.w.d, norte.w.b), ate = corte(norte.w.b, norte.w.c, sul.w.a), lim = Float32Array.from(L.inland);
  for (let j = j0; j <= j1; j++) for (let i = i0; i <= i1; i++) {
    const x = X(i), z = Z(j), borda = Math.min(ao(x, z), ate(x, z)); if (borda <= 0) continue;
    let d = 1e9; for (const [u, v] of agua) d = Math.min(d, Math.hypot(u - x, v - z));
    const k = j * NX + i; lim[k] = Math.max(lim[k], Math.min(H(i, j) > 0 ? d : -d, borda - AGUA));
  }
  L.limite = lim;
}
