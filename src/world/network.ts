/**
 * Red de calles: cruces y tramos con cualquier forma. De ella salen las manzanas, las marcas viales,
 * el tráfico, los semáforos y el GPS. Se circula por la derecha.
 */
import { dist, lineLen, type P } from './geo';

/** `enlace` es un ramal de autopista y `pista`, un camino de tierra. */
export type RoadKind = 'calle' | 'avenida' | 'ronda' | 'barrio' | 'carretera' | 'autopista' | 'enlace' | 'pista';
/** Carreteras fuera de los cascos, sin manzanas a los lados. */
export const isOut = (e: { kind: RoadKind }) => e.kind !== 'calle' && e.kind !== 'avenida';
/** Las que siguen el relieve; las demás son llanas, a cota 0. */
export const isHilly = (e: { kind: RoadKind; high?: boolean }) => !!e.high || e.kind === 'carretera' || e.kind === 'autopista' || e.kind === 'enlace' || e.kind === 'pista';
export interface Edge {
  id: number; a: number; b: number; pts: P[]; cum: number[]; len: number;
  w: number; lanes: number; parking: boolean; kind: RoadKind;
  /** Solo se circula de `a` hacia `b`. */
  oneway: boolean;
  /** Acaba en una carretera cortada o en un fondo de saco: el tráfico no entra. */
  dead: boolean;
  /** Acera exterior donde no hay manzana: lado (1 derecha, -1 izquierda) y ancho. */
  out: { side: 1 | -1; w: number } | null;
  /** Calle de un pueblo de ladera: sigue el relieve aunque su tipo sea de los llanos. */
  high?: boolean;
  /** Altura de cada punto; sin ella, la calle es llana. */
  y: number[] | null;
  /** Qué puntos van sobre un puente. */
  deck: boolean[] | null;
  /** Número de la línea del plano de la que sale (-1 en las ciudades). */
  line: number;
  /** Metros desde cada cruce hasta donde empieza la calle libre. */
  sa: number; sb: number;
}
export interface Node {
  id: number; x: number; z: number;
  /** Tramos ordenados por ángulo. */
  es: number[];
  lights: boolean;
  /** Fase del semáforo de cada tramo de `es`, y número de fases. */
  phase: number[]; phases: number; off: number;
}
/** `y` es la altura de la calzada y `up`, lo que sube por metro. */
export interface Spot { x: number; z: number; hx: number; hz: number; y?: number; up?: number }
export interface Near { e: Edge; s: number; off: number; d: number }

/** Separación de cada carril respecto al eje. */
export const laneOffset = (lane: number) => 1.9 + lane * 3.7;
/** Posición del carril de un tramo concreto: en los de un sentido va centrado. */
export const laneOf = (e: Edge, lane: number) => (e.oneway ? 0 : laneOffset(lane));
const CELL = 40;

export class Network {
  readonly nodes: Node[] = []; readonly edges: Edge[] = [];
  private cells = new Map<number, number[]>();

