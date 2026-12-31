/** La casa del protagonista: un loft que se monta de nuevo cada vez que se reforma. */
import * as THREE from 'three';
import { levelOf, type Area } from '../gameplay/home';
import type { SaveData } from '../core/save';
import type { Furniture } from './furniture';
import { Room, type Floor } from './room';
import { tv } from './shopRooms';

const L = Math.PI / 2, B = Math.PI;
export function homeRoom(s: SaveData, f: Furniture): Room {
  const lv = (a: Area) => levelOf(s, a), has = (e: string) => s.extras.includes(e), ref = lv('reforma'), W = 10.4, D = 9, H = 3.2, x = W / 2;
  const R = new Room(W, D, H, { wall: [0xd9cfb8, 0xf1efe9, 0xc9cfc2, 0xefe9dd][ref], floor: (['cemento', 'laminado', 'parque', 'espiga'] as Floor[])[ref], bad: ref === 0, seed: 40 + ref });
  R.shell(0, [[-2.9, 2], [2.9, 2]], { frame: [0x5b4632, 0xe9e5dc, 0x3b2a1e, 0x1d1b1a][ref], skirt: [0x7d7568, 0xf2f0ea, 0xf2f0ea, 0xf6f3ec][ref], ceiling: [0xbdb5a4, 0xf0eee8, 0xf3f1ec, 0xf6f4ef][ref], sill: 0.7 });

  // --- paredes y luz
  if (ref === 0) { // bombilla pelada y tubería vista
    R.cyl('pintura', 0x111111, 0.004, 0.004, 0.7, 0, H - 0.7, 4.2, 5); R.geo('luz', new THREE.SphereGeometry(0.055, 12, 10).translate(0, H - 0.74, 4.2)); R.light(0xffc27a, 22, 0, H - 0.8, 4.2, 11).castShadow = false;
    for (const a of [0.12, 0.22]) R.cyl('metal', 0x7d6a55, 0.022, 0.022, H, -x + a, 0, D - 0.1, 10);
    for (let i = 0; i < 3; i++) R.box('pintura', 0x9a7446, 0.5, 0.36, 0.4, 4.6, i * 0.365, 5.9, 0.003); R.solid(4.35, 5.7, 4.85, 6.1, 1.1); R.lamp(0xffc88c, 40, 0, 4.2, true, 1.3);
  } else {
    const warm = ref === 1 ? 0xffe6cc : 0xffdcb4;
    for (const [i, [a, b]] of ([[-2.6, 2.8], [2.7, 3], [-2.4, 7], [2.9, 7.3]] as const).entries()) { R.cyl('pintura', 0xf4f2ec, 0.09, 0.09, 0.05, a, H - 0.05, b, 20); R.geo('luz', new THREE.CylinderGeometry(0.065, 0.065, 0.012, 18).translate(a, H - 0.054, b)); if (i < 2) R.lamp(warm, ref === 3 ? 24 : 26, a, b, i === 1, 1.2); else R.light(warm, 7, a, H - 0.5, b, 6); }
  }
  if (ref >= 2) for (const [a, z, q] of [[-x + 0.02, 6.1, L], [x - 0.02, 5.6, -L], [-0.4, D - 0.02, B], [-4.6, D - 0.02, B]]) { R.add(f.get('aplique'), a, 1.95, z, q, 1.15); }
  if (ref >= 2) { R.light(0xffb870, 2.4, -0.4, 1.9, D - 0.4, 3); R.light(0xffb870, 2.4, -4.6, 1.9, D - 0.4, 3); }
  if (ref === 2) { R.at(0, D - 0.004, B, () => R.geo(new THREE.MeshStandardMaterial({ color: 0x3c4f48, roughness: 0.92 }), new THREE.PlaneGeometry(W, H).translate(0, H / 2, 0))); }
  if (ref === 3) { // listones de nogal tras la cama y molduras en los laterales
    for (let i = 0; i < 64; i++) R.box('madera', 0x6b452a, 0.05, H, 0.035, -5.15 + i * 0.105, 0, D - 0.02, 0.004);
    for (const sx of [-1, 1]) for (const [z0, z1] of [[0.5, 3], [3.2, 5.8], [6, 8.6]]) { const q = sx * (x - 0.008), m = (z0 + z1) / 2, d = z1 - z0; for (const y of [0.35, 2.75]) R.box('pintura', 0xf6f3ec, 0.016, 0.035, d, q, y, m, 0.004); for (const z of [z0, z1]) R.box('pintura', 0xf6f3ec, 0.016, 2.43, 0.035, q, 0.35, z, 0.004); }
    for (const sx of [-1, 1]) R.box('pintura', 0xf6f3ec, 0.09, 0.09, D, sx * (x - 0.045), H - 0.09, D / 2, 0.03); R.box('pintura', 0xf6f3ec, W, 0.09, 0.09, 0, H - 0.09, D - 0.045, 0.03);
  }

  // --- cocina: pared izquierda
  const k = lv('cocina');
  if (k === 0) { R.at(-4.5, 2.4, L, () => { R.box('madera', 0xa9804e, 0.8, 0.6, 0.5); R.box('pintura', 0x2f5f8a, 0.5, 0.09, 0.3, 0, 0.6, 0); for (const a of [-0.12, 0.12]) R.cyl('metal', 0x2a2b2d, 0.08, 0.08, 0.02, a, 0.69, 0); R.cyl('metal', 0xaab0b3, 0.09, 0.08, 0.12, -0.12, 0.71, 0); R.solid(-0.4, -0.25, 0.4, 0.25, 0.7); }); R.at(-4.5, 3.6, L, () => { R.box('pintura', 0xb5402a, 0.55, 0.36, 0.36, 0, 0, 0, 0.03); R.box('pintura', 0xf0ede4, 0.57, 0.08, 0.38, 0, 0.36, 0, 0.03); R.solid(-0.28, -0.18, 0.28, 0.18, 0.45); }); }
  else {
    const door = [0, 0xf2f0ea, 0x5d6f62, 0x24282b][k], stone = k === 3 ? 0xffffff : k === 2 ? 0xd9d4c8 : 0x9b958a, n = 5, w = 0.62;
    R.at(-x + 0.31, 2.75, L, () => {
      R.box('pintura', door, n * w, 0.86, 0.58, 0, 0, 0, 0.004); R.box('pintura', 0x17181a, n * w, 0.09, 0.5, 0, 0, 0.06); R.box(k > 1 ? 'piedra' : 'madera', stone, n * w + 0.04, 0.04, 0.64, 0, 0.87, 0.02);
      for (let i = 0; i < n; i++) { const a = -((n - 1) / 2) * w + i * w; R.box('pintura', door, w - 0.012, 0.74, 0.02, a, 0.11, 0.3, 0.004); R.box('metal', k === 3 ? 0xb8935a : 0x8d9396, 0.16, 0.014, 0.025, a, 0.77, 0.32); if (i !== 3) { R.box('pintura', door, w - 0.012, 0.72, 0.34, a, 1.5, -0.12, 0.004); R.box('metal', k === 3 ? 0xb8935a : 0x8d9396, 0.014, 0.16, 0.025, a + 0.22, 1.55, 0.06); } }
      const sp = new THREE.PlaneGeometry(n * w, 0.58), uv = sp.attributes.uv as THREE.BufferAttribute; for (let i = 0; i < 4; i++) uv.setXY(i, uv.getX(i) * n * w, uv.getY(i) * 0.58); R.geo('azulejo', sp.translate(0, 1.2, -0.3)); if (k > 1) R.box('luz', 0, n * w - 0.7, 0.012, 0.02, -0.3, 1.488, 0.02);
      R.box('metal', 0xb9bec1, 0.5, 0.012, 0.4, -1.1, 0.905, 0.02); R.box('pintura', 0x303336, 0.42, 0.004, 0.32, -1.1, 0.916, 0.02); R.geo('metal', new THREE.TorusGeometry(0.09, 0.012, 8, 14, B).translate(-1.1, 1.14, -0.2), 0xc6cbce); for (const a of [-1.19, -1.01]) R.cyl('metal', 0xc6cbce, 0.012, 0.012, 0.24, a, 0.91, -0.2, 8);
      R.geo('negro', new THREE.BoxGeometry(0.56, 0.012, 0.48).translate(0.62, 0.918, 0.02)); R.geo('negro', new THREE.BoxGeometry(0.52, 0.42, 0.014).translate(0.62, 0.42, 0.316)); R.box('metal', 0xaeb4b7, 0.46, 0.02, 0.03, 0.62, 0.68, 0.335); R.box('metal', 0xaeb4b7, 0.6, 0.12, 0.42, 0.62, 1.62, -0.08); R.box('metal', 0xaeb4b7, 0.24, 1.4, 0.24, 0.62, 1.74, -0.17); R.cyl('metal', 0xa33a24, 0.1, 0.09, 0.13, 0.48, 0.925, 0.05); R.bottles(0.91, 0.5, -0.2);
      R.solid(-n * w / 2, -0.31, n * w / 2, 0.34, 0.92);
    });
    if (k === 3) { R.add(f.get('nevera'), -x + 0.5, 0, 0.75, L); R.solid(-x, 0.25, -x + 0.95, 1.2, 2.1); }
    else R.at(-x + 0.36, 0.78, L, () => { R.box(k > 1 ? 'metal' : 'pintura', k > 1 ? 0xc4c9cc : 0xeef0f0, 0.62, k > 1 ? 1.9 : 1.5, 0.62, 0, 0, 0, 0.02); R.box('pintura', 0x222, 0.6, 0.01, 0.01, 0, 1.1, 0.311); for (const [y, h] of [[1.18, 0.3], [0.6, 0.42]]) R.box('metal', 0x8e9396, 0.02, h, 0.03, -0.24, y, 0.325); R.solid(-0.31, -0.31, 0.31, 0.31, 1.6); });
    if (k === 2) R.at(-2.6, 2.9, 0, () => { R.table(0.9, 1.4, 0.76, 0x8a5c38); for (const [a, b, q] of [[-0.7, -0.35, L], [-0.7, 0.35, L], [0.7, -0.35, -L], [0.7, 0.35, -L]]) R.at(a, b, q, () => R.chair(0x6d472a)); });
    if (k === 3) R.at(-2.55, 2.75, L, () => { R.box('madera', 0x6b452a, 2, 0.86, 0.72, 0, 0, 0, 0.006); R.box('piedra', 0xffffff, 2.24, 0.05, 0.98, 0, 0.86, 0.06, 0.006); R.solid(-1.1, -0.42, 1.1, 0.55, 0.92); for (const a of [-0.7, 0, 0.7]) { R.at(a, 0.82, 0, () => R.stool(0x2a2523)); } R.box('madera', 0xb98f58, 0.4, 0.025, 0.26, -0.55, 0.91, 0.05); for (let i = 0; i < 5; i++) R.geo('pintura', new THREE.SphereGeometry(0.04, 12, 9).translate(0.55 + Math.cos(i * 1.3) * 0.07, 0.95 + (i === 4 ? 0.04 : 0), 0.1 + Math.sin(i * 1.3) * 0.07), [0xd8641c, 0xb3221a, 0x7fa62e][i % 3]); });
    if (k === 3) for (const z of [2.05, 3.45]) R.pendant(-2.5, z, 1.15, 0xb8935a, 1.1);
  }
  R.spot(k === 3 ? -4 : -3.95, k === 3 ? 2.4 : 2.5, 1, 'para comer algo', 'comer');
  if (has('radio')) R.at(-x + 0.3, 3.95, L, () => { if (!k) { R.box('madera', 0xa9804e, 0.5, 0.5, 0.4); } R.add(f.get('radio'), 0, k ? 1.08 : 0.68, 0, 0); });

  // --- salón: lado derecho, mirando a la pared derecha
  const sa = lv('salon');
  if (sa === 0) { R.at(4.75, 3, -L, () => { R.box('madera', 0xa9804e, 0.9, 0.42, 0.42); R.solid(-0.45, -0.21, 0.45, 0.21, 0.5); }); R.add(f.get('puf'), 2.9, 0, 3, 0, 2); R.solid(2.55, 2.65, 3.25, 3.35, 0.4); }
  else {
    const sofa = sa === 1 ? 'sofa_terciopelo' : 'sofa_cuero'; R.add(f.get(sofa), 2, 0, 3, L); R.solid(1.5, 1.85, 2.45, 4.15, 0.8);
    if (sa > 1) rug(R, 3.3, 3, 2, 2.9, sa === 3 ? 0x7a2f26 : 0x3d5160); R.at(3.35, 3, 0, () => { if (sa === 3) { R.box('piedra', 0xffffff, 0.6, 0.035, 1.15, 0, 0.36, 0, 0.01); for (const z of [-0.45, 0.45]) R.box('metal', 0xb8935a, 0.42, 0.36, 0.03, 0, 0, z); } else { R.box('madera', 0x7d5434, 0.55, 0.04, 1.05, 0, 0.36, 0); for (const a of [-0.22, 0.22]) for (const z of [-0.45, 0.45]) R.box('madera', 0x7d5434, 0.04, 0.36, 0.04, a, 0, z); } R.solid(-0.3, -0.55, 0.3, 0.55, 0.42); R.box('pintura', 0x23405a, 0.2, 0.02, 0.27, 0, 0.4, -0.25); R.box('pintura', 0xd8cdb2, 0.18, 0.02, 0.25, 0.01, 0.42, -0.24); });
    R.at(4.93, 3, -L, () => { R.box('madera', sa === 3 ? 0x4a2f1c : 0x9a6f45, 1.9, 0.42, 0.4, 0, 0.08, 0); for (const a of [-0.48, 0.48]) R.box('madera', sa === 3 ? 0x57371f : 0xa87b4e, 0.9, 0.34, 0.02, a, 0.12, 0.205); R.solid(-0.95, -0.2, 0.95, 0.2, 0.55); });
    if (sa === 3) { R.at(1.75, 5, 0, () => { R.cyl('metal', 0xb8935a, 0.15, 0.16, 0.025); R.cyl('metal', 0xb8935a, 0.012, 0.012, 1.55); R.geo('tela', new THREE.CylinderGeometry(0.17, 0.23, 0.28, 28, 1, true).translate(0, 1.6, 0), 0xf3e2c0); R.geo('luz', new THREE.SphereGeometry(0.05, 10, 8).translate(0, 1.58, 0)); R.light(0xffc488, 4, 0, 1.75, 0, 4); }); R.add(f.get('silla'), 3.3, 0, 5.1, B, 1.02); R.solid(2.85, 4.75, 3.75, 5.45, 0.8); picture(R, 1.3, 0.85, x - 0.02, 1.95, 5.6, -L, 0); }
  }
  if (has('tele')) R.at(4.98, 3, -L, () => tv(R, 1.22, sa ? 0.62 : 0.5, 1));
  if (has('camara')) { R.add(f.get('camara'), 4.6, 0, 1.1, 2.4 + B); R.solid(4.3, 0.8, 4.9, 1.4, 1.4); }
  if (has('libros')) R.at(4.98, 6.95, -L, () => R.shelves(1.6, 2.2, 0.32, 6, 0x5a3a22, 'madera', (y, w) => R.row(y, w, 0.2, { w: [0.018, 0.05], h: [0.18, 0.28], gap: 0.001, cols: [0x6d1f1c, 0x23405a, 0x2f4a34, 0x8a6a30, 0x1c1a18, 0xd8cdb2, 0x9a4a24], deep: 0.17 })));
  if (has('plantas')) for (const [a, z] of [[1.15, 0.62], [-4.75, 5.5]]) { R.cyl('pintura', 0xe8e4da, 0.2, 0.15, 0.3, a, 0, z, 26); R.add(f.get('planta'), a, 0.08, z, a, 1.25); R.solid(a - 0.2, z - 0.2, a + 0.2, z + 0.2, 1); }
  if (has('flores')) R.add(f.get('flores'), sa ? 3.35 : 4.75, sa ? 0.395 : 0.42, sa ? 3.3 : 3.3, 0.6);

  // --- dormitorio: al fondo, a la izquierda
  const d = lv('dormitorio'), bx = -2.5, bw = [0.95, 0.95, 1.55, 1.9][d], bl = 2.02;
  R.at(bx, D - 0.08, B, () => {
    const y = d ? 0.32 : 0.02, sheet = [0xb9b2a2, 0x7f9bb0, 0xe9e4d8, 0xf4f1ea][d], cover = [0x5d6a5a, 0x35536e, 0x7b4a35, 0x2e3a3c][d];
    if (d) { R.box('madera', [0, 0xb98f5e, 0x6d472a, 0x3a2418][d], bw + 0.08, 0.2, bl + 0.06, 0, 0.12, bl / 2, 0.01); for (const a of [-1, 1]) for (const z of [0.1, bl - 0.08]) R.box('madera', 0x3a2418, 0.07, 0.14, 0.07, a * (bw / 2 - 0.05), 0, z); if (d === 1) R.box('madera', 0xb98f5e, bw + 0.08, 0.86, 0.04, 0, 0.1, 0.02); else R.soft('tela', d === 2 ? 0x8a7a64 : 0x4a5a58, bw + 0.3, d === 3 ? 1.25 : 1.05, 0.12, 0, 0.1, 0.03, 0.05); }
    R.soft('tela', sheet, bw, 0.2, bl - 0.06, 0, y, bl / 2 + 0.04, 0.06);
    // colcha con arrugas suaves
    const g = new THREE.BoxGeometry(bw + 0.06, 0.09, bl * 0.68, 46, 2, 46), p = g.attributes.position as THREE.BufferAttribute; for (let i = 0; i < p.count; i++) { const a = p.getX(i), z = p.getZ(i), up = p.getY(i) > 0 ? 1 : 0, e = Math.max(0, Math.abs(a) - bw / 2 + 0.05); p.setY(i, p.getY(i) + (Math.sin(a * 9 + z * 5) * 0.008 + Math.sin(a * 23 - z * 14) * 0.004 + Math.sin(z * 31 + a * 7) * 0.003) * (up ? 1.4 : 0.2) - e * 1.1); } g.computeVertexNormals(); R.geo('tela', g.translate(0, y + 0.19, bl * 0.65), cover);
    for (const a of d > 1 ? [-bw / 4, bw / 4] : [0]) { const q = new THREE.SphereGeometry(0.5, 26, 16), v = q.attributes.position as THREE.BufferAttribute; for (let i = 0; i < v.count; i++) { const f1 = (t: number) => Math.sign(t) * Math.pow(Math.abs(t) * 2, 0.55) * 0.5; v.setXYZ(i, f1(v.getX(i)) * 0.62, v.getY(i) * 0.17, f1(v.getZ(i)) * 0.4); } q.computeVertexNormals(); R.geo('tela', q.rotateX(0.22).translate(a, y + 0.27, 0.32), 0xf3f0e8); }
    R.solid(-bw / 2 - 0.04, 0, bw / 2 + 0.04, bl + 0.05, 0.5);
    if (d) for (const a of d > 1 ? [-1, 1] : [1]) R.at(a * (bw / 2 + 0.38), 0.24, 0, () => { R.box('madera', [0, 0xb98f5e, 0x6d472a, 0x3a2418][d], 0.44, 0.46, 0.38); R.box('metal', 0xb8935a, 0.1, 0.012, 0.02, 0, 0.26, 0.2); R.cyl('pintura', 0xcfc4ae, 0.05, 0.07, 0.2, 0, 0.46, 0); R.geo('tela', new THREE.CylinderGeometry(0.09, 0.13, 0.17, 24, 1, true).translate(0, 0.77, 0), 0xf6e6c6); R.geo('luz', new THREE.SphereGeometry(0.035, 10, 8).translate(0, 0.76, 0)); R.light(0xffc083, 2.2, 0, 0.95, 0.05, 3); R.solid(-0.22, -0.19, 0.22, 0.19, 0.5); });
  });
  if (d >= 2) R.at(-x + 0.32, 7.6, L, () => { const h = d === 3 ? 0xe9e3d6 : 0x7d5434; R.box(d === 3 ? 'pintura' : 'madera', h, 1.9, 2.3, 0.58, 0, 0, 0, 0.01); for (const a of [-0.71, -0.237, 0.237, 0.71]) { R.box(d === 3 ? 'pintura' : 'madera', h, 0.46, 2.18, 0.02, a, 0.08, 0.3, 0.006); R.box('metal', 0xb8935a, 0.012, 0.22, 0.03, a + (a > 0 === Math.abs(a) > 0.5 ? -0.18 : 0.18), 1, 0.32); } R.solid(-0.95, -0.3, 0.95, 0.32, 2.3); });
  if (d === 3) { rug(R, bx, 6.9, 3.3, 1.9, 0xb9a888); R.add(f.get('silla'), -0.35, 0, 6.2, B - 0.5, 1.02); R.solid(-0.75, 5.85, 0.05, 6.55, 0.8); }
  R.spot(bx + bw / 2 + 0.95, 7.7, 1.2, 'para dormir', 'dormir');

  // --- mesa con los planos de la reforma
  R.at(2.7, D - 0.42, B, () => { R.table(1.5, 0.65, 0.75, 0x9a6f45); R.box('pintura', 0x2b5c86, 0.72, 0.004, 0.5, -0.15, 0.75, 0.03, 0.001); for (const [a, z, w, q] of [[-0.3, 0.1, 0.28, 0.006], [-0.15, -0.08, 0.5, 0.006], [0.02, 0.05, 0.006, 0.26], [-0.42, 0.02, 0.006, 0.3]]) R.box('pintura', 0xe8f0f6, w, 0.002, q, a, 0.754, z, 0.0005); R.cyl('pintura', 0xe9e4d6, 0.03, 0.03, 0.6, 0.45, 0.75, -0.3, 12); R.box('pintura', 0xd8a41b, 0.24, 0.02, 0.03, 0.45, 0.75, 0.16); R.cyl('pintura', 0x9c2b25, 0.04, 0.035, 0.09, 0.62, 0.75, 0.05, 16); }); R.spot(2.7, D - 1.35, 1.1, 'para reformar la casa', 'reformar');
  R.at(2.7, D - 1.02, 0, () => { if (ref < 3) R.chair(0x6d472a); });
  if (ref > 0) picture(R, 0.9, 1.15, 2.7, 1.5, D - (ref === 3 ? 0.05 : 0.02), B, 1); if (sa > 1) picture(R, 1.1, 0.75, x - 0.02, 1.65, 3, -L, has('tele') ? -1 : 2);
  return R.finish();
}

