/** Mallas del campo, la playa y el mar. */
import * as THREE from 'three';
import { patch } from '../render/materials';
import { fbm } from './geo';
import { wooded } from './country';
import { biome, cliffs, dune, marsh, mesa, quarryAt } from './relief';
import { NX, NZ, OX, OZ, SEA, STEP, type Land } from './land';
import type { Pbr } from './textures';
import { tileNoise } from './textures';

/** Materiales fotoescaneados (Poly Haven, CC0). */
export async function photo(name: string): Promise<Pbr> {
  const L = new THREE.TextureLoader(), get = async (s: string, srgb: boolean) => { const t = await L.loadAsync(`${import.meta.env.BASE_URL}texturas/${name}_${s}.webp`); t.wrapS = t.wrapT = THREE.RepeatWrapping; t.anisotropy = 8; if (srgb) t.colorSpace = THREE.SRGBColorSpace; return t; };
  const [map, normalMap, orm] = await Promise.all([get('c', true), get('n', false), get('r', false)]); return { map, normalMap, orm };
}

const TILE = 88; // celdas de la malla por loseta
export function landMeshes(land: Land, group: THREE.Group, g: Pbr, sand: Pbr, rock: Pbr, leaves: Pbr, each: (m: THREE.Mesh) => void) {
  const mat = new THREE.MeshStandardMaterial({ map: g.map, normalMap: g.normalMap, roughness: 1, vertexColors: true, polygonOffset: true, polygonOffsetFactor: 1.5, polygonOffsetUnits: 14, normalScale: new THREE.Vector2(0.7, 0.7) });
  mat.userData.uniforms = { uSand: { value: sand.map }, uRock: { value: rock.map }, uRockN: { value: rock.normalMap }, uLeaves: { value: leaves.map } }; patch(mat, 'land');
  const { h, inland, town, road } = land, at = (i: number, j: number) => h[Math.min(NZ - 1, Math.max(0, j)) * NX + Math.min(NX - 1, Math.max(0, i))];
  for (let tj = 0; tj < NZ - 1; tj += TILE) for (let ti = 0; ti < NX - 1; ti += TILE) {
    const w = Math.min(TILE, NX - 1 - ti), d = Math.min(TILE, NZ - 1 - tj), pos: number[] = [], nor: number[] = [], uv: number[] = [], col: number[] = [], tone: number[] = [], idx: number[] = []; let any = false;
    for (let j = 0; j <= d; j++) for (let i = 0; i <= w; i++) {
      const I = ti + i, J = tj + j, k = J * NX + I, x = OX + I * STEP, z = OZ + J * STEP, y = h[k], nx = (at(I - 1, J) - at(I + 1, J)) / (2 * STEP), nz = (at(I, J - 1) - at(I, J + 1)) / (2 * STEP), l = Math.hypot(nx, 1, nz), sea = inland[k];
      pos.push(x, y, z); nor.push(nx / l, 1 / l, nz / l); uv.push(x / 3.6, -z / 3.6);
      const slope = Math.hypot(nx, nz), cl = cliffs(x, z), mud = marsh(x, z), pit = Math.max(0, Math.min(1, (1.12 - quarryAt(x, z)) * 6)), sand = dune(x, z), rocky = mesa(x, z), b = biome(x, z), wood = wooded(x, z, y, b);
      const beach = sea < 90 ? Math.max(0, Math.min(1, 1.25 - (sea - 8) / 44)) * (1 - cl) * (1 - 0.75 * mud) * Math.max(0, Math.min(1, (9 - y) / 5)) : 0, sandy = Math.max(beach, pit * (slope < 0.3 ? 0.62 : 0), Math.max(0, 1 - Math.abs(land.fresh[k] - 2) / 7) * 0.55, road[k] < 3 ? 0.4 : 0, sand.k * 1.2);
      col.push(sandy, Math.max(0, Math.min(1, (slope - 0.42) * 1.9 + Math.max(0, y - 150) * 0.005 + cl * Math.max(0, 1 - (sea - 6) / 26) + pit * (slope < 0.3 ? 0.35 : 1) + rocky * 0.75)), Math.max(0, Math.min(1, Math.max((fbm(x / 120 + 3, z / 120 + 7, 3) - 0.4) * 5 * (1 - b.pampa * 0.8), wood * 1.4, mud * 0.5))) * Math.min(1, Math.max(0, (road[k] - 6) / 16)) * (1 - sand.k));
      // tono del suelo: verde húmedo, pasto seco o tierra roja; y blanco en los Lençóis
      const red = Math.max(rocky, cl, pit, sand.k * (sand.white ? 0 : 0.8)), lush = Math.max(b.rain, b.coast * 0.8, b.pampa * 0.7, mud * 0.6); tone.push(Math.max(0, Math.min(1, 0.5 + 0.5 * lush - 0.5 * b.dry)), red, sand.white ? sand.k : 0);
    }
    for (let j = 0; j < d; j++) for (let i = 0; i < w; i++) {
      const K = (tj + j) * NX + ti + i, q = [K, K + 1, K + NX, K + NX + 1]; if (q.every((n) => town[n] === 2) || q.every((n) => inland[n] < -70)) continue; any = true;
      const a = j * (w + 1) + i, b = a + 1, c = a + w + 1, e = c + 1; if (land.flip(K)) idx.push(a, c, e, a, e, b); else idx.push(a, c, b, b, c, e);
    }
    if (!any) continue;
    const G = new THREE.BufferGeometry(); G.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); G.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3)); G.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2)); G.setAttribute('color', new THREE.Float32BufferAttribute(col, 3)); G.setAttribute('tone', new THREE.Float32BufferAttribute(tone, 3)); G.setIndex(idx); G.computeBoundingSphere();
    const m = new THREE.Mesh(G, mat); m.receiveShadow = true; m.matrixAutoUpdate = false; m.name = 'terreno'; group.add(m); each(m);
  }
}

