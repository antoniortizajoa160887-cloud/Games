import { describe, expect, it } from 'vitest';
import { Rng } from '../src/core/rng';
import { Blocks, GRID, SHAPES } from '../src/arcade/rules/blocks';
import { Bubbles, COLS as UCOLS, LIMIT, RAINBOW, STONE } from '../src/arcade/rules/bubbles';
import { Catcher, HEARTS } from '../src/arcade/rules/catcher';
import { Comet, COLS as CCOLS, ROWS as CROWS } from '../src/arcade/rules/comet';
import { Fusion, NOVA, SIZE, TOP } from '../src/arcade/rules/fusion';
import { Gems, COLS as GCOLS, near, ROWS as GROWS } from '../src/arcade/rules/gems';
import { connected, daily, Drawing, type Graph, odd } from '../src/arcade/rules/lines';
import { ALIKE, FACES, Pairs, ROUNDS } from '../src/arcade/rules/pairs';
import { COLS as BCOLS, HIDDEN, ROWS as BROWS, shape, Shower } from '../src/arcade/rules/shower';

const seeds = [1, 2, 3, 4, 5, 6, 7, 8];

describe('Planet Fusion', () => {
  const set = (f: Fusion, tiers: number[]) => (f.cells = tiers.map((tier, i) => (tier ? { id: 100 + i, tier } : null)));
  const tiers = (f: Fusion) => f.cells.map(c => c?.tier ?? 0);

  it('joins equal planets once per move, from the side that they slide to', () => {
    const f = new Fusion(new Rng(1));
    set(f, [1, 1, 1, 1, 2, 0, 2, 3, 0, 0, 0, 0, 0, 0, 0, 0]);
    const m = f.move(3)!;
    expect(m.made.map(n => [n.at, n.tier])).toEqual([[0, 2], [1, 2], [4, 3]]);
    expect(tiers(f)[0]).toBe(2);
    expect(tiers(f).slice(4, 6)).toEqual([3, 3]);
    expect(m.gained).toBe(4 + 4 + 8);
    expect(f.score).toBe(16);
    expect(m.born).not.toBeNull();
  });

  it('does nothing when nothing can slide', () => {
    const f = new Fusion(new Rng(1));
    set(f, [1, 2, 3, 4, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0]);
    expect(f.move(0)).toBeNull();
    expect(f.move(3)).toBeNull();
    expect(tiers(f).filter(Boolean)).toHaveLength(4);
  });

  it('two Suns leave the board', () => {
    const f = new Fusion(new Rng(1));
    set(f, [TOP, 0, 0, TOP, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0]);
    const m = f.move(1)!;
    expect(m.novas).toEqual([3]);
    expect(f.score).toBe(NOVA);
    expect(tiers(f).filter(n => n === TOP)).toHaveLength(0);
  });

  it('undo gives the old board back, three times', () => {
    const f = new Fusion(new Rng(3));
    const old = tiers(f);
    let n = 0;
    for (const d of [0, 1, 2, 3, 0, 1]) if (n < 1 && f.move(d)) n++;
    expect(tiers(f)).not.toEqual(old);
    expect(f.undo()).toBe(true);
    expect(tiers(f)).toEqual(old);
    expect(f.undos).toBe(2);
    expect(f.undo()).toBe(false);
  });

  it.each(seeds)('random game %i ends stuck and can be saved at any time', seed => {
    const rng = new Rng(seed);
    const f = new Fusion(new Rng(seed + 50));
    for (let i = 0; i < 4000 && !f.stuck(); i++) {
      f.move(rng.int(4));
      const g = Fusion.load(JSON.parse(JSON.stringify(f.save())), rng);
      if (!f.stuck()) expect(g!.save()).toEqual(f.save());
    }
    expect(f.stuck()).toBe(true);
    expect([0, 1, 2, 3].every(d => f.move(d) === null)).toBe(true);
    expect(f.cells).toHaveLength(SIZE * SIZE);
  });

  it('broken saves are refused', () => {
    for (const bad of [null, {}, { c: [1, 2] }, { c: Array(16).fill(0) }, { c: Array(16).fill(99) }, 'x']) expect(Fusion.load(bad, new Rng(1))).toBeNull();
  });
});

