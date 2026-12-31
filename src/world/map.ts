/** Datos del mapa aprobado (propuesta 3), en metros: x este, z sur. Aquí solo lo ya construido: Benji City y sus afueras. */
import type { P } from './geo';

export interface Zone { c: P; k: 'polar' | 'brick' | 'jit'; o?: P; a?: number; s: number; t: BlockKind }
/** R viviendas, B oficinas y pisos altos, T torres, O casco antiguo, I naves, P parque, Z plaza, L aparcamiento, G garaje, D muelle. */
export type BlockKind = 'R' | 'B' | 'T' | 'O' | 'I' | 'P' | 'Z' | 'L' | 'G' | 'D';
export interface Town { name: string; seed: number; out: P[]; av: P[][]; zones: Zone[]; round?: P[] }

export const COAST: P[] = [[-420, -400], [-408, -330], [-406, -20], [-406, 190], [-490, 260], [-610, 390], [-600, 570], [-460, 720], [-290, 740], [-150, 850], [-20, 960], [200, 1120], [600, 1290], [1000, 1230], [1300, 1330], [1480, 1270], [1700, 1300], [2000, 1350], [2000, -1560], [1500, -1520], [950, -1560], [450, -1400], [50, -1200], [-240, -930], [-420, -680], [-470, -530]];
/** Colinas: x, z, altura y radio. */
export const PEAKS: [number, number, number, number][] = [[1700, -950, 330, 330], [1180, -1130, 190, 300], [620, -820, 70, 350], [1450, -520, 60, 300]];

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
  round: [[490, 65]],
};
export const POLIGONO: Town = {
  name: 'Polígono', seed: 11, out: [[812, -190], [980, -240], [1130, -160], [1130, -10], [970, 60], [820, 40]], av: [[[812, -65], [950, -80], [1130, -100]]], zones: [{ c: [0, 0], k: 'brick', a: -0.12, s: 112, t: 'I' }],
};

/** Carreteras fuera de los cascos. Los cruces entre ellas y con las ciudades se calculan solos. */
export interface Line { pts: P[]; kind: 'ronda' | 'carretera' | 'barrio'; shut?: boolean; branches?: boolean }
export const GATE = 34;
export const RING: P = [771, 152];
export const LINES: Line[] = [
  { kind: 'ronda', pts: [[70, -700], [330, -690], [540, -560], [690, -360], [760, -120], [772, 110], [771, 152], [740, 330], [590, 565], [420, 720], [330, 905]] },
  { kind: 'carretera', pts: [[60, -655], [70, -700], [90, -800], [170, -960]], shut: true },
  { kind: 'carretera', pts: [[605, -150], [690, -150], [760, -120]] },
  { kind: 'ronda', pts: [[658, 110], [771, 152], [900, 175], [1060, 118]], shut: true },
  { kind: 'carretera', pts: [[560, 430], [590, 565]] },
  { kind: 'carretera', pts: [[110, 692], [210, 820], [330, 905], [450, 970], [700, 1035], [900, 1080]], shut: true },
  { kind: 'carretera', pts: [[585, -285], [690, -360], [780, -350], [880, -330], [1000, -300], [1110, -258]], shut: true },
  { kind: 'carretera', pts: [[760, -60], [812, -65]] },
  { kind: 'barrio', pts: [[540, -560], [640, -680], [570, -810], [390, -860], [250, -790], [330, -690]], branches: true },
  { kind: 'barrio', pts: [[640, -680], [760, -640], [790, -760], [700, -900], [570, -810]], branches: true },
  { kind: 'barrio', pts: [[740, 330], [850, 410], [950, 540], [880, 680], [720, 700], [590, 565]], branches: true },
  { kind: 'barrio', pts: [[880, 680], [800, 840], [600, 870], [420, 720]], branches: true },
  { kind: 'barrio', pts: [[75, -740], [-60, -750], [-170, -800], [-255, -745], [-290, -640], [-268, -560]], branches: true },
];
/** Hasta dónde se puede ir mientras el resto del mapa está en obras. */
export const EAST = 1165;
/** Barrios con su nombre, para avisar al entrar. */
export const PLACES: { name: string; x: number; z: number; rx: number; rz: number }[] = [
  { name: 'Las Lomas', x: 560, z: -760, rx: 250, rz: 150 }, { name: 'Los Almendros', x: 760, z: 640, rx: 230, rz: 260 }, { name: 'Punta Norte', x: -150, z: -740, rx: 230, rz: 110 },
  { name: 'Polígono', x: 970, z: -90, rx: 190, rz: 160 }, { name: 'Puerto de carga', x: -580, z: 480, rx: 60, rz: 120 }, { name: 'Casco antiguo', x: -430, z: 480, rx: 125, rz: 180 }, { name: 'Playa Norte', x: -420, z: -650, rx: 110, rz: 170 }, { name: 'Playa Larga', x: 60, z: 900, rx: 250, rz: 160 }, { name: 'Centro', x: -46, z: -50, rx: 290, rz: 290 },
];