  node(x: number, z: number): number { this.nodes.push({ id: this.nodes.length, x, z, es: [], lights: false, phase: [], phases: 1, off: 0 }); return this.nodes.length - 1; }
  edge(a: number, b: number, pts: P[], o: Partial<Edge> & { w: number }): Edge {
    const e: Edge = { id: this.edges.length, a, b, pts, cum: [], len: 0, lanes: 1, parking: false, kind: 'calle', oneway: false, dead: false, out: null, y: null, deck: null, line: -1, sa: 0, sb: 0, ...o };
    this.edges.push(e); return e;
  }
  /** Calcula longitudes, orden de los cruces, retranqueos, semáforos y el índice espacial. */
  finish(lights: (n: Node, es: Edge[]) => boolean) {
    for (const n of this.nodes) n.es = [];
    for (const e of this.edges) {
      e.cum = [0]; for (let i = 1; i < e.pts.length; i++) e.cum.push(e.cum[i - 1] + dist(e.pts[i - 1], e.pts[i])); e.len = e.cum[e.cum.length - 1];
      this.nodes[e.a].es.push(e.id); this.nodes[e.b].es.push(e.id);
      for (let i = 1; i < e.pts.length; i++) { const [a, b] = [e.pts[i - 1], e.pts[i]]; for (let cx = Math.floor((Math.min(a[0], b[0]) - 12) / CELL); cx <= Math.floor((Math.max(a[0], b[0]) + 12) / CELL); cx++) for (let cz = Math.floor((Math.min(a[1], b[1]) - 12) / CELL); cz <= Math.floor((Math.max(a[1], b[1]) + 12) / CELL); cz++) { const k = cx * 4096 + cz, l = this.cells.get(k); if (!l) this.cells.set(k, [e.id]); else if (l[l.length - 1] !== e.id) l.push(e.id); } }
    }
    for (const n of this.nodes) {
      const A = new Map(n.es.map((id) => { const e = this.edges[id]; return [id, this.leave(e, n.id)] as const; }));
      n.es.sort((p, q) => A.get(p)! - A.get(q)!);
      const m = n.es.length;
      n.es.forEach((id, i) => {
        const e = this.edges[id]; let s = 0;
        if (m > 1) for (const k of [1, m - 1]) {
          const o = n.es[(i + k) % m], f = this.edges[o]; let th = Math.abs(A.get(o)! - A.get(id)!); if (th > Math.PI) th = 2 * Math.PI - th;
          if (th > 2.8) continue; const sn = Math.max(0.25, Math.sin(th)); s = Math.max(s, (f.w / 2 + (e.w / 2) * Math.cos(th)) / sn);
        }
        s = Math.min(s, 34, e.len * 0.4); if (e.a === n.id) e.sa = s; if (e.b === n.id) e.sb = s;
      });
      const E = n.es.map((i) => this.edges[i]); n.lights = m > 2 && lights(n, E); n.phase = n.es.map(() => -1); let p = 0;
      if (n.lights) {
        // los tramos enfrentados comparten fase
        const pairs: [number, number, number][] = []; for (let i = 0; i < m; i++) for (let j = i + 1; j < m; j++) { let th = Math.abs(A.get(n.es[i])! - A.get(n.es[j])!); if (th > Math.PI) th = 2 * Math.PI - th; pairs.push([th, i, j]); }
        for (const [th, i, j] of pairs.sort((x, y) => y[0] - x[0])) if (th > 2.3 && n.phase[i] < 0 && n.phase[j] < 0) n.phase[i] = n.phase[j] = p++;
        for (let i = 0; i < m; i++) if (n.phase[i] < 0) n.phase[i] = p++;
        n.phases = p; n.off = (n.id * 5) % 12;
      }
    }
  }
  /** Ángulo con el que un tramo sale de un cruce. */
  leave(e: Edge, n: number): number { const p = e.pts, [a, b] = e.a === n ? [p[0], p[1]] : [p[p.length - 1], p[p.length - 2]]; return Math.atan2(b[1] - a[1], b[0] - a[0]); }
  /** Punto a `s` metros de `a` y `off` metros a la derecha, con la dirección de avance suavizada. */
  at(e: Edge, s: number, off: number, out: Spot): Spot {
    const c = e.cum, n = c.length; s = Math.max(0, Math.min(e.len, s)); let i = 1;
    if (n > 3) { let lo = 1, hi = n - 1; while (lo < hi) { const m = (lo + hi) >> 1; if (c[m] < s) lo = m + 1; else hi = m; } i = lo; } else while (i < n - 1 && c[i] < s) i++;
    const a = e.pts[i - 1], b = e.pts[i], l = c[i] - c[i - 1] || 1, t = (s - c[i - 1]) / l; let hx = (b[0] - a[0]) / l, hz = (b[1] - a[1]) / l; const x = a[0] + (b[0] - a[0]) * t, z = a[1] + (b[1] - a[1]) * t;
    if (n > 2) { // mezcla con el tramo vecino para que las curvas no vayan a saltos
      const j = t < 0.5 ? i - 1 : i + 1; if (j >= 1 && j < n) { const p = e.pts[j - 1], q = e.pts[j], m = c[j] - c[j - 1] || 1, k = Math.abs(t - 0.5); hx += ((q[0] - p[0]) / m - hx) * k; hz += ((q[1] - p[1]) / m - hz) * k; const h = Math.hypot(hx, hz) || 1; hx /= h; hz /= h; }
    }
    out.x = x - hz * off; out.z = z + hx * off; out.hx = hx; out.hz = hz;
    if (e.y) { out.y = e.y[i - 1] + (e.y[i] - e.y[i - 1]) * t; out.up = (e.y[i] - e.y[i - 1]) / l; } else out.y = out.up = 0;
    return out;
  }
  /** Altura de la calzada a `s` metros del principio. */
  height(e: Edge, s: number): number { return e.y ? this.at(e, s, 0, T).y! : 0; }
  /** En ese cruce la autopista se encuentra a nivel con otra vía: la mediana se abre y se puede girar. */
  ends(e: Edge, n: number): boolean { const es = this.nodes[n].es; return es.length > 2 && es.some((i) => i !== e.id && this.edges[i].kind !== 'autopista' && this.edges[i].kind !== 'enlace'); }
  /** En la autopista no se cruza la mediana: solo valen los movimientos hacia delante. */
  turnOk(from: Edge, n: number, to: Edge): boolean {
    if (from.kind !== 'autopista' && to.kind !== 'autopista') return true; if (from.kind !== 'autopista' && from.kind !== 'enlace') return true;
    if (from.kind === 'autopista' && this.ends(from, n)) return true;
    let d = Math.abs(this.leave(to, n) - this.leave(from, n)); if (d > Math.PI) d = 2 * Math.PI - d; return d > 1.7;
  }
  private probe(ids: Iterable<number>, x: number, z: number, best: Near | null, ok?: (e: Edge) => boolean): Near | null {
    let d2 = best ? best.d * best.d : Infinity;
    for (const id of ids) {
      const e = this.edges[id]; if (ok && !ok(e)) continue;
      for (let i = 1; i < e.pts.length; i++) {
        const a = e.pts[i - 1], b = e.pts[i], dx = b[0] - a[0], dz = b[1] - a[1], l2 = dx * dx + dz * dz || 1, t = Math.max(0, Math.min(1, ((x - a[0]) * dx + (z - a[1]) * dz) / l2)), ex = x - a[0] - dx * t, ez = z - a[1] - dz * t, d = ex * ex + ez * ez;
        if (d < d2) { d2 = d; const l = Math.sqrt(l2); best = { e, s: e.cum[i - 1] + t * l, off: (dx * ez - dz * ex) / l, d: Math.sqrt(d) }; }
      }
    }
    return best;
  }
  /** Tramos que pasan cerca de un punto (a unos metros). */
  close(x: number, z: number): number[] { return this.cells.get(Math.floor(x / CELL) * 4096 + Math.floor(z / CELL)) ?? NONE; }
  nearest(x: number, z: number, ok?: (e: Edge) => boolean): Near {
    const cx = Math.floor(x / CELL), cz = Math.floor(z / CELL);
    for (let r = 1; r < 4; r++) { const S = new Set<number>(); for (let i = -r; i <= r; i++) for (let j = -r; j <= r; j++) for (const id of this.cells.get((cx + i) * 4096 + cz + j) ?? NONE) S.add(id); const b = this.probe(S, x, z, null, ok); if (b && b.d < r * CELL) return b; }
    return this.probe(this.edges.map((e) => e.id), x, z, null, ok)!;
  }