describe('Gem Swap', () => {
  it.each(seeds)('starts quiet and with a move (%i)', seed => {
    const g = new Gems(new Rng(seed));
    expect(g.runs()).toHaveLength(0);
    const [a, b] = g.hint()!;
    expect(near(a, b)).toBe(true);
    expect(g.worth(a, b)).toBeGreaterThanOrEqual(3);
  });

  const row = (g: Gems, at: number, kinds: number[]) => kinds.forEach((k, i) => (g.cells[at + i]!.kind = k));
  /** a board without any match, with colours that never meet by chance */
  const calm = () => {
    const g = new Gems(new Rng(4));
    g.cells.forEach((c, i) => {
      c!.kind = 1 + ((i % GCOLS) + Math.floor(i / GCOLS) * 2) % 5;
      c!.power = '';
    });
    return g;
  };

  it('refuses a swap that matches nothing', () => {
    const g = calm();
    const moves = g.moves;
    let tried = 0;
    for (let i = 0; i < GCOLS - 1; i++) {
      if (g.worth(i, i + 1)) continue;
      expect(g.swap(i, i + 1)).toBe(false);
      tried++;
    }
    expect(tried).toBeGreaterThan(0);
    expect(g.moves).toBe(moves);
    expect(g.swap(0, 2)).toBe(false);
  });

  it('three in a row disappear and everything falls down', () => {
    const g = calm();
    row(g, 7 * GCOLS, [6, 6, 1, 6]);
    expect(g.swap(7 * GCOLS + 2, 7 * GCOLS + 3)).toBe(true);
    const c = g.clear()!;
    expect(c.gone.map(n => n.at).sort((a, b) => a - b)).toEqual([49, 50, 51]);
    expect(c.points).toBe(30);
    expect(g.cells.filter(x => !x)).toHaveLength(3);
    const falls = g.fall();
    expect(g.cells.every(Boolean)).toBe(true);
    expect(falls.filter(f => f.from < 0)).toHaveLength(3);
  });

  it('four make a line gem, five a diamond, and a diamond takes a colour', () => {
    const g = calm();
    row(g, 7 * GCOLS, [6, 6, 1, 6]);
    g.cells[6 * GCOLS + 2]!.kind = 6;
    g.cells[7 * GCOLS + 3]!.kind = 6;
    expect(g.swap(6 * GCOLS + 2, 7 * GCOLS + 2)).toBe(true);
    const c = g.clear()!;
    expect(c.born.map(b => b.gem.power)).toEqual(['col']);
    expect(c.born[0].at).toBe(7 * GCOLS + 2);

    const h = calm();
    row(h, 7 * GCOLS, [6, 6, 1, 6, 6]);
    h.cells[6 * GCOLS + 2]!.kind = 6;
    h.swap(6 * GCOLS + 2, 7 * GCOLS + 2);
    const before = h.moves;
    expect(h.clear()!.born[0].gem.power).toBe('star');
    expect(h.moves).toBe(before + 1);
    h.fall();
    while (h.clear()) h.fall();
    const star = h.cells.findIndex(x => x?.power === 'star');
    const to = star % GCOLS ? star - 1 : star + 1;
    const kind = h.cells[to]!.kind;
    if (!h.cells[to]!.power) {
      const n = h.cells.filter(x => x!.kind === kind).length;
      expect(h.swap(star, to)).toBe(true);
      expect(h.clear()!.gone.length).toBeGreaterThanOrEqual(n + 1);
    }
  });

  it.each(seeds)('whole game %i: the board is always full, quiet and playable', seed => {
    const g = new Gems(new Rng(seed));
    let guard = 0;
    while (g.moves > 0 && guard++ < 200) {
      const h = g.hint();
      if (!h) {
        g.shuffle();
        continue;
      }
      expect(g.swap(...h)).toBe(true);
      let steps = 0;
      while (g.clear()) {
        g.fall();
        expect(++steps).toBeLessThan(60);
      }
      expect(g.runs()).toHaveLength(0);
      expect(g.cells.every(c => c && (c.power === 'star' ? c.kind === 0 : c.kind >= 1 && c.kind <= 6))).toBe(true);
      expect(new Set(g.cells.map(c => c!.id)).size).toBe(GCOLS * GROWS);
      const l = Gems.load(JSON.parse(JSON.stringify(g.save())), new Rng(1));
      if (g.moves > 0) expect(l!.save()).toEqual(g.save());
    }
    guard = 0;
    while (g.fireLeft() && guard++ < 200) {
      g.clearLeft();
      g.fall();
      while (g.clear()) g.fall();
    }
    expect(guard).toBeLessThan(200);
    expect(g.cells.some(c => c!.power)).toBe(false);
    expect(g.score).toBeGreaterThan(500);
  });

  it('shuffling keeps the special gems', () => {
    const g = new Gems(new Rng(9));
    g.cells[3]!.power = 'bomb';
    g.cells[40]!.power = 'row';
    g.shuffle();
    expect(g.cells.filter(c => c!.power)).toHaveLength(2);
    expect(g.runs()).toHaveLength(0);
    expect(g.hint()).not.toBeNull();
  });
});

