/** Partida guardada en localStorage. */
export interface SaveData {
  money: number;
  engine: number;
  accel: number;
  grip: number;
  color: number;
  neon: number;
  cases: number[];
  deliveries: number;
  radarBest: number[];
  radarTarget: number[];
  driftBest: number[];
  bestChain: number;
  volume: number;
  quality: 'auto' | 'alta' | 'media' | 'baja';
  showHelp: boolean;
  weather: 'variable' | 'despejado' | 'lluvia';
  /** Reformas de la casa (0 a 3), en el orden de AREAS. */
  home: number[];
  /** Compras que aparecen en casa. */
  extras: string[];
  jacket: number;
  trousers: number;
  shoes: number;
}
const KEY = 'hora-dorada-v1';
export const freshSave = (): SaveData => ({
  money: 0, engine: 0, accel: 0, grip: 0, color: 0, neon: 0, cases: [], deliveries: 0,
  radarBest: [], radarTarget: [], driftBest: [], bestChain: 0, volume: 0.7, quality: 'auto', showHelp: true, weather: 'variable',
  home: [0, 0, 0, 0], extras: [], jacket: 0, trousers: 0, shoes: 0,
});
export function loadSave(): SaveData {
  const d = freshSave();
  try {
    const raw = JSON.parse(localStorage.getItem(KEY) ?? '{}');
    // solo se aceptan campos conocidos y del tipo esperado
    for (const k of Object.keys(d) as (keyof SaveData)[]) if (typeof raw[k] === typeof d[k] && Array.isArray(raw[k]) === Array.isArray(d[k])) (d as unknown as Record<string, unknown>)[k] = raw[k];
  } catch { /* partida corrupta o almacenamiento bloqueado: empezar de cero */ }
  return d;
}
export function writeSave(d: SaveData) {
  try { localStorage.setItem(KEY, JSON.stringify(d)); } catch { /* sin almacenamiento */ }
}
