/** Datos del mapa aprobado (propuesta 3), en metros: x este, z sur. Dos ciudades, San Telmo en medio, tres pueblos y el campo. */
import type { P } from './geo';

/** Trama de un barrio. `r0` es el radio del primer anillo (en las polares) y `w`, lo que pesa frente a las vecinas. */
export interface Zone { c: P; k: 'polar' | 'brick' | 'jit'; o?: P; a?: number; s: number; t: BlockKind; r0?: number; w?: number }
/** R viviendas, B oficinas y pisos altos, T torres, O casco antiguo, M pisos en tonos pastel, H hoteles de playa, I naves, P parque, Z plaza, L aparcamiento, G garaje, D muelle, C iglesia. */
export type BlockKind = 'R' | 'B' | 'T' | 'O' | 'M' | 'H' | 'I' | 'P' | 'Z' | 'L' | 'G' | 'D' | 'C';
/** `sharp`: cuántos puntos del contorno van sin suavizar. `front`: dónde la última calle da al paseo. `lots`: nombres de sus explanadas. `small`: calles de pueblo, sin avenidas ni semáforos. `set`: manzanas con sitio y uso fijos; `r`, a qué distancia empiezan las demás. */
export interface Town { name: string; seed: number; out: P[]; av: P[][]; zones: Zone[]; round?: P[]; sharp?: number; front?: (x: number, z: number) => boolean; lots: string[]; small?: boolean; set?: { p: P; t: BlockKind; r: number }[] }

export const COAST: P[] = [
  [-420, -400], [-408, -330], [-406, -20], [-406, 190], [-490, 260], [-610, 390], [-600, 570], [-460, 720], [-290, 740], [-150, 850], [-20, 960], [200, 1120], [600, 1290], [1000, 1230], [1300, 1330], [1480, 1270], [1640, 1250], [1800, 1350], [2150, 1480], [2550, 1420], [2790, 1200], [2900, 1010], [3060, 1170], [3350, 1270], [3700, 1230], [4000, 1150],
  [4230, 980], [4310, 840], [4270, 745], [4170, 712], [4060, 680], [3978, 600], [3946, 480], [3978, 360], [4060, 280], [4170, 248], [4280, 200], [4300, 80], [4180, -60], [4020, -200], [4010, -380], [4150, -560], [4050, -800], [3700, -1150], [3200, -1420], [2650, -1560], [2100, -1640], [1500, -1520], [950, -1560], [450, -1400], [50, -1200], [-240, -930], [-420, -680], [-470, -530],
];
/** Colinas: x, z, altura y radio. */
export const PEAKS: [number, number, number, number][] = [[1700, -950, 330, 330], [2230, -1120, 230, 300], [1180, -1130, 190, 300], [2060, -720, 110, 260], [2700, -1050, 120, 320], [620, -820, 70, 350], [1450, -520, 60, 300], [3250, -900, 70, 300]];
/** Lago: centro, semiejes y altura del agua. El río baja de él hasta el mar. */
export const LAKE = { x: 2680, z: -440, rx: 230, rz: 140, y: 12 };
export const RIVER: P[] = [[2700, -340], [2620, -80], [2690, 250], [2630, 600], [2760, 840], [2850, 980], [2905, 1100], [2925, 1180]];
/** Cantera: centro, semiejes, altura del borde y profundidad. */
export const QUARRY = { x: 865, z: -455, rx: 118, rz: 88, rim: 13, deep: 12 };