describe('Comet Trail', () => {
  it('comes back on the other side', () => {
    expect(Comet.go(5, 0)).toBe((CROWS - 1) * CCOLS + 5);
    expect(Comet.go(0, 3)).toBe(CCOLS - 1);
    expect(Comet.go(CCOLS - 1, 1)).toBe(0);
  });

  it('eats, grows and never turns around', () => {
    const c = new Comet(new Rng(2));
    expect(c.turn(2)).toBe(false);
    for (let i = 0; i < 4; i++) expect(c.step().dead).toBe(false);
    const n = c.body.length;
    const s = c.step();
    expect(s.ate?.kind).toBe('star');
    expect(c.score).toBe(50);
    c.step();
    expect(c.body).toHaveLength(n + 1);
    expect(c.items.filter(i => i.kind === 'star')).toHaveLength(1);
  });

  it('runs into its tail, but not with the orb', () => {
    const c = new Comet(new Rng(2));
    c.body = [100, 101, 102, 102 + CCOLS, 101 + CCOLS, 100 + CCOLS, 99 + CCOLS];
    c.dir = 3;
    c.turn(2);
    expect(c.step().dead).toBe(true);
    c.ghost = 5;
    expect(c.step().dead).toBe(false);
  });

  it('may follow the very end of its tail', () => {
    const c = new Comet(new Rng(2));
    c.items = [];
    c.body = [100, 101, 101 + CCOLS, 100 + CCOLS];
    c.dir = 3;
    c.turn(2);
    expect(c.step().dead).toBe(false);
  });

  it.each(seeds)('things never lie on the comet or on rocks (%i)', seed => {
    const rng = new Rng(seed);
    const c = new Comet(new Rng(seed));
    for (let i = 0; i < 3000; i++) {
      // a simple pilot: to the star, but never into something solid
      const solid = new Set([...c.body.slice(0, -1), ...c.rocks.map(r => r.at)]);
      const goal = c.items[0].at;
      const free = [0, 1, 2, 3].filter(d => (d + 2) % 4 !== c.dir && !solid.has(Comet.go(c.body[0], d)));
      free.sort((a, b) => c.near(Comet.go(c.body[0], a), goal) - c.near(Comet.go(c.body[0], b), goal));
      if (free.length) c.turn(rng.chance(0.05) ? rng.pick(free) : free[0]);
      c.tick(1 / c.speed);
      if (c.step().dead) break;
      const all = [...c.items.map(t => t.at), ...c.rocks.map(r => r.at)];
      expect(new Set(all).size).toBe(all.length);
      expect(c.items.filter(t => t.kind === 'star')).toHaveLength(1);
      for (const r of c.rocks) if (r.warn <= 0 && c.ghost <= 0) expect(c.body[0]).not.toBe(r.at);
    }
    expect(c.eaten).toBeGreaterThan(8);
  });
});

