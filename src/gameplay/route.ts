/** GPS: camino más corto por la cuadrícula de calles. */
import type { CityPlan } from '../world/plan';

export type P2 = [number, number];
const nearest = (a: { c: number }[], v: number) => { let b = 0; a.forEach((r, i) => { if (Math.abs(r.c - v) < Math.abs(a[b].c - v)) b = i; }); return b; };

/** Engancha un punto a la calle más próxima y da los cruces de ambos extremos. */
function snap(p: CityPlan, x: number, z: number) {
  const i = nearest(p.roadsX, x), j = nearest(p.roadsZ, z), dx = Math.abs(p.roadsX[i].c - x), dz = Math.abs(p.roadsZ[j].c - z);
  const seg = (a: { c: number }[], v: number) => { let k = 0; while (k < 7 && v > a[k + 1].c) k++; return k; };
  if (dx < dz) { const k = seg(p.roadsZ, z); return { p: [p.roadsX[i].c, z] as P2, nodes: [[i, k], [i, k + 1]] }; }
  const k = seg(p.roadsX, x);
  return { p: [x, p.roadsZ[j].c] as P2, nodes: [[k, j], [k + 1, j]] };
}

export function route(p: CityPlan, ax: number, az: number, bx: number, bz: number): { pts: P2[]; length: number } {
  const A = snap(p, ax, az), B = snap(p, bx, bz), at = ([i, j]: number[]): P2 => [p.roadsX[i].c, p.roadsZ[j].c];
  const d = (u: P2, v: P2) => Math.abs(u[0] - v[0]) + Math.abs(u[1] - v[1]);
  // misma calle: en línea recta
  const same = (Math.abs(A.p[0] - B.p[0]) < 0.1 || Math.abs(A.p[1] - B.p[1]) < 0.1) && A.nodes.some((n) => B.nodes.some((m) => n[0] === m[0] && n[1] === m[1]));
  let best: P2[] = [A.p, B.p], len = same ? d(A.p, B.p) : Infinity;
  for (const n of A.nodes) for (const m of B.nodes) {
    const u = at(n), v = at(m), L = d(A.p, u) + d(u, v) + d(v, B.p);
    if (L < len - 0.01) {
      len = L;
      // el codo se elige para continuar en la dirección de salida y evitar un giro de más
      const alongX = Math.abs(A.p[1] - u[1]) < 0.1;
      best = [A.p, u, alongX ? [v[0], u[1]] : [u[0], v[1]], v, B.p];
    }
  }
  return { pts: best.filter((q, i) => i === 0 || d(q, best[i - 1]) > 0.5), length: len };
}
