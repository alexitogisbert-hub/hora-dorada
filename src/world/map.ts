/** Datos del mapa de Brasil (plano 4, aprobado), en metros: x este, z sur. Once ciudades, Brasília, los pueblos, los ríos y el campo. */
import type { P } from './geo';

/** Trama de un barrio. `r0` es el radio del primer anillo (en las polares) y `w`, lo que pesa frente a las vecinas. */
export interface Zone { c: P; k: 'polar' | 'brick' | 'jit'; o?: P; a?: number; s: number; t: BlockKind; r0?: number; w?: number }
/** R viviendas, B oficinas y pisos altos, T torres, O casco antiguo, M pisos en tonos pastel, H hoteles de playa, I naves, P parque, Z plaza, L aparcamiento, G taller, D muelle, C iglesia, S supermanzana de bloques sobre pilotis, E explanada de césped. */
export type BlockKind = 'R' | 'B' | 'T' | 'O' | 'M' | 'H' | 'I' | 'P' | 'Z' | 'L' | 'G' | 'D' | 'C' | 'S' | 'E';
/**
 * `lots`: nombres de sus explanadas. `small`: calles de pueblo, sin avenidas ni semáforos. `set`: manzanas con sitio y uso fijos; `r`, a qué distancia empiezan las demás.
 * `pastel` y `tiled`: fachadas de color y tejados de teja. `tall`: plantas de las torres, de menos a más.
 */
export interface Town { /** Con paseo ancho donde el borde da a la playa. */ front?: boolean; name: string; seed: number; out: P[]; av: P[][]; zones: Zone[]; round?: P[]; lots?: string[]; small?: boolean; set?: { p: P; t: BlockKind; r: number }[]; pastel?: boolean; tiled?: boolean; tall?: [number, number] }

export const COAST: P[] = [
  [934, 397], [1060, 435], [1120, 445], [1240, 385], [1387, 306], [1310, 275], [1282, 167], [1215, 100], [1330, 125], [1470, 150], [1600, 95], [1745, 10], [1830, 25], [1880, 105], [1840, 254], [1881, 346], [1986, 399], [2214, 320], [2366, 300], [2560, 300], [2759, 304], [2870, 190],
  [2957, 96], [3040, 290], [3154, 360], [3150, 430], [2990, 530], [2900, 640], [2990, 640], [3060, 690], [3190, 700], [3300, 720], [3365, 620], [3506, 579], [3744, 647], [3850, 700], [3880, 800], [3960, 770], [4110, 770], [4266, 800], [4465, 795], [4650, 890], [4831, 995], [5045, 1015],
  [5100, 1100], [5142, 1225], [5096, 1385], [4950, 1530], [4810, 1650], [4760, 1800], [4700, 1950], [4630, 1930], [4600, 1850], [4530, 1840], [4510, 1920], [4570, 2010], [4640, 2090], [4790, 2290], [4940, 2533], [4905, 2607], [4975, 2786], [4860, 2980], [4840, 3120], [4720, 3180], [4600, 3290], [4470, 3340],
  [4390, 3320], [4400, 3240], [4480, 3170], [4510, 3060], [4490, 2920], [4410, 2835], [4290, 2830], [4210, 2900], [4200, 3010], [4235, 3090], [4205, 3170], [4245, 3225], [4310, 3235], [4300, 3300], [4225, 3310], [4185, 3370], [4150, 3440], [4090, 3484], [3980, 3482], [3860, 3482], [3760, 3462], [3640, 3490],
  [3540, 3550], [3490, 3620], [3440, 3680], [3410, 3760], [3421, 3860], [3390, 3990], [3260, 4070], [3130, 4200], [3008, 4342], [2870, 4440], [2740, 4530], [2649, 4622], [2530, 4700], [2480, 4670], [2500, 4560], [2400, 4450], [2240, 4370], [2093, 4313], [1960, 4270], [1862, 4212], [1740, 4215], [1830, 4120],
  [1950, 4040], [2080, 3960], [2250, 3880], [2400, 3845], [2470, 3855], [2440, 3790], [2380, 3720], [2300, 3650], [2210, 3590], [2215, 3450], [2180, 3365], [2140, 3370], [2060, 3200], [1953, 3124], [1800, 3150], [1680, 3110], [1736, 2978], [1735, 2840], [1850, 2710], [1950, 2600], [1920, 2490], [1880, 2430],
  [1920, 2345], [1780, 2330], [1660, 2320], [1690, 2200], [1736, 2050], [1680, 1975], [1550, 1955], [1427, 1850], [1254, 1810], [1160, 1710], [1129, 1560], [1110, 1475], [954, 1490], [820, 1580], [690, 1640], [540, 1640], [450, 1610], [440, 1500], [340, 1480], [215, 1460], [110, 1420], [20, 1270],
  [60, 1170], [146, 1030], [290, 970], [450, 915], [530, 900], [565, 760], [595, 620], [530, 520], [560, 430], [640, 400], [760, 340], [865, 315], [905, 370],
];
/** Islas: centro, semiejes y giro. Marajó y Florianópolis. */
export const ISLES: [number, number, number, number, number][] = [[3265, 535, 78, 46, 0.35], [3510, 3870, 42, 88, 0.12]];

/** Sierras: x, z, altura y radio. */
export const PEAKS: [number, number, number, number][] = [
  [3540, 2600, 250, 165], [3770, 2470, 170, 150], [3385, 2690, 130, 150], [3420, 3330, 150, 130], [3765, 3195, 75, 62], [4300, 2450, 95, 210], [4060, 2350, 80, 190], [2980, 4130, 110, 220], [2620, 4060, 50, 220],
  [760, 610, 190, 190], [3060, 1250, 45, 220], [4560, 2545, 90, 200], [4610, 2665, 40, 130], [4075, 1275, 55, 65],
];
/** Mesetas de pared vertical: x, z, altura y radio. Roraima, la Diamantina, los Guimarães y la Capivara. */
export const MESAS: [number, number, number, number][] = [
  [1520, 282, 230, 118], [4050, 1595, 120, 88], [3972, 1778, 90, 70], [4142, 1815, 80, 74], [4172, 1548, 66, 60], [2300, 1492, 100, 82], [2466, 1432, 84, 62], [3592, 1196, 86, 82],
];
/** El Corcovado: un cono por el que la carretera sube en espiral. Centro, radio de la base, radio de la cima y altura. */
export const CORCOVADO = { x: 3900, z: 3165, r: 112, top: 24, h: 88 };
/** Morros de granito sobre el mar: el Pão de Açúcar y el Morro da Urca. */
export const DOMES: [number, number, number, number][] = [[4280, 3262, 78, 34], [4238, 3250, 36, 22]];

