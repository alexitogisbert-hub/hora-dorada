/// <reference types="vite/client" />
declare module 'three/addons/libs/meshopt_simplifier.module.js' { export const MeshoptSimplifier: { supported: boolean; ready: Promise<void>; simplify(idx: Uint32Array, pos: Float32Array, stride: number, target: number, error: number): [Uint32Array, number] }; }
