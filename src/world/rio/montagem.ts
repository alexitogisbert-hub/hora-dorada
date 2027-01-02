/** Junta las primeras líneas de Copacabana e Ipanema: materiales propios, edificios, orla, copias sueltas y luces. `city.ts` solo llama aquí. */
import * as THREE from 'three';
import { patch } from '../../render/materials';
import { Batch, Batcher } from '../batch';
import * as Flora from '../flora';
import { SHOP_H, CURB, type PropAt } from '../plan';
import { SHOP_N, shopDoorAt, shopInfo } from '../shopfronts';
import { toWorld } from '../geo';
import type { Pbr } from '../textures';
import { erguer, jardim, solta, type Loja, type Solta } from './edificios';
import { erguerCorcovado, espalharCorcovado, materiaisCorcovado } from './corcovado';
import { C } from './fachadas';
import * as Orla from './orla';
import * as T from './texturas';
import type { Rio } from './zona';

export function materiais(): Record<string, THREE.Material> {
  const std = (p: Pbr, extra: THREE.MeshStandardMaterialParameters = {}) => new THREE.MeshStandardMaterial({ map: p.map, normalMap: p.normalMap, roughnessMap: p.orm, aoMap: p.orm, metalness: 0, roughness: 1, vertexColors: true, ...extra }), cob = T.cobogo(), nomes = T.letreiros(), ipa = T.letreirosIpanema(), pedra = T.pedra(), mapas = (p: Pbr) => ({ map: p.map, normalMap: p.normalMap, roughnessMap: p.orm, aoMap: p.orm });
  const janela = new THREE.MeshStandardMaterial({ vertexColors: true, metalness: 1, roughness: 1, envMapIntensity: 1.15 }); janela.defines = { ...janela.defines, USE_UV: '' };
  return {
    reboco: patch(std(T.reboco()), 'predio'), pastilha: patch(std(T.pastilha()), 'predio'), pedra: patch(std(pedra)),
    cobogo: patch(new THREE.MeshStandardMaterial({ map: cob.map, normalMap: cob.normalMap, alphaTest: 0.5, side: THREE.DoubleSide, roughness: 0.9, vertexColors: true })),
    janela: patch(janela, 'janela'), ondas: patch(std(T.ondas()), 'calcada'), manchas: patch(std(T.manchas()), 'calcada'),
    guarda: patch(new THREE.MeshStandardMaterial({ color: 0x7fa79c, transparent: true, opacity: 0.34, roughness: 0.05, metalness: 0.25, side: THREE.DoubleSide, depthWrite: false })),
    lona: patch(new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.92, side: THREE.DoubleSide })),
    letra: patch(new THREE.MeshStandardMaterial({ map: nomes, alphaTest: 0.35, vertexColors: true, roughness: 0.35, metalness: 0.5 })),
    letraluz: patch(new THREE.MeshStandardMaterial({ map: nomes, alphaTest: 0.35, side: THREE.DoubleSide, emissiveMap: nomes, emissive: 0xfff0d6, emissiveIntensity: 2.6, roughness: 0.5 }), 'night'),
    // Ipanema: su mosaico, su lámina de rótulos y un metal pintado liso
    malha: patch(std(T.malha()), 'calcada'), aco: patch(new THREE.MeshStandardMaterial({ vertexColors: true, side: THREE.DoubleSide, roughness: 0.45, metalness: 0.35 })),
    placa: patch(new THREE.MeshStandardMaterial({ map: ipa, alphaTest: 0.35, vertexColors: true, roughness: 0.35, metalness: 0.5 })),
    placaluz: patch(new THREE.MeshStandardMaterial({ map: ipa, alphaTest: 0.35, side: THREE.DoubleSide, emissiveMap: ipa, emissive: 0xfff0d6, emissiveIntensity: 2.6, roughness: 0.5 }), 'night'),
    rede: patch(new THREE.MeshStandardMaterial({ map: T.rede(), alphaTest: 0.4, side: THREE.DoubleSide, roughness: 0.9, vertexColors: true })),
    ...materiaisCorcovado(patch, { sabao: mapas(T.sabao()), cantaria: mapas(T.cantaria()), laje: mapas(pedra), nomes: T.letreirosCorcovado() }),
  };
}

/** Baraja de la primera línea: lo que de verdad hay a pie de playa. El número es el del atlas de escaparates. */
const NEGOCIOS = [25, 28, 29, 26, 31, 27, 33, 30, 34, 25, 35, 32, 29, 28, 31, 26, 33, 27];

/** Baraja de Ipanema: más librería, zumos y ropa de playa que bares. */
const NEGOCIOS_IPA = [32, 28, 33, 30, 35, 29, 27, 34, 25, 26, 28, 31];

