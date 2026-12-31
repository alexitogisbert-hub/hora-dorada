/**
 * Geometría plana del mapa. Coordenadas (x este, z sur) en metros.
 * Los contornos van en sentido antihorario visto desde arriba: el interior queda a la izquierda al recorrerlos.
 */
export type P = [number, number];

/** Sistema local girado: el eje x local apunta a (c, -s) y el z local a (s, c), como `rotation.y = a`. */
export interface Frame { x: number; z: number; c: number; s: number; a: number; /** Altura de la que parten las piezas. */ y?: number }
export const frame = (x: number, z: number, a: number): Frame => ({ x, z, c: Math.cos(a), s: Math.sin(a), a });
export const toWorld = (f: Frame, x: number, z: number): P => [f.x + x * f.c + z * f.s, f.z - x * f.s + z * f.c];
export const toLocal = (f: Frame, x: number, z: number): P => { const dx = x - f.x, dz = z - f.z; return [dx * f.c - dz * f.s, dx * f.s + dz * f.c]; };

const at = (p: P[], i: number, closed: boolean) => (closed ? p[(i + p.length) % p.length] : p[Math.max(0, Math.min(p.length - 1, i))]);
/** Curva suave que pasa por los puntos. */
export function smooth(p: P[], closed = false, n = 14): P[] {
  const o: P[] = [], L = p.length;
  for (let i = 0; i < (closed ? L : L - 1); i++) {
    const a = at(p, i - 1, closed), b = at(p, i, closed), q = at(p, i + 1, closed), d = at(p, i + 2, closed);
    for (let k = 0; k < n; k++) {
      const t = k / n, f = (j: 0 | 1) => 0.5 * (2 * b[j] + (q[j] - a[j]) * t + (2 * a[j] - 5 * b[j] + 4 * q[j] - d[j]) * t * t + (3 * b[j] - a[j] - 3 * q[j] + d[j]) * t * t * t);
      o.push([f(0), f(1)]);
    }
  }
  if (!closed) o.push(p[L - 1]);
  return o;
}
export const dist = (a: P, b: P) => Math.hypot(a[0] - b[0], a[1] - b[1]);
export const lineLen = (p: P[]) => { let s = 0; for (let i = 1; i < p.length; i++) s += dist(p[i - 1], p[i]); return s; };
/** Puntos a distancia constante; conserva los extremos. */
export function resample(p: P[], step: number): P[] {
  const L = lineLen(p), n = Math.max(1, Math.round(L / step)), o: P[] = [p[0]]; let i = 1, acc = 0;
  for (let k = 1; k < n; k++) {
    const s = (L * k) / n; let d = dist(p[i - 1], p[i]);
    while (acc + d < s && i < p.length - 1) { acc += d; i++; d = dist(p[i - 1], p[i]); }
    const t = d ? (s - acc) / d : 0; o.push([p[i - 1][0] + (p[i][0] - p[i - 1][0]) * t, p[i - 1][1] + (p[i][1] - p[i - 1][1]) * t]);
  }
  o.push(p[p.length - 1]); return o;
}
export function inside(q: P[], x: number, z: number): boolean {
  let c = false;
  for (let i = 0, j = q.length - 1; i < q.length; j = i++) { const a = q[i], b = q[j]; if ((a[1] > z) !== (b[1] > z) && x < ((b[0] - a[0]) * (z - a[1])) / (b[1] - a[1]) + a[0]) c = !c; }
  return c;
}
/** Positiva si el contorno va en sentido antihorario visto desde arriba. */
export const area = (q: P[]) => { let s = 0; for (let i = 0; i < q.length; i++) { const a = q[i], b = q[(i + 1) % q.length]; s -= a[0] * b[1] - b[0] * a[1]; } return s / 2; };
export const centroid = (q: P[]): P => {
  let s = 0, x = 0, z = 0; for (let i = 0; i < q.length; i++) { const a = q[i], b = q[(i + 1) % q.length], k = a[0] * b[1] - b[0] * a[1]; s += k; x += (a[0] + b[0]) * k; z += (a[1] + b[1]) * k; }
  return Math.abs(s) < 1e-6 ? q[0] : [x / (3 * s), z / (3 * s)];
};
export function segDist(x: number, z: number, a: P, b: P): number {
  const dx = b[0] - a[0], dz = b[1] - a[1], t = Math.max(0, Math.min(1, ((x - a[0]) * dx + (z - a[1]) * dz) / (dx * dx + dz * dz || 1)));
  return Math.hypot(x - a[0] - dx * t, z - a[1] - dz * t);
}
/** Distancia con signo a un contorno: negativa dentro. */
export function signed(q: P[], x: number, z: number): number {
  let d = 1e18, c = false;
  for (let i = 0, j = q.length - 1; i < q.length; j = i++) {
    const a = q[j], b = q[i], dx = b[0] - a[0], dz = b[1] - a[1], px = x - a[0], pz = z - a[1], t = Math.max(0, Math.min(1, (px * dx + pz * dz) / (dx * dx + dz * dz || 1))), ex = px - dx * t, ez = pz - dz * t, e = ex * ex + ez * ez;
    if (e < d) d = e;
    if ((b[1] > z) !== (a[1] > z) && x < ((a[0] - b[0]) * (z - b[1])) / (a[1] - b[1]) + b[0]) c = !c;
  }
  return c ? -Math.sqrt(d) : Math.sqrt(d);
}
/** Recorta un polígono convexo por el semiplano nx·x + nz·z <= k. */
export function clip(q: P[], nx: number, nz: number, k: number): P[] {
  const o: P[] = [];
  for (let i = 0; i < q.length; i++) {
    const a = q[i], b = q[(i + 1) % q.length], fa = a[0] * nx + a[1] * nz - k, fb = b[0] * nx + b[1] * nz - k;
    if (fa <= 0) o.push(a);
    if ((fa < 0 && fb > 0) || (fa > 0 && fb < 0)) { const t = fa / (fa - fb); o.push([a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t]); }
  }
  return o;
}
/** Desplaza cada lado hacia dentro lo que diga `d` y vuelve a cruzarlos. Quita los lados que se quedan sin sitio. */
export function shrink(q: P[], d: (i: number) => number): P[] {
  let S = q.map((a, i) => { const b = q[(i + 1) % q.length], l = dist(a, b) || 1, tx = (b[0] - a[0]) / l, tz = (b[1] - a[1]) / l, o = d(i); return { x: a[0] + tz * o, z: a[1] - tx * o, tx, tz, o }; }).filter((_, i) => dist(q[i], q[(i + 1) % q.length]) > 1e-4);
  for (let round = 0; round < q.length; round++) {
    const n = S.length; if (n < 3) return [];
    const V = S.map((s, i) => {
      const r = S[(i + n - 1) % n], k = r.tx * s.tz - r.tz * s.tx;
      if (Math.abs(k) < 0.02) return [s.x, s.z] as P;
      const t = ((s.x - r.x) * s.tz - (s.z - r.z) * s.tx) / k; return [r.x + r.tx * t, r.z + r.tz * t] as P;
    });
    // un lado que ha quedado al revés ya no existe
    let bad = -1, worst = -0.01; for (let i = 0; i < n; i++) { const a = V[i], b = V[(i + 1) % n], k = (b[0] - a[0]) * S[i].tx + (b[1] - a[1]) * S[i].tz; if (k < worst) { worst = k; bad = i; } }
    if (bad < 0) return V;
    S = S.filter((_, i) => i !== bad);
  }
  return [];
}
/** Redondea las esquinas marcadas. */
export function round(q: P[], R: number, min = 0.35): P[] {
  const o: P[] = [], n = q.length;
  q.forEach((v, i) => {
    const a = q[(i + n - 1) % n], b = q[(i + 1) % n], la = dist(a, v), lb = dist(b, v), ux = (a[0] - v[0]) / la, uz = (a[1] - v[1]) / la, wx = (b[0] - v[0]) / lb, wz = (b[1] - v[1]) / lb;
    const ang = Math.acos(Math.max(-1, Math.min(1, ux * wx + uz * wz))), turn = Math.PI - ang; if (turn < min) { o.push(v); return; }
    const h = Math.tan(ang / 2), t = Math.min(R / h, la * 0.45, lb * 0.45), r = t * h, m = Math.hypot(ux + wx, uz + wz) || 1, cl = r / Math.sin(ang / 2), cx = v[0] + ((ux + wx) / m) * cl, cz = v[1] + ((uz + wz) / m) * cl;
    const p0 = Math.atan2(v[1] + uz * t - cz, v[0] + ux * t - cx); let dp = Math.atan2(v[1] + wz * t - cz, v[0] + wx * t - cx) - p0; while (dp > Math.PI) dp -= 2 * Math.PI; while (dp < -Math.PI) dp += 2 * Math.PI;
    const k = Math.max(2, Math.ceil(Math.abs(dp) / 0.27)); for (let j = 0; j <= k; j++) o.push([cx + Math.cos(p0 + (dp * j) / k) * r, cz + Math.sin(p0 + (dp * j) / k) * r]);
  });
  return o;
}
/** ¿Se solapan dos rectángulos girados (cuatro puntos)? */
export function overlap(A: P[], B: P[], eps = 0.05): boolean {
  for (const R of [A, B]) for (let i = 0; i < 2; i++) {
    const l = dist(R[i], R[i + 1]) || 1, nx = -(R[i + 1][1] - R[i][1]) / l, nz = (R[i + 1][0] - R[i][0]) / l; let a0 = 1e9, a1 = -1e9, b0 = 1e9, b1 = -1e9;
    for (const p of A) { const d = p[0] * nx + p[1] * nz; a0 = Math.min(a0, d); a1 = Math.max(a1, d); }
    for (const p of B) { const d = p[0] * nx + p[1] * nz; b0 = Math.min(b0, d); b1 = Math.max(b1, d); }
    if (a1 <= b0 + eps || b1 <= a0 + eps) return false;
  }
  return true;
}
// ---- ruido determinista
export const hash = (x: number, y: number) => { const s = Math.sin(x * 127.1 + y * 311.7) * 43758.5453; return s - Math.floor(s); };
const noise = (x: number, y: number) => { const i = Math.floor(x), j = Math.floor(y), f = x - i, e = y - j, u = f * f * (3 - 2 * f), v = e * e * (3 - 2 * e); return (hash(i, j) * (1 - u) + hash(i + 1, j) * u) * (1 - v) + (hash(i, j + 1) * (1 - u) + hash(i + 1, j + 1) * u) * v; };
export const fbm = (x: number, y: number, o = 5) => { let s = 0, a = 0.5; for (let k = 0; k < o; k++) { s += a * noise(x, y); x *= 2.03; y *= 2.03; a *= 0.5; } return s; };