const LOTS = ['Aparcamiento Norte', 'Solar del Puerto', 'Explanada Sur', 'Patio de contenedores', 'Solar de la Ronda', 'Explanada del Polígono'];
export const BENJI: Town = {
  name: 'Benji City', seed: 3,
  out: [[-388, -330], [-335, -520], [-200, -600], [60, -655], [260, -610], [430, -490], [570, -330], [605, -150], [675, 60], [640, 270], [560, 430], [400, 570], [240, 680], [60, 700], [-160, 665], [-330, 700], [-470, 640], [-545, 530], [-535, 400], [-440, 290], [-388, 180], [-388, -100]],
  av: [
    [[-340, 0], [-340, -187], [-300, -300], [-201, -382], [3, -382], [193, -382], [300, -300], [325, -187], [325, 5], [325, 191], [280, 300], [193, 323], [3, 323], [-201, 323], [-310, 290], [-340, 191], [-340, 0]],
    [[3, -382], [40, -480], [60, -655]], [[325, -187], [450, -160], [605, -150]], [[325, 20], [430, 50], [660, 110]], [[280, 300], [440, 330], [560, 430]],
    [[3, 323], [20, 480], [110, 692]], [[-310, 290], [-400, 340], [-440, 500], [-330, 700]],
    [[-201, -382], [-260, -440], [-150, -560], [60, -570], [270, -520], [420, -380], [450, -160], [490, 65], [440, 330], [250, 470], [20, 480], [-200, 500], [-440, 500]],
  ],
  zones: [
    { c: [20, -480], k: 'polar', o: [20, -60], s: 80, t: 'R' }, { c: [470, -320], k: 'brick', a: 0.8, s: 84, t: 'R' }, { c: [520, 70], k: 'polar', o: [490, 65], s: 72, t: 'B' }, { c: [430, 440], k: 'jit', a: 0.4, s: 82, t: 'R' },
    { c: [30, 570], k: 'brick', a: 0.15, s: 80, t: 'B' }, { c: [-420, 480], k: 'jit', a: 0.8, s: 52, t: 'O' }, { c: [-350, 0], k: 'brick', a: 1.62, s: 70, t: 'B' }, { c: [-300, -450], k: 'jit', a: 0.2, s: 74, t: 'R' },
  ],
  round: [[490, 65]], front: (x, z) => x < -380 && z > -335 && z < 195,
  lots: LOTS,
};
export const POLIGONO: Town = {
  name: 'Polígono', seed: 11, out: [[812, -190], [980, -240], [1130, -160], [1130, -10], [970, 60], [820, 40]], av: [[[812, -65], [950, -80], [1130, -100]]], zones: [{ c: [0, 0], k: 'brick', a: -0.12, s: 112, t: 'I' }], lots: LOTS,
};

/** Centro de la cala: el paseo, los hoteles y las avenidas de Mango Bay van en arcos a su alrededor. */
export const COVE: P = [4180, 480];
/** Radio del borde de la ciudad sobre la playa. */
export const FRONT = 318;
/** La arena de Playa Mango: llega hasta el paseo. */
export const onCove = (x: number, z: number) => Math.hypot(x - COVE[0], z - COVE[1]) < FRONT + 4;
export const cove = (t: number, r: number): P => { const a = (t * Math.PI) / 180; return [COVE[0] - Math.cos(a) * r, COVE[1] + Math.sin(a) * r]; };
const arc = (a: number, b: number, r: number, n: number): P[] => Array.from({ length: n + 1 }, (_, k) => cove(a + ((b - a) * k) / n, r));
export const MANGO: Town = {
  name: 'Mango Bay', seed: 8, sharp: 21,
  out: [...arc(-82, 80, FRONT, 20), [4160, 890], [4075, 1020], [3890, 1075], [3710, 1050], [3560, 985], [3400, 905], [3275, 770], [3225, 570], [3240, 370], [3320, 180], [3460, 40], [3630, -65], [3820, -110], [4000, -70], [4120, 40]],
  av: [
    arc(-76, 76, 405, 14), arc(-58, 30, 640, 10), [[3225, 390], [3360, 425], [3480, 435], [3700, 475], [3775, 480]],
    [[3640, -80], [3720, 90], [3690, 250], [3600, 420], [3560, 640], [3592, 950]], [[3720, 90], [3880, 20], [4060, 60]], [[3560, 640], [3720, 760], [3900, 880], [4080, 1010]],
  ],
  zones: [
    { c: [3880, 480], k: 'polar', o: COVE, r0: FRONT + 82 * 0.52, s: 82, t: 'M', w: 1.5 }, { c: [3830, 20], k: 'brick', a: 0.4, s: 80, t: 'M' }, { c: [3480, 170], k: 'jit', a: 0.3, s: 80, t: 'M' },
    { c: [3440, 440], k: 'polar', o: [3480, 435], s: 70, t: 'B' }, { c: [3400, 740], k: 'brick', a: -0.5, s: 82, t: 'M' }, { c: [3800, 930], k: 'jit', a: 0.5, s: 78, t: 'M' },
  ],
  front: (x, z) => Math.hypot(x - COVE[0], z - COVE[1]) < FRONT + 8,
  lots: ['Solar de los hoteles', 'Aparcamiento del Centro', 'Explanada de Levante', 'Solar de la Cala'],
};
export const COMERCIAL: Town = {
  name: 'Zona comercial', seed: 14, out: [[2850, 290], [3000, 350], [3040, 520], [2980, 650], [2850, 630], [2800, 450]], av: [[[2800, 490], [2900, 480], [3040, 440]]], zones: [{ c: [0, 0], k: 'jit', a: 0.3, s: 112, t: 'I' }],
  lots: ['Aparcamiento comercial', 'Explanada comercial'],
};