/** Nivel del agua dulce a ras del campo: casi el del mar, para que desemboque sin escalón. */
const LOW = -1.3;
/** `w`: ancho; `y`: altura del agua en cada punto, si no es la del llano; `tint`: color del agua. */
export interface River { name: string; pts: P[]; w: number; y?: number[]; tint: number }
export const RIVERS: River[] = [
  { name: 'Rio Amazonas', w: 62, tint: 0x5e4526, pts: [[60, 1230], [330, 1190], [560, 1265], [800, 1230], [1060, 1090], [1330, 1010], [1560, 960], [1780, 930], [2020, 860], [2260, 830], [2480, 740], [2700, 690], [2895, 655], [2960, 585]] },
  { name: 'Rio Negro', w: 52, tint: 0x12100c, pts: [[700, 560], [920, 640], [1130, 690], [1340, 720], [1540, 800], [1700, 870], [1830, 915]] },
  // la presa de Tucuruí está en z 1400: aguas arriba, el embalse
  { name: 'Rio Tocantins', w: 24, tint: 0x1d4a4c, pts: [[2985, 1940], [3020, 1800], [3000, 1650], [3075, 1520], [3110, 1400], [3110, 1386], [3105, 1240], [3135, 1090], [3165, 960], [3135, 850], [3095, 760], [3060, 680], [3030, 590]], y: [9, 9, 9, 9, 9, LOW, LOW, LOW, LOW, LOW, LOW, LOW, LOW] },
  { name: 'Rio São Francisco', w: 26, tint: 0x1d4a4c, pts: [[4230, 2250], [4010, 2100], [3840, 1960], [3800, 1640], [3990, 1380], [4420, 1380], [4700, 1480], [4860, 1570], [4935, 1632]] },
  { name: 'Rio Tietê', w: 20, tint: 0x2c3a30, pts: [[3480, 2850], [3300, 2898], [3080, 2870], [2840, 2890], [2600, 2872], [2460, 2915], [2330, 2990], [2180, 3130], [2080, 3196], [2022, 3236]] },
  { name: 'Rio Paraguai', w: 20, tint: 0x24463f, pts: [[2210, 2130], [2100, 2330], [2080, 2560], [1960, 2760], [1880, 2950], [1800, 3090], [1768, 3182]] },
  // las cataratas: el río llega por la meseta y cae a la garganta
  { name: 'Rio Iguaçu', w: 30, tint: 0x2f4a38, pts: [[3180, 3960], [2980, 3925], [2780, 3950], [2620, 3895], [2546, 3882], [2530, 3881], [2490, 3880], [2452, 3872], [2434, 3826]], y: [15, 15, 15, 15, 15, LOW, LOW, LOW, LOW] },
];
/** Lagos: contorno (se suaviza), altura y color. */
export interface Lake { name: string; pts: P[]; y: number; tint: number; /** Con playa de arena blanca alrededor. */ sand?: boolean }
const oval = (x: number, z: number, rx: number, rz: number, a: number, n = 12): P[] => Array.from({ length: n }, (_, k): P => { const t = (k / n) * 6.28319, u = Math.cos(t) * rx, v = Math.sin(t) * rz; return [x + u * Math.cos(a) - v * Math.sin(a), z + u * Math.sin(a) + v * Math.cos(a)]; });
/** Centro del arco de Brasília: las alas y el lago van en círculos a su alrededor. */
export const BSB: P = [2900, 2130];
export const wing = (r: number, deg: number): P => { const a = (deg * Math.PI) / 180; return [BSB[0] + Math.cos(a) * r, BSB[1] + Math.sin(a) * r]; };
const arc = (r: number, a: number, b: number, n: number): P[] => Array.from({ length: n + 1 }, (_, k) => wing(r, a + ((b - a) * k) / n));
export const LAKES: Lake[] = [
  { name: 'Lago Paranoá', y: LOW, tint: 0x1d4a55, pts: [...arc(636, -43, 43, 16), ...arc(696, 43, 9, 7), [3640, 2182], [3735, 2208], [3745, 2172], [3650, 2132], ...arc(696, -2, -43, 8)] },
  { name: 'Lagoa Rodrigo de Freitas', y: LOW, tint: 0x1f4f52, pts: oval(3955, 3308, 60, 40, -0.15) },
  { name: 'Represa de Guarapiranga', y: LOW, tint: 0x1f4a4c, pts: [[3040, 3780], [3110, 3740], [3150, 3800], [3110, 3860], [3130, 3910], [3060, 3890], [3080, 3830]] },
  { name: 'Embalse de Tucuruí', y: 9, tint: 0x1d4a4c, pts: [[3118, 1414], [3138, 1470], [3102, 1530], [3092, 1610], [3018, 1600], [3008, 1520], [3060, 1470], [3097, 1414]] },
  { name: 'Lago Verde', y: LOW, tint: 0x1a6a66, sand: true, pts: [[2330, 850], [2350, 930], [2315, 1030], [2260, 1040], [2235, 960], [2255, 870]] },
];
/** Tierras altas junto a los ríos que van por encima del llano: eje, altura, media anchura y lo que tardan en bajar. */
export const UPLANDS: { pts: P[]; h: number; r: number; fade: number }[] = [
  { pts: [[2985, 1900], [3020, 1800], [3000, 1650], [3060, 1520], [3080, 1450]], h: 11, r: 95, fade: 130 },
  { pts: [[3140, 3950], [2980, 3925], [2780, 3945], [2620, 3895], [2580, 3886]], h: 17, r: 70, fade: 120 },
];
/** Serra Pelada, la mina a cielo abierto: centro, semiejes, altura del borde y profundidad. */
export const QUARRY = { x: 2960, z: 1180, rx: 112, rz: 94, rim: 16, deep: 15 };
/** Humedales: centro y semiejes. El Pantanal y los igapós de Marajó. */
export const MARSHES: [number, number, number, number][] = [[2040, 2600, 290, 420], [3000, 590, 60, 42]];
/** Dunas: centro, semiejes, altura y si son las blancas de los Lençóis, con lagunas entre ellas. */
export const DUNES: { x: number; z: number; rx: number; rz: number; h: number; white: boolean }[] = [{ x: 4040, z: 848, rx: 262, rz: 92, h: 9, white: true }, { x: 2860, z: 1478, rx: 120, rz: 92, h: 11, white: false }];
/** Costa de acantilado: las falésias rojas de Ceará y de Bahia. Centro y radio. */
export const CLIFFS: [number, number, number][] = [[5010, 1010, 130], [4800, 2230, 110]];
/** Explanadas: campos de fútbol, estadios y demás sitios que necesitan suelo llano. Centro y radio. */
export const PADS: [number, number, number][] = [
  [2505, 1660, 39], [3430, 822, 38], [2965, 462, 31], [1520, 1180, 34], [2302, 905, 28], [3880, 1180, 36], [2340, 1790, 35], [985, 590, 32], [560, 1465, 32], [2690, 3515, 42], [3215, 3585, 37], [2560, 3050, 38], [3040, 3580, 32], [3645, 3195, 37], [3835, 2548, 37], [3660, 2945, 40], [3900, 3447, 28], [4172, 3392, 30], [4735, 3075, 38], [4390, 1640, 40], [4880, 2490, 30], [3225, 2440, 42], [2035, 735, 41], [885, 1075, 37], [4395, 860, 31], [4200, 2510, 37], [2745, 4010, 41], [2440, 4170, 47], [2360, 2500, 41], [3505, 3915, 29], [2740, 1790, 56], [3800, 2960, 56], [2455, 3395, 56], [3165, 2052, 56], [2510, 1960, 52], [3655, 700, 50], [2660, 1942, 40], [2730, 1946, 40], [2800, 1950, 40], [2870, 1953, 40], [2940, 1956, 36],
];