describe('Meteor Blocks', () => {
  const set = (b: Blocks, rows: string[]) => rows.forEach((r, y) => [...r].forEach((c, x) => (b.grid[y][x] = c === '.' ? 0 : 1)));

  it('every shape fits into an empty grid and starts at its corner', () => {
    const b = new Blocks(new Rng(1));
    b.grid = b.grid.map(r => r.map(() => 0));
    for (const s of SHAPES) {
      expect(Math.min(...s.cells.map(c => c[0]))).toBe(0);
      expect(Math.min(...s.cells.map(c => c[1]))).toBe(0);
      expect(b.fits(s.cells, 0, 0)).toBe(true);
      expect(b.fits(s.cells, GRID, 0)).toBe(false);
    }
  });

  it('a full row and a full column go together', () => {
    const b = new Blocks(new Rng(1));
    set(b, ['.1111111', '1.......', '1.......', '1.......', '1.......', '1.......', '1.......', '1.......']);
    b.tray = [{ kind: 1, shape: 0 }, { kind: 1, shape: 0 }, { kind: 1, shape: 0 }];
    const p = b.place(0, 0, 0)!;
    expect(p.rows).toEqual([0]);
    expect(p.cols).toEqual([0]);
    expect(p.points).toBe(1 + 10 * 4 + 200);
    expect(p.clean).toBe(true);
    expect(b.grid.flat().every(c => c === 0)).toBe(true);
    expect(b.tray[0]).toBeNull();
    expect(b.place(0, 0, 0)).toBeNull();
  });

  it('three new shapes come when all three are placed', () => {
    const b = new Blocks(new Rng(1));
    b.grid = b.grid.map(r => r.map(() => 0));
    b.tray = [0, 0, 0].map(() => ({ kind: 1, shape: 0 }));
    b.place(0, 0, 0);
    b.place(1, 2, 2);
    expect(b.tray.filter(Boolean)).toHaveLength(1);
    b.place(2, 4, 4);
    expect(b.tray.filter(Boolean)).toHaveLength(3);
  });

  it.each(seeds)('random game %i ends only when nothing fits', seed => {
    const rng = new Rng(seed);
    const b = new Blocks(new Rng(seed));
    let guard = 0;
    while (!b.over && guard++ < 3000) {
      const all: [number, number, number][] = [];
      b.tray.forEach((p, i) => p && b.spots(p).forEach(([x, y]) => all.push([i, x, y])));
      expect(all.length).toBeGreaterThan(0);
      const before = b.grid.flat().filter(Boolean).length;
      const [i, x, y] = rng.pick(all);
      const n = SHAPES[b.tray[i]!.shape].cells.length;
      const p = b.place(i, x, y)!;
      const gone = p.gone.length;
      expect(b.grid.flat().filter(Boolean).length).toBe(before + n - gone);
      if (!b.over) expect(Blocks.load(JSON.parse(JSON.stringify(b.save())), rng)!.save()).toEqual(b.save());
    }
    expect(b.over).toBe(true);
    b.tray.forEach(p => p && expect(b.spots(p)).toHaveLength(0));
  });
});