export function seaMesh(land: Land, group: THREE.Group) {
  const N = 256, a = tileNoise(N, 6, 5, 201), data = new Uint8Array(N * N * 4), m1 = N - 1;
  for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) {
    const dx = (a[y * N + ((x - 1) & m1)] - a[y * N + ((x + 1) & m1)]) * 7, dy = (a[((y - 1) & m1) * N + x] - a[((y + 1) & m1) * N + x]) * 7, l = 1 / Math.hypot(dx, dy, 1), i = (y * N + x) * 4;
    data[i] = (dx * l * 0.5 + 0.5) * 255; data[i + 1] = (dy * l * 0.5 + 0.5) * 255; data[i + 2] = (l * 0.5 + 0.5) * 255; data[i + 3] = 255;
  }
  const W = 9600, D = 7200, t = new THREE.DataTexture(data, N, N); t.wrapS = t.wrapT = THREE.RepeatWrapping; t.magFilter = THREE.LinearFilter; t.minFilter = THREE.LinearMipmapLinearFilter; t.generateMipmaps = true; t.anisotropy = 8; t.repeat.set(W / 14.7, D / 15.3); t.needsUpdate = true;
  // r: metros hasta la orilla; g: laguna de dunas; b: charca de humedal; a: 0 donde un río o un lago tiene su propia lámina
  const c = new Uint8Array(NX * NZ * 4); for (let i = 0; i < NX * NZ; i++) { const x = OX + (i % NX) * STEP, z = OZ + Math.floor(i / NX) * STEP; c[i * 4] = Math.max(land.fresh[i] < 9 ? 110 : 0, Math.min(255, (-land.inland[i] / 90) * 255)); // en las desembocaduras no rompe el oleaje
    if (land.inland[i] > -12) { const d = dune(x, z); c[i * 4 + 1] = d.white ? Math.min(1, d.k * 2) * 255 : 0; c[i * 4 + 2] = Math.min(1, marsh(x, z) * 2) * 255; } c[i * 4 + 3] = land.inland[i] > 14 && land.fresh[i] < 9 ? 0 : 255; }
  const coast = new THREE.DataTexture(c, NX, NZ); coast.magFilter = coast.minFilter = THREE.LinearFilter; coast.needsUpdate = true;
  const mat = new THREE.MeshStandardMaterial({ color: 0x0c2a33, roughness: 0.16, metalness: 0.1, normalMap: t, normalScale: new THREE.Vector2(0.7, 0.7), polygonOffset: true, polygonOffsetFactor: 1.5, polygonOffsetUnits: 14 }); // el mismo desfase que el terreno: si no, de lejos el mar lo tapa
  mat.userData.uniforms = { uCoast: { value: coast }, uCoastRect: { value: new THREE.Vector4(OX - STEP / 2, OZ - STEP / 2, 1 / (NX * STEP), 1 / (NZ * STEP)) } }; patch(mat, 'sea');
  const m = new THREE.Mesh(new THREE.PlaneGeometry(W, D, 32, 24).rotateX(-Math.PI / 2), mat); m.position.set(2600, SEA, 2330); m.name = 'mar'; group.add(m); return t;
}