// ---- ciudades
const LOTS_SP = ['Estacionamento do Anhembi', 'Pátio da Barra Funda', 'Estacionamento do Morumbi', 'Pátio da Mooca'], LOTS_RIO = ['Pátio do Porto Maravilha', 'Estacionamento da Tijuca', 'Estacionamento da Barra'];
export const SAO_PAULO: Town = {
  name: 'São Paulo', seed: 21, tall: [13, 27], lots: LOTS_SP, set: [{ p: [3060, 3480], t: 'L', r: 60 }, { p: [2480, 3300], t: 'L', r: 60 }],
  out: [[2400, 3030], [2520, 2950], [2750, 2925], [2980, 2920], [3160, 2990], [3240, 3130], [3250, 3300], [3190, 3470], [3060, 3600], [2880, 3680], [2700, 3690], [2540, 3610], [2440, 3470], [2370, 3290], [2360, 3140]],
  av: [[[2380, 3060], [2600, 2985], [2800, 2965], [3000, 2975], [3200, 3080]], [[2560, 3400], [2680, 3330], [2820, 3250], [2960, 3180], [3080, 3110]], [[2780, 2930], [2800, 3060], [2820, 3250], [2860, 3450], [2880, 3680]], [[2360, 3200], [2540, 3190], [2690, 3130], [2800, 3060], [2980, 3040]], [[3230, 3270], [3080, 3290], [2960, 3180]], [[2460, 3500], [2560, 3400], [2540, 3190]], [[2730, 3690], [2750, 3540], [2860, 3450], [3020, 3430], [3160, 3460]]],
  zones: [{ c: [2800, 3110], k: 'brick', a: 0.08, s: 72, t: 'B' }, { c: [2820, 3270], k: 'brick', a: -0.46, s: 78, t: 'T', w: 1.15 }, { c: [2520, 3080], k: 'brick', a: -0.2, s: 84, t: 'B' }, { c: [2490, 3350], k: 'polar', o: [2460, 3330], s: 80, t: 'R' }, { c: [3080, 3190], k: 'jit', a: 0.3, s: 72, t: 'B' }, { c: [2680, 3560], k: 'brick', a: 0.3, s: 80, t: 'T', w: 0.9 }, { c: [3030, 3400], k: 'jit', a: 0.5, s: 76, t: 'R' }, { c: [2960, 3570], k: 'jit', a: 0.1, s: 66, t: 'O' }],
};
export const INDUSTRIAL: Town = {
  name: 'Zona Industrial', seed: 31, lots: ['Pátio Industrial', 'Pátio de contêineres'], set: [{ p: [2850, 2800], t: 'G', r: 62 }],
  out: [[2560, 2840], [2600, 2760], [2730, 2735], [2860, 2760], [2960, 2830], [2800, 2855]],
  av: [[[2590, 2800], [2760, 2790], [2920, 2815]]],
  zones: [{ c: [2760, 2790], k: 'brick', a: 0, s: 92, t: 'I' }],
};
export const RIO: Town = {
  name: 'Rio de Janeiro', seed: 12, tall: [10, 20], lots: LOTS_RIO, set: [{ p: [3640, 2862], t: 'G', r: 58 }, { p: [3760, 2990], t: 'L', r: 55 }],
  out: [[3575, 2790], [3640, 2680], [3780, 2610], [3950, 2590], [4100, 2640], [4190, 2740], [4215, 2850], [4190, 2900], [4185, 3000], [4210, 3085], [4180, 3150], [4110, 3135], [4050, 3050], [3930, 3020], [3790, 3045], [3660, 3020], [3580, 2910]],
  av: [[[3580, 2890], [3740, 2880], [3900, 2850], [4060, 2880], [4190, 2960]], [[3960, 2595], [3940, 2730], [3900, 2850], [3920, 3010]], [[4130, 2665], [4090, 2770], [4060, 2880], [4110, 3020], [4160, 3130]], [[3640, 2690], [3780, 2740], [3940, 2730], [4090, 2770], [4210, 2800]], [[3650, 3010], [3740, 2880], [3780, 2740]]],
  zones: [{ c: [4130, 2900], k: 'brick', a: 0.2, s: 66, t: 'T' }, { c: [3960, 2680], k: 'jit', a: 0.3, s: 80, t: 'B' }, { c: [3700, 2860], k: 'brick', a: -0.2, s: 80, t: 'R' }, { c: [3960, 2950], k: 'jit', a: 0.1, s: 70, t: 'O' }, { c: [4150, 3090], k: 'brick', a: 0.5, s: 62, t: 'B' }, { c: [3720, 2960], k: 'jit', a: 0.4, s: 78, t: 'B' }],
};
export const ZONA_SUL: Town = {
  name: 'Zona Sul', seed: 16, front: true, pastel: true,
  out: [[4185, 3160], [4225, 3235], [4210, 3300], [4160, 3350], [4125, 3432], [4060, 3438], [3900, 3440], [3780, 3420], [3790, 3360], [3850, 3345], [3885, 3374], [3995, 3376], [4050, 3340], [4050, 3260], [4100, 3170]],
  av: [[[4165, 3170], [4185, 3260], [4150, 3340], [4105, 3410], [3980, 3420], [3800, 3400]]],
  zones: [{ c: [4130, 3330], k: 'brick', a: 1.05, s: 58, t: 'H' }, { c: [3920, 3415], k: 'brick', a: 0, s: 56, t: 'H' }, { c: [4150, 3200], k: 'jit', a: 0.2, s: 58, t: 'B' }],
};
export const BARRA: Town = {
  name: 'Barra da Tijuca', seed: 18, front: true, tall: [10, 17], pastel: true, lots: LOTS_RIO,
  out: [[3560, 3420], [3580, 3330], [3660, 3290], [3750, 3330], [3785, 3360], [3780, 3420], [3700, 3425], [3600, 3470]],
  av: [[[3600, 3425], [3690, 3390], [3800, 3400]]],
  zones: [{ c: [3680, 3370], k: 'brick', a: -0.2, s: 70, t: 'T' }],
};
export const NITEROI: Town = {
  name: 'Niterói', seed: 41, tall: [9, 15],
  out: [[4520, 2960], [4600, 2880], [4730, 2890], [4800, 2990], [4780, 3110], [4650, 3205], [4520, 3190]],
  av: [[[4520, 3020], [4640, 3020], [4795, 3030]], [[4740, 2890], [4640, 3020], [4600, 3200]]],
  zones: [{ c: [4650, 3050], k: 'jit', a: 0.2, s: 70, t: 'B' }],
};
export const SALVADOR: Town = {
  name: 'Salvador', seed: 52, small: true, pastel: true, tiled: true, set: [{ p: [4560, 1740], t: 'Z', r: 52 }, { p: [4571, 1686], t: 'C', r: 48 }],
  out: [[4320, 1640], [4420, 1560], [4560, 1520], [4750, 1540], [4775, 1650], [4725, 1800], [4680, 1910], [4630, 1890], [4600, 1815], [4490, 1815], [4350, 1780]],
  av: [[[4330, 1690], [4530, 1660], [4640, 1690], [4750, 1600]], [[4640, 1690], [4660, 1800], [4665, 1900]]],
  zones: [{ c: [4560, 1740], k: 'polar', o: [4560, 1740], s: 48, t: 'O' }, { c: [4500, 1610], k: 'jit', a: 0.3, s: 62, t: 'M' }, { c: [4690, 1750], k: 'jit', a: 0.9, s: 56, t: 'M' }],
};
export const MANAUS: Town = {
  name: 'Manaus', seed: 61, small: true, pastel: true,
  out: [[1630, 785], [1680, 680], [1780, 605], [1900, 585], [2030, 615], [2115, 705], [2095, 785], [1980, 835], [1850, 870], [1740, 825]],
  av: [[[1640, 775], [1760, 760], [1900, 755], [2100, 745]], [[1890, 590], [1865, 680], [1850, 760], [1850, 860]], [[1690, 680], [1865, 680], [2080, 665]]],
  zones: [{ c: [1850, 760], k: 'jit', a: 0.2, s: 58, t: 'M' }],
};
export const CUIABA: Town = {
  name: 'Cuiabá', seed: 71, tall: [9, 16], pastel: true, lots: ['Estacionamento da Arena'], set: [{ p: [2480, 1690], t: 'L', r: 52 }],
  out: [[2410, 1700], [2450, 1600], [2560, 1552], [2690, 1558], [2800, 1600], [2848, 1700], [2820, 1800], [2720, 1862], [2580, 1872], [2460, 1820]],
  av: [[[2410, 1715], [2560, 1700], [2700, 1706], [2845, 1700]], [[2620, 1870], [2628, 1780], [2610, 1640], [2600, 1555]], [[2460, 1800], [2560, 1700], [2690, 1630], [2790, 1600]]],
  zones: [{ c: [2620, 1700], k: 'brick', a: 0.05, s: 68, t: 'T' }, { c: [2500, 1640], k: 'jit', a: 0.3, s: 70, t: 'M' }, { c: [2740, 1760], k: 'jit', a: 0.1, s: 72, t: 'M' }, { c: [2530, 1800], k: 'jit', a: 0.5, s: 66, t: 'M' }],
};
export const BELEM: Town = {
  name: 'Belém', seed: 83, small: true, tall: [8, 14], pastel: true,
  out: [[3195, 815], [3235, 775], [3330, 758], [3400, 735], [3470, 690], [3530, 710], [3535, 800], [3470, 885], [3350, 928], [3240, 910], [3192, 870]],
  av: [[[3312, 920], [3330, 845], [3410, 790], [3528, 765]], [[3195, 848], [3330, 845], [3470, 850]], [[3250, 780], [3330, 845], [3400, 900]]],
  zones: [{ c: [3265, 810], k: 'brick', a: 0.3, s: 50, t: 'O' }, { c: [3400, 850], k: 'jit', a: 0.2, s: 60, t: 'M' }, { c: [3470, 760], k: 'brick', a: -0.3, s: 62, t: 'T' }],
};
export const MACAPA: Town = {
  name: 'Macapá', seed: 91, small: true, pastel: true,
  out: [[2828, 430], [2890, 375], [2990, 365], [3050, 405], [3010, 465], [2925, 525], [2850, 510]],
  av: [[[2835, 455], [2920, 440], [3030, 410]], [[2885, 530], [2920, 440], [2950, 372]]],
  zones: [{ c: [2930, 440], k: 'jit', a: 0.2, s: 54, t: 'M' }],
};
/** Brasília no sale de una trama: sus calles son arcos y radios (ver `brasilia.ts`). */
export const BRASILIA: Town = { name: 'Brasília', seed: 77, out: [], av: [], zones: [], tall: [9, 15] };
export const TOWNS = [SAO_PAULO, INDUSTRIAL, RIO, ZONA_SUL, BARRA, NITEROI, SALVADOR, MANAUS, CUIABA, BELEM, MACAPA];
/** Dónde está el portal del jugador: al sur del centro de Río. */
export const HOME: P = [4155, 3100];

