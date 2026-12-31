/** Muebles escaneados o modelados (glTF Sample Assets de Khronos; autores en CREDITOS.md). Se cargan al entrar en la primera puerta. */
import * as THREE from 'three';
import { MeshoptDecoder } from 'three/addons/libs/meshopt_decoder.module.js';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { loadScans } from './room';

const NAMES = ['sofa_cuero', 'sofa_terciopelo', 'silla', 'planta', 'flores', 'nevera', 'aplique', 'zapatilla', 'radio', 'puf', 'camara',
  'silla_comedor', 'mesa_redonda', 'cruasan', 'manzana', 'limon', 'granada', 'aguacate', 'boniato', 'cebolla', 'vinos', 'cesta', 'tarta1', 'tarta2', 'maceta', 'lampara', 'reloj', 'carton', 'butaca', 'espejo', 'microondas', 'jarron', 'platanos'] as const;
export type Piece = (typeof NAMES)[number];
/** Escala para dejarlos en metros reales. */
const SCALE: Partial<Record<Piece, number>> = { radio: 18, camara: 0.21, planta: 1.35, flores: 1.7, sofa_cuero: 0.92, silla: 1.25, puf: 1.15 };
export class Furniture {
  private items = new Map<Piece, THREE.Object3D>(); private loading: Promise<void> | null = null;
  load(): Promise<void> {
    const loader = new GLTFLoader().setMeshoptDecoder(MeshoptDecoder);
    return (this.loading ??= Promise.all([loadScans(`${import.meta.env.BASE_URL}texturas/`), ...NAMES.map(async (n) => {
      const g = await loader.loadAsync(`${import.meta.env.BASE_URL}modelos/muebles/${n}.glb`); g.scene.scale.multiplyScalar(SCALE[n] ?? 1); this.items.set(n, g.scene);
    })]).then(() => {}, (e) => { this.loading = null; throw e; }));
  }
  get(n: Piece): THREE.Object3D { return this.items.get(n)!.clone(); }
}
