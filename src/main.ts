import './ui/style.css';
import { Game } from './game';
import { route } from './gameplay/route';

const canvas = document.getElementById('view') as HTMLCanvasElement;
const ui = document.getElementById('ui')!;

function fatal(title: string, text: string) {
  ui.innerHTML = '';
  const d = document.createElement('div');
  d.className = 'screen pause';
  const card = document.createElement('div'); card.className = 'card';
  const h = document.createElement('h2'); h.textContent = title;
  const p = document.createElement('p'); p.textContent = text; p.style.margin = '0';
  card.append(h, p); d.append(card); ui.append(d);
}

if (!document.createElement('canvas').getContext('webgl2')) {
  fatal('Falta WebGL 2', 'Activa la aceleración por hardware en los ajustes del navegador o prueba con Chrome, Edge o Firefox actualizados.');
} else {
  const game = new Game(canvas, ui);
  if (import.meta.env.DEV) Object.assign(window, { game, __route: route }); // consola de depuración, solo en desarrollo
  game.load().catch((e: Error) => { console.error(e); fatal('No se pudo arrancar', e.message); });
}
