/** Reformas de la casa: qué cuesta cada una y para qué sirve. */
import type { SaveData } from '../core/save';

export type Area = 'reforma' | 'salon' | 'cocina' | 'dormitorio';
export const HOME_COSTS = [600, 1800, 4500];
export const AREAS: { key: Area; name: string; levels: string[]; use: string[] }[] = [
  { key: 'reforma', name: 'Paredes y suelo', levels: ['Yeso con humedades y cemento', 'Pintura nueva y suelo laminado', 'Parqué de roble, color y apliques', 'Espiga, panelado de madera y molduras'], use: ['Solo se nota en la vista'] },
  { key: 'dormitorio', name: 'Dormitorio', levels: ['Un colchón en el suelo', 'Cama sencilla y mesilla', 'Cama doble y armario', 'Suite con butaca y alfombra'], use: ['Salud máxima 100', 'Salud máxima 115', 'Salud máxima 130', 'Salud máxima 150'] },
  { key: 'cocina', name: 'Cocina', levels: ['Un hornillo sobre una caja', 'Muebles básicos', 'Cocina completa con mesa', 'Isla de mármol y nevera de restaurante'], use: ['Comer en casa: +25 de salud', 'Comer en casa: +50 de salud', 'Comer en casa: +80 de salud', 'Comer en casa: salud completa'] },
  { key: 'salon', name: 'Salón', levels: ['Dos cajas y un puf', 'Sofá y mesa baja', 'Sofá de cuero y alfombra', 'Salón completo con lámpara y cuadros'], use: ['La salud se recupera sola hasta el 50 %', 'Se recupera sola hasta el 65 %', 'Se recupera sola hasta el 80 %', 'Se recupera sola del todo'] },
];
export const levelOf = (s: SaveData, a: Area) => Math.min(3, Math.max(0, s.home[AREAS.findIndex((q) => q.key === a)] ?? 0));
export const maxHealth = (s: SaveData) => [100, 115, 130, 150][levelOf(s, 'dormitorio')];
export const regenTo = (s: SaveData) => [0.5, 0.65, 0.8, 1][levelOf(s, 'salon')];
export const mealHeal = (s: SaveData) => [25, 50, 80, 999][levelOf(s, 'cocina')];