function rug(R: Room, cx: number, cz: number, w: number, d: number, hex: number) {
  const c = document.createElement('canvas'); c.width = 512; c.height = 768; const x = c.getContext('2d')!, k = new THREE.Color(hex), css = (m: number) => '#' + k.clone().multiplyScalar(m).getHexString(); x.fillStyle = css(1); x.fillRect(0, 0, 512, 768); x.strokeStyle = css(1.9); x.lineWidth = 8; x.strokeRect(34, 34, 444, 700); x.lineWidth = 3; x.strokeRect(52, 52, 408, 664);
  for (let j = 0; j < 7; j++) for (let i = 0; i < 4; i++) { const a = 104 + i * 101, b = 116 + j * 90; x.fillStyle = css((i + j) % 2 ? 1.7 : 0.55); x.beginPath(); x.moveTo(a, b - 34); x.lineTo(a + 30, b); x.lineTo(a, b + 34); x.lineTo(a - 30, b); x.fill(); x.fillStyle = css(1.2); x.fillRect(a - 7, b - 7, 14, 14); }
  for (let i = 0; i < 9000; i++) { x.fillStyle = `rgba(${Math.random() < 0.5 ? '0,0,0' : '255,255,255'},.05)`; x.fillRect(Math.random() * 512, Math.random() * 768, 3, 1); }
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 8; const m = new THREE.MeshStandardMaterial({ map: t, roughness: 1 }); R.geo(m, new THREE.PlaneGeometry(w, d).rotateX(-L).translate(cx, 0.014, cz)); R.box('tela', hex, w, 0.012, d, cx, 0, cz, 0.004);
}
/** Cuadros: marina, abstracto de colores planos y skyline. */
function picture(R: Room, w: number, h: number, x: number, y: number, z: number, ry: number, k: number) {
  if (k < 0) return;
  const c = document.createElement('canvas'); c.width = 640; c.height = Math.round((640 * h) / w); const q = c.getContext('2d')!, H = c.height, g = q.createLinearGradient(0, 0, 0, H); q.fillStyle = '#efe7d6'; q.fillRect(0, 0, 640, H);
  if (k === 1) { for (const [a, b, r, col] of [[210, 0.32, 150, '#c2502c'], [420, 0.5, 190, '#23405a'], [260, 0.7, 120, '#d9a441'], [450, 0.24, 70, '#2f4a34']] as [number, number, number, string][]) { q.fillStyle = col; q.globalAlpha = 0.92; q.beginPath(); q.arc(a, b * H, r, 0, 7); q.fill(); } q.globalAlpha = 1; q.fillStyle = '#1c1a18'; q.fillRect(120, H * 0.84, 400, 5); }
  else { g.addColorStop(0, '#e9b27a'); g.addColorStop(0.5, '#d98a5c'); g.addColorStop(0.52, '#3d6377'); g.addColorStop(1, '#1c3442'); q.fillStyle = g; q.fillRect(30, 30, 580, H - 60); q.fillStyle = '#fbe6b8'; q.beginPath(); q.arc(410, H * 0.42, 34, 0, 7); q.fill(); q.fillStyle = 'rgba(251,230,184,.5)'; for (let i = 0; i < 16; i++) q.fillRect(410 - 40 + Math.sin(i * 7) * 16, H * 0.54 + i * H * 0.022, 80 - i * 2, 3); q.fillStyle = '#1b2a33'; q.beginPath(); q.moveTo(180, H * 0.6); q.lineTo(300, H * 0.6); q.lineTo(278, H * 0.65); q.lineTo(200, H * 0.65); q.fill(); q.fillStyle = '#f4ecdc'; q.beginPath(); q.moveTo(240, H * 0.24); q.lineTo(240, H * 0.58); q.lineTo(296, H * 0.58); q.fill(); q.beginPath(); q.moveTo(232, H * 0.3); q.lineTo(232, H * 0.58); q.lineTo(192, H * 0.58); q.fill(); }
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; R.frame(w, h, x, y - h / 2 + 0.2, z, ry, t, k === 1 ? 0x1c1a18 : 0x6b452a);
}
