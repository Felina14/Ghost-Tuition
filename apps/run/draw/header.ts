import { START_LIVES } from '../game/constants';
import { RUN_LEVELS } from '../game/levels';
import type { RunState } from '../game/types';

export interface HeaderText {
  /** For example "Lives: 2 of 3". */
  readonly lives: string;
  /** Hearts: filled for a life left, hollow for a life lost (shape, not colour). */
  readonly hearts: string;
  readonly score: string;
  /** For example "Level 2 of 4". */
  readonly level: string;
}

/** The words and icons of the stage header for a state (Req 4.6). Pure. */
export function headerText(state: RunState): HeaderText {
  const lives = Math.max(0, Math.min(START_LIVES, state.lives));
  return {
    lives: `Lives: ${lives} of ${START_LIVES}`,
    hearts: '♥'.repeat(lives) + '♡'.repeat(START_LIVES - lives),
    score: `Score: ${state.score}`,
    level: `Level ${RUN_LEVELS.indexOf(state.level) + 1} of ${RUN_LEVELS.length}`,
  };
}

export interface Header {
  readonly element: HTMLElement;
  update(state: RunState): void;
}

const STYLE = `
.run-sr-only{position:absolute;width:1px;height:1px;margin:-1px;padding:0;border:0;overflow:hidden;clip:rect(0 0 0 0);clip-path:inset(50%);white-space:nowrap}
`;

/**
 * The run status for screen readers: lives, score and the support level, as text. It is hidden visually (the canvas shows hearts and the
 * score) but not hidden from assistive technology. Not a live region, so it never doubles the announcements.
 */
export function createHeader(doc: Document): Header {
  const el = doc.createElement('div');
  el.className = 'run-header run-sr-only';
  el.setAttribute('role', 'group');
  el.setAttribute('aria-label', 'Run status');
  const style = doc.createElement('style');
  style.textContent = STYLE;
  const lives = doc.createElement('span');
  const hearts = doc.createElement('span');
  hearts.className = 'hearts';
  hearts.setAttribute('aria-hidden', 'true');
  const livesText = doc.createElement('span');
  lives.append(hearts, doc.createTextNode(' '), livesText);
  const score = doc.createElement('span');
  const level = doc.createElement('span');
  el.append(style, lives, score, level);
  return {
    element: el,
    update(state) {
      const t = headerText(state);
      hearts.textContent = t.hearts;
      livesText.textContent = t.lives;
      score.textContent = t.score;
      level.textContent = t.level;
    },
  };
}
