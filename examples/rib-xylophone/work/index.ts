// The rib xylophone's own work area, mounted by the lesson through `stageArt.mountWork`: Bones's chest with eight bars. Output only: it draws what the Interpreter
// commits and what the lesson says it shows, and it never decides a result. A tap, a click, Enter or Space on a bar goes to the Interpreter through the host's
// `press`, the same path as the keys 1 to 8 that the lesson delivers itself.
import { diagnostic } from '../../../skeleton/index';
import type { DemoStep, Item, JsonValue, StageArt, StageChrome, WorkHost, WorkState, WorkView } from '../../../skeleton/index';
import './board.css';
import { compareTunes, guidedPositions, hintLevel, tuneOf } from '../checker';
import { BAR_COUNT, BAR_FREQS_HZ, BAR_LIT_MS, BAR_SHAKE_MS, BAR_PART_PREFIX, RESTART_DELAY_MS, TONE_MS } from '../constants';
import { barOfStep } from '../demonstration';
import { createBoard } from './board';
import { ribLayout } from './layout';

/** The bars the Interpreter has committed so far (`{ played: [...] }`), or an empty list when the committed value is not that. */
export function playedOf(committed: JsonValue | null): number[] {
  if (committed === null || typeof committed !== 'object' || Array.isArray(committed)) return [];
  const played = (committed as { readonly played?: unknown }).played;
  return Array.isArray(played) ? played.filter((n): n is number => typeof n === 'number' && Number.isInteger(n) && n >= 1 && n <= BAR_COUNT) : [];
}

/** The bar a mark names (`bar-3` gives 3), or null. */
export function barOfMark(mark: string | null): number | null {
  if (mark === null || !mark.startsWith(BAR_PART_PREFIX)) return null;
  const n = Number(mark.slice(BAR_PART_PREFIX.length));
  return Number.isInteger(n) && n >= 1 && n <= BAR_COUNT ? n : null;
}

/** An item as the checker reads it, from what the work state holds. */
const itemOf = (state: WorkState): Item | null => (state.item === null ? null : { id: state.item.id, label: state.item.id, pass: { consecutiveCorrect: 1 }, target: state.item.target as Item['target'] });

/** Mounts the rib board in `host.element`. */
export function mountWork(host: WorkHost): WorkView {
  const doc = host.element.ownerDocument;
  let failed = false;
  const lit = new Set<number>();
  const litTimers = new Map<number, () => void>();
  const shakeTimers = new Map<number, () => void>();
  let playedLength = 0;
  let itemId: string | null = null;
  /** The bar a tap or key on a bar is sending to the lesson right now. The lesson updates this view inside `press`, and that update must not ring it a second time. */
  let sending: number | null = null;
  let stepShown: DemoStep | null = null;
  let demoBar: number | null = null;
  let latest: WorkState | null = null;
  let celebrating = false;

  const board = createBoard(doc, { play: (bar) => play(bar) });
  host.element.append(board.element);

  /** Every bar is lit while the result banner shows (steady, with the check icon); otherwise the bars the learner played and the bar Bones plays. */
  const paintLit = (): void => board.setLit(celebrating ? new Set(Array.from({ length: BAR_COUNT }, (_, i) => i + 1)) : new Set([...lit, ...(demoBar !== null ? [demoBar] : [])]));

  /** Lights a bar for `BAR_LIT_MS` and asks for its tone. */
  const ring = (bar: number): void => {
    litTimers.get(bar)?.();
    lit.add(bar);
    litTimers.set(bar, host.after(() => {
      lit.delete(bar);
      litTimers.delete(bar);
      paintLit();
    }, BAR_LIT_MS));
    paintLit();
    host.tone(BAR_FREQS_HZ[bar - 1] as number, TONE_MS);
  };

  /** A tap, a click, or Enter or Space on a bar: it lights and rings at once, and the same bar goes to the Interpreter as the key would. */
  function play(bar: number): void {
    ring(bar);
    sending = bar;
    try {
      host.press(String(bar));
    } finally {
      sending = null;
    }
  }

  const later = (fn: () => void): void => void host.after(fn, RESTART_DELAY_MS);

  function draw(state: WorkState): void {
    latest = state;
    const played = playedOf(state.committed);
    const item = itemOf(state);
    const tune = tuneOf(item);
    // A new item starts with an empty attempt: the Interpreter keeps what was played until it gets a `context` input.
    if ((state.item?.id ?? null) !== itemId) {
      itemId = state.item?.id ?? null;
      if (played.length > 0) later(() => host.context());
    }
    // Notes the learner added by a key since the last update ring now. A tap or an Enter on a bar has rung already (`sending`).
    if (played.length > playedLength) {
      for (const bar of played.slice(playedLength)) {
        if (sending === bar) sending = null;
        else ring(bar);
      }
      // A wrong note ends the attempt: the next note starts again from the first, so a note played now is not judged against the wrong one (a second mistake).
      if (tune !== null && compareTunes(played, tune).kind === 'wrong') later(() => host.context());
    }
    playedLength = played.length;
    // The Guide: the bar to play next, at the positions the help level lights. Never while the demonstration plays or the result banner is up.
    let guide: number | null = null;
    if (tune !== null && state.display === null && !state.celebrate && !state.paused) {
      const level = hintLevel(state.supportLevel, item);
      const next = played.length;
      if (guidedPositions(level, tune.length).includes(next)) guide = tune[next] ?? null;
    }
    const shown = state.display;
    demoBar = shown !== null && typeof shown === 'object' && !Array.isArray(shown) ? barOfStep({ caption: '', visual: shown }) : null;
    celebrating = state.celebrate;
    board.setMarks({ guide, mark: barOfMark(state.mark), celebrate: state.celebrate });
    paintLit();
  }

  return {
    update(state) {
      if (failed) return;
      try {
        draw(state);
      } catch (error) {
        failed = true;
        diagnostic('work view', 'rib-xylophone', `could not draw, so it is left as it is: ${error instanceof Error ? error.message : String(error)}`);
      }
    },
    resize(w, h) {
      board.resize(w, h);
      if (latest !== null && !failed) draw(latest);
    },
    nudge(part) {
      const bar = barOfMark(part);
      if (bar === null) return;
      shakeTimers.get(bar)?.();
      board.shake(bar);
      shakeTimers.set(bar, host.after(() => {
        board.unshake(bar);
        shakeTimers.delete(bar);
      }, BAR_SHAKE_MS));
    },
    showStep(step, _progress) {
      // A new step rings its bar once. The same step shown again on the next frame does not ring again.
      if (step === stepShown) return;
      stepShown = step;
      const bar = barOfStep(step);
      if (bar !== null) host.tone(BAR_FREQS_HZ[bar - 1] as number, TONE_MS);
    },
    blocked: () => null,
    destroy() {
      for (const cancel of [...litTimers.values(), ...shakeTimers.values()]) cancel();
      litTimers.clear();
      shakeTimers.clear();
      board.destroy();
    },
  };
}

/** The chrome of the rib screen: icon-only bar, "Listen again" as the one primary action, and the tray rows the brief keeps. */
export const RIB_CHROME: StageChrome = {
  iconOnlyBar: true,
  primary: { label: 'Listen again', action: 'replay-demo' },
  trayRows: ['pause', 'motion', 'demo-controls'],
  sound: true,
  mistakePose: 'rattle',
};

export const ribStageArt: StageArt = { mountWork, layout: ribLayout, chrome: RIB_CHROME };
