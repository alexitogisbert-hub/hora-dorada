/** Catálogo de mejoras y su efecto en la física. */
import type { SaveData } from '../core/save';
import type { CarTuning } from '../entities/carPhysics';

export type UpgradeKey = 'engine' | 'accel' | 'grip';
export const COSTS = [400, 900, 1900, 3800, 7000];
export const MAX_LEVEL = COSTS.length;
/** Descuento por comprar en el taller en lugar de con la tecla G. */
export const WORKSHOP_DISCOUNT = 0.25;

export const UPGRADES: { key: UpgradeKey; name: string; desc: string; stat: (l: number) => string }[] = [
  { key: 'engine', name: 'Velocidad punta', desc: 'Motor y desarrollos', stat: (l) => `${Math.round(top(l) * 3.38)} km/h` },
  { key: 'accel', name: 'Aceleración', desc: 'Turbo y peso', stat: (l) => `${(acc(l) / 9.81).toFixed(2)} g` },
  { key: 'grip', name: 'Agarre', desc: 'Neumáticos y chasis', stat: (l) => `${(1.28 * grip(l)).toFixed(2)} g` },
];
const top = (l: number) => 52 + l * 6.6;
const acc = (l: number) => 7.2 + l * 0.9;
const grip = (l: number) => 1 + l * 0.075;

export const COLORS: { name: string; hex: number; metal: number; rough: number }[] = [
  { name: 'Rojo sangre', hex: 0x9c0a12, metal: 0.35, rough: 0.42 }, { name: 'Naranja ocaso', hex: 0xd6520c, metal: 0.5, rough: 0.32 },
  { name: 'Amarillo', hex: 0xd9a406, metal: 0.4, rough: 0.35 }, { name: 'Verde británico', hex: 0x0d3b27, metal: 0.6, rough: 0.3 },
  { name: 'Azul eléctrico', hex: 0x0b3fae, metal: 0.65, rough: 0.28 }, { name: 'Morado', hex: 0x47157a, metal: 0.65, rough: 0.28 },
  { name: 'Blanco perla', hex: 0xe6e4dd, metal: 0.2, rough: 0.35 }, { name: 'Negro', hex: 0x08090b, metal: 0.5, rough: 0.25 },
];
export const COLOR_COST = 150;
export const NEONS: { name: string; hex: number }[] = [
  { name: 'Sin neón', hex: 0 }, { name: 'Cian', hex: 0x18d8ff }, { name: 'Magenta', hex: 0xff2bd0 }, { name: 'Verde', hex: 0x2bff6a },
  { name: 'Violeta', hex: 0x7a3cff }, { name: 'Ámbar', hex: 0xff8a1f }, { name: 'Rojo', hex: 0xff2020 },
];
export const NEON_COST = 600;

export const tuningOf = (s: SaveData): CarTuning => ({ topSpeed: top(s.engine), accel: acc(s.accel), grip: grip(s.grip) });
