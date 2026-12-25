/** How to play, for every game: a picture and one or two short sentences per page. */
import type { GameId } from '../save/profile';

/** [sprite, x, y, width] in percent of the picture, with an optional move */
export type Scene = [string, number, number, number, string?][];
export interface Page {
  scene: Scene;
  en: [string, string];
  es: [string, string];
}

const P = (n: number) => `pieces-space/${n}`;

const AIM: Page = {
  scene: [['luma-ufo/idle', 50, 33, 36, 'sway'], [P(4), 50, 64, 12, 'sway'], ['icons/hand', 62, 84, 14, 'sway']],
  en: ['Aim and drop', 'Slide your finger to aim. Lift it and Luma lets the piece fall.'],
  es: ['Apunta y suelta', 'Desliza el dedo para apuntar. Levántalo y Luma deja caer la pieza.'],
};
const JOIN: Page = {
  scene: [[P(5), 16, 52, 22, 'near'], [P(5), 40, 52, 22, 'near2'], ['icons/next', 60, 52, 8], [P(6), 82, 52, 28, 'pop']],
  en: ['Equal pieces join', 'Two equal pieces that touch become the next, bigger one. There are 11 sizes.'],
  es: ['Las iguales se unen', 'Dos piezas iguales que se tocan se vuelven la siguiente, más grande. Hay 11 tamaños.'],
};
const TOP: Page = {
  scene: [[P(9), 24, 74, 34], [P(8), 60, 76, 28], [P(6), 84, 78, 20], [P(5), 44, 40, 17, 'float'], [P(7), 72, 42, 22], ['luma-ufo/worried', 24, 28, 26, 'float']],
  en: ['Mind the line', 'If the pile stays above the dotted line for three seconds, the game ends.'],
  es: ['Cuidado con la línea', 'Si la pila pasa la línea de puntos por tres segundos, el juego termina.'],
};
const HELP: Page = {
  scene: [['icons/pocket', 14, 50, 20], ['icons/pin', 38, 50, 18, 'float'], ['icons/switch', 61, 50, 19, 'float'], ['icons/wand', 85, 50, 19, 'float']],
  en: ['Helpers', 'The pocket keeps a piece for later. Pin pops a piece, Switch trades two, Wand makes one grow.'],
  es: ['Ayudas', 'El bolsillo guarda una pieza. El Alfiler quita una, el Cambio mueve dos y la Varita hace crecer una.'],
};