/** La vega: el llano de San Telmo, que deja sitio para bajar de los puentes de la A-1. */
export const VEGA = { x: 1690, z: 300, r: 250 };
/** Plaza Mayor de San Telmo, con la iglesia enfrente. */
export const PLAZA: P = [1724, 360];
export const TELMO: Town = {
  name: 'San Telmo', seed: 5, small: true, out: [[1480, 305], [1505, 235], [1585, 196], [1700, 172], [1815, 188], [1880, 250], [1925, 350], [1860, 470], [1740, 500], [1660, 540], [1560, 480], [1490, 420]],
  av: [[[1700, 174], [1712, 240], [1694, 330], [1645, 430], [1660, 530]], [[1480, 305], [1585, 318], [1694, 330], [1800, 322], [1912, 350]]],
  zones: [{ c: [1694, 330], k: 'polar', o: [1694, 330], s: 47, t: 'O' }], set: [{ p: PLAZA, t: 'Z', r: 54 }, { p: [1728, 300], t: 'C', r: 50 }], lots: [],
};

/**
 * Carreteras fuera de los cascos. Los cruces entre ellas y con las ciudades se calculan solos.
 * `then` cambia de tipo a partir de un punto; `over` pasa por encima de la A-1 con un enlace cuyos ramales miden eso.
 */
