/** Junta el piloto de Copacabana: materiales propios, edificios, orla, copias sueltas y luces. `city.ts` solo llama aquí. */
import * as THREE from 'three';
import { patch } from '../../render/materials';
import type { Batcher } from '../batch';
import * as Flora from '../flora';
import { SHOP_H, CURB, type PropAt } from '../plan';
import { SHOP_N, shopDoorAt, shopInfo } from '../shopfronts';
import type { Pbr } from '../textures';
import { erguer, solta, type Loja, type Solta } from './edificios';
import { C } from './fachadas';
import * as Orla from './orla';
import * as T from './texturas';
import type { Rio } from './zona';

export function materiais(): Record<string, THREE.Material> {
  const std = (p: Pbr, extra: THREE.MeshStandardMaterialParameters = {}) => new THREE.MeshStandardMaterial({ map: p.map, normalMap: p.normalMap, roughnessMap: p.orm, aoMap: p.orm, metalness: 0, roughness: 1, vertexColors: true, ...extra }), cob = T.cobogo(), nomes = T.letreiros();
  const janela = new THREE.MeshStandardMaterial({ vertexColors: true, metalness: 1, roughness: 1, envMapIntensity: 1.15 }); janela.defines = { ...janela.defines, USE_UV: '' };
  return {
    reboco: patch(std(T.reboco()), 'predio'), pastilha: patch(std(T.pastilha()), 'predio'), pedra: patch(std(T.pedra())),
    cobogo: patch(new THREE.MeshStandardMaterial({ map: cob.map, normalMap: cob.normalMap, alphaTest: 0.5, side: THREE.DoubleSide, roughness: 0.9, vertexColors: true })),
    janela: patch(janela, 'janela'), ondas: patch(std(T.ondas()), 'calcada'), manchas: patch(std(T.manchas()), 'calcada'),
    guarda: patch(new THREE.MeshStandardMaterial({ color: 0x7fa79c, transparent: true, opacity: 0.34, roughness: 0.05, metalness: 0.25, side: THREE.DoubleSide, depthWrite: false })),
    lona: patch(new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.92, side: THREE.DoubleSide })),
    letra: patch(new THREE.MeshStandardMaterial({ map: nomes, alphaTest: 0.35, vertexColors: true, roughness: 0.35, metalness: 0.5 })),
    letraluz: patch(new THREE.MeshStandardMaterial({ map: nomes, alphaTest: 0.35, side: THREE.DoubleSide, emissiveMap: nomes, emissive: 0xfff0d6, emissiveIntensity: 2.6, roughness: 0.5 }), 'night'),
    rede: patch(new THREE.MeshStandardMaterial({ map: T.rede(), alphaTest: 0.4, side: THREE.DoubleSide, roughness: 0.9, vertexColors: true })),
  };
}

/** Baraja de la primera línea: lo que de verdad hay a pie de playa. El número es el del atlas de escaparates. */
const NEGOCIOS = [25, 28, 29, 26, 31, 27, 33, 30, 34, 25, 35, 32, 29, 28, 31, 26, 33, 27];

