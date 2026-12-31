/** Tipografías del juego, servidas con él (licencias en CREDITOS.md). */
import '@fontsource/overpass/latin-400.css';
import '@fontsource/overpass/latin-600.css';
import '@fontsource/overpass/latin-800.css';
import '@fontsource/yellowtail/latin-400.css';
import '@fontsource/lobster/latin-400.css';
import '@fontsource/pacifico/latin-400.css';
import '@fontsource/abril-fatface/latin-400.css';
import '@fontsource/alfa-slab-one/latin-400.css';
import '@fontsource/bebas-neue/latin-400.css';
import '@fontsource/josefin-sans/latin-600.css';
import '@fontsource/oswald/latin-600.css';
import { SHOP_FONTS } from '../world/shopfronts';

/** Hay que esperarlas: los rótulos se pintan en un lienzo y no se repintan solos. */
export const loadFonts = () => Promise.all(['400 20px Overpass', '600 20px Overpass', '800 20px Overpass', ...SHOP_FONTS].map((f) => document.fonts.load(f, 'Añ€').catch(() => [])));
