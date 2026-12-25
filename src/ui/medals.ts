/** Bronze, silver and gold while a game for points is running. */
import { sound } from '../audio/audio';
import { num, tk } from '../i18n';
import { buzz } from '../platform/native';
import { MARKS, MEDALS } from '../save/medals';
import type { GameId } from '../save/profile';
import { hud } from './app';
import { clear, h, pic } from './dom';
import { glyph } from './parts';

/** The small sign under the score with what the next medal needs. */
export class NextMedal {
  readonly el = h('span', { class: 'nextm' });
  private at = -1;

  constructor(id: GameId, private marks = MARKS[id]) {}

  /** Shows the medal after this many points, and celebrates one that was just reached. */
  set(score: number) {
    const marks = this.marks;
    if (!marks) return;
    const n = marks.filter(m => score >= m).length;
    if (n === this.at) return;
    if (this.at >= 0 && n > this.at) this.won(n - 1);
    this.at = n;
    clear(this.el).append(pic('rewards/' + MEDALS[Math.min(2, n)]), n < 3 ? h('b', { class: 'num' }, num(marks[n])) : glyph('check'));
  }

  private won(i: number) {
    const el = h('div', { class: 'medalpop' }, pic('rewards/' + MEDALS[i]), h('b', tk('medal.' + MEDALS[i])));
    hud().append(el);
    setTimeout(() => el.remove(), 1900);
    sound.play('tada', { vol: 0.75 });
    buzz('medium');
  }
}
