/**
 * Mallas lejanas: la misma pieza con menos triángulos para cuando está a más de 200 m, y con menos aún a 350 y a 1.000. Comparte vértices, colores y texturas con
 * la entera; solo cambia el índice. Lo que se pierde mide siempre menos de un píxel: a 200 m, uno son 20 cm en una pantalla de 1080 líneas; a 1.000 m, algo más de un metro.
 */
import * as THREE from 'three';
import * as Meshopt from 'three/addons/libs/meshopt_simplifier.module.js';

/** Lo que usamos del simplificador; los tipos de three no recogen la variante con atributos. */
type Simplificador = { ready: Promise<void>; supported: boolean; simplifyWithAttributes(idx: Uint32Array, pos: Float32Array, stride: number, atr: Float32Array, atrStride: number, pesos: number[], fixos: null, alvo: number, erro: number, flags: string[]): [Uint32Array, number] };
const S = Meshopt.MeshoptSimplifier as unknown as Simplificador;

/** Desde qué distancia a la caja de la malla, desvío máximo del relieve y ancho de los cantos que se descartan en el hormigón, todo en metros. */
const NIVEIS = [{ d: 200, erro: 0.17, canto: 0.16 }, { d: 350, erro: 0.3, canto: 0.21 }, { d: 1000, erro: 0.9, canto: 0.51 }];
/** De la malla entera a la más ligera. */
export type Niveis = { d: number; g: THREE.BufferGeometry }[];

export const podeAligerar = () => S.ready.then(() => S.supported, () => false);

/** Relieve: los bordes no se mueven, así que casa con el trozo de al lado esté entero o no. */
function terreno(g: THREE.BufferGeometry, ix: ArrayLike<number>, erro: number) {
  const extra = [g.attributes.normal, g.attributes.color, g.attributes.tone], n = g.attributes.position.count, W = extra.length * 3, a = new Float32Array(n * W);
  extra.forEach((e, k) => { for (let i = 0; i < n; i++) for (let c = 0; c < 3; c++) a[i * W + k * 3 + c] = e.array[i * 3 + c]; });
  return S.simplifyWithAttributes(Uint32Array.from(ix), g.attributes.position.array as Float32Array, 3, a, W, new Array(W).fill(0.5), null, 0, erro, ['ErrorAbsolute', 'LockBorder'])[0];
}
/** Hormigón: son cajas sueltas; fuera los cantos de bordillos y remates. */
function concreto(g: THREE.BufferGeometry, ix: ArrayLike<number>, canto: number) {
  const P = g.attributes.position.array, out: number[] = [], D = (a: number, b: number) => Math.hypot(P[a * 3] - P[b * 3], P[a * 3 + 1] - P[b * 3 + 1], P[a * 3 + 2] - P[b * 3 + 2]);
  for (let i = 0; i < ix.length; i += 6) { const a = ix[i]; if (ix[i + 5] !== a + 3 || Math.min(D(a, a + 1), D(a + 1, a + 2)) >= canto) for (let k = i; k < Math.min(i + 6, ix.length); k++) out.push(ix[k]); }
  return Uint32Array.from(out);
}

export function malhas(nome: string, g: THREE.BufferGeometry): Niveis | null {
  const ix = g.index, como = nome === 'terreno' ? terreno : nome === 'concrete' ? concreto : null, out: Niveis = [{ d: 0, g }]; if (!como || !ix || ix.count < 2400) return null;
  for (const { d, erro, canto } of NIVEIS) {
    const antes = out[out.length - 1].g.index!, idx = como(g, antes.array, nome === 'terreno' ? erro : canto); if (!idx.length || idx.length > antes.count * 0.85) continue;
    const q = new THREE.BufferGeometry(); for (const k in g.attributes) q.setAttribute(k, g.attributes[k]);
    q.setIndex(new THREE.BufferAttribute(g.attributes.position.count > 65535 ? idx : new Uint16Array(idx), 1)); q.boundingSphere = g.boundingSphere; out.push({ d, g: q });
  }
  if (out.length < 2) return null; g.computeBoundingBox(); return out;
}
