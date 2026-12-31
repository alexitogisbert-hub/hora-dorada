/** Carga de los modelos de public/modelos (procedencia y licencias en CREDITOS.md). */
import * as THREE from 'three';
import { MeshoptDecoder } from 'three/addons/libs/meshopt_decoder.module.js';
import { GLTFLoader, type GLTF } from 'three/addons/loaders/GLTFLoader.js';

import { loadMotion, type MotionDB } from '../entities/motion';

const loader = new GLTFLoader().setMeshoptDecoder(MeshoptDecoder);
export const PEOPLE = ['p01', 'p02', 'p03', 'p04', 'p05', 'p06', 'p07', 'p08', 'p09', 'p10', 'p11'];
/** Agentes: hombre y mujer. */
const OFFICERS = ['agente_m', 'agente_f'];
/** p01 a p06 usan las animaciones de mujer. */
const WOMEN = 6;
/** Acciones que también necesita la gente de la calle. */
const STREET = ['golpe1', 'golpe2', 'recibir', 'levantar_a', 'levantar_b'];

export interface Rig { scene: THREE.Object3D; clips: Map<string, THREE.AnimationClip>; motion: MotionDB }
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

/** Ajusta la altura de la cadera de los clips a cada esqueleto: así los pies tocan el suelo. */
function rigOf(g: GLTF, anim: GLTF, acts: GLTF, only: string[] | null, motion: MotionDB): Rig {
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
    mat.envMapIntensity = 0.8;
  });
  return { scene: g.scene, clips, motion };
}

export async function loadModels(): Promise<Models> {
  const get = (n: string) => loader.loadAsync(`${import.meta.env.BASE_URL}modelos/${n}.glb`);
  const moves = Promise.all(['m', 'f'].map((s) => loadMotion(`${import.meta.env.BASE_URL}modelos/mov_${s}.bin`)));
  const [car, am, af, acts, player, om, of, ...people] = await Promise.all(['deportivo', 'anim_m', 'anim_f', 'acciones', 'protagonista', ...OFFICERS, ...PEOPLE].map(get));
  const [mm, mf] = await moves, parts = new Map<string, THREE.BufferGeometry>();
  car.scene.updateMatrixWorld(true);
  car.scene.traverse((o) => { const m = o as THREE.Mesh; if (m.isMesh) parts.set((m.material as THREE.Material).name, bake(m)); });
  return { car: parts, player: rigOf(player, am, acts, null, mm), people: people.map((g, i) => rigOf(g, i < WOMEN ? af : am, acts, STREET, i < WOMEN ? mf : mm)), officers: [rigOf(om, am, acts, STREET, mm), rigOf(of, af, acts, STREET, mf)] };
}