/** Levanta todo lo fijo y devuelve lo que se reparte como copias. */
export function levantar(R: Rio, B: Batcher): Solta {
  const o = solta(), W = C(0xffffff); let vez = 0;
  const loja: Loja = (l, u0, u1, k) => {
    const q = 1 / SHOP_N, e = 0.0012, u = (k % SHOP_N) * q, v = 1 - q - Math.floor(k / SHOP_N) * q, w = u1 - u0, H = SHOP_H + CURB, s = shopInfo(k), caixao = s.sign === 'cajon', X0 = caixao ? 40 : 20, d = s.sign === 'pintado' ? 0.07 : 0.15, U = (a: number) => u + (a / 800) * q, V = (a: number) => v + (1 - a / 475) * q, Y = (a: number) => ((475 - a) / 475) * H, top = caixao ? 14 : 8;
    l.m('shop').wall(u0, 0, u1, 0, 0, H, u + e, v + e, u + q - e, v + q - e, W);
    const a = u0 + (X0 / 800) * w, b = u1 - (X0 / 800) * w, rim = new THREE.Color(s.frame).lerp(C(0x808080), 0.15); l.caixa('reboco', a, b, Y(88), Y(top), 0, d - 0.004, rim); l.m('shop').wall(a, d, b, d, Y(88), Y(top), U(X0), V(88), U(800 - X0), V(top), W);
    const nx = Math.sin(l.f.a), nz = Math.cos(l.f.a), [x, z] = l.em((u0 + u1) / 2, 0), [px, pz] = l.em(u0 + w * shopDoorAt(k), 0.75); o.lojas.push({ x, z, r: l.f.a, k, w: w / 8 }); o.portas.push({ x: px, z: pz, nx, nz, shop: k }); o.luz.push({ x: x + nx * 1.4, z: z + nz * 1.4, r: 7.5, c: vez % 3 ? [255, 204, 142] : [214, 230, 255], k: 0.26 });
  };
  for (const d of R.predios) erguer(B, d, o, loja, () => NEGOCIOS[vez++ % NEGOCIOS.length]);
  B.frame = null; Orla.calcadao(R, B); Orla.construcoes(R, B); B.frame = null;
  for (const f of R.quiosques) o.luz.push({ x: f.x, z: f.z, r: 11, c: [255, 206, 140], k: 0.5 }); if (R.posto) o.luz.push({ x: R.posto.x, z: R.posto.z, r: 9, c: [220, 232, 255], k: 0.25 });
  return o;
}

type Espalha = (l: PropAt[], g: THREE.BufferGeometry, mat: 'liso' | 'kit' | 'folha' | 'lona', far: number, sombra?: boolean, tints?: number[], size?: number) => void;
const LONAS = [0xd8432f, 0xf1c232, 0x1f7f8e, 0x2f8f5b, 0xe9772b, 0x2c5fa8, 0xf0ede4, 0xc93a6b];
/** Las copias: sombrillas, sillas, mesas, aparatos de aire, plantas de terraza y lo que vive en las azoteas. */
export function copias(R: Rio, o: Solta, put: Espalha, kit: { dish: THREE.BufferGeometry; solar: THREE.BufferGeometry; banco: THREE.BufferGeometry }) {
  const cor = (l: PropAt[], cores: number[]) => l.map((a, i) => ({ ...a, c: a.c ?? cores[(i * 5 + Math.floor(a.x)) % cores.length] })), sem = (l: PropAt[]) => l.map((a) => ({ ...a, c: undefined }));
  const b = Orla.barraca(), c = Orla.cadeira(), m = Orla.mesa(); put(cor(R.barracas, LONAS), b.lona, 'lona', 420, true, undefined, 400); put(sem(R.barracas), b.resto, 'lona', 420, true, undefined, 400); put(cor(R.cadeiras, LONAS), c.lona, 'lona', 200, true, undefined, 400); put(sem(R.cadeiras), c.resto, 'lona', 200, true, undefined, 400);
  put(cor(R.mesas, [0xe5b52c, 0xc8392b]), m.lona, 'lona', 300, true, undefined, 400); put(sem(R.mesas), m.resto, 'lona', 300, true, undefined, 400); put(R.bancos, kit.banco, 'liso', 180, true, undefined, 400);
  put(o.acs, Orla.arCondicionado(), 'liso', 190, true, [0xffffff, 0xe9e2d2, 0xd6d8d6], 400); put(o.antenas, Orla.antena(), 'liso', 320, false, undefined, 400); put(o.pratos, kit.dish, 'kit', 260, true, undefined, 400); put(o.solar, kit.solar, 'kit', 260, true, undefined, 400);
  put(o.plantas, Flora.shrub(2301, 0.42, 1.05, 0.28, 20, 1, 0.3), 'folha', 210, true, undefined, 400); put(o.folhagem, Flora.shrub(2302, 0.62, 0.5, 0.16, 16, 2, 0.05), 'folha', 260, true, undefined, 400);
}
