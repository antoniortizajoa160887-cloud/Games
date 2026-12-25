/** Names of the pieces, smallest first. The last one is the wildcard. */
import type { ThemeId } from '../data/levels';

export const NAMES: Record<'en' | 'es', Record<ThemeId, string[]>> = {
  en: {
    space: ['Stardust', 'Moon Pebble', 'Iceball', 'Asteroid', 'Moon', 'Red Planet', 'Garden World', 'Earth', 'Ringed Planet', 'Gas Giant', 'Sun', 'Wild Star'],
    sea: ['Pearl', 'Snail Shell', 'Urchin', 'Clownfish', 'Pufferfish', 'Crab', 'Octopus', 'Turtle', 'Dolphin', 'Orca', 'Whale', 'Wild Star'],
    gems: ['Opal', 'Amethyst', 'Topaz', 'Aquamarine', 'Peridot', 'Rose Quartz', 'Garnet', 'Sapphire', 'Emerald', 'Ruby', 'Diamond', 'Wild Star'],
    sweets: ['Gumdrop', 'Mint', 'Lollipop', 'Cookie', 'Macaron', 'Donut', 'Truffle', 'Cupcake', 'Pudding', 'Cake', 'Star Cake', 'Wild Star'],
  },
  es: {
    space: ['Polvo estelar', 'Piedrita lunar', 'Bola de hielo', 'Asteroide', 'Luna', 'Planeta rojo', 'Mundo jardín', 'Tierra', 'Planeta anillado', 'Gigante gaseoso', 'Sol', 'Estrella comodín'],
    sea: ['Perla', 'Caracola', 'Erizo', 'Pez payaso', 'Pez globo', 'Cangrejo', 'Pulpo', 'Tortuga', 'Delfín', 'Orca', 'Ballena', 'Estrella comodín'],
    gems: ['Ópalo', 'Amatista', 'Topacio', 'Aguamarina', 'Peridoto', 'Cuarzo rosa', 'Granate', 'Zafiro', 'Esmeralda', 'Rubí', 'Diamante', 'Estrella comodín'],
    sweets: ['Gomita', 'Menta', 'Paleta', 'Galleta', 'Macaron', 'Dona', 'Trufa', 'Panquecito', 'Flan', 'Pastel', 'Pastel estrella', 'Estrella comodín'],
  },
};
