/** Acumulador de geometría: junta miles de piezas en pocas mallas (una por material y sector). */
import * as THREE from 'three';
import type { Frame, P } from './geo';

export class Batch {
  pos: number[] = []; nor: number[] = []; uv: number[] = []; col: number[] = []; idx: number[] = [];

  /** Sistema local en el que llegan las piezas; sin él, son coordenadas del mundo. */
  f: Frame | null = null;

  private at(x: number, y: number, z: number) { const f = this.f; if (f) this.pos.push(f.x + x * f.c + z * f.s, y + (f.y ?? 0), f.z - x * f.s + z * f.c); else this.pos.push(x, y, z); }
  private dir(x: number, y: number, z: number) { const f = this.f; if (f) this.nor.push(x * f.c + z * f.s, y, z * f.c - x * f.s); else this.nor.push(x, y, z); }

  quad(a: number[], b: number[], c: number[], d: number[], n: number[], uv: number[], color: THREE.Color) {
    const i = this.pos.length / 3;
    this.at(a[0], a[1], a[2]); this.at(b[0], b[1], b[2]); this.at(c[0], c[1], c[2]); this.at(d[0], d[1], d[2]);
    for (let k = 0; k < 4; k++) { this.dir(n[0], n[1], n[2]); this.col.push(color.r, color.g, color.b); }
    this.uv.push(...uv);
    this.idx.push(i, i + 1, i + 2, i, i + 2, i + 3);
  }

  /** Pared vertical de A a B (vista desde fuera, A queda a la izquierda). */
  wall(ax: number, az: number, bx: number, bz: number, y0: number, y1: number, u0: number, v0: number, u1: number, v1: number, color: THREE.Color) {
    const l = Math.hypot(bx - ax, bz - az) || 1, tx = (bx - ax) / l, tz = (bz - az) / l;
    this.quad([ax, y0, az], [bx, y0, bz], [bx, y1, bz], [ax, y1, az], [-tz, 0, tx], [u0, v0, u1, v0, u1, v1, u0, v1], color);
  }

  flat(x0: number, z0: number, x1: number, z1: number, y: number, scale: number, color: THREE.Color, down = false) {
    if (down) this.quad([x0, y, z0], [x1, y, z0], [x1, y, z1], [x0, y, z1], [0, -1, 0], [x0 * scale, z0 * scale, x1 * scale, z0 * scale, x1 * scale, z1 * scale, x0 * scale, z1 * scale], color);
    else this.quad([x0, y, z1], [x1, y, z1], [x1, y, z0], [x0, y, z0], [0, 1, 0], [x0 * scale, -z1 * scale, x1 * scale, -z1 * scale, x1 * scale, -z0 * scale, x0 * scale, -z0 * scale], color);
  }

  box(x0: number, y0: number, z0: number, x1: number, y1: number, z1: number, scale: number, color: THREE.Color, bottom = true) {
    if (x0 > x1) [x0, x1] = [x1, x0];
    if (z0 > z1) [z0, z1] = [z1, z0];
    const w = (x1 - x0) * scale, d = (z1 - z0) * scale, h = (y1 - y0) * scale;
    this.wall(x0, z1, x1, z1, y0, y1, 0, 0, w, h, color);
    this.wall(x1, z0, x0, z0, y0, y1, 0, 0, w, h, color);
    this.wall(x1, z1, x1, z0, y0, y1, 0, 0, d, h, color);
    this.wall(x0, z0, x0, z1, y0, y1, 0, 0, d, h, color);
    this.flat(x0, z0, x1, z1, y1, scale, color);
    if (bottom) this.flat(x0, z0, x1, z1, y0, scale, color, true);
  }

  /** Polígono convexo horizontal en abanico (puntos en sentido antihorario visto desde arriba). */
  fan(pts: [number, number][], y: number, scale: number, color: THREE.Color) {
    const i = this.pos.length / 3;
    for (const [x, z] of pts) { this.at(x, y, z); this.nor.push(0, 1, 0); this.uv.push(x * scale, -z * scale); this.col.push(color.r, color.g, color.b); }
    for (let k = 1; k < pts.length - 1; k++) this.idx.push(i, i + k, i + k + 1);
  }

  /** Polígono horizontal de cualquier forma. */
  poly(q: P[], y: number, scale: number, color: THREE.Color) {
    const i = this.pos.length / 3; for (const [x, z] of q) { this.at(x, y, z); this.nor.push(0, 1, 0); this.uv.push(x * scale, -z * scale); this.col.push(color.r, color.g, color.b); }
    for (const [a, b, c] of THREE.ShapeUtils.triangulateShape(q.map(([x, z]) => new THREE.Vector2(x, z)), [])) { const up = (q[b][0] - q[a][0]) * (q[c][1] - q[a][1]) - (q[b][1] - q[a][1]) * (q[c][0] - q[a][0]) < 0; this.idx.push(i + a, i + (up ? b : c), i + (up ? c : b)); }
  }

