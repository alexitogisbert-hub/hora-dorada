/**
 * Playa norte de Copacabana: une la arena del Posto 5 con el peñón, donde antes el agua tocaba el muro del paseo.
 * Todo el cambio de relieve está aquí y solo toca la ensenada de `CAIXA`. Para deshacerlo basta con quitar la llamada en `zona.ts`.
 */
import { clamp, makeRng, smoothstep } from '../../core/util';
import { fbm, inside, segDist, smooth, toWorld, type P } from '../geo';
import { FIELD, NX, NZ, OX, OZ, SEA, STEP } from '../land';
import type { CityPlan } from '../plan';
import type { Rio } from './zona';

/** Nueva orilla, de la playa actual al peñón. Las puntas quedan metidas en tierra que ya existe. */
const ORILLA: P[] = smooth([[4208, 3392], [4216.5, 3375], [4224, 3362], [4234, 3352], [4246, 3343], [4258, 3332], [4269, 3313]], false, 8);
/** La ensenada cerrada por detrás del paseo. */
const ENSEADA: P[] = [...ORILLA, [4250, 3290], [4226, 3290], [4200, 3318], [4174, 3345]];
/** Fuera de este rectángulo no se toca ni un nudo del terreno. */
const CAIXA = { x0: 4172, x1: 4290, z0: 3284, z1: 3400 };
/** Metros de la orilla a la arena llana: la misma caída que en la playa de al lado. */
const TALUDE = 19;
/** A partir de aquí el suelo deja de pintarse de arena: la ensenada se queda por debajo. */
const SO_AREIA = 20;

/** Metros hacia dentro de la nueva orilla; negativo en el agua. */
const dentro = (x: number, z: number) => { let d = 1e9; for (let i = 1; i < ORILLA.length; i++) d = Math.min(d, segDist(x, z, ORILLA[i - 1], ORILLA[i])); return inside(ENSEADA, x, z) ? d : -d; };
/** Cota a `d` metros de la orilla: cae más junto al agua y se tiende hacia el paseo; el fondo se hunde pronto, para no llenar la bahía. */
const perfil = (d: number) => { if (d < 0) return SEA + d * 0.13 - (d * d) / 200; const t = clamp(d / TALUDE, 0, 1); return SEA + (FIELD - SEA) * t * (2 - t); };

/** Sube el fondo de la ensenada. Nunca baja nada: la roca y la arena que ya asomaban se quedan como están. */
export function praiaNorte(p: CityPlan, R: Rio, abre: (trechos: Rio['orla']) => void) {
  const { h, inland } = p.land;
  for (let j = 0; j < NZ; j++) { const z = OZ + j * STEP; if (z < CAIXA.z0 || z > CAIXA.z1) continue; for (let i = 0; i < NX; i++) {
    const x = OX + i * STEP; if (x < CAIXA.x0 || x > CAIXA.x1) continue;
    const k = j * NX + i, d = dentro(x, z), y = perfil(d) + (fbm(x / 13, z / 13, 3) - 0.45) * 0.3 * smoothstep(3, 9, d) * smoothstep(TALUDE, 12, d);
    if (y > h[k]) h[k] = y;
    if (Math.min(d, SO_AREIA) > inland[k]) inland[k] = Math.min(d, SO_AREIA); // de aquí salen el color del agua, las olas y hasta dónde se puede entrar
  } }
  // el paseo se abre a la arena nueva
  const altura = (o: Rio['orla'][number]) => { const { a, b, c, d } = o.w, x = (c[0] + d[0]) / 2, z = (c[1] + d[1]) / 2, mx = (a[0] + b[0]) / 2, mz = (a[1] + b[1]) / 2, k = 2 / Math.hypot(x - mx, z - mz); return p.land.height(x + (x - mx) * k, z + (z - mz) * k); };
  const novos = R.orla.filter((o) => { const x = o.w.d[0], z = o.w.d[1]; return !o.areia && x > CAIXA.x0 && x < CAIXA.x1 && z > CAIXA.z0 && z < CAIXA.z1 && Math.abs(altura(o)) < 0.45; });
  for (const o of novos) { o.areia = true; o.w.sea = false; }
  abre(novos);
  // lo que ya estaba en el borde se asienta en la cota nueva
  const naCaixa = (q: { x: number; z: number }) => q.x > CAIXA.x0 && q.x < CAIXA.x1 && q.z > CAIXA.z0 && q.z < CAIXA.z1 && !R.calcadao(q.x, q.z);
  for (const q of [...R.barracas, ...R.cadeiras]) if (naCaixa(q)) q.y = p.land.height(q.x, q.z);
  // unas pocas sombrillas, para que no quede un vacío al lado de la zona llena
  const naAreia = (x: number, z: number) => { let m = 1e9, f = 0; for (const { w: { a, b, c, d } } of R.orla) { const ox = (c[0] + d[0]) / 2, oz = (c[1] + d[1]) / 2, ux = ox - (a[0] + b[0]) / 2, uz = oz - (a[1] + b[1]) / 2, q = Math.hypot(x - ox, z - oz); if (q < m) { m = q; f = ((x - ox) * ux + (z - oz) * uz) / Math.hypot(ux, uz); } } return f > 3; };
  const rng = makeRng(5521), novas: P[] = [];
  for (let i = 0; i < 300 && novas.length < 9; i++) {
    const x = rng.range(4196, 4254), z = rng.range(3306, 3360), d = dentro(x, z), y = p.land.height(x, z); if (d < 9 || Math.abs(y) > 0.55 || !naAreia(x, z)) continue;
    if ([...R.barracas, ...R.coqueiros].some((q) => Math.hypot(q.x - x, q.z - z) < 5.5) || R.redes.some((q) => Math.hypot(q.x - x, q.z - z) < 12)) continue;
    novas.push([x, z]); R.barracas.push({ x, z, y, r: rng.range(0, 6.28), s: rng.range(0.92, 1.08) });
    const a = Math.atan2(0.68, 0.73); for (let c = 0, n = rng.int(1, 3); c < n; c++) { const b = a + (c - (n - 1) / 2) * 0.8, [cx, cz] = toWorld({ x, z, a: b, c: Math.cos(b), s: Math.sin(b) }, 0, 1.25); R.cadeiras.push({ x: cx, z: cz, y: p.land.height(cx, cz), r: b, s: 1 }); }
  }
}
