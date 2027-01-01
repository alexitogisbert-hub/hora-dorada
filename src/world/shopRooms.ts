/** Interiores de las tiendas: ocho distribuciones que cambian de color, género y tamaño según el local. */
import * as THREE from 'three';
import type { Layout } from '../gameplay/shops';
import type { Furniture } from './furniture';
import { print, ceiling, clad, clutter, outfit, sign, track, type Ceiling } from './fittings';
import { Room, type Floor } from './room';
import { falarPt, t as pt } from './rio/idioma';
import { SHOP_BASE, shopInfo } from './shopfronts';

const C = (s: string) => new THREE.Color(s).getHex();
/** Dónde se coloca el dependiente, en coordenadas de la sala. */
export interface ShopRoom { room: Room; clerk: { x: number; z: number; h: number } }

export function shopRoom(k: number, layout: Layout, f: Furniture): ShopRoom {
  falarPt(k >= SHOP_BASE); const s = shopInfo(k), W = 7.6, D = layout === 'bar' ? 8.4 : 7, H = 3.35, door = [W / 2 - 0.86, 0, -W / 2 + 0.86][s.door], main = C(s.frame), wall = C(s.wall), dark = new THREE.Color(wall).multiplyScalar(0.9).getHex();
  const floor = ({ bar: k % 2 ? 'hidraulico' : 'damero', farmacia: 'terrazo', comida: 'hidraulico', libros: 'parque', ropa: 'cemento', zapatos: 'espiga', aparatos: 'terrazo', flores: 'cemento' } as Record<Layout, Floor>)[layout];
  const top = ({ bar: 'vigas', farmacia: 'placas', comida: k === 3 ? 'vigas' : 'placas', libros: 'liso', ropa: 'visto', zapatos: 'liso', aparatos: 'placas', flores: 'visto' } as Record<Layout, Ceiling>)[layout];
  const R = new Room(W, D, H, { wall: dark, floor, seed: k + 11, tile: layout === 'farmacia' ? 0xeef4f0 : wall });
  const wins: [number, number][] = s.door === 1 ? [[-2.45, 2.5], [2.45, 2.5]] : [[(s.door === 0 ? -1 : 1) * 0.75, 5.1]];
  R.shell(door, wins, { frame: main, skirt: main, ceiling: top === 'visto' ? 0x2b2c2e : top === 'vigas' ? 0xe6dcc6 : 0xf1eee8 }); ceiling(R, top, k === 0 ? 0x4a2e1c : 0x7a5232); R.tags = layout !== 'bar' && layout !== 'libros';
  let clerk = { x: 0, z: D - 1.25, h: Math.PI };
  const B = Math.PI, L = Math.PI / 2, r = R.rng, x = W / 2;
  switch (layout) {
    case 'bar': {
      const wood = k === 21 ? 0x6a2016 : k === 14 ? 0xb8b2a4 : 0x7a4a2a, slab = k === 0 || k === 12 ? 'madera' : 'piedra';
      R.at(0.6, D - 1.9, B, () => { R.counter(5.6, 0.62, 1.08, wood, slab, slab === 'madera' ? 0x4a2c18 : 0xdedad0, 'para pedir'); R.till(-1.9, 1.08); clutter(R, 1.08, -1.25, 'bar', f);
        // reposapiés, tirador de cerveza, vitrina de tapas, servilletas y vasos escurriendo
        R.geo('metal', new THREE.CylinderGeometry(0.022, 0.022, 5.3, 12).rotateZ(L).translate(0, 0.2, 0.47), 0xc09a52); for (const a of [-2.4, -0.8, 0.8, 2.4]) R.box('metal', 0xc09a52, 0.02, 0.02, 0.16, a, 0.19, 0.39, 0.003);
        R.cyl('metal', 0xd6b25e, 0.05, 0.06, 0.03, 0.75, 1.08, -0.02, 24); R.cyl('metal', 0xd6b25e, 0.032, 0.036, 0.34, 0.75, 1.11, -0.02, 20); R.geo('metal', new THREE.CylinderGeometry(0.034, 0.034, 0.34, 18).rotateZ(L).translate(0.75, 1.45, -0.02), 0xd6b25e); for (const a of [-0.1, 0, 0.1]) { R.geo('metal', new THREE.CylinderGeometry(0.009, 0.007, 0.1, 10).rotateX(0.35).translate(0.75 + a, 1.38, -0.08), 0xc8ccce); R.cyl('pintura', [0x8a1f1a, 0x1c1c1c, 0xd9b04a][Math.round(a * 10) + 1], 0.013, 0.01, 0.12, 0.75 + a, 1.47, -0.02, 10); }
        R.box('metal', 0xb9bec1, 1.15, 0.05, 0.36, 1.75, 1.08, 0.08, 0.008); R.box('cristal', 0, 1.13, 0.22, 0.34, 1.75, 1.13, 0.08, 0.02); for (let i = 0; i < 5; i++) { R.box('metal', 0xd4d8da, 0.2, 0.025, 0.28, 1.31 + i * 0.22, 1.13, 0.08, 0.006); for (let q = 0; q < 9; q++) R.lump([0xa9632a, 0xd9b25a, 0x7a2a1c, 0x6d7a30, 0xe0cfa0][i], 0.024, 1.2, 0.75, 1, 1.25 + i * 0.22 + (q % 3) * 0.058, 1.168, -0.0 + Math.floor(q / 3) * 0.08); }
        dome(R, f, k % 2 ? 'tarta1' : 'tarta2', -2.45, 1.08);
        for (let i = 0; i < 14; i++) R.cyl('cristal', 0, 0.03, 0.026, 0.1, -0.5 + (i % 7) * 0.075, 1.08, i > 6 ? -0.2 : -0.12, 14); });
      for (let i = 0; i < 5; i++) R.at(-1.7 + i * 1.02, D - 2.75, B, () => R.stool([0x7a2620, 0x2d4a3a, 0x3a2a20][k % 3]));
      // botellero de fondo con espejo
      R.at(0.2, D - 0.2, B, () => { R.shelves(4.6, 2.5, 0.34, 4, 0x3b2516, 'madera', (y, w) => { if (y < 0.9) R.row(y, w, 0.24, { w: [0.1, 0.2], h: [0.1, 0.3], cols: [0xe8e2d2, 0xc9b48c, 0x8a5a34] }); else { if (y > 1.3 && y < 1.8) for (let q = -w / 2 + 0.06; q < w / 2 - 0.62; q += 0.79) for (const o of [0, 0.098]) R.stamp(f.get('vinos'), q + o, y, 0.05, 0, 0.95); else R.bottles(y, w, 0.05); R.bottles(y, w, -0.06); } }); for (const y of [0.97, 1.56, 2.15]) R.box('luz', 0, 4.4, 0.008, 0.012, 0, y, 0.15, 0.001); });
      sign(R, k, 0.2, 2.62, D - 0.1, B, 2.7); R.light(0xffc27a, 5, 0.2, 2.1, D - 1, 4.5);
      clad(R, 'fondo', k === 21 ? 'lamas' : 'ladrillo', k === 21 ? 0x6a1c14 : k === 9 || k === 24 ? 0xffffff : 0); if (k === 0 || k === 14) clad(R, 'der', 'ladrillo', 0);
      R.at(2.9, D - 0.62, B, () => { R.add(f.get('nevera'), 0, 0, 0); R.solid(-0.45, -0.45, 0.45, 0.45, 2.1); });
      // cafetera
      R.at(2.2, D - 1.9, B, () => { R.box('metal', 0xc9ced0, 0.7, 0.42, 0.42, 0, 1.08, 0, 0.03); R.box('pintura', 0x1c1d1f, 0.6, 0.06, 0.1, 0, 1.24, 0.2); for (const a of [-0.18, 0.18]) R.cyl('metal', 0x3a3c3e, 0.035, 0.035, 0.05, a, 1.19, 0.25); for (let i = 0; i < 9; i++) R.cyl('pintura', 0xf2efe6, 0.035, 0.026, 0.05, -0.26 + (i % 5) * 0.13, 1.5, i > 4 ? -0.08 : 0.06, 10); });
      for (const [a, b] of (s.door === 2 ? [[2.7, 1.7], [2.7, 3.7], [-2.7, 4.2]] : [[-2.7, 1.9], [-2.7, 4.2], s.door ? [2.7, 3.6] : [0.4, 1.7]])) R.at(a, b, 0, () => { if (k === 14 || k === 21) R.table(0.72, 0.72, 0.75, wood, true); else { R.stamp(f.get('mesa_redonda'), 0, 0, 0, 0, [0.56, 0.75, 0.56]); R.solid(-0.36, -0.36, 0.36, 0.36, 0.75); } R.cyl('metal', 0xaeb3b6, 0.045, 0.045, 0.012, 0.2, 0.75, -0.18, 14); R.box('pintura', 0xfbfaf5, 0.09, 0.07, 0.05, 0.2, 0.762, -0.18, 0.002); R.cyl('vidrio', 0x5a2010, 0.022, 0.022, 0.1, 0.24, 0.75, -0.08, 12); R.cyl('pintura', 0xb3261a, 0.014, 0.02, 0.03, 0.24, 0.85, -0.08, 12); if (r.chance(0.7)) { R.cyl('pintura', 0xf4f1ea, 0.1, 0.07, 0.015, 0.1, 0.75, 0.05); R.cyl('cristal', 0xffffff, 0.032, 0.028, 0.11, -0.12, 0.75, -0.08, 12); } for (const [z, q] of [[-0.66, 0], [0.66, B]]) R.at(0, z, q, () => { if (k === 9 || k === 21 || k === 24) { R.stamp(f.get('silla_comedor'), 0, 0, 0, r.range(-0.15, 0.15), 0.95); R.solid(-0.2, -0.24, 0.2, 0.22, 0.8); } else R.chair(0x3d2616); }); });
      for (const a of [-1.8, 0, 1.8, 3]) { if (k === 14 || k === 24) industrial(R, f, a, D - 2.1, a === 0 || a === 3 ? 5 : 0); else R.pendant(a, D - 2.1, 1.15, main, a === 0 || a === 3 ? 5 : 0); }
      R.at(-x + 0.02, 5.8, L, () => board(R, s.name)); R.lamp(0xffdcae, 34, -1.4, 3, true); R.lamp(0xffd49c, 16, 2, 4.4, true, 1);
      // zócalo de azulejo
      for (const [a, b, q] of [[-x + 0.012, D / 2, L], [x - 0.012, D / 2, -L]]) R.at(a, b, q, () => { const g = new THREE.PlaneGeometry(D, 1.15), uv = g.attributes.uv as THREE.BufferAttribute; for (let i = 0; i < 4; i++) uv.setXY(i, uv.getX(i) * D, uv.getY(i) * 1.15); R.geo('azulejo', g.translate(0, 0.575, 0)); R.box('madera', main, D, 0.05, 0.03, 0, 1.15, 0); });
      clerk = { x: -0.3, z: D - 1.05, h: B }; break;
    }
    case 'farmacia': {
      const cols = [0xf6f6f2, 0xe3edf5, 0xc7e0d2, 0xf2d3c8, 0xaccbe6, 0xf3ebba, 0x7fb99a, 0x4f86b8];
      R.at(0.2, D - 1.7, B, () => { R.counter(4.2, 0.6, 1.02, 0xf4f6f4, 'piedra', 0xffffff, 'para comprar'); R.till(1.2, 1.02); R.row(1.02, 0.5, 0.2, { w: [0.05, 0.08], h: [0.08, 0.14], cols, kind: 'med' }); clutter(R, 1.02, 0.55, 'farmacia', f); for (const a of [-1.75, -1.25, -0.75]) { R.box('pintura', 0xf4f6f4, 0.4, 0.05, 0.3, a, 1.02, 0.12, 0.004); R.at(a, 0.12, 0, () => R.row(1.07, 0.36, 0.2, { w: [0.05, 0.08], h: [0.09, 0.15], cols, kind: 'med' })); } });
      for (const a of [-2.6, -0.9, 0.8, 2.5]) R.at(a, D - 0.2, B, () => R.shelves(1.6, 2.4, 0.34, 6, 0xf5f7f5, 'pintura', (y, w) => R.row(y, w, 0.2, { w: [0.06, 0.14], h: [0.1, 0.24], cols, kind: 'med' })));
      for (const q of [1.7, 3.5]) { R.at(-x + 0.2, q, L, () => R.shelves(1.6, 2.1, 0.34, 5, 0xf5f7f5, 'pintura', (y, w) => R.row(y, w, 0.2, { w: [0.05, 0.12], h: [0.12, 0.27], cols, kind: 'med' }))); }
      R.at(1.1, 2.6, 0, () => { for (const z of [-0.19, 0.19]) R.at(0, z, z < 0 ? B : 0, () => R.shelves(1.5, 1.35, 0.34, 4, 0xf5f7f5, 'pintura', (y, w) => R.row(y, w, 0.2, { w: [0.05, 0.1], h: [0.1, 0.2], cols, kind: 'med' }))); });
      R.at(0, D - 0.04, B, () => { R.box('luz', 0xffffff, 0.12, 0.42, 0.03, -3.1, 2.65, 0); R.box('luz', 0xffffff, 0.42, 0.12, 0.03, -3.1, 2.8, 0); });
      (R.mats.luz as THREE.MeshBasicMaterial).color.set(0.25, 4.2, 1.4); R.lamp(0xf2f8ff, 14, 0, 3, true); R.light(0xf0f6ff, 2, -1.8, 2.6, 5); R.light(0xf0f6ff, 2, 1.8, 2.6, 5); sign(R, k, 0.2, 2.6, D - 0.1, B, 3); clad(R, 'fondo', 'panel', 0xdfeae4);
      R.at(-0.4, 3.9, 0, () => { for (const z of [-0.19, 0.19]) R.at(0, z, z < 0 ? B : 0, () => R.shelves(1.5, 1.35, 0.34, 4, 0xf5f7f5, 'pintura', (y, w) => R.row(y, w, 0.2, { w: [0.05, 0.1], h: [0.1, 0.2], cols, kind: 'med' }))); });
      clerk = { x: 0.2, z: D - 0.95, h: B }; break;
    }
    case 'comida': {
      const bread = k === 3;
      R.at(0.3, D - 1.7, B, () => { R.counter(4.4, 0.62, 1.02, bread ? 0x8a5a34 : 0x7d8a5a, 'piedra', 0xf1ece0, 'para comprar'); R.till(1.6, 1.02); clutter(R, 1.02, 0.85, 'comida', f); if (!bread) { R.box('metal', 0xc6cbce, 0.3, 0.09, 0.3, -0.2, 1.02, 0.02, 0.01); R.box('metal', 0xe2e6e8, 0.34, 0.012, 0.3, -0.2, 1.12, 0.02, 0.004); for (let i = 0; i < 5; i++) R.lump(0xc8321c, 0.04, 1, 0.94, 1, -0.28 + (i % 3) * 0.08, 1.165, -0.03 + Math.floor(i / 3) * 0.08); R.at(-1.4, 0, 0, () => R.row(1.02, 1.1, 0.24, { w: [0.08, 0.12], h: [0.1, 0.18], cols: [], kind: 'comida' })); } if (bread) { for (let i = 0; i < 16; i++) R.stamp(f.get('cruasan'), -1.9 + (i % 8) * 0.13, 1.025, i > 7 ? 0.12 : -0.1, L + r.range(-0.2, 0.2), 1.05, true); R.stamp(f.get('tarta1'), -0.7, 1.025, 0.02, 0, 1); R.stamp(f.get('tarta2'), -0.38, 1.025, 0.02, 0, 1); R.box('cristal', 0, 1.9, 0.34, 0.5, -1.1, 1.04, 0.02, 0.01); } });
      for (const a of [-2.3, 0.1, 2.5]) R.at(a, D - 0.22, B, () => R.shelves(2.2, 2.2, 0.4, bread ? 4 : 5, 0x6a4526, 'madera', (y, w, d) => {
        if (bread) for (let q = -w / 2 + 0.09; q < w / 2 - 0.08;) { const c = r.pick([0xa8642a, 0xb87a3a, 0x8a4f22, 0xc89250]), t = r.int(0, 2); if (t === 0) { R.box('madera', 0x9a7648, 0.4, 0.03, d - 0.06, q + 0.17, y, 0, 0.004); for (let i = 0; i < 5; i++) R.lump(c, 0.04, 0.95, 0.8, 3.6, q + i * 0.082, y + 0.065 + (i % 2) * 0.012, 0, 0xe8cfa0); q += 0.45; } else if (t === 1) { R.lump(c, 0.1, 1, 0.68, 1.15, q + 0.03, y + 0.066, 0.02, 0xead6ae); q += 0.215; } else { R.box('madera', 0x9a7648, 0.32, 0.03, d - 0.06, q + 0.12, y, 0, 0.004); for (let i = 0; i < 6; i++) R.stamp(f.get('cruasan'), q + 0.01 + (i % 3) * 0.115, y + 0.03, i > 2 ? 0.07 : -0.06, L + r.range(-0.3, 0.3), 0.95, true); q += 0.36; } }
        else R.row(y, w, d, { w: [0.07, 0.13], h: [0.12, 0.28], cols: [], kind: 'comida' });
      }));
      type Fruit = number | 'manzana' | 'limon' | 'granada' | 'aguacate' | 'boniato' | 'cebolla' | 'platanos';
      const crate = (kind: Fruit, rad: number, y: number) => {
        R.box('madera', 0xb98f58, 0.56, 0.16, 0.4, 0, y, 0, 0.006); if (kind === 'platanos') { for (const z of [-0.12, 0, 0.12]) R.stamp(f.get(kind), -0.04 + r.range(-0.02, 0.02), y + 0.2, z, r.range(-0.1, 0.1), 0.78); }
        else { const c = Math.floor(0.52 / (rad * 2)), rows = Math.floor(0.37 / (rad * 2)), dx = 0.52 / c, dz = 0.37 / rows; for (const up of [0, 1]) for (let i = 0; i < c - up; i++) for (let j = 0; j < rows - up; j++) { const X = -0.26 + dx * (i + 0.5 + up * 0.5) + r.range(-0.006, 0.006), Z = -0.185 + dz * (j + 0.5 + up * 0.5), Y = y + 0.165 + up * rad * 1.35 + r.range(0, 0.01); if (typeof kind === 'number') R.lump(kind, rad, 1, r.range(0.9, 1.02), 1, X, Y, Z); else R.stamp(f.get(kind), X, Y - (kind === 'limon' || kind === 'boniato' ? 0 : rad), Z, r.range(0, 6), kind === 'aguacate' ? 0.8 : 0.92, true); } }
        R.box('pintura', 0x20241f, 0.2, 0.13, 0.006, 0, y + 0.2, -0.19, 0.002); R.geo(tag(R, r.int(1, 4)), new THREE.PlaneGeometry(0.19, 0.12).translate(0, y + 0.265, -0.186)); };
      const fruit: [Fruit, number][] = [[0xb8520f, 0.042], ['manzana', 0.047], ['limon', 0.036], ['granada', 0.055], ['aguacate', 0.043], ['boniato', 0.036], ['cebolla', 0.04], ['platanos', 0.05], [0x4a1a34, 0.034], [0xa82a14, 0.036]]; let turn = r.int(0, 9);
      const sd = s.door === 2 ? 1 : -1; // los expositores, en la pared contraria a la puerta
      for (const [cx, cz, q] of [[sd * (x - 0.5), 2.4, -sd * L], [sd * (x - 0.5), 4.1, -sd * L], [sd > 0 ? 0.6 : 1.2, 2.6, 0]] as [number, number, number][]) R.at(cx, cz, q, () => {
        if (bread && q) { R.table(1.3, 0.6, 0.78, 0x8a5a34); for (const a of [-0.42, 0.01, 0.44]) R.stamp(f.get('cesta'), a, 0.78, 0, L, [1.45, 0.9, 1.35]); for (let i = 0; i < 18; i++) R.lump([0xa8642a, 0x8a4f22, 0xbf8644][Math.floor((i % 6) / 2)], 0.085, 1, 0.66, 1.2, -0.52 + (i % 6) * 0.2, 0.88 + (i > 11 ? 0.075 : 0), i > 11 ? 0 : i > 5 ? 0.13 : -0.13, 0xead6ae); return; }
        if (bread) { R.at(-0.6, 0, 0, () => R.table(0.7, 0.7, 0.75, 0x6a4526, true)); return; }
        for (const [lv, z] of [[0.62, -0.24], [0.38, 0.2]]) for (const a of [-0.6, 0, 0.6]) R.at(a, z, 0, () => { R.box('madera', 0x9c7444, 0.54, lv, 0.38, 0, 0, 0); crate(...fruit[turn++ % fruit.length], lv); }); R.solid(-0.9, -0.45, 0.9, 0.42, 0.8);
      });
      R.lamp(0xffe6c0, 36, 0, 3, true); for (const a of [-1.6, 0.3, 2.2]) { if (bread) R.pendant(a, D - 1.8, 1, main, a === 0.3 ? 6 : 0); else industrial(R, f, a, D - 1.8, a === 0.3 ? 6 : 0); } R.at(-x + 0.02, 5.7, L, () => board(R, s.name)); clad(R, 'fondo', bread ? 'ladrillo' : 'azulejo', 0xffffff); sign(R, k, 0.1, 2.5, D - 0.1, B, 2.8); if (bread) for (const q of ['izq', 'der'] as const) clad(R, q, 'panel', 0x6d4a30, 1.1); clerk = { x: 0.2, z: D - 0.95, h: B }; break;
    }
    case 'libros': {
      const cols = [0x6d1f1c, 0x23405a, 0x2f4a34, 0x8a6a30, 0x1c1a18, 0xd8cdb2, 0x9a4a24, 0x4a2a4c, 0xb8b2a0, 0x31607a], books = (y: number, w: number) => R.row(y, w, 0.2, { w: [0.018, 0.05], h: [0.17, 0.27], gap: 0.001, cols, deep: 0.17, kind: 'libro' });
      for (const a of [-2.65, -0.9, 0.85, 2.6]) R.at(a, D - 0.18, B, () => R.shelves(1.7, 2.7, 0.3, 8, 0x5a3a22, 'madera', books));
      for (const sx of [-1, 1]) for (const z of [2, 3.75]) R.at(sx * (x - 0.17), z, -sx * L, () => R.shelves(1.68, 2.7, 0.3, 8, 0x5a3a22, 'madera', books));
      R.at(-0.6, 2.7, 0, () => { R.table(1.7, 0.85, 0.76, 0x6d472a); for (let i = 0; i < 12; i++) { const n = r.int(3, 7), cov = r.int(0, 11); for (let q = 0; q < n; q++) { const u = r.range(-0.05, 0.05), X = -0.68 + (i % 6) * 0.27, Z = i > 5 ? 0.2 : -0.2, c = r.pick(cols); R.at(X, Z, u, () => { R.box('pintura', 0xe9e1cc, 0.146, 0.02, 0.214, 0.001, 0.764 + q * 0.028, 0, 0.001); for (const t of [0, 0.022]) R.box('pintura', c, 0.152, 0.0035, 0.222, 0, 0.7615 + q * 0.028 + t, 0, 0.001); R.box('pintura', c, 0.004, 0.025, 0.222, -0.075, 0.7615 + q * 0.028, 0, 0.001); if (q === n - 1) R.geo(cover(R, cov), new THREE.PlaneGeometry(0.15, 0.22).rotateX(-L).translate(0, 0.7875 + q * 0.028, 0)); }); } } });
      R.at(-0.6, 4.35, 0, () => { for (const z of [-0.17, 0.17]) R.at(0, z, z < 0 ? B : 0, () => R.shelves(1.9, 1.3, 0.3, 4, 0x5a3a22, 'madera', books)); });
      R.at(1.2, D - 1.7, B, () => { R.counter(2.2, 0.58, 1, 0x4a2f1c, 'madera', 0x3a2416, 'para comprar'); R.till(0.7, 1); clutter(R, 1, 0.1, 'libros', f); }); sign(R, k, -0.4, 2.76, D - 0.12, B, 2.6); R.add(f.get('camara'), -2.7, 0, 5.4, 2.4); R.solid(-3, 5.1, -2.4, 5.7, 1.4);
      R.lamp(0xffdfb4, 33, 0, 3, true); R.light(0xffd8a4, 7, 1.4, 2.9, 5.2); R.light(0xffd8a4, 5, -2, 2.9, 5); clad(R, 'fondo', 'panel', main); clerk = { x: 1.2, z: D - 0.95, h: B }; break;
    }
    case 'ropa': {
      const cols = k === 23 ? [0x1d2a42, 0x141416, 0x8c7850, 0x55585c, 0x3a4f78] : [0x24364f, 0x16171a, 0x5a1218, 0x3f4426, 0x8a5a2c, 0x8d9092];
      const garment = (z: number, hex: number) => { const sh = new THREE.Shape(); if (k === 23) { sh.moveTo(-0.17, 0); sh.lineTo(0.17, 0); sh.lineTo(0.19, -0.96); sh.lineTo(0.03, -0.96); sh.lineTo(0, -0.28); sh.lineTo(-0.03, -0.96); sh.lineTo(-0.19, -0.96); } else { sh.moveTo(-0.07, 0.03); sh.lineTo(0.07, 0.03); sh.lineTo(0.22, -0.05); sh.lineTo(0.31, -0.6); sh.lineTo(0.22, -0.62); sh.lineTo(0.2, -0.3); sh.lineTo(0.21, -0.66); sh.lineTo(-0.21, -0.66); sh.lineTo(-0.2, -0.3); sh.lineTo(-0.22, -0.62); sh.lineTo(-0.31, -0.6); sh.lineTo(-0.22, -0.05); }
        const g = new THREE.ExtrudeGeometry(sh, { depth: 0.022, bevelEnabled: true, bevelSize: 0.012, bevelThickness: 0.014, bevelSegments: 2 }); R.geo('tela', g.rotateY(r.range(-0.12, 0.12)).translate(0, 1.44, z), new THREE.Color(hex).multiplyScalar(r.range(0.85, 1.15)).getHex()); R.geo('metal', new THREE.TorusGeometry(0.03, 0.004, 5, 10, 4).translate(0, 1.52, z), 0xb0b4b6); };
      const rack = (n: number, len: number) => { for (const z of [-len / 2, len / 2]) { R.cyl('metal', 0x2a2b2d, 0.014, 0.014, 1.55, 0, 0, z, 10); R.box('metal', 0x2a2b2d, 0.5, 0.025, 0.05, 0, 0, z); } R.geo('metal', new THREE.CylinderGeometry(0.013, 0.013, len, 10).rotateX(L).translate(0, 1.55, 0), 0x2a2b2d); let hex = r.pick(cols); for (let i = 0; i < n; i++) { if (r.chance(0.3)) hex = r.pick(cols); garment(-len / 2 + 0.08 + ((len - 0.16) * i) / n, hex); } R.solid(-0.3, -len / 2, 0.3, len / 2, 1.5); };
      R.at(-x + 0.45, 2.7, 0, () => rack(22, 1.9)); R.at(-x + 0.45, 4.9, 0, () => rack(20, 1.7)); R.at(s.door === 0 ? 0.2 : 1.5, 2.8, 0, () => rack(20, 1.7));
      R.at(-1, D - 0.24, B, () => R.shelves(3, 2.2, 0.4, 5, 0xe9e2d4, 'madera', (y, w) => { for (let a = -w / 2 + 0.2; a < w / 2 - 0.1; a += 0.42) { const hex = r.pick(cols); for (let q = 0; q < r.int(2, 5); q++) R.soft('tela', new THREE.Color(hex).multiplyScalar(r.range(0.9, 1.1)).getHex(), 0.33, 0.045, 0.27, a, y + q * 0.043, 0, 0.018, 2); } }));
      R.at(2.2, D - 1.7, B, () => { R.counter(2, 0.6, 1, 0xd9cdb8, 'piedra', 0xf4f0e8, 'para probarte ropa'); R.till(0.55, 1); clutter(R, 1, 0, 'ropa', f); }); clad(R, 'fondo', k === 23 ? 'panel' : 'ladrillo', k === 23 ? 0xcabfa8 : 0xffffff); clad(R, 'izq', 'lamas', 0x9a7048); sign(R, k, -1, 2.45, D - 0.1, B, 2.4); track(R, -1.9, 0.6, D - 1.2);
      R.at(-1.7, 1.9, 0, () => { R.table(1.2, 0.8, 0.72, 0x9a7048); for (let i = 0; i < 8; i++) { const c = r.pick(cols); for (let q = 0; q < r.int(3, 6); q++) R.soft('tela', new THREE.Color(c).multiplyScalar(r.range(0.9, 1.1)).getHex(), 0.27, 0.035, 0.3, -0.44 + (i % 4) * 0.295, 0.72 + q * 0.034, i > 3 ? 0.19 : -0.19, 0.015, 2); } });
      R.solid(x - 0.1, 2.9, x, 3.9, 2.2); R.at(x - 0.012, 3.4, -L, () => R.stamp(f.get('espejo'), 0, 1.08, 0, 0, 2.5));
      R.lamp(0xfff1dd, 41, -0.6, 3, true); R.light(0xffe8cc, 8, 2, 2.9, 5.3); R.light(0xffe8cc, 6, -2, 2.9, 5); clerk = { x: 2.2, z: D - 0.95, h: B }; break;
    }
    case 'zapatos': {
      const pair = (a: number, y: number, z: number, ry: number) => { for (const q of [-0.055, 0.055]) R.add(f.get('zapatilla'), a + Math.cos(ry) * q, y, z - Math.sin(ry) * q, ry - L); };
      for (const a of [-2.3, 0.1]) R.at(a, D - 0.2, B, () => R.shelves(2.2, 2.2, 0.34, 5, 0xe6dcc8, 'madera', (y, w) => { for (let q = -w / 2 + 0.2; q < w / 2 - 0.1; q += 0.33) if (y > 0.4 && y < 1.6 && r.chance(0.5)) pair(q, y, 0, 0); else R.box('envase', r.pick([0xc8502a, 0x27384f, 0xe8e2d4, 0x1f1f20, 0x6d7d5c]), 0.3, 0.11, 0.2, q, y, 0, 0.003); }));
      for (const z of [2.2, 4.3]) R.at(-x + 0.2, z, L, () => R.shelves(1.9, 1.9, 0.34, 5, 0xe6dcc8, 'madera', (y, w) => { for (let q = -w / 2 + 0.2; q < w / 2 - 0.1; q += 0.33) R.box('envase', r.pick([0xc8502a, 0x27384f, 0xe8e2d4, 0x1f1f20, 0x8a2a2a]), 0.3, 0.12, 0.2, q, y, 0, 0.003); }));
      R.at(0.3, 3, 0, () => { R.box('madera', 0xe6dcc8, 1.3, 0.55, 0.7, 0, 0, 0); for (const a of [-0.35, 0, 0.35]) pair(a, 0.55, 0, 0.3); R.solid(-0.65, -0.35, 0.65, 0.35, 0.6); }); for (const z of [2.3, 3.6]) { R.stamp(f.get('butaca'), 2.5, 0, z, -L, 0.9); R.solid(2.05, z - 0.38, 3.02, z + 0.38, 0.85); }
      R.at(2.4, D - 1.7, B, () => { R.counter(1.8, 0.58, 1, 0x20201f, 'madera', 0xcbb594, 'para comprar'); R.till(0.5, 1); clutter(R, 1, -0.05, 'zapatos', f); }); clad(R, 'fondo', 'lamas', 0x8a6240); clad(R, 'izq', 'panel', 0xd9cbb2); clad(R, 'der', 'panel', 0xd9cbb2); sign(R, k, -1.1, 2.45, D - 0.1, B, 2.6); R.lamp(0xfff0da, 41, 0, 3, true); R.light(0xffe8cc, 8, 2, 2.9, 5.3); R.light(0xffe8cc, 6, -1.6, 2.9, 5.2); clerk = { x: 2.4, z: D - 0.95, h: B }; break;
    }
    case 'aparatos': {
      const washer = () => { R.box('pintura', 0xeff1f2, 0.6, 0.85, 0.58, 0, 0, 0, 0.012); R.geo('metal', new THREE.TorusGeometry(0.17, 0.022, 10, 28).translate(0, 0.43, 0.3), 0xc3c8cb); R.geo('negro', new THREE.CircleGeometry(0.16, 28).translate(0, 0.43, 0.298)); R.box('pintura', 0x9aa2a8, 0.54, 0.09, 0.01, 0, 0.72, 0.292); R.cyl('metal', 0xb8bdc0, 0.025, 0.025, 0.02, 0.18, 0.755, 0.3); R.solid(-0.3, -0.3, 0.3, 0.3, 0.85); };
      for (let i = 0; i < 6; i++) { R.at(-x + 0.36, 1.3 + i * 0.66, L, washer); }
      for (const [i, a] of [-2.6, -1.1, 0.4].entries()) R.at(a, D - 0.12, B, () => tv(R, 1.3, 1.25, i)); R.at(-1.1, D - 0.3, B, () => R.shelves(4.6, 1.05, 0.5, 2, 0x3b3e43, 'madera', (y, w) => R.row(y, w, 0.34, { w: [0.2, 0.42], h: [0.14, 0.3], gap: 0.05, cols: [0x1d1f22, 0xe6e8ea, 0xb8bdc2, 0x7a1f1c], deep: 0.3 })));
      R.add(f.get('nevera'), 3.1, 0, 2.6, -L); R.solid(2.6, 2.1, 3.7, 3.1, 2.1); for (const z of [3.7, 4.6]) R.at(3.3, z, -L, () => { R.box('metal', 0xc6cbce, 0.72, 1.86, 0.66, 0, 0, 0, 0.012); R.box('pintura', 0x1a1c1e, 0.7, 0.012, 0.01, 0, 1.2, 0.33); R.box('metal', 0x8e9396, 0.025, 0.5, 0.03, -0.28, 1.28, 0.35); R.box('metal', 0x8e9396, 0.025, 0.4, 0.03, -0.28, 0.7, 0.35); R.solid(-0.36, -0.33, 0.36, 0.33, 1.86); });
      R.at(2.1, D - 1.5, B, () => { R.counter(2, 0.58, 1, 0xfbd21d, 'piedra', 0xffffff, 'para comprar'); R.till(0.5, 1); R.add(f.get('radio'), -0.72, 1.18, 0, 0.3); clutter(R, 1, 0, 'aparatos', f); }); sign(R, k, -1.1, 2.55, D - 0.08, B, 3); clad(R, 'fondo', 'panel', 0x3a3e44);
      R.at(0.1, 3, 0, () => { for (const z of [-0.2, 0.2]) R.at(0, z, z < 0 ? B : 0, () => R.shelves(1.8, 1.3, 0.36, 3, 0xe9ebec, 'pintura', (y, w) => R.row(y, w, 0.3, { w: [0.16, 0.3], h: [0.16, 0.3], gap: 0.02, cols: [0xf0f0ee, 0xc8503a, 0x3a6f9a, 0xe0b23a, 0x2a2c30] }))); for (const a of [-0.55, 0.05, 0.62]) R.stamp(f.get('microondas'), a, 1.3, 0.02, a > 0.3 ? 0.2 : 0, 0.5); }); R.lamp(0xf4f8ff, 20, -0.4, 3, true); R.light(0xf0f6ff, 4, 1.8, 2.7, 5); clerk = { x: 2.1, z: D - 0.75, h: B }; break;
    }
    case 'flores': {
      const pot = (a: number, z: number, y: number, sc: number) => R.add(f.get('planta'), a, y, z, r.range(0, 6), sc), vase = (a: number, y: number, z: number) => R.add(f.get('flores'), a, y, z, r.range(0, 6), 1.5);
      for (const [a, z, q] of [[-x + 0.45, 2.3, L], [-x + 0.45, 4.2, L], [1.3, 2.6, 0]] as [number, number, number][]) R.at(a, z, q, () => { R.box('madera', 0x7d6242, 1.5, 0.4, 0.42, 0, 0, 0.2); R.box('madera', 0x7d6242, 1.5, 0.75, 0.36, 0, 0, -0.18); for (let i = 0; i < 5; i++) { const b = -0.58 + i * 0.29; if (i % 2) { R.cyl('metal', 0x9aa0a2, 0.1, 0.075, 0.24, b, 0.4, 0.2, 16); vase(b, 0.44, 0.2); } else pot(b, 0.2, 0.4, 0.42); vase(b, 0.75, -0.18); } R.solid(-0.75, -0.38, 0.75, 0.42, 0.8); });
      for (const [a, z] of [[-2.9, 6.2], [3.1, 4.4], [-0.9, 6.3]]) { pot(a, z, 0, 1.25); R.solid(a - 0.25, z - 0.25, a + 0.25, z + 0.25, 1); }
      R.at(1.6, D - 1.6, B, () => { R.counter(2.6, 0.6, 1, 0x6d7d5c, 'madera', 0xa88454, 'para comprar'); R.till(0.9, 1); clutter(R, 1, 0.45, 'flores', f); vase(-0.8, 1, 0); vase(-0.5, 1, 0.1); }); R.at(1.2, D - 0.2, B, () => R.shelves(2.8, 2, 0.34, 4, 0x7d6242, 'madera', (y, w) => { for (let q = -w / 2 + 0.2; q < w / 2 - 0.1; q += 0.34) { const t = r.int(0, 3); if (t === 0) R.stamp(f.get('jarron'), q, y, 0, 0, 0.95); else if (t === 1) R.stamp(f.get('maceta'), q, y, 0, r.range(0, 6), 1.2); else R.cyl('pintura', r.pick([0xa35a3a, 0xc9c2b0, 0x6f8a86]), 0.08, 0.055, r.range(0.12, 0.2), q, y, 0, 16); } }));
      R.lamp(0xfff0d8, 41, 0, 3, true); R.light(0xffe8cc, 7, 1.6, 2.9, 5.2); R.light(0xffe8cc, 5, -2, 2.9, 5); clad(R, 'fondo', 'ladrillo', 0xffffff); clad(R, 'der', 'lamas', 0x8a6a48, 2.3); sign(R, k, 1.2, 2.3, D - 0.1, B, 2.4);
      // macetas colgantes
      for (const [a, z] of [[-1.6, 3.2], [0.4, 4.2], [2.4, 3.4], [-0.6, 2]]) { const y = r.range(1.95, 2.25); R.cyl('pintura', 0xa35a3a, 0.12, 0.085, 0.15, a, y, z, 20); for (let i = 0; i < 3; i++) R.geo('pintura', new THREE.CylinderGeometry(0.002, 0.002, H - y - 0.1, 4).translate(a + Math.cos(i * 2.1) * 0.06, (H + y + 0.1) / 2, z + Math.sin(i * 2.1) * 0.06), 0x8a7a5a); R.add(f.get('planta'), a, y + 0.02, z, r.range(0, 6), 0.5); }
      clerk = { x: 1.6, z: D - 0.9, h: B }; break;
    }
  }
  R.solid(clerk.x - 0.3, clerk.z - 0.3, clerk.x + 0.3, clerk.z + 0.3, 1.8); outfit(R, layout, k, door, f);
  return { room: R.finish(), clerk };
}