describe('Block Shower', () => {
  it('every shape has four cells in every turn', () => {
    for (let kind = 1; kind <= 7; kind++) {
      for (let turn = 0; turn < 4; turn++) expect(new Set(shape(kind, turn).map(String)).size).toBe(4);
      expect(shape(kind, 4)).toEqual(shape(kind, 0));
    }
  });

  it('gives all seven shapes before one comes again', () => {
    const b = new Shower(new Rng(1));
    const first = [b.piece.kind, ...b.queue.slice(0, 6)];
    expect(new Set(first).size).toBe(7);
  });

  const fill = (b: Shower, rows: number, gap: number) => {
    for (let y = HIDDEN + BROWS - rows; y < HIDDEN + BROWS; y++) for (let x = 0; x < BCOLS; x++) b.grid[y][x] = x === gap ? 0 : 2;
  };

  it('four lines at once', () => {
    const b = new Shower(new Rng(1));
    fill(b, 4, 9);
    b.piece = { kind: 5, turn: 1, x: 7, y: 4 };
    expect(b.fits(b.piece)).toBe(true);
    b.drop();
    const l = b.lock();
    expect(l.rows).toHaveLength(4);
    expect(l.points).toBe(800 + 1000);
    expect(l.clean).toBe(true);
    expect(b.lines).toBe(4);
  });

  it('turns at the wall by moving away from it', () => {
    const b = new Shower(new Rng(1));
    b.piece = { kind: 5, turn: 1, x: -2, y: 6 };
    expect(b.fits(b.piece)).toBe(true);
    expect(b.turn()).toBe(true);
    expect(b.cellsOf(b.piece).every(([x]) => x >= 0)).toBe(true);
  });

  it('hold works once per block', () => {
    const b = new Shower(new Rng(1));
    const [first, second] = [b.piece.kind, b.queue[0]];
    expect(b.swap()).toBe(true);
    expect([b.hold, b.piece.kind]).toEqual([first, second]);
    expect(b.swap()).toBe(false);
    b.drop();
    b.lock();
    expect(b.swap()).toBe(true);
    expect(b.piece.kind).toBe(first);
  });

  it.each(seeds)('random game %i ends and never loses a cell', seed => {
    const rng = new Rng(seed);
    const b = new Shower(new Rng(seed));
    let blocks = 0;
    while (!b.over && blocks < 800) {
      for (let i = 0; i < rng.int(4); i++) b.turn();
      const way = rng.chance(0.5) ? 1 : -1;
      for (let i = 0; i < rng.int(6); i++) b.move(way);
      b.drop();
      const before = b.grid.flat().filter(Boolean).length;
      const lines = b.lines;
      const { cells } = b.lock();
      blocks++;
      const inside = cells.filter(([, y]) => y >= 0).length;
      expect(b.grid.flat().filter(Boolean).length).toBe(before + inside - (b.lines - lines) * BCOLS);
      if (b.over) break;
      expect(Shower.load(JSON.parse(JSON.stringify(b.save())), rng)!.save().g).toEqual(b.save().g);
    }
    expect(b.over).toBe(true);
  });
});