/**
 * Ipanema comparte montador con Copacabana, pero en mallas aparte: así cada playa se descarta sola y ninguna cambia el alcance de la otra.
 * Con «+» el material es el mismo y la malla otra; solo comparten malla (`JUNTO`) los que no tienen distancia de corte y pesan poco, porque ahorran órdenes de dibujo. El detalle fino (`reboco+`, `metal+`) va por tramos de 100 m y solo se dibuja de cerca.
 */
const JUNTO = /^(reboco|malha|aco|shop|pastilha|pedra|janela)$/, TROCA: Record<string, string> = { letra: 'placa', letraluz: 'placaluz', lona: 'aco', gravel: 'reboco', hedge: 'grass+' };
class Vizinha extends Batcher {
  readonly finos = new Map<string, Batch>();
  constructor(private base: Batcher) { super(true); }
  override get(mat: string, x: number, z: number): Batch {
    const f = this.frame; if (mat === 'reboco+' || mat === 'metal+') { const wx = f ? f.x : x, k = String(Math.floor(wx / 100)); let b = this.finos.get(k); if (!b) this.finos.set(k, (b = new Batch())); b.f = f; return b; }
    this.base.frame = f; return this.base.get(TROCA[mat] ?? (JUNTO.test(mat) ? mat : mat + '+'), x, z);
  }
}

/** Dibuja el escaparate de un local y apunta su puerta, su luz y su relieve. */
function lojista(o: Solta): Loja {
  const W = C(0xffffff); let vez = 0;
  return (l, u0, u1, k) => {
    const q = 1 / SHOP_N, e = 0.0012, u = (k % SHOP_N) * q, v = 1 - q - Math.floor(k / SHOP_N) * q, w = u1 - u0, H = SHOP_H + CURB, s = shopInfo(k), caixao = s.sign === 'cajon', X0 = caixao ? 40 : 20, d = s.sign === 'pintado' ? 0.07 : 0.15, U = (a: number) => u + (a / 800) * q, V = (a: number) => v + (1 - a / 475) * q, Y = (a: number) => ((475 - a) / 475) * H, top = caixao ? 14 : 8;
    l.m('shop').wall(u0, 0, u1, 0, 0, H, u + e, v + e, u + q - e, v + q - e, W);
    const a = u0 + (X0 / 800) * w, b = u1 - (X0 / 800) * w, rim = new THREE.Color(s.frame).lerp(C(0x808080), 0.15); l.caixa('reboco', a, b, Y(88), Y(top), 0, d - 0.004, rim); l.m('shop').wall(a, d, b, d, Y(88), Y(top), U(X0), V(88), U(800 - X0), V(top), W);
    const nx = Math.sin(l.f.a), nz = Math.cos(l.f.a), [x, z] = l.em((u0 + u1) / 2, 0), [px, pz] = l.em(u0 + w * shopDoorAt(k), 0.75); o.lojas.push({ x, z, r: l.f.a, k, w: w / 8 }); o.portas.push({ x: px, z: pz, nx, nz, shop: k }); o.luz.push({ x: x + nx * 1.4, z: z + nz * 1.4, r: 7.5, c: ++vez % 3 ? [255, 204, 142] : [214, 230, 255], k: 0.26 });
  };
}

/** Levanta todo lo fijo y devuelve lo que se reparte como copias. */
export function levantar(R: Rio, B: Batcher): Solta {
  const o = solta(); let vez = 0;
  const loja = lojista(o); for (const d of R.predios) if (!d.ipa) erguer(B, d, o, loja, () => NEGOCIOS[vez++ % NEGOCIOS.length]);
  B.frame = null; Orla.calcadao(R, B); Orla.construcoes(R, B); B.frame = null;
  for (const f of R.quiosques) o.luz.push({ x: f.x, z: f.z, r: 11, c: [255, 206, 140], k: 0.5 }); if (R.posto) o.luz.push({ x: R.posto.x, z: R.posto.z, r: 9, c: [220, 232, 255], k: 0.25 });
  { // la otra playa: mismas herramientas, listas propias
    const V = new Vizinha(B), oi = solta(), li = lojista(oi); let n = 0; for (const d of R.ipanema.predios) erguer(V, d, oi, li, () => NEGOCIOS_IPA[n++ % NEGOCIOS_IPA.length]); for (const j of R.ipanema.jardins) jardim(V, j, oi); Orla.orlaIpanema(R, V); B.frame = null;
    for (const f of R.ipanema.candeeiros) { const [x, z] = toWorld(f, 0, -1.6), [u, w] = toWorld(f, 0, 1.3); oi.luz.push({ x, z, r: 15, c: [255, 190, 112], k: 0.5 }, { x: u, z: w, r: 10, c: [255, 196, 122], k: 0.34 }); }
    for (const f of R.ipanema.quiosques) oi.luz.push({ x: f.x, z: f.z, r: 11, c: [255, 206, 140], k: 0.5 }); oi.luz.push({ x: R.ipanema.posto.x, z: R.ipanema.posto.z, r: 9, c: [220, 232, 255], k: 0.25 });
    const [jx] = R.orla[0].w.a; for (const q of oi.luz) q.r = Math.min(q.r, Math.max(2, jx - 0.5 - q.x)); // ninguna luz de aquí pasa la junta con Copacabana
    o.lojas.push(...oi.lojas); o.portas.push(...oi.portas); o.luz.push(...oi.luz); o.ipanema = { o: oi, finos: [...V.finos.values()].map((b) => b.geometry()) };
  }
  erguerCorcovado(R.corcovado, B);
  return o;
}