/** Lámpara industrial colgada del techo. */
function industrial(R: Room, f: Furniture, x: number, z: number, k: number) { R.stamp(f.get('lampara'), x, R.H - 0.01, z, 0, 0.92); R.geo('luz', new THREE.CircleGeometry(0.11, 20).rotateX(Math.PI / 2).translate(x, R.H - 1.23, z)); if (k) R.light(0xffc890, k, x, R.H - 1.4, z, 6); }
/** Tarta en su plato bajo campana de cristal. */
function dome(R: Room, f: Furniture, cake: 'tarta1' | 'tarta2', x: number, y: number) { R.cyl('pintura', 0xf4f1ea, 0.15, 0.09, 0.02, x, y, 0.04, 28); R.stamp(f.get(cake), x, y + 0.02, 0.04, 0, 0.95); R.geo('cristal', new THREE.SphereGeometry(0.14, 24, 10, 0, 7, 0, Math.PI / 2).translate(x, y + 0.02, 0.04)); }
/** Cartelito de pizarra con el precio de la fruta. */
const tag = (R: Room, n: number) => R.own('tag' + n, () => print(256, 160, (x) => { x.fillStyle = '#20241f'; x.fillRect(0, 0, 256, 160); x.fillStyle = '#f4efe0'; x.textAlign = 'center'; x.font = '400 78px Lobster'; x.fillText(['', '1,95', '2,40', '0,99', '3,20'][n], 128, 88); x.font = '400 30px Lobster'; x.fillText(pt('euros / kilo'), 128, 134); }));
/** Portada de libro. */
const cover = (R: Room, n: number) => R.own('cover' + n, () => print(256, 376, (x) => { const h = n * 47; x.fillStyle = `hsl(${h},${n % 3 ? 48 : 14}%,${n % 2 ? 30 : 74}%)`; x.fillRect(0, 0, 256, 376); x.fillStyle = `hsl(${h + 40},60%,${n % 2 ? 66 : 40}%)`; if (n % 3 === 0) { x.beginPath(); x.arc(128, 230, 74, 0, 7); x.fill(); } else if (n % 3 === 1) for (let i = 0; i < 6; i++) x.fillRect(24, 170 + i * 28, 208 - i * 30, 12); else { x.beginPath(); x.moveTo(0, 376); x.lineTo(110, 170); x.lineTo(256, 376); x.fill(); } x.fillStyle = n % 2 ? '#f6efdc' : '#1c1a18'; x.textAlign = 'center'; x.font = '400 40px "Abril Fatface"'; x.fillText(['La marea', 'El faro', 'Atlas', 'Ceniza', 'Mapas', 'Trece lunas'][n % 6], 128, 80, 216); x.font = '400 19px Overpass'; x.fillText(['R. Alcina', 'M. Ferrer', 'J. Oliver'][n % 3], 128, 118); }));
/** Pizarra con la carta. */
function board(R: Room, name: string) {
  const c = document.createElement('canvas'); c.width = 512; c.height = 640; const x = c.getContext('2d')!; x.fillStyle = '#1d2321'; x.fillRect(0, 0, 512, 640); x.fillStyle = 'rgba(255,255,255,.03)'; for (let i = 0; i < 60; i++) x.fillRect(Math.random() * 500, Math.random() * 630, 90, 8);
  x.fillStyle = '#efe9da'; x.textAlign = 'center'; x.font = '400 54px Lobster'; x.fillText(name, 256, 84, 460); x.font = '400 34px Lobster'; ['Especial del día', 'Sopa de la casa', 'Pescado de lonja', 'Arroz al horno', 'Postre casero', 'Café incluido'].forEach((l, i) => x.fillText(pt(l), 256, 170 + i * 72)); x.fillStyle = '#d9a441'; x.fillRect(150, 108, 212, 3);
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; R.frame(0.9, 1.12, 0, 1.45, 0.02, 0, t);
}
/** Televisor encendido; `i` cambia la imagen. */
export function tv(R: Room, w: number, y: number, i: number) {
  const h = w * 0.5625, c = document.createElement('canvas'); c.width = 480; c.height = 270; const x = c.getContext('2d')!, g = x.createLinearGradient(0, 0, 0, 270);
  const p = [['#a9bccb', '#cdbb9c', '#46543f'], ['#8fc4e8', '#dfeaf0', '#2f6b52'], ['#5d7f9c', '#b7c6cc', '#8a7a5e']][i % 3]; p.forEach((q, k) => g.addColorStop(k / 2, q)); x.fillStyle = g; x.fillRect(0, 0, 480, 270); x.fillStyle = 'rgba(10,14,26,.75)'; for (let a = 0, s = 7 + i; a < 480; a += 26) { s = (s * 73 + 41) % 101; x.fillRect(a, 200 - s * 0.9, 24, 270); } x.fillStyle = 'rgba(255,240,210,.9)'; x.beginPath(); x.arc(330 - i * 90, 92, 24, 0, 7); x.fill();
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; R.box('pintura', 0x0c0d0e, w + 0.03, h + 0.03, 0.045, 0, y - 0.015, 0, 0.006); R.geo(new THREE.MeshBasicMaterial({ map: t, color: new THREE.Color(1.5, 1.5, 1.5) }), new THREE.PlaneGeometry(w, h).translate(0, y + h / 2, 0.025)); R.light(0xbcd0ff, 1.2, 0, y + h / 2, 0.6, 3);
}