/**
 * Carreteras fuera de los cascos. Los cruces entre ellas y con las ciudades se calculan solos.
 * `then` cambia de tipo a partir de un punto; `over` pasa por encima de la autopista con un enlace cuyos ramales miden eso.
 */
export type LineKind = 'ronda' | 'carretera' | 'barrio' | 'autopista' | 'pista';
/** Aire de las casas: piedra en la sierra gaucha, cal en la costa y las ciudades mineras, y ocres en el sertão. */
export type Look = 'piedra' | 'cal' | 'vega';
/** `tiny`: ramales cortos con caravanas en vez de chalés. `high`: calles de ladera, que siguen el relieve. `bare`: sin casas a los lados. `steep`: sube más de lo normal. `span`: metros que se levanta sobre el mar en mitad de un puente. */
export interface Line { pts: P[]; kind: LineKind; name?: string; shut?: boolean; tiny?: boolean; high?: boolean; bare?: boolean; steep?: boolean; span?: number; look?: Look; then?: { at: P; kind: LineKind }; over?: number }
/** Cruces en rotonda. */
export const RINGS: P[] = [[4440, 848], [4230, 1690]];
/** Donde se tocan dos ciudades: Río con la Zona Sul, y esta con Barra. */
export const WELDS: P[] = [[4160, 3153], [3782, 3414]];
/** La carretera del Cristo: una espiral logarítmica, que sobre el cono del Corcovado sube siempre con la misma cuesta. */
const spiral = (): P[] => { const { x, z, r, top, h } = CORCOVADO, k = (0.19 * (r - top)) / h, o: P[] = [[3832, 3030], [3822, 3052]]; for (let t = 0; ; t += 0.3) { const q = r * Math.exp(-k * t); if (q < top + 3) break; const a = -2.35 - t; o.push([x + Math.cos(a) * q, z + Math.sin(a) * q]); } return o; };
export const LINES: Line[] = [
  // autopistas
  { kind: 'autopista', pts: [[3230, 3270], [3340, 3200], [3420, 3080], [3500, 2960], [3580, 2890]], name: 'BR-116' },
  { kind: 'carretera', name: 'BR-050', pts: [[2780, 2940], [2776, 2895], [2770, 2850]] },
  { kind: 'autopista', name: 'BR-050', pts: [[2772, 2742], [2800, 2700], [2910, 2620], [3010, 2480], [3060, 2320], [3090, 2158]] },
  { kind: 'autopista', pts: [[3960, 2595], [4010, 2510], [4060, 2410], [3990, 2330], [3860, 2330], [3700, 2330], [3560, 2380], [3430, 2396], [3359, 2334]], name: 'BR-040' },
  { kind: 'autopista', pts: [[3160, 3460], [3290, 3510], [3430, 3560]], name: 'SP-160' },
  // de costa a costa y al interior
  { kind: 'carretera', pts: [[4440, 848], [4600, 930], [4800, 1060], [4990, 1110], [5050, 1250], [4980, 1400], [4840, 1510], [4740, 1570]], name: 'BR-101' },
  { kind: 'carretera', pts: [[4460, 1800], [4440, 1940], [4540, 2080], [4700, 2310], [4820, 2540], [4850, 2780], [4760, 2960], [4690, 3040]], name: 'BR-101' },
  { kind: 'carretera', pts: [[3600, 3425], [3520, 3470], [3430, 3560], [3350, 3690], [3340, 3830], [3280, 3960], [3130, 4060], [2950, 4180], [2830, 4320], [2700, 4460], [2560, 4610]], name: 'BR-101' },
  { kind: 'carretera', pts: [[2730, 3690], [2690, 3800], [2700, 3960], [2800, 4080], [2950, 4180]], name: 'BR-116' },
  { kind: 'carretera', pts: [[2450, 3490], [2400, 3610], [2480, 3750], [2690, 3800]], name: 'BR-277' },
  { kind: 'carretera', pts: [[2700, 3960], [2520, 4010], [2320, 4080], [2150, 4190], [2330, 4290], [2560, 4330], [2830, 4320]], name: 'BR-290' },
  { kind: 'carretera', pts: [[3400, 2030], [3600, 1930], [3800, 1900], [3930, 1870], [4050, 1720], [4130, 1690], [4230, 1690], [4330, 1690]], name: 'BR-020' },
  { kind: 'carretera', name: 'BR-010', pts: [[3198, 1832], [3196, 1790], [3200, 1700], [3260, 1500], [3330, 1250], [3300, 1060], [3312, 915]] },
  { kind: 'carretera', name: 'BR-364', pts: [[3050, 2102], [2990, 2112], [2850, 2120], [2640, 2060], [2450, 2080], [2330, 2190], [2280, 2400], [2340, 2600], [2420, 2780], [2470, 2900], [2520, 2990]] },
  { kind: 'carretera', pts: [[2450, 2080], [2300, 1880], [2150, 1650], [2060, 1400], [1960, 1200], [1880, 1030], [1840, 960]], name: 'BR-319' },
  { kind: 'carretera', name: 'BR-319', pts: [[1840, 960], [1846, 905], [1850, 866]] },
  { kind: 'carretera', name: 'BR-174', pts: [[1890, 592], [1860, 530], [1800, 480], [1730, 400], [1702, 310], [1678, 220], [1650, 152]], shut: true, bare: true },
  { kind: 'carretera', pts: [[4440, 848], [4430, 1000], [4480, 1180], [4400, 1380], [4290, 1520], [4230, 1690]], name: 'BR-407' },
  { kind: 'carretera', pts: [[4060, 2410], [4240, 2400], [4420, 2480], [4600, 2420], [4700, 2310]], name: 'BR-356' },
  { kind: 'carretera', pts: [[3420, 3080], [3400, 2930], [3470, 2840], [3420, 2740], [3500, 2660], [3460, 2570], [3560, 2520], [3660, 2560], [3720, 2470], [3700, 2330]], name: 'BR-354' },
  { kind: 'carretera', pts: [[3525, 765], [3620, 790], [3720, 830], [3850, 920], [4080, 960], [4290, 900], [4440, 848]], name: 'BR-316' },
  { kind: 'carretera', pts: [[2150, 1650], [2280, 1705], [2410, 1715]], name: 'BR-163' },
  { kind: 'carretera', pts: [[2640, 2060], [2628, 1960], [2620, 1870]], name: 'BR-163' },
  { kind: 'carretera', pts: [[2845, 1700], [2960, 1725], [3080, 1695], [3200, 1700]], name: 'BR-070' },
  { kind: 'carretera', name: 'MT-251', pts: [[2462, 1600], [2424, 1572], [2398, 1530], [2390, 1470], [2392, 1420], [2410, 1376]] },
  { kind: 'carretera', pts: [[1800, 480], [2000, 512], [2260, 478], [2500, 530], [2700, 490], [2835, 455]], name: 'BR-156' },
  { kind: 'carretera', name: 'BR-156', span: 9, pts: [[2885, 530], [2888, 600], [2905, 700], [2985, 800], [3100, 845], [3195, 848]] },
  { kind: 'carretera', pts: [[4430, 1000], [4200, 1130], [3960, 1120], [3850, 920]], name: 'CE-060' },
  { kind: 'carretera', pts: [[3960, 1120], [3800, 1200], [3590, 1330], [3320, 1230]], name: 'PI-140' },
  // puentes
  { kind: 'carretera', name: 'Ponte Rio–Niterói', span: 13, pts: [[4195, 2960], [4300, 2975], [4400, 3000], [4520, 3020]] },
  { kind: 'carretera', name: 'Ponte JK', span: 5, pts: [[3500, 2159], [3528, 2200], [3568, 2258], [3625, 2318], [3642, 2352]] },
  { kind: 'carretera', name: 'Ponte Hercílio Luz', span: 7, pts: [[3340, 3835], [3430, 3845], [3500, 3855]] },
  { kind: 'carretera', name: 'Marajó', span: 6, pts: [[3330, 758], [3322, 660], [3296, 565]] },
  { kind: 'carretera', name: 'Ribeirinhos', span: 5, pts: [[640, 1172], [622, 1250], [612, 1325]] },
  { kind: 'carretera', name: 'Estrada do Corcovado', steep: true, shut: true, bare: true, pts: spiral() },
  // pistas de tierra
  { kind: 'pista', pts: [[612, 1325], [600, 1405]] },
  { kind: 'pista', pts: [[2060, 1400], [2280, 1330], [2520, 1420], [2760, 1300], [2960, 1345], [3110, 1400], [3190, 1400], [3285, 1410]], name: 'Transamazônica' },
  { kind: 'pista', pts: [[1960, 1200], [1700, 1260], [1420, 1230], [1180, 1310], [900, 1340], [640, 1420], [440, 1330]], name: 'Transamazônica' },
  { kind: 'pista', pts: [[1420, 1230], [1380, 1480], [1560, 1700], [1830, 1760], [2150, 1650]], name: 'Transamazônica' },
  { kind: 'pista', pts: [[2280, 2400], [2130, 2480], [2030, 2600], [2080, 2780], [2220, 2860], [2340, 2780], [2340, 2600]], name: 'Transpantaneira' },
  { kind: 'pista', pts: [[3820, 1900], [3700, 1700], [3600, 1480], [3590, 1330]] },
  { kind: 'pista', pts: [[2760, 1595], [2850, 1510], [2900, 1420], [2890, 1330]] },
  { kind: 'pista', pts: [[2280, 1330], [2335, 1180], [2370, 1020]] },
  { kind: 'pista', pts: [[2628, 1960], [2720, 1985], [2980, 1975]] },
  { kind: 'pista', pts: [[1640, 775], [1480, 735], [1300, 645], [1100, 565], [900, 545]] },
  { kind: 'pista', pts: [[2150, 1650], [2060, 1790], [1950, 1900], [2080, 2010], [2300, 1880]] },
  { kind: 'pista', pts: [[2956, 1346], [2952, 1290], [2958, 1235], [2960, 1180]], shut: true },
  // pueblos
  { kind: 'barrio', look: 'cal', high: true, pts: [[4130, 2400], [4230, 2300], [4350, 2330], [4420, 2480]] }, { kind: 'barrio', look: 'cal', high: true, pts: [[4240, 2400], [4310, 2530], [4420, 2550]] },
  { kind: 'barrio', look: 'piedra', high: true, pts: [[2800, 4080], [2880, 3990], [3010, 4000], [3130, 4060]] }, { kind: 'barrio', look: 'piedra', high: true, pts: [[2950, 4180], [2860, 4200], [2700, 4170]] },
  { kind: 'barrio', pts: [[4290, 900], [4340, 820], [4440, 848]], look: 'cal' },
  { kind: 'barrio', pts: [[4440, 848], [4540, 960], [4430, 1000]], look: 'cal' },
  { kind: 'barrio', pts: [[4700, 2310], [4640, 2210], [4540, 2080]], look: 'cal' },
  { kind: 'barrio', pts: [[560, 1190], [700, 1150], [830, 1180]], look: 'cal' },
  { kind: 'barrio', pts: [[900, 545], [825, 530], [760, 480]], look: 'cal' },
  { kind: 'barrio', pts: [[700, 1408], [600, 1410], [440, 1330]], look: 'vega' },
  { kind: 'barrio', pts: [[1420, 1230], [1450, 1150], [1580, 1120]], look: 'cal' },
  { kind: 'barrio', pts: [[2370, 1020], [2400, 930], [2490, 880]], look: 'cal' },
  { kind: 'barrio', pts: [[3960, 1120], [3960, 1220], [4060, 1215]], look: 'vega' },
  { kind: 'barrio', pts: [[3960, 1120], [4080, 1135], [4200, 1130]], look: 'vega' },
  { kind: 'barrio', pts: [[2340, 2600], [2450, 2520], [2600, 2560], [2690, 2743]], look: 'cal' },
  // calles principales del Complexo do Alemão; las casas llegan con la favela
  { kind: 'barrio', pts: [[4206, 2798], [4226, 2758], [4290, 2734], [4390, 2732], [4455, 2698], [4500, 2625], [4570, 2612], [4590, 2660], [4540, 2700], [4535, 2750], [4600, 2765], [4650, 2715], [4710, 2670], [4770, 2700], [4846, 2725]], high: true, bare: true, name: 'Complexo do Alemão' },
  { kind: 'barrio', pts: [[4600, 2765], [4612, 2815], [4640, 2885]], high: true, bare: true, name: 'Complexo do Alemão' },
];