describe('Bubble Nebula', () => {
  it('neighbours touch each other', () => {
    for (const parity of [0, 1]) {
      const b = new Bubbles(new Rng(1));
      b.parity = parity;
      for (let r = 0; r < 4; r++) {
        for (let c = 0; c < b.width(r); c++) {
          const p = b.place(r, c);
          expect(p.x).toBeGreaterThanOrEqual(0.5);
          expect(p.x).toBeLessThanOrEqual(UCOLS - 0.5);
          for (const n of b.around(r, c)) {
            const q = b.place(n.row, n.col);
            expect(Math.hypot(p.x - q.x, p.y - q.y)).toBeCloseTo(1, 5);
          }
        }
      }
    }
  });

  it('a row from above leaves all others in their columns', () => {
    const b = new Bubbles(new Rng(1));
    const x = b.rows[1].map((_, c) => b.place(1, c).x);
    b.misses = b.patience - 1;
    b.now = 1;
    b.rows = b.rows.map(r => r.map(q => q && { ...q, kind: 2 }));
    const s = b.shoot(Math.PI / 2);
    expect(s.popped).toHaveLength(0);
    expect(s.row).toBe(true);
    expect(b.rows[2].map((_, c) => b.place(2, c).x)).toEqual(x);
  });

  it('three of a colour pop, and what hangs on them falls', () => {
    const b = new Bubbles(new Rng(1));
    const ball = (kind: number, id: number) => ({ id, kind });
    b.parity = 0;
    b.rows = [Array(10).fill(null), Array(9).fill(null), Array(10).fill(null)];
    b.rows[0][4] = ball(1, 901);
    b.rows[0][5] = ball(1, 902);
    b.rows[0][0] = ball(3, 903);
    b.rows[1][5] = ball(2, 904);
    b.rows[2][6] = ball(STONE, 905);
    b.now = 1;
    // straight up from the middle lands under the two
    const s = b.shoot(Math.PI / 2);
    expect(s.path.at).toEqual({ row: 1, col: 4 });
    expect(s.popped.map(h => h.ball.id).sort()).toEqual([901, 902, s.ball.id].sort());
    expect(s.fell.map(h => h.ball.id).sort()).toEqual([904, 905]);
    expect(s.points).toBe(30 + 40);
  });

  it('the rainbow fits every colour, a stone none', () => {
    const b = new Bubbles(new Rng(1));
    b.parity = 0;
    b.rows = [Array(10).fill(null)];
    b.rows[0][3] = { id: 900, kind: 4 };
    b.rows[0][4] = { id: 901, kind: 5 };
    b.rows[0][5] = { id: 902, kind: STONE };
    b.rows[0][0] = { id: 903, kind: 1 };
    b.now = RAINBOW;
    const s = b.shoot(Math.PI / 2);
    expect(s.popped).toHaveLength(2);
    expect(b.ball(0, 5)?.kind).toBe(STONE);
  });

  it.each(seeds)('random game %i ends, and nothing ever floats', seed => {
    const rng = new Rng(seed);
    const b = new Bubbles(new Rng(seed));
    let shots = 0;
    while (!b.over && shots++ < 700) {
      const s = b.shoot(rng.range(0.2, 2.94));
      expect(s.path.at).not.toBeNull();
      if (s.wave) continue;
      // every bubble holds on to one above it, or to its row
      b.rows.forEach((r, row) => r.forEach((q, col) => {
        if (q && row > 0) expect(b.around(row, col).some(n => b.ball(n.row, n.col))).toBe(true);
      }));
      if (!b.over) expect(Bubbles.load(JSON.parse(JSON.stringify(b.save())), rng)!.save()).toEqual(b.save());
    }
    expect(b.over).toBe(true);
    expect(b.rows.length).toBeGreaterThan(LIMIT);
  });
});

describe('Star Pairs', () => {
  it('keeps pairs open and closes the others', () => {
    const p = new Pairs(new Rng(1));
    const a = p.cards[0].face;
    const same = p.cards.findIndex((c, i) => i > 0 && c.face === a);
    const other = p.cards.findIndex(c => c.face !== a);
    expect(p.flip(0).result).toBe('one');
    expect(p.flip(0).result).toBeNull();
    expect(p.flip(other).result).toBe('miss');
    expect(p.flip(same)).toMatchObject({ closed: [0, other], result: 'one' });
    expect(p.flip(0)).toMatchObject({ result: 'pair', points: 40 });
    expect(p.found).toBe(1);
  });

  it.each(seeds)('all rounds can be played to the end, without lookalikes (%i)', seed => {
    const p = new Pairs(new Rng(seed));
    for (let r = 0; r < ROUNDS.length; r++) {
      const faces = new Set(p.cards.map(c => c.face));
      expect(p.cards).toHaveLength(ROUNDS[r].cols * ROUNDS[r].rows);
      expect(faces.size).toBe(p.pairs);
      expect(Math.max(...faces)).toBeLessThan(FACES);
      for (const g of ALIKE) expect(g.filter(f => faces.has(f)).length).toBeLessThanOrEqual(1);
      for (const f of faces) p.cards.forEach((c, i) => c.face === f && p.flip(i));
      expect(p.complete).toBe(true);
      expect(p.advance(p.bonus(20))).toBe(r < ROUNDS.length - 1);
    }
    expect(p.score).toBeGreaterThan(3000);
  });
});