export type LineKind = 'ronda' | 'carretera' | 'barrio' | 'autopista' | 'pista';
/** Aire de las casas: piedra y pizarra en la sierra, cal en la costa y ocres en la vega. */
export type Look = 'piedra' | 'cal' | 'vega';
/** `tiny`: ramales cortos con caravanas en vez de chalés. `high`: calles de ladera, que siguen el relieve. */
export interface Line { pts: P[]; kind: LineKind; shut?: boolean; tiny?: boolean; high?: boolean; look?: Look; then?: { at: P; kind: LineKind }; over?: number }
export const RING: P = [771, 152];
export const LINES: Line[] = [
  { kind: 'ronda', pts: [[70, -700], [330, -690], [540, -560], [690, -360], [760, -120], [772, 110], [771, 152], [740, 330], [590, 565], [420, 720], [330, 905]] },
  // A-1
  { kind: 'ronda', pts: [[658, 110], [771, 152], [900, 175], [1060, 122], [1250, 62], [1700, 25], [2200, 15], [2680, 60], [2980, 200], [3110, 296], [3225, 390]], then: { at: [905, 175], kind: 'autopista' } },
  { kind: 'barrio', pts: [[540, -560], [640, -680], [570, -810], [390, -860], [250, -790], [330, -690]] },
  { kind: 'barrio', pts: [[640, -680], [760, -640], [790, -760], [700, -900], [570, -810]] },
  { kind: 'barrio', pts: [[740, 330], [850, 410], [950, 540], [880, 680], [720, 700], [590, 565]] },
  { kind: 'barrio', pts: [[880, 680], [800, 840], [600, 870], [420, 720]] },
  // M-1, por la sierra
  { kind: 'carretera', pts: [[60, -655], [70, -700], [90, -800], [170, -960], [260, -1080], [420, -1190], [650, -1250], [1000, -1230], [1220, -960], [1370, -1130], [1500, -960], [1440, -790], [1640, -770], [1860, -790], [2050, -770], [2180, -640], [2380, -560], [2420, -330], [2300, -130], [2222, -55], [2200, 15], [2192, 60]], over: 150 },
  { kind: 'barrio', pts: [[75, -740], [-60, -750], [-170, -800], [-255, -745], [-290, -640], [-268, -560]] },
  { kind: 'carretera', pts: [[605, -150], [690, -150], [760, -120]] },
  { kind: 'carretera', pts: [[560, 430], [590, 565]] },
  // C-1, por la costa sur
  { kind: 'carretera', pts: [[110, 692], [210, 820], [330, 905], [450, 970], [700, 1035], [900, 1080], [1300, 1170], [1560, 1130], [1850, 1210], [2200, 1320], [2520, 1230], [2740, 960], [2960, 880], [3230, 985], [3430, 1030], [3592, 990]] },
  // I-1, de Benji a San Telmo
  { kind: 'carretera', pts: [[585, -285], [690, -360], [780, -350], [880, -330], [1000, -300], [1180, -230], [1450, -120], [1620, -88], [1688, -30], [1700, 25], [1702, 90], [1700, 174]], over: 150 },
  { kind: 'carretera', pts: [[760, -60], [812, -65]] },
  { kind: 'carretera', pts: [[1130, -100], [1290, -185]] },
  // C-2, por los acantilados
  { kind: 'carretera', pts: [[650, -1250], [800, -1390], [1100, -1465], [1500, -1430], [2100, -1540], [2650, -1460], [3180, -1320], [3640, -1060], [3930, -800], [3985, -630], [4070, -590]] },
  { kind: 'carretera', pts: [[2380, -560], [2560, -665], [2880, -640], [3200, -720], [3640, -640], [3790, -380], [3700, -200], [3640, -80]] },
  { kind: 'carretera', pts: [[3640, -640], [3810, -665], [3980, -640]] },
  // M-20
  { kind: 'carretera', pts: [[3700, -200], [3480, -180], [3262, -40], [3118, 150], [3066, 420], [3095, 680], [3180, 850], [3262, 1010]], over: 138 },
  // V-3 y caminos asfaltados
  { kind: 'carretera', pts: [[1912, 350], [2080, 440], [2330, 350], [2450, 190], [2468, 34], [2474, -14]], over: 118 },
  { kind: 'carretera', pts: [[1640, -770], [1770, -830], [1650, -880], [1640, -960], [1730, -985]] },
  { kind: 'carretera', pts: [[2880, -640], [3000, -490], [2965, -310], [2770, -225], [2560, -235], [2400, -310]] },
  { kind: 'carretera', pts: [[756, 240], [920, 310], [1150, 390], [1330, 340], [1480, 305]] },
  { kind: 'carretera', pts: [[2330, 350], [2520, 455], [2690, 490], [2800, 490]] },
  { kind: 'carretera', pts: [[3040, 440], [3066, 432]] },
  // Palmeral, La Marina y el parque de caravanas
  { kind: 'barrio', pts: [[3480, -180], [3430, -330], [3270, -390], [3110, -310], [3060, -140], [3180, 56]] },
  { kind: 'barrio', pts: [[3270, -390], [3240, -500], [3225, -590]] },
  { kind: 'carretera', pts: [[3225, -590], [3215, -650], [3200, -720]] },
  { kind: 'barrio', pts: [[3430, -330], [3560, -420], [3790, -380]] },
  { kind: 'barrio', pts: [[3430, 1030], [3560, 1100], [3740, 1140], [3930, 1125], [4080, 1015]] },
  { kind: 'barrio', pts: [[2960, 880], [2995, 770], [3096, 690]], tiny: true },
  // V-2, de San Telmo a la costa sur
  { kind: 'carretera', pts: [[1660, 530], [1610, 650], [1520, 800], [1535, 925], [1560, 1020], [1560, 1130]] },
  // alrededores de San Telmo
  { kind: 'barrio', pts: [[1480, 305], [1400, 215], [1455, 122], [1540, 114], [1620, 187]] },
  { kind: 'barrio', pts: [[1480, 305], [1390, 390], [1470, 520], [1660, 530]] },
  { kind: 'barrio', pts: [[1660, 530], [1810, 590], [1960, 500], [1912, 350]] },
  // Las Eras
  { kind: 'barrio', look: 'vega', pts: [[2190, 412], [2215, 330], [2290, 272], [2402, 279]] },
  { kind: 'barrio', look: 'vega', pts: [[2330, 350], [2360, 480], [2230, 540], [2190, 412]] },
  // Cala Chica
  { kind: 'barrio', look: 'cal', pts: [[1370, 1165], [1430, 1060], [1560, 1020], [1690, 1060], [1760, 1175]] },
  { kind: 'barrio', look: 'cal', pts: [[1430, 1060], [1400, 960], [1535, 925]] },
  // Villa Roca
  { kind: 'barrio', look: 'piedra', high: true, pts: [[2050, -770], [1990, -650], [2090, -550], [2240, -540], [2380, -560]] },
  { kind: 'barrio', look: 'piedra', high: true, pts: [[1860, -790], [1870, -680], [1990, -650]] },
  { kind: 'carretera', pts: [[1470, 520], [1300, 620], [1190, 830], [1160, 1145]] },
  { kind: 'carretera', pts: [[2230, 540], [2330, 820], [2200, 1320]] },
  // pistas de tierra
  { kind: 'pista', pts: [[260, -1080], [560, -1040], [850, -820], [1030, -560], [1000, -300]] },
  { kind: 'pista', pts: [[880, -330], [872, -372], [866, -420], [862, -455]], shut: true },
  { kind: 'pista', pts: [[2965, -310], [2880, -120], [2930, 30], [2925, 130]], shut: true },
  { kind: 'pista', pts: [[1190, 830], [900, 900], [760, 1050]] },
  { kind: 'pista', pts: [[2560, -235], [2490, -110], [2474, -14]] },
  { kind: 'pista', pts: [[2580, 478], [2500, 700], [2330, 820]] },
  { kind: 'pista', pts: [[1500, -960], [1430, -965], [1360, -850], [1330, -560], [1180, -230]] },
];
/** Sitios con su nombre, para avisar al entrar. */
export const PLACES: { name: string; x: number; z: number; rx: number; rz: number }[] = [
  { name: 'Las Lomas', x: 560, z: -760, rx: 250, rz: 150 }, { name: 'Los Almendros', x: 760, z: 640, rx: 230, rz: 260 }, { name: 'Punta Norte', x: -150, z: -740, rx: 230, rz: 110 },
  { name: 'Polígono', x: 970, z: -90, rx: 190, rz: 160 }, { name: 'Puerto de carga', x: -580, z: 480, rx: 60, rz: 120 }, { name: 'Casco antiguo', x: -430, z: 480, rx: 125, rz: 180 }, { name: 'Playa Norte', x: -420, z: -650, rx: 110, rz: 170 }, { name: 'Playa Larga', x: 60, z: 900, rx: 250, rz: 160 }, { name: 'Centro', x: -46, z: -50, rx: 290, rz: 290 },
  { name: 'Cantera', x: 865, z: -455, rx: 125, rz: 95 }, { name: 'Mirador del pico', x: 1735, z: -985, rx: 60, rz: 60 }, { name: 'Lago Grande', x: 2680, z: -440, rx: 310, rz: 215 }, { name: 'Faro', x: 4080, z: -590, rx: 90, rz: 90 }, { name: 'Manglar', x: 2800, z: 1060, rx: 200, rz: 180 },
  { name: 'Playa Mango', x: 3930, z: 480, rx: 75, rz: 250 }, { name: 'Paseo de la Cala', x: 3840, z: 480, rx: 70, rz: 330 }, { name: 'Palmeral', x: 3290, z: -270, rx: 290, rz: 230 }, { name: 'La Marina', x: 3660, z: 1160, rx: 330, rz: 110 }, { name: 'Zona comercial', x: 2920, z: 470, rx: 125, rz: 185 }, { name: 'Parque de caravanas', x: 3010, z: 790, rx: 85, rz: 85 }, { name: 'Centro de Mango Bay', x: 3640, z: 420, rx: 190, rz: 330 },
  { name: 'San Telmo', x: 1700, z: 345, rx: 235, rz: 205 }, { name: 'Las Eras', x: 2310, z: 390, rx: 210, rz: 190 }, { name: 'Cala Chica', x: 1560, z: 1075, rx: 260, rz: 200 }, { name: 'Villa Roca', x: 2070, z: -640, rx: 290, rz: 160 }, { name: 'Campos', x: 1290, z: 440, rx: 190, rz: 230 }, { name: 'Pico Bunji', x: 1720, z: -930, rx: 330, rz: 260 }, { name: 'Bosque del Lince', x: 1010, z: -800, rx: 330, rz: 330 }, { name: 'Acantilados', x: 1750, z: -1480, rx: 1050, rz: 110 },
];
/** Dónde va la ermita de cada pueblo: en la parcela más próxima. */
export const CHAPELS: P[] = [[2260, 400], [1560, 1000], [2040, -600]];
/** Parte de la isla en la que cae un punto: 0, Benji City; 1, Mango Bay; 2, San Telmo y los pueblos. Cada una tiene sus encargos y su luz nocturna. */
export const cityOf = (x: number): 0 | 1 | 2 => (x > 2780 ? 1 : x > 1165 ? 2 : 0);
