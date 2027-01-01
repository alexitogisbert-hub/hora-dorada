/** Portugués de Brasil para lo que va pintado dentro de las tiendas de Río. Las demás ciudades siguen con sus textos. */
const PT: Record<string, string> = {
  // salas y cartelería
  SALIDA: 'SAÍDA', Privado: 'Privativo', 'euros / kilo': 'reais / kg',
  VERMUT: 'CHOPE', 'de grifo, con aceituna': 'gelado, no balcão', Jueves: 'Sexta', 'arroz al horno': 'dia de feijoada', 'Noche de jazz': 'Roda de samba', 'viernes, 22 h': 'sábado, 20h',
  'Protege tu piel': 'Proteja sua pele', 'pregunta por tu fototipo': 'use filtro solar todo dia', 'Tensión arterial': 'Pressão arterial', 'mídela aquí': 'meça aqui', 'Vacuna de la gripe': 'Vacina da gripe', 'desde octubre': 'a partir de abril',
  'De la huerta': 'Direto da roça', 'recogido esta mañana': 'colhido hoje cedo', 'Pan de masa madre': 'Pão quentinho', 'cada dos horas': 'fornada de hora em hora', Temporada: 'Da estação', 'higos · uva · granada': 'manga · caju · abacaxi',
  'Nueva temporada': 'Coleção nova', 'lino y algodón': 'leve e fresca', Rebajas: 'Liquidação', 'hasta el 50 %': 'até 50% off', Arreglos: 'Consertos', 'en 48 horas': 'em 48 horas',
  'Hechos a mano': 'Feitas à mão', 'en Elche': 'couro e borracha', 'Segundo par': 'Segundo par', 'a mitad de precio': 'pela metade do preço', 'Tu talla': 'Seu número', 'del 35 al 47': 'do 33 ao 45',
  'Especial del día': 'Feijoada completa', 'Sopa de la casa': 'Moqueca de peixe', 'Pescado de lonja': 'Filé à milanesa', 'Arroz al horno': 'Bolinho de bacalhau', 'Postre casero': 'Pudim de leite', 'Café incluido': 'Cafezinho incluso',
  // género de las estanterías
  'Tosilán': 'Tossilan', 'Gastrín': 'Gastrin', 'Rinofrés': 'Rinofresh', 'jarabe 200 ml': 'xarope 200 ml', 'crema SPF 50': 'creme FPS 50',
  Galletas: 'Biscoito', Cacao: 'Cacau', Pasta: 'Macarrão', 'Té verde': 'Chá verde', Lentejas: 'Feijão', 'Azúcar': 'Açúcar', Harina: 'Farinha', Muesli: 'Granola', 'Sal marina': 'Sal grosso',
};
let rio = false;
/** Lo que se monte a partir de ahora, ¿está en Río? */
export const falarPt = (v: boolean) => { rio = v; };
export const emPt = () => rio;
export const t = (s: string) => (rio ? PT[s] ?? s : s);
