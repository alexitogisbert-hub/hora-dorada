/** Carga de los modelos de public/modelos (procedencia y licencias en CREDITOS.md). */
import * as THREE from 'three';
import { MeshoptDecoder } from 'three/addons/libs/meshopt_decoder.module.js';
import { MeshoptSimplifier } from 'three/addons/libs/meshopt_simplifier.module.js';
import { GLTFLoader, type GLTF } from 'three/addons/loaders/GLTFLoader.js';

import { patch } from '../render/materials';
import { refine } from './refine';
import { loadMotion, type MotionDB } from '../entities/motion';

const loader = new GLTFLoader().setMeshoptDecoder(MeshoptDecoder);
export const PEOPLE = ['p01', 'p02', 'p03', 'p04', 'p05', 'p06', 'p07', 'p08', 'p09', 'p10', 'p11', 'p12'];
/** Agentes: hombre y mujer. */
const OFFICERS = ['agente_m', 'agente_f'];
/** p01 a p06 usan las animaciones de mujer. */
const WOMEN = 6;
/** Acciones que también necesita la gente de la calle. */
const STREET = ['golpe1', 'golpe2', 'recibir', 'levantar_a', 'levantar_b'];

/** Prendas que cambian de color de una persona a otra: altura del bajo (parte del cuerpo, 0..1), brillo de la tela original y colores. */
interface Wardrobe { hem: number; gain: number; colors: number[] }
const WARDROBE: Record<string, Wardrobe> = {
  p02: { hem: 0.61, gain: 2.6, colors: [0x9c3b34, 0x2b3a55, 0xc9b48e, 0x3d5a4a, 0x1c1d20] },
  p04: { hem: 0.6, gain: 3.2, colors: [0xb5483c, 0xd8d2c4, 0x35507a, 0xc08a2e, 0x24262a] },
  p05: { hem: 0.6, gain: 2.0, colors: [0x23262b, 0x7c2f3a, 0x4d6a66, 0xc7bfae] },
  p09: { hem: 0.575, gain: 26, colors: [0x5e2326, 0x35513f, 0xb9b2a2, 0x2f4668] },
  p10: { hem: 0.58, gain: 5, colors: [0x24262a, 0xa8a294, 0x7a2f2a, 0x41584a, 0x8a6f3e] },
  p12: { hem: 0.572, gain: 24, colors: [0x5a6068, 0x2a3850, 0x4c5a3c, 0x6d2a2c, 0xa39a88] },
};
export interface Rig { wear?: Wardrobe & { y0: number; y1: number }; scene: THREE.Object3D; clips: Map<string, THREE.AnimationClip>; motion: MotionDB }
export interface Models { car: Map<string, THREE.BufferGeometry>; player: Rig; people: Rig[]; officers: Rig[] }

/** Deshace la cuantización del archivo para poder transformar la malla y usar sus coordenadas en los sombreadores. */
function bake(m: THREE.Mesh): THREE.BufferGeometry {
  const g = new THREE.BufferGeometry(), src = m.geometry;
  for (const k of ['position', 'normal', 'color']) {
    const a = src.getAttribute(k); if (!a) continue;
    const f = new Float32Array(a.count * 3);
    for (let i = 0; i < a.count; i++) { f[i * 3] = a.getX(i); f[i * 3 + 1] = a.getY(i); f[i * 3 + 2] = a.getZ(i); }
    g.setAttribute(k, new THREE.BufferAttribute(f, 3));
  }
  g.setAttribute('uv', new THREE.BufferAttribute(new Float32Array(src.getAttribute('position').count * 2), 2));
  if (src.index) g.setIndex(src.index.clone());
  return g.applyMatrix4(m.matrixWorld);
}

/** La misma malla con un tercio de los triángulos, para quien anda lejos: comparte vértices, pesos y textura; solo cambia el índice. */
export const LONGE = new WeakMap<THREE.BufferGeometry, THREE.BufferGeometry>();
function aligera(g: THREE.BufferGeometry) {
  const p = g.getAttribute('position'), f = new Float32Array(p.count * 3); if (!g.index || !MeshoptSimplifier.supported) return;
  for (let i = 0; i < p.count; i++) { f[i * 3] = p.getX(i); f[i * 3 + 1] = p.getY(i); f[i * 3 + 2] = p.getZ(i); }
  const [idx] = MeshoptSimplifier.simplify(new Uint32Array(g.index.array), f, 3, Math.floor(g.index.count / 9) * 3, 0.03), q = new THREE.BufferGeometry();
  for (const k in g.attributes) q.setAttribute(k, g.attributes[k]); q.setIndex(p.count > 65535 ? new THREE.BufferAttribute(idx, 1) : new THREE.BufferAttribute(new Uint16Array(idx), 1)); LONGE.set(g, q);
}

