/** Qué se puede comprar en cada local. Los que no están aquí tienen la puerta cerrada. */
import type { SaveData } from '../core/save';

export type Extra = 'tele' | 'plantas' | 'libros' | 'radio' | 'camara' | 'flores';
export interface Item { id: string; name: string; desc: string; price: number; heal?: number; extra?: Extra; jacket?: number; trousers?: number; shoes?: boolean }
export type Layout = 'bar' | 'farmacia' | 'comida' | 'libros' | 'ropa' | 'zapatos' | 'aparatos' | 'flores';
export interface Shop { layout: Layout; note: string; /** Panel en portugués. */ pt?: boolean; items: Item[] }

/** Ropa: color y fuerza del tinte sobre la prenda original. */
export const JACKETS: { name: string; hex: number }[] = [{ name: 'Vaquera azul', hex: -1 }, { name: 'Vaquera negra', hex: 0x16171a }, { name: 'Granate', hex: 0x5a1218 }, { name: 'Verde oliva', hex: 0x3f4426 }, { name: 'Camel', hex: 0x8a5a2c }, { name: 'Gris claro', hex: 0x8d9092 }];
export const TROUSERS: { name: string; hex: number }[] = [{ name: 'Vaquero lavado', hex: -1 }, { name: 'Vaquero oscuro', hex: 0x18233a }, { name: 'Negro', hex: 0x141416 }, { name: 'Caqui', hex: 0x8c7850 }, { name: 'Gris', hex: 0x55585c }];
const JACKET_COST = 90, TROUSERS_COST = 70;