  add(g: THREE.BufferGeometry, m: THREE.Matrix4, color: THREE.Color) {
    const i = this.pos.length / 3, p = g.attributes.position, n = g.attributes.normal, t = g.attributes.uv;
    const v = new THREE.Vector3(), nm = new THREE.Matrix3().getNormalMatrix(m);
    for (let k = 0; k < p.count; k++) {
      v.fromBufferAttribute(p, k).applyMatrix4(m); this.at(v.x, v.y, v.z);
      v.fromBufferAttribute(n, k).applyMatrix3(nm).normalize(); this.dir(v.x, v.y, v.z);
      this.uv.push(t ? t.getX(k) : 0, t ? t.getY(k) : 0);
      this.col.push(color.r, color.g, color.b);
    }
    if (g.index) for (let k = 0; k < g.index.count; k++) this.idx.push(i + g.index.getX(k));
    else for (let k = 0; k < p.count; k++) this.idx.push(i + k);
  }

  geometry(): THREE.BufferGeometry {
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(this.pos, 3));
    g.setAttribute('normal', new THREE.Float32BufferAttribute(this.nor, 3));
    g.setAttribute('uv', new THREE.Float32BufferAttribute(this.uv, 2));
    g.setAttribute('color', new THREE.Float32BufferAttribute(this.col, 3));
    g.setIndex(this.pos.length / 3 > 65535 ? new THREE.Uint32BufferAttribute(this.idx, 1) : new THREE.Uint16BufferAttribute(this.idx, 1));
    g.computeBoundingSphere();
    return g;
  }
}

const CHUNK = 200;
/** Materiales con pocos triángulos por manzana: van en trozos mayores, que ahorran muchas órdenes de dibujo y casi no añaden geometría. */
const LEVE = /^(f\d|shop|sign|gravel|paving|lot|grass|teja|warm)$/, GRANDE = 1200;
const chunkKey = (x: number, z: number, t: number) => `${Math.floor(x / t)},${Math.floor(z / t)}`;

export class Batcher {
  private map = new Map<string, Batch>();
  /** `unico`: todo en una malla por material, sin trocear; para zonas pequeñas que se ven enteras. El enfoscado, que pesa mucho más que el resto, va por tramos de 100 m. */
  constructor(private unico = false) {}
  /** Sistema local de lo que se está montando ahora. */
  frame: Frame | null = null;
  /** Zona rehecha aparte: lo que caiga en ella mientras esté puesta se descarta. */
  mute: ((x: number, z: number) => boolean) | null = null;
  get(mat: string, x: number, z: number): Batch {
    const f = this.frame; if (f) [x, z] = [f.x + x * f.c + z * f.s, f.z - x * f.s + z * f.c];
    if (this.mute?.(x, z)) { const b = new Batch(); b.f = f; return b; }
    const k = mat + '|' + (this.unico ? (mat === 'reboco' ? chunkKey(x, z, CHUNK / 2) : '') : chunkKey(x, z, LEVE.test(mat) ? GRANDE : mat === 'concrete' ? CHUNK * 1.5 : /^(metal|decal|rodada|path|paint)$/.test(mat) ? CHUNK * 2 : CHUNK));
    let b = this.map.get(k);
    if (!b) this.map.set(k, (b = new Batch()));
    b.f = f; return b;
  }
  build(mats: Record<string, THREE.Material>, parent: THREE.Object3D, opts: Record<string, { cast?: boolean; receive?: boolean; order?: number; layer?: number }>, each?: (m: THREE.Mesh, name: string) => void) {
    for (const [k, b] of this.map) {
      if (!b.idx.length) continue;
      const key = k.split('|')[0], name = key.replace(/\+$/, ''); // «concrete+» es el mismo material, en una malla aparte que solo se ve de cerca
      const m = new THREE.Mesh(b.geometry(), mats[name]);
      const o = opts[key] ?? opts[name] ?? {};
      m.castShadow = o.cast ?? true;
      m.receiveShadow = o.receive ?? true;
      m.renderOrder = o.order ?? 0;
      if (o.layer) m.layers.set(o.layer);
      m.matrixAutoUpdate = false;
      m.name = name;
      parent.add(m); each?.(m, key);
    }
    this.map.clear();
  }
}