/** Sitios con su nombre, para avisar al entrar. `big`: se rotula siempre en el mapa grande. */
export interface Place { name: string; x: number; z: number; rx: number; rz: number; big?: boolean }
const at = (name: string, x: number, z: number, rx: number, rz = rx, big = false): Place => ({ name, x, z, rx, rz, big });
export const PLACES: Place[] = [
  at('Avenida Paulista', 2820, 3255, 130, 50), at('Ibirapuera', 2690, 3450, 75), at('Liberdade', 2965, 3190, 75), at('Jardins', 2600, 3370, 85), at('Morumbi', 2455, 3390, 75), at('Mooca', 3090, 3290, 90), at('Vila Madalena', 2530, 3130, 95), at('Centro Histórico', 2800, 3080, 110, 75), at('Zona Industrial', 2760, 2795, 200, 60), at('Interlagos', 2900, 3825, 130, 80),
  at('Copacabana', 4150, 3330, 65, 85), at('Ipanema', 3960, 3415, 90, 35), at('Leblon', 3820, 3390, 55, 45), at('Lagoa', 3955, 3308, 78, 58), at('Barra da Tijuca', 3670, 3375, 115, 80), at('Centro', 4130, 2890, 80, 120), at('Lapa', 4110, 3060, 65, 50), at('Zona Norte', 3700, 2740, 120, 110), at('Maracanã', 3800, 2960, 75), at('Cristo Redentor', 3900, 3165, 60, 60, true), at('Pão de Açúcar', 4270, 3258, 55), at('Ponte Rio–Niterói', 4355, 2990, 150, 40), at('Complexo do Alemão', 4510, 2710, 290, 165, true),
  at('Pelourinho', 4560, 1740, 75), at('Farol da Barra', 4680, 1900, 60), at('Chapada Diamantina', 4050, 1690, 190, 180, true), at('Teatro Amazonas', 1880, 760, 60), at('Encontro das Águas', 1800, 925, 90, 50), at('Ver-o-Peso', 3255, 800, 55), at('Marco Zero do Equador', 2990, 420, 45),
  at('Esplanada dos Ministérios', 3450, 2130, 65, 55), at('Asa Norte', 3260, 1900, 120, 90), at('Asa Sul', 3260, 2360, 120, 90), at('Lago Paranoá', 3560, 2130, 80, 260),
  at('São Paulo', 2800, 3290, 470, 400, true), at('Rio de Janeiro', 3900, 2830, 350, 320, true), at('Zona Sul', 4010, 3320, 240, 150), at('Niterói', 4655, 3045, 160, 175, true), at('Salvador', 4550, 1700, 245, 200, true), at('Manaus', 1870, 720, 260, 155, true), at('Cuiabá', 2630, 1710, 235, 175, true), at('Belém', 3365, 815, 185, 125, true), at('Macapá', 2935, 445, 120, 90, true), at('Brasília', 3250, 2130, 290, 400, true),
  at('Ouro Preto', 4300, 2410, 200, 150, true), at('Gramado', 2940, 4090, 240, 130, true), at('Jericoacoara', 4420, 850, 180, 150, true), at('Ribeirinhos', 700, 1160, 160, 60, true), at('São Gabriel da Cachoeira', 850, 520, 120, 70, true), at('Porto Velho', 570, 1390, 160, 70, true), at('Fordlândia', 1490, 1170, 120, 80, true), at('Alter do Chão', 2370, 950, 150, 120, true), at('Juazeiro do Norte', 4030, 1170, 180, 95, true), at('Costa do Descobrimento', 4620, 2200, 130, 140), at('Fazendas de café', 2560, 2600, 230, 150, true), at('Florianópolis', 3510, 3870, 70, 100, true), at('Ilha de Marajó', 3265, 535, 95, 65, true),
  at('Monte Roraima', 1560, 270, 210, 190, true), at('Serra Pelada', 2960, 1180, 130, 115, true), at('Jalapão', 2860, 1480, 130, 100, true), at('Lençóis Maranhenses', 4040, 848, 265, 95, true), at('Chapada dos Guimarães', 2385, 1470, 180, 130, true), at('Serra da Capivara', 3592, 1210, 120, 120, true), at('Barragem de Tucuruí', 3110, 1440, 80, 90, true), at('Cataratas do Iguaçu', 2520, 3880, 90, 70, true), at('Pico da Neblina', 760, 610, 130, 110), at('Agulhas Negras', 3530, 2600, 130, 120, true), at('Farol do Chuí', 2540, 4640, 90, 80), at('Base de Alcântara', 3655, 700, 70, 60), at('Parque Eólico', 4880, 1030, 220, 130), at('Serra do Mar', 3420, 3360, 150, 170),
  at('Pantanal', 2040, 2600, 300, 440, true), at('Pampa', 2250, 4150, 420, 240, true), at('Sertão', 4300, 1250, 560, 320, true), at('Amazônia', 1600, 1250, 1550, 650, true), at('Cerrado', 2500, 2250, 600, 420),
];
/** Dónde va la iglesia de cada pueblo: en la parcela más próxima. */
export const CHAPELS: P[] = [[4300, 2400], [4300, 870], [3980, 1200], [4620, 2200], [700, 1160], [2900, 3995], [560, 1390], [840, 535]];