describe('Star Catcher', () => {
  it('stars pay more in a row, rocks cost a heart', () => {
    const c = new Catcher(new Rng(1), 14, 16);
    const drop = (kind: 'star' | 'rock') => {
      c.drops = [{ id: 1, kind, x: 5, y: 13.9, vy: 6, mid: 5, swing: 0, phase: 0, r: 0.4, caught: 0, dead: false }];
      return c.step(1 / 60, 5).touches[0];
    };
    for (let i = 0; i < 7; i++) expect(drop('star').points).toBe(10);
    expect(drop('star').points).toBe(20);
    expect(drop('rock').hurt).toBe(true);
    expect(c.hearts).toBe(HEARTS - 1);
    expect(c.streak).toBe(0);
    // no second hit right away
    expect(drop('rock').hurt).toBe(false);
  });

  it.each(seeds)('a player who stands still loses, everything stays in the sky (%i)', seed => {
    const c = new Catcher(new Rng(seed), 14, 16);
    for (let i = 0; i < 60 * 400 && !c.over; i++) {
      c.step(1 / 60, 5);
      for (const d of c.drops) expect(d.x).toBeGreaterThanOrEqual(0);
      for (const d of c.drops) expect(d.x).toBeLessThanOrEqual(10);
    }
    expect(c.over).toBe(true);
  });
});

describe('Star Lines', () => {
  /** Draws the whole figure with Hierholzer's walk. */
  const solve = (g: Graph) => {
    const used = g.edges.map(() => false);
    const start = odd(g)[0] ?? 0;
    const stack = [start];
    const out: number[] = [];
    while (stack.length) {
      const v = stack[stack.length - 1];
      const e = g.edges.findIndex((q, i) => !used[i] && q.includes(v));
      if (e < 0) out.push(stack.pop()!);
      else {
        used[e] = true;
        stack.push(g.edges[e][0] === v ? g.edges[e][1] : g.edges[e][0]);
      }
    }
    return out;
  };

  it('every day has three different figures that can be drawn in one go', () => {
    const sizes = [0, 0, 0];
    for (let d = 0; d < 120; d++) {
      const three = daily(`2027-01-${d}`);
      expect(new Set(three.map(g => g.sky)).size).toBe(3);
      three.forEach((g, i) => {
        sizes[i] += g.edges.length;
        expect(connected(g)).toBe(true);
        expect([0, 2]).toContain(odd(g).length);
        const dr = new Drawing(g);
        for (const n of solve(g)) expect(dr.go(n)).toBe(true);
        expect(dr.complete).toBe(true);
      });
    }
    expect(sizes[0]).toBeLessThan(sizes[1]);
    expect(sizes[1]).toBeLessThan(sizes[2]);
  });

  it('the same day gives the same figures', () => {
    expect(daily('2027-03-04')).toEqual(daily('2027-03-04'));
  });

  it('undo takes the last line back', () => {
    const d = new Drawing(daily('2027-03-04')[0]);
    const [a, b] = d.graph.edges[0];
    d.go(a);
    expect(d.go(b)).toBe(true);
    expect(d.go(a)).toBe(false);
    d.undo();
    expect(d.at).toBe(a);
    expect(d.left).toBe(d.graph.edges.length);
    d.undo();
    expect(d.at).toBe(-1);
  });
});