export const GUIDES: Record<GameId, Page[]> = {
  voyage: [
    {
      scene: [['figures-space/Ori', 50, 48, 62, 'glow']],
      en: ['Light up the sky', 'Every level is a real constellation. Reach its goals and its stars shine again.'],
      es: ['Enciende el cielo', 'Cada nivel es una constelación real. Cumple sus metas y sus estrellas brillan otra vez.'],
    },
    AIM, JOIN,
    {
      scene: [[P(3), 22, 34, 18], [P(4), 50, 34, 20], ['objects/starlet', 78, 34, 20], ['icons/star', 32, 76, 15, 'pop'], ['icons/star', 50, 74, 18, 'pop'], ['icons/star', 68, 76, 15, 'pop']],
      en: ['Goals and stars', 'The goals are at the top. The drops you save turn into stars, up to three per level.'],
      es: ['Metas y estrellas', 'Las metas están arriba. Las piezas que ahorras se vuelven estrellas: hasta tres por nivel.'],
    },
    HELP,
    {
      scene: [['boss-space/idle', 30, 50, 46, 'float'], ['icons/magnet', 72, 32, 20, 'pop'], [P(6), 64, 74, 18], [P(6), 82, 74, 18]],
      en: ['Bosses and the Pulse', 'Joins throw sparks at a grumpy boss. When the Pulse is full, tap it: twins fly together.'],
      es: ['Jefes y el Pulso', 'Las uniones lanzan chispas al jefe gruñón. Cuando el Pulso se llene, tócalo: las gemelas se atraen.'],
    },
  ],
  endless: [AIM, JOIN, TOP,
    {
      scene: [['luma/think', 26, 52, 32], ['icons/coin', 58, 32, 16, 'pop'], [P(7), 80, 32, 20], ['objects/capsule', 70, 74, 20, 'float']],
      en: ['Wishes and gifts', 'Luma makes wishes: grant them for coins and a Pulse. Open gift capsules by joining next to them.'],
      es: ['Deseos y regalos', 'Luma pide deseos: cúmplelos y ganas monedas y un Pulso. Abre las cápsulas con uniones a su lado.'],
    }, HELP],
  rush: [AIM, JOIN, {
    scene: [['covers/rush', 50, 50, 100]],
    en: ['Beat the clock', 'You have 75 seconds. Big joins and chains add time.'],
    es: ['Gánale al reloj', 'Tienes 75 segundos. Las uniones grandes y las cadenas suman tiempo.'],
  }],
  tiny: [AIM, JOIN, {
    scene: [['covers/tiny', 50, 50, 100]],
    en: ['Very little room', 'This dome is tiny. Plan every drop and keep the pile low.'],
    es: ['Muy poco espacio', 'Este domo es diminuto. Piensa cada pieza y mantén baja la pila.'],
  }],
  zen: [AIM, JOIN, {
    scene: [['covers/zen', 50, 50, 100]],
    en: ['No hurry', 'There is no end here. When the dome is full, Luma tidies up. Leave whenever you like.'],
    es: ['Sin prisa', 'Aquí no hay final. Si el domo se llena, Luma lo ordena. Sal cuando quieras.'],
  }],
  daily: [{
    scene: [['covers/daily', 50, 50, 100]],
    en: ['One dome a day', 'Every day has a new dome, and everybody gets the same pieces in it.'],
    es: ['Un domo por día', 'Cada día hay un domo nuevo y todos reciben las mismas piezas.'],
  }, {
    scene: [['rewards/bronze', 20, 52, 24, 'float'], ['rewards/silver', 50, 48, 26, 'float'], ['rewards/gold', 80, 44, 28, 'float']],
    en: ['Three marks', 'Fifty drops, as many points as you can. Bronze, silver and gold pay coins once a day.'],
    es: ['Tres marcas', 'Cincuenta piezas y todos los puntos que puedas. Bronce, plata y oro pagan monedas una vez al día.'],
  }],
  lines: [{
    scene: [['covers/lines', 50, 50, 100]],
    en: ['One line', 'Draw the whole figure without lifting your finger. Go over every line exactly once.'],
    es: ['Una sola línea', 'Dibuja toda la figura sin levantar el dedo. Pasa por cada línea una sola vez.'],
  }, {
    scene: [['luma/scope', 28, 52, 32], ['icons/star', 64, 34, 18, 'pop'], ['icons/star', 82, 70, 14, 'pop']],
    en: ['Where to start', 'Stars with an odd number of lines are good places to begin. You can cross a star again and again.'],
    es: ['Por dónde empezar', 'Las estrellas con un número impar de líneas son buen comienzo. Puedes pasar varias veces por una estrella.'],
  }],
  catcher: [{
    scene: [['luma-basket/run', 50, 66, 38, 'sway'], ['objects/starlet', 26, 24, 13, 'fall'], ['objects/starlet', 70, 18, 13, 'fall'], ['icons/hand', 78, 80, 14, 'sway']],
    en: ['Catch the stars', 'Slide your finger and Luma runs with the basket. Fast catches in a row are worth more.'],
    es: ['Atrapa las estrellas', 'Desliza el dedo y Luma corre con la canasta. Varias seguidas valen más.'],
  }, {
    scene: [['objects/rock', 24, 44, 22, 'fall'], ['objects/bomb', 52, 40, 20, 'fall'], ['icons/heart', 80, 44, 20, 'pop']],
    en: ['Watch out', 'Rocks and bombs cost a heart. You have three hearts, and a falling heart gives one back.'],
    es: ['¡Cuidado!', 'Las rocas y las bombas quitan un corazón. Tienes tres, y un corazón que cae te devuelve uno.'],
  }, {
    scene: [['icons/magnet', 28, 50, 24, 'pop'], ['objects/bubble', 70, 50, 34, 'float'], ['luma-basket/run', 70, 53, 22, 'float']],
    en: ['Little helpers', 'The magnet pulls the stars to Luma. The bubble takes one hit for you.'],
    es: ['Pequeñas ayudas', 'El imán atrae las estrellas hacia Luma. La burbuja aguanta un golpe por ti.'],
  }],
  fusion: [{
    scene: [[P(6), 18, 50, 20, 'near'], [P(6), 40, 50, 20, 'near2'], ['icons/next', 60, 50, 8], [P(7), 82, 50, 24, 'pop']],
    en: ['Slide everything', 'Swipe in any direction. All planets slide, and two equal ones that meet become one.'],
    es: ['Desliza todo', 'Desliza en cualquier dirección. Todos los planetas se mueven y dos iguales que chocan se unen.'],
  }, {
    scene: [[P(11), 50, 48, 46, 'glow']],
    en: ['Reach the Sun', 'A small planet appears after every move. The game ends when nothing can move. You can undo three times.'],
    es: ['Llega al Sol', 'Después de cada jugada aparece un planeta pequeño. Termina cuando nada se mueve. Puedes deshacer tres veces.'],
  }],
  blocks: [{
    scene: [['covers/blocks', 50, 50, 100]],
    en: ['Drag and drop', 'Drag a shape onto the board. It floats above your finger, so you always see where it goes.'],
    es: ['Arrastra y suelta', 'Arrastra una figura al tablero. Flota encima de tu dedo para que siempre veas dónde cae.'],
  }, {
    scene: [['blocks/4', 15, 60, 10.4], ['blocks/4', 25, 60, 10.4], ['blocks/4', 35, 60, 10.4], ['blocks/1', 45, 60, 10.4], ['blocks/1', 55, 60, 10.4], ['blocks/1', 45, 43, 10.4], ['blocks/3', 65, 60, 10.4], ['blocks/3', 75, 60, 10.4], ['blocks/3', 65, 43, 10.4], ['blocks/3', 75, 43, 10.4], ['blocks/2', 85, 60, 10.4, 'near'], ['icons/star', 24, 28, 14, 'pop']],
    en: ['Fill lines', 'A full row or column bursts. Several at once, or one after the other, are worth many more points.'],
    es: ['Llena líneas', 'Una fila o columna llena estalla. Varias a la vez, o una tras otra, dan muchos más puntos.'],
  }, {
    scene: [['blocks/3', 14, 43.5, 8.2], ['blocks/3', 22, 43.5, 8.2], ['blocks/3', 14, 56.5, 8.2], ['blocks/3', 22, 56.5, 8.2], ['blocks/1', 42, 43.5, 8.2], ['blocks/1', 50, 43.5, 8.2], ['blocks/1', 58, 43.5, 8.2], ['blocks/1', 50, 56.5, 8.2], ['blocks/7', 78, 37, 8.2], ['blocks/7', 78, 50, 8.2], ['blocks/7', 86, 50, 8.2], ['blocks/7', 86, 63, 8.2]],
    en: ['Save some room', 'When all three shapes are placed, three new ones come. The game ends when none of them fits.'],
    es: ['Guarda espacio', 'Cuando colocas las tres figuras, llegan otras tres. El juego termina cuando ninguna cabe.'],
  }],
  bubbles: [{
    scene: [['bubbles/1', 34, 30, 17], ['bubbles/1', 51, 30, 17], ['bubbles/2', 68, 30, 17], ['bubbles/1', 50, 76, 17, 'rise'], ['icons/hand', 70, 82, 14, 'sway']],
    en: ['Aim and shoot', 'Slide to aim and let go to shoot. Three or more of a color pop. You can bounce off the walls.'],
    es: ['Apunta y dispara', 'Desliza para apuntar y suelta para disparar. Tres o más del mismo color revientan. Puedes rebotar en las paredes.'],
  }, {
    scene: [['bubbles/3', 30, 24, 17], ['bubbles/4', 47, 34, 17], ['bubbles/5', 56, 56, 17, 'fall'], ['bubbles/6', 40, 60, 17, 'fall'], ['bubbles/7', 82, 40, 17, 'float']],
    en: ['Let them fall', 'Bubbles that hang from nothing fall down for extra points. The rainbow bubble fits every color.'],
    es: ['Hazlas caer', 'Las burbujas que quedan sueltas caen y dan más puntos. La burbuja arcoíris sirve para todos los colores.'],
  }],
  comet: [{
    scene: [[P(3), 28, 50, 20], [P(1), 46, 50, 13], [P(1), 60, 50, 12], [P(1), 73, 50, 11], ['icons/star', 10, 50, 13, 'pop'], ['icons/hand', 40, 82, 14, 'sway']],
    en: ['Swipe to steer', 'Swipe to turn the comet. Every star makes its tail longer.'],
    es: ['Desliza para girar', 'Desliza para girar el cometa. Cada estrella hace crecer su cola.'],
  }, {
    scene: [['objects/rock', 30, 48, 24], ['objects/rock2', 68, 48, 24]],
    en: ['Mind your tail', 'Do not run into your tail or the rocks. The edges are open: you come back on the other side.'],
    es: ['Cuida tu cola', 'No choques con tu cola ni con las rocas. Los bordes están abiertos: sales por el otro lado.'],
  }, {
    scene: [['objects/starlet', 20, 50, 20, 'pop'], ['objects/capsule', 50, 50, 21, 'float'], ['objects/orb', 80, 50, 21, 'float']],
    en: ['Quick helpers', 'The big star is worth a lot, the present makes your tail shorter, and the orb lets you fly through everything.'],
    es: ['Ayudas rápidas', 'La estrella grande vale mucho, el regalo acorta tu cola y el orbe te deja atravesar todo.'],
  }],
  gems: [{
    scene: [['match3/1', 24, 36, 17], ['match3/1', 42, 36, 17], ['match3/3', 60, 36, 17, 'near'], ['match3/1', 60, 70, 17, 'rise'], ['match3/5', 24, 70, 17], ['match3/2', 42, 70, 17], ['icons/hand', 76, 78, 14, 'sway']],
    en: ['Swap two gems', 'Swipe a gem to trade it with its neighbor. Three or more in a row disappear.'],
    es: ['Cambia dos gemas', 'Desliza una gema para cambiarla con su vecina. Tres o más en fila desaparecen.'],
  }, {
    scene: [['match3/4', 20, 50, 20, 'pop'], ['match3/6', 50, 50, 20, 'glow'], ['match3/8', 80, 50, 20, 'glow']],
    en: ['Special gems', 'Four in a row clears a whole line, an L or a T explodes, and five clears a color. 25 moves, make them count.'],
    es: ['Gemas especiales', 'Cuatro en fila limpian una línea, una L o una T explotan y cinco limpian un color. Tienes 25 jugadas.'],
  }],
  pairs: [{
    scene: [['cards/back', 20, 50, 24], ['cards/front', 50, 50, 24, 'near'], ['cards/front', 80, 50, 24, 'near2'], [P(8), 50, 50, 16, 'near'], [P(8), 80, 50, 16, 'near2']],
    en: ['Find the pairs', 'Turn over two cards. If they match, they stay open. Remember the others!'],
    es: ['Encuentra los pares', 'Voltea dos cartas. Si son iguales, se quedan abiertas. ¡Recuerda las demás!'],
  }, {
    scene: [['luma/think', 28, 52, 32], ['icons/time', 62, 50, 18, 'float'], ['icons/star', 84, 50, 18, 'pop']],
    en: ['Quick and tidy', 'Few tries and several pairs in a row give more points. Every round has more cards.'],
    es: ['Rápido y sin errores', 'Pocos intentos y varios pares seguidos dan más puntos. Cada ronda tiene más cartas.'],
  }],
  shower: [{
    scene: [['blocks/1', 26, 28, 13], ['blocks/1', 39, 28, 13], ['blocks/1', 52, 28, 13], ['blocks/1', 39, 48, 13], ['icons/hand', 74, 66, 16, 'sway']],
    en: ['Move and turn', 'Slide sideways to move, tap to turn, slide down to go faster, flick down to drop.'],
    es: ['Mueve y gira', 'Desliza a los lados para mover, toca para girar, baja el dedo para ir más rápido y lánzalo hacia abajo para soltar.'],
  }, {
    scene: [['blocks/2', 14, 62, 13], ['blocks/3', 27, 62, 13], ['blocks/4', 40, 62, 13], ['blocks/5', 53, 62, 13], ['blocks/6', 66, 62, 13], ['blocks/7', 79, 62, 13], ['icons/star', 50, 30, 16, 'pop']],
    en: ['Fill a line', 'A full line disappears. Four lines at once are worth the most. Keep a block for later with Hold.'],
    es: ['Llena una línea', 'Una línea llena desaparece. Cuatro a la vez valen más. Con Guardar dejas un bloque para después.'],
  }],
};