/** Ajusta la altura de la cadera de los clips a cada esqueleto: así los pies tocan el suelo. */
function rigOf(g: GLTF, anim: GLTF, acts: GLTF, only: string[] | null, motion: MotionDB, own = false): Rig {
  let hip = 0;
  g.scene.updateMatrixWorld(true);
  g.scene.traverse((o) => { if (o.name === 'Bip01') hip = o.position.y; });
  const clips = new Map<string, THREE.AnimationClip>();
  for (const c of [...anim.animations, ...acts.animations.filter((a) => !only || only.includes(a.name))]) {
    const k = c.clone(); let ref = 1;
    k.tracks = k.tracks.filter((t) => !t.name.startsWith('MotionExtraction'));
    const still = anim.animations.find((a) => a.name === 'quieto')!.tracks.find((t) => t.name === 'Bip01.position');
    // las acciones se adaptaron sobre un cuerpo con la cadera a 89,5 cm
    ref = acts.animations.includes(c) ? 89.5 : still ? still.values[1] : 1;
    for (const t of k.tracks) if (t.name === 'Bip01.position') { t.values = t.values.slice(); for (let i = 1; i < t.values.length; i += 3) t.values[i] *= hip / ref; }
    clips.set(c.name, k);
  }
  g.scene.traverse((o) => {
    const m = o as THREE.SkinnedMesh; if (!m.isMesh) return;
    const mat = m.material as THREE.MeshStandardMaterial, hair = mat.name === 'opacity' || mat.name === 'glasses';
    m.frustumCulled = false; m.castShadow = !hair; m.receiveShadow = true;
    mat.envMapIntensity = 0.8; mat.name ||= 'body';
    if (own && m.isSkinnedMesh && !hair) refine(m); // el protagonista siempre está cerca de la cámara
    if (!own && m.isSkinnedMesh && !hair) aligera(m.geometry);
    if (mat.name === 'opacity') { mat.alphaToCoverage = true; mat.alphaTest = 0.32; patch(mat, 'pelo'); }
    else if (mat.name === 'head') patch(mat, 'piel');
    else if (mat.name !== 'glasses' && !own) { mat.userData.uniforms = { uTint: { value: new THREE.Vector4(1, 1, 1, 0) }, uHem: { value: new THREE.Vector4(9, 9, 1, 0) } }; patch(mat, 'tela'); }
  });
  return { scene: g.scene, clips, motion };
}

function wear(r: Rig, w?: Wardrobe): Rig {
  if (w) r.scene.traverse((o) => { const m = o as THREE.SkinnedMesh; if (m.isMesh && (m.material as THREE.Material).name === 'body') { m.geometry.computeBoundingBox(); const b = m.geometry.boundingBox!; r.wear = { ...w, y0: b.min.z, y1: b.max.z }; } });
  return r;
}
/** Copia de una persona con la prenda en el color número `i`; el 0 es el original. */
export function dress(scene: THREE.Object3D, w: Rig['wear'], i: number) {
  const c = w && i % (w.colors.length + 1) ? new THREE.Color(w.colors[(i % (w.colors.length + 1)) - 1]) : null; if (!w || !c) return;
  scene.traverse((o) => { const m = o as THREE.Mesh, old = m.material as THREE.Material; if (!m.isMesh || old.name !== 'body') return;
    const n = old.clone(); n.userData = { uniforms: { uTint: { value: new THREE.Vector4(c.r, c.g, c.b, 1) }, uHem: { value: new THREE.Vector4(w.y0 + (w.y1 - w.y0) * w.hem, 1e3, w.gain, 0) } } }; m.material = patch(n, 'tela'); });
}

export async function loadModels(): Promise<Models> {
  const get = (n: string) => loader.loadAsync(`${import.meta.env.BASE_URL}modelos/${n}.glb`);
  if (MeshoptSimplifier.supported) await MeshoptSimplifier.ready;
  const moves = Promise.all(['m', 'f'].map((s) => loadMotion(`${import.meta.env.BASE_URL}modelos/mov_${s}.bin`)));
  const [car, am, af, acts, player, om, of, ...people] = await Promise.all(['deportivo', 'anim_m', 'anim_f', 'acciones', 'protagonista', ...OFFICERS, ...PEOPLE].map(get));
  const [mm, mf] = await moves, parts = new Map<string, THREE.BufferGeometry>();
  car.scene.updateMatrixWorld(true);
  car.scene.traverse((o) => { const m = o as THREE.Mesh; if (m.isMesh) parts.set((m.material as THREE.Material).name, bake(m)); });
  return { car: parts, player: rigOf(player, am, acts, null, mm, true), people: people.map((g, i) => wear(rigOf(g, i < WOMEN ? af : am, acts, STREET, i < WOMEN ? mf : mm), WARDROBE[PEOPLE[i]])), officers: [rigOf(om, am, acts, STREET, mm), rigOf(of, af, acts, STREET, mf)] };
}