const food = (...l: [string, number, number][]): Item[] => l.map(([name, price, heal]) => ({ id: name, name, desc: `Recupera ${heal} de salud`, price, heal }));
/** Negocios de Río: carta y género en portugués. */
const comida = (...l: [string, number, number][]): Item[] => l.map(([name, price, heal]) => ({ id: name, name, desc: `Recupera ${heal} de saúde`, price, heal }));
const CALCAS = ['Jeans claro', 'Jeans escuro', 'Preta', 'Cáqui', 'Cinza'];
/** El número es el del local en el atlas de escaparates. */
export const SHOPS: Record<number, Shop> = {
  0: { layout: 'bar', note: 'Cocina abierta todo el día.', items: food(['Tapa de tortilla', 4, 18], ['Bocadillo de lomo', 7, 36], ['Menú del día', 13, 80]) },
  1: { layout: 'farmacia', note: 'Lo más rápido para recuperarse del todo.', items: food(['Tiritas y yodo', 6, 30], ['Botiquín completo', 22, 200]) },
  2: { layout: 'comida', note: 'Fruta del día.', items: food(['Manzana', 1, 6], ['Zumo de naranja', 4, 20], ['Macedonia grande', 6, 32]) },
  3: { layout: 'comida', note: 'Recién hecho.', items: food(['Ensaimada', 2, 10], ['Empanadilla de atún', 4, 22], ['Coca salada', 9, 48]) },
  6: { layout: 'libros', note: 'Lo que compres aquí aparece en el salón de casa.', items: [{ id: 'libros', name: 'Lote de libros con estantería', desc: 'Para el salón', price: 260, extra: 'libros' }, { id: 'camara', name: 'Cámara antigua con trípode', desc: 'De un anticuario, para el salón', price: 340, extra: 'camara' }] },
  9: { layout: 'bar', note: 'Desayunos hasta tarde.', items: food(['Café con leche', 2, 8], ['Tostada con tomate', 4, 20], ['Desayuno completo', 9, 45]) },
  10: { layout: 'ropa', note: 'Cazadoras. Las cambias aquí mismo.', items: JACKETS.map((j, i) => ({ id: 'j' + i, name: j.name, desc: i ? 'Cazadora' : 'La que llevabas', price: i ? JACKET_COST : 0, jacket: i })) },
  12: { layout: 'bar', note: 'Vinos y embutidos de la zona.', items: food(['Aceitunas aliñadas', 3, 14], ['Tabla de quesos', 11, 55]) },
  14: { layout: 'bar', note: 'Para comer aquí o para llevar.', items: food(['Dürüm de pollo', 6, 36], ['Plato mixto', 11, 65]) },
  15: { layout: 'flores', note: 'Lo que compres aquí aparece en casa.', items: [{ id: 'flores', name: 'Jarrón de flores', desc: 'Para la mesa', price: 35, extra: 'flores' }, { id: 'plantas', name: 'Plantas grandes', desc: 'Dos macetas para el salón y el dormitorio', price: 140, extra: 'plantas' }] },
  18: { layout: 'zapatos', note: 'Calzado para andar mucho.', items: [{ id: 'shoes', name: 'Zapatillas de correr', desc: 'Corres un 8 % más rápido, para siempre', price: 220, shoes: true }] },
  20: { layout: 'aparatos', note: 'Entrega en casa incluida.', items: [{ id: 'tele', name: 'Televisor de 55 pulgadas', desc: 'Para el salón', price: 650, extra: 'tele' }, { id: 'radio', name: 'Radio portátil', desc: 'Para la cocina', price: 80, extra: 'radio' }] },
  21: { layout: 'bar', note: 'Cocina hasta medianoche.', items: food(['Rollitos', 4, 18], ['Arroz tres delicias', 7, 40], ['Menú para dos', 16, 100]) },
  23: { layout: 'ropa', note: 'Pantalones a medida.', items: TROUSERS.map((j, i) => ({ id: 't' + i, name: j.name, desc: i ? 'Pantalón' : 'El que llevabas', price: i ? TROUSERS_COST : 0, trousers: i })) },
  24: { layout: 'bar', note: 'Cocina casera.', items: food(['Lentejas', 8, 46], ['Ración de paella', 12, 75]) },
  25: { layout: 'bar', note: 'Chope gelado e petiscos feitos na hora.', pt: true, items: comida(['Bolinho de bacalhau', 4, 18], ['Pastel de camarão', 6, 32], ['Prato feito', 12, 80]) },
  26: { layout: 'farmacia', note: 'Aberta 24 horas.', pt: true, items: comida(['Curativos', 6, 30], ['Kit de primeiros socorros', 22, 200]) },
  27: { layout: 'comida', note: 'Pão quentinho a toda hora.', pt: true, items: comida(['Pão de queijo', 2, 10], ['Coxinha', 4, 22], ['Misto quente com suco', 8, 46]) },
  28: { layout: 'comida', note: 'Sucos feitos na hora.', pt: true, items: comida(['Suco de maracujá', 3, 16], ['Açaí na tigela', 7, 40]) },
  29: { layout: 'ropa', note: 'Roupa leve para o calor. Pode trocar aqui mesmo.', pt: true, items: TROUSERS.map((_, i) => ({ id: 't' + i, name: CALCAS[i], desc: i ? 'Calça' : 'A que você já usava', price: i ? TROUSERS_COST : 0, trousers: i })) },
  30: { layout: 'comida', note: 'Frutas da estação.', pt: true, items: comida(['Banana', 1, 6], ['Água de coco', 3, 18], ['Salada de frutas', 6, 32]) },
  31: { layout: 'bar', note: 'Carnes na brasa o dia todo.', pt: true, items: comida(['Picanha na chapa', 11, 65], ['Rodízio de carnes', 18, 120]) },
  33: { layout: 'zapatos', note: 'Calçados para andar muito.', pt: true, items: [{ id: 'shoes', name: 'Tênis de corrida', desc: 'Você corre 8% mais rápido, para sempre', price: 220, shoes: true }] },
};
/** Ya lo tienes o ya lo llevas puesto. */
export const owned = (s: SaveData, i: Item) => (i.extra ? s.extras.includes(i.extra) : i.shoes ? s.shoes > 0 : i.jacket !== undefined ? s.jacket === i.jacket : i.trousers !== undefined ? s.trousers === i.trousers : false);