/** Comarcas de cultivo: rectángulo, qué se siembra y por dónde está su granja. Café y caña al norte de São Paulo, soja junto a Cuiabá y Brasília, y pasto y viñas en el sur. */
export const FIELDS: { x0: number; z0: number; x1: number; z1: number; crops: ('trigo' | 'girasol' | 'surcos' | 'vid' | 'pasto')[]; farm: P }[] = [
  { x0: 2520, z0: 2420, x1: 3330, z1: 2860, crops: ['vid', 'vid', 'trigo', 'surcos', 'vid'], farm: [2620, 2560] }, { x0: 1760, z0: 1740, x1: 2420, z1: 2060, crops: ['surcos', 'pasto', 'trigo', 'surcos'], farm: [2120, 1880] },
  { x0: 2480, z0: 1900, x1: 3060, z1: 2420, crops: ['pasto', 'trigo', 'surcos', 'pasto'], farm: [2560, 2120] }, { x0: 2160, z0: 4060, x1: 2700, z1: 4330, crops: ['vid', 'pasto', 'pasto', 'trigo'], farm: [2340, 4230] }, { x0: 4560, z0: 2120, x1: 4780, z1: 2290, crops: ['trigo', 'surcos'], farm: [4640, 2160] },
];
/** Faros: el del Chuí, el de la Barra y el de Jericoacoara. */
export const LIGHTS: P[] = [[2530, 4620], [4682, 1936], [4560, 830]];
/** Embarcaderos: junto a qué punto, largo y si dan al mar (si no, a un río o lago). */
export const PIERS: [number, number, number, boolean][] = [[700, 1195, 26, false], [1990, 842, 30, false], [2345, 935, 24, false], [930, 625, 20, false], [3225, 760, 34, true], [4225, 3030, 46, true], [3590, 2240, 26, false], [4560, 1835, 30, true]];
/** Hospitales: ahí se reaparece. */
export const HOSPITALS: [string, number, number][] = [['Manaus', 1960, 655], ['São Paulo', 2555, 3205], ['Cuiabá', 2560, 1610], ['Brasília', 3290, 2340], ['Belém', 3380, 825], ['Rio de Janeiro', 3950, 2760], ['Salvador', 4560, 1585], ['Niterói', 4590, 2960]];
/** Playas con sombrillas y palmeras: rectángulo y cuántos sitios se prueban. */
export const BEACHES: [number, number, number, number, number][] = [[3560, 4300, 3150, 3560, 9000], [4240, 4560, 740, 1000, 2200], [4480, 4860, 1480, 1990, 4200], [4560, 4850, 2030, 2380, 2600], [3440, 3580, 3760, 3990, 1600], [4480, 4860, 2860, 3260, 2200]];
/** Partes del mapa con encargos y luz nocturna propios: rectángulo, cuántos encargos en coche y a pie hay a la vez, y a qué ciudad se dice que pertenecen. */
export interface Region { name: string; x0: number; z0: number; x1: number; z1: number; cars: number; walks: number }
const box = (name: string, x0: number, z0: number, x1: number, z1: number, cars: number, walks: number): Region => ({ name, x0, z0, x1, z1, cars, walks });
export const REGIONS: Region[] = [
  box('São Paulo', 2330, 2710, 3290, 3720, 5, 3), box('Rio de Janeiro', 3530, 2550, 4260, 3500, 5, 4), box('Niterói', 4480, 2850, 4840, 3230, 1, 1), box('Salvador', 4290, 1490, 4820, 1950, 2, 2), box('Brasília', 3020, 1740, 3540, 2520, 2, 1), box('Cuiabá', 2380, 1520, 2880, 1900, 2, 1), box('Manaus', 1600, 560, 2140, 900, 2, 1), box('Belém', 3160, 670, 3560, 950, 1, 1), box('Macapá', 2800, 340, 3080, 550, 1, 0),
  box('Ouro Preto', 4080, 2250, 4470, 2600, 0, 0), box('Gramado', 2650, 3930, 3180, 4250, 0, 0), box('Jericoacoara', 4240, 770, 4590, 1040, 0, 0), box('Juazeiro do Norte', 3910, 1080, 4250, 1280, 0, 0), box('Fazendas', 2300, 2470, 2800, 2780, 0, 0), box('Bahia', 4490, 2030, 4760, 2360, 0, 0), box('Ribeirinhos', 500, 1100, 890, 1240, 0, 0), box('Porto Velho', 390, 1280, 760, 1460, 0, 0), box('Fordlândia', 1360, 1070, 1640, 1290, 0, 0), box('Alter do Chão', 2320, 830, 2540, 1070, 0, 0), box('São Gabriel', 710, 430, 950, 590, 0, 0),
];
/** La parte del mapa más próxima a un punto: su número en `REGIONS`. */
export const regionOf = (x: number, z: number): number => { let b = 0, bd = 1e9; for (let i = 0; i < REGIONS.length; i++) { const r = REGIONS[i], d = Math.hypot(Math.max(0, r.x0 - x, x - r.x1), Math.max(0, r.z0 - z, z - r.z1)); if (d < bd) { bd = d; b = i; if (!d) break; } } return b; };
/** Todo lo jugable. */
export const LIMIT = { x0: 0, x1: 5200, z0: -40, z1: 4760 };