type Espalha = (l: PropAt[], g: THREE.BufferGeometry, mat: 'liso' | 'kit' | 'folha' | 'lona', far: number, sombra?: boolean, tints?: number[], size?: number) => void;
const LONAS = [0xd8432f, 0xf1c232, 0x1f7f8e, 0x2f8f5b, 0xe9772b, 0x2c5fa8, 0xf0ede4, 0xc93a6b];
interface Kit { dish: THREE.BufferGeometry; solar: THREE.BufferGeometry; banco: THREE.BufferGeometry }
/** Las copias: sombrillas, sillas, mesas, aparatos de aire, plantas de terraza y lo que vive en las azoteas. */
export function copias(R: Rio, o: Solta, put: Espalha, kit: Kit) {
  espalhar(R, o, LONAS, put, kit); espalharCorcovado(R.corcovado, put); const I = o.ipanema; if (!I) return; espalhar(R.ipanema, I.o, LONAS_IPA, put, kit, 0.5, 100); // desde Copacabana no se distingue: se corta antes y por tramos
  const um = { x: 0, z: 0, y: 0, r: 0, s: 1 }; for (const g of I.finos) put([um], g, 'liso', 100, true, undefined, 400);
  put(I.o.matas, Flora.shrub(2303, 0.55, 0.85, 0.5, 18, 1), 'folha', 100, true, undefined, 100); put(R.ipanema.restinga, Flora.shrub(2304, 0.95, 0.42, 0.9, 16, 2), 'folha', 110, false, undefined, 100);
}
const LONAS_IPA = [0x1e6f8a, 0xd9762b, 0xf0ede4, 0xe2b23a, 0x2b3a38, 0x7c9a5b];
function espalhar(P: Pick<Rio, 'barracas' | 'cadeiras' | 'mesas' | 'bancos'>, o: Solta, LONAS: number[], put: Espalha, kit: Kit, k = 1, lote = 400) {
  const cor = (l: PropAt[], cores: number[]) => l.map((a, i) => ({ ...a, c: a.c ?? cores[(i * 5 + Math.floor(a.x)) % cores.length] })), sem = (l: PropAt[]) => l.map((a) => ({ ...a, c: undefined }));
  const b = Orla.barraca(), c = Orla.cadeira(), m = Orla.mesa(); put(cor(P.barracas, LONAS), b.lona, 'lona', 420, true, undefined, 400); put(sem(P.barracas), b.resto, 'lona', 420, true, undefined, 400); put(cor(P.cadeiras, LONAS), c.lona, 'lona', 200 * k, true, undefined, 400); put(sem(P.cadeiras), c.resto, 'lona', 200 * k, true, undefined, 400);
  put(cor(P.mesas, [0xe5b52c, 0xc8392b]), m.lona, 'lona', 300 * k, true, undefined, 48 / k); put(sem(P.mesas), m.resto, 'lona', 300 * k, true, undefined, 48 / k); put(P.bancos, kit.banco, 'liso', 180 * k, true, undefined, 400);
  put(o.acs, Orla.arCondicionado(), 'liso', 190 * k, true, [0xffffff, 0xe9e2d2, 0xd6d8d6], lote); put(o.antenas, Orla.antena(), 'liso', 320 * k, false, undefined, 400); put(o.pratos, kit.dish, 'kit', 260 * k, true, undefined, 400); put(o.solar, kit.solar, 'kit', 260 * k, true, undefined, 400);
  put(o.plantas, Flora.shrub(2301, 0.42, 1.05, 0.28, 20, 1, 0.3), 'folha', 210 * k, true, undefined, lote); put(o.folhagem, Flora.shrub(2302, 0.62, 0.5, 0.16, 16, 2, 0.05), 'folha', 260 * k, true, undefined, lote);
}