  /** Camino más corto entre dos puntos, enganchados a su calle más cercana. */
  route(ax: number, az: number, bx: number, bz: number): { pts: P[]; length: number } {
    const A = this.nearest(ax, az), B = this.nearest(bx, bz), p = (n: Near): P => { const q = this.at(n.e, n.s, 0, T); return [q.x, q.z]; };
    const cut = (e: Edge, s0: number, s1: number): P[] => { // trozo de un tramo, en cualquier sentido
      const o: P[] = [], lo = Math.min(s0, s1), hi = Math.max(s0, s1); const f = (s: number): P => { const q = this.at(e, s, 0, T); return [q.x, q.z]; };
      o.push(f(lo)); for (let i = 0; i < e.pts.length; i++) if (e.cum[i] > lo + 0.5 && e.cum[i] < hi - 0.5) o.push(e.pts[i]); o.push(f(hi)); return s0 <= s1 ? o : o.reverse();
    };
    let best = Infinity, pts: P[] = [p(A), p(B)];
    // en la autopista, el sentido lo da el lado por el que se va
    const way = (n: Near) => (n.e.oneway ? 1 : n.e.kind === 'autopista' && Math.abs(n.off) > 0.5 ? Math.sign(n.off) : 0), wa = way(A), wb = way(B);
    if (A.e === B.e && (!wa || (B.s - A.s) * wa >= 0)) { best = Math.abs(A.s - B.s); pts = cut(A.e, A.s, B.s); }
    // se busca por tramo y sentido (tramo·2, +1 si se recorre de b hacia a): así cada giro prohibido se comprueba
    const M = this.edges.length * 2, D = new Float64Array(M).fill(Infinity), from = new Int32Array(M).fill(-1), heap: [number, number][] = [];
    const push = (d: number, n: number) => { heap.push([d, n]); let i = heap.length - 1; while (i > 0) { const j = (i - 1) >> 1; if (heap[j][0] <= heap[i][0]) break; [heap[i], heap[j]] = [heap[j], heap[i]]; i = j; } };
    const pop = () => { const t = heap[0], l = heap.pop()!; if (heap.length) { heap[0] = l; let i = 0; for (;;) { let c = 2 * i + 1; if (c >= heap.length) break; if (c + 1 < heap.length && heap[c + 1][0] < heap[c][0]) c++; if (heap[i][0] <= heap[c][0]) break; [heap[i], heap[c]] = [heap[c], heap[i]]; i = c; } } return t; };
    const tip = (k: number) => { const e = this.edges[k >> 1]; return k & 1 ? e.a : e.b; }, est = (k: number) => { const n = this.nodes[tip(k)]; return Math.hypot(n.x - bx, n.z - bz); };
    if (wa >= 0) { D[A.e.id * 2] = A.e.len - A.s; push(D[A.e.id * 2] + est(A.e.id * 2), A.e.id * 2); } if (wa <= 0) { D[A.e.id * 2 + 1] = A.s; push(A.s + est(A.e.id * 2 + 1), A.e.id * 2 + 1); }
    let end = -1, back = false;
    while (heap.length) {
      const [f, k] = pop(); if (f >= best) break; if (f > D[k] + est(k) + 1e-6) continue;
      const n = tip(k), e = this.edges[k >> 1];
      for (const id of this.nodes[n].es) {
        const q = this.edges[id]; if (id === e.id && this.nodes[n].es.length > 1) continue; if (!this.turnOk(e, n, q)) continue;
        for (const rev of [0, 1]) {
          if ((rev ? q.b : q.a) !== n || (rev && q.oneway)) continue;
          if (id === B.e.id && (rev ? wb <= 0 : wb >= 0)) { const d = D[k] + (rev ? q.len - B.s : B.s); if (d < best) { best = d; end = k; back = !!rev; } }
          const o = id * 2 + rev, d = D[k] + q.len; if (d < D[o] - 1e-6) { D[o] = d; from[o] = k; push(d + est(o), o); }
        }
      }
    }
    if (end >= 0) {
      const chain: number[] = []; let k = end; while (from[k] >= 0) { chain.push(k); k = from[k]; }
      pts = cut(A.e, A.s, k & 1 ? 0 : A.e.len);
      for (const q of chain.reverse()) { const e = this.edges[q >> 1]; pts.push(...(q & 1 ? e.pts.slice().reverse() : e.pts)); }
      pts.push(...cut(B.e, back ? B.e.len : 0, B.s));
    }
    return { pts: pts.filter((q, i) => i === 0 || dist(q, pts[i - 1]) > 0.5), length: best === Infinity ? lineLen(pts) : best };
  }
}
const NONE: number[] = [], T: Spot = { x: 0, z: 0, hx: 0, hz: 1 };
