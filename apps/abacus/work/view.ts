// The abacus's own work area (true-skeleton task 4): the counter board, the bone hand of the demonstration, the value above the board, the prompt token,
// the "Correct!" banner and the touch surface, drawn from what the Interpreter commits and what the lesson says it shows. It is output only: it never
// decides a result. Every input goes through the host (a stroke for a tap, the lesson's own keys) to the Interpreter.
import { diagnostic, type DemoStep, type JsonValue, type WorkHost, type WorkState, type WorkView } from '../../../skeleton/index';
import { LOOK_BEAD_SLIDE_MS, LOOK_REF_FRAME_H_PX } from '../board/constants';
import { DEFAULT_LOOK_COLORS } from '../board/draw';
import { boardMode, modeStyle } from '../board/mode';
import { readCommitted } from '../board/read';
import { mistakeColumnFor, renderBoard } from '../board/render';
import type { BoardState } from '../board/types';
import { boardValue } from '../board/value';
import { createHandOverlay, handTarget, towardBeam, type HandTarget } from '../demo/handOverlay';
import { boardVisual } from '../demo/visual';
import { readCommittedPrompt } from '../prompt/read';
import { createPromptStage, type PromptStage } from '../prompt/stage';
import { createAttemptStore } from '../strokes/attemptStore';
import { mountTouchCanvas, type MountedTouchCanvas } from '../strokes/touchCanvas';
import { popBanner } from './popBanner';
import { valueReadout } from './valueReadout';

/** The words of the result banner over the board (screens-look Req 2.15). */
export const LOOK_CORRECT_TEXT = 'Correct!';
/** Said when Check cannot be pressed because the board is not drawn at this support level, so a disabled button always has a reason in text (theme.md). */
export const BOARD_HIDDEN_REASON = 'The board is hidden now. Open Tools to give your answer.';
/** The line the touch surface is named by. */
const TOUCH_LABEL = 'Write your answer here with your finger';

/** A plain polite live region inside the work, for what the board says when it changes and for "Banished!". */
function liveLine(doc: Document): { readonly element: HTMLElement; say(text: string): void } {
  const element = doc.createElement('div');
  element.className = 'bones-sr-only';
  element.setAttribute('role', 'status');
  element.setAttribute('aria-live', 'polite');
  return {
    element,
    say(text) {
      // The same words twice in a row are still said: the text is cleared first.
      element.textContent = '';
      element.textContent = text;
    },
  };
}

/** Mounts the work view in `host.element`. */
export function mountWork(host: WorkHost): WorkView {
  const doc = host.element.ownerDocument;
  const readout = valueReadout(doc);
  const stage = doc.createElement('div');
  stage.className = 'bones-input-host'; // the prompt token and the board, one under the other, as on the lesson's own board screen
  const board = renderBoard(doc, { look: true, frames: host.frames, now: () => host.now(), motionOk: () => host.motionOk() });
  const bone = (): string => {
    const win = doc.defaultView;
    return (win?.getComputedStyle ? win.getComputedStyle(doc.documentElement).getPropertyValue('--bones-bone').trim() : '') || DEFAULT_LOOK_COLORS.bone;
  };
  const hand = createHandOverlay(doc, { color: bone });
  board.stack.append(hand.element);
  const popper = popBanner(doc, (fn, ms) => host.after(fn, ms));
  const live = liveLine(doc);
  let promptStage: PromptStage | null = null;
  stage.append(board.element);
  host.element.append(readout.element, stage, popper.element, live.element);

  // The touch surface covers the whole board, so a point is mapped to the board's own units (non-finite before the first size: ignored).
  const store = createAttemptStore();
  const touch: MountedTouchCanvas = mountTouchCanvas(doc, board.stack, {
    label: TOUCH_LABEL,
    store,
    initialActive: true,
    colors: { line: '' },
    pixelWidth: 600,
    pixelHeight: 600,
    mapPoint: (x: number, y: number) => board.toBoard(x, y) ?? { x: Number.NaN, y: Number.NaN },
    onStroke: (stroke) => host.input({ kind: 'stroke', t: host.now(), stroke }),
  });

  let last: WorkState | null = null;
  let size = { w: 0, h: 0 };
  let lastItem: string | null = null;
  let lastLive: string | null = null;
  let lastDrawnKey = '';
  let invalidReported = false;
  let invalidPromptReported = false;
  let wasCelebrating = false;
  let celebrated: JsonValue | null = null;
  let lastMark: string | null = null;
  // The demonstration step on show: its board, the counter the hand points at, and when the step started.
  let step: DemoStep | null = null;
  let stepBoard: BoardState | null = null;
  let target: HandTarget | null = null;
  let toBeam = true;
  let stepAt = 0;

  const committedBoard = (): BoardState | null => (last ? readCommitted(last.committed).board : null);

  const paintHand = (): void => {
    if (step === null || target === null) {
      hand.show(null, 1, true, true, 1);
      return;
    }
    const scale = size.h / LOOK_REF_FRAME_H_PX;
    // The finger pushes a counter up to the beam from below (the thumb), or comes from above to take it away or move the upper counter (the index finger).
    const fromBelow = target.counter === 'lower' && toBeam;
    hand.show(target, (host.now() - stepAt) / LOOK_BEAD_SLIDE_MS, !host.motionOk(), fromBelow, scale);
  };

  const ensurePrompt = (committed: JsonValue | null): void => {
    if (promptStage !== null || readCommittedPrompt(committed).prompt === null) return;
    promptStage = createPromptStage({ doc, reducedMotion: () => !host.motionOk(), after: (fn, ms) => host.after(fn, ms), onBanished: () => live.say('Banished!') });
    stage.prepend(promptStage.element);
  };

  const draw = (state: WorkState): void => {
    const c = readCommitted(state.committed);
    if (c.board === null) {
      board.element.hidden = true;
      readout.set(null);
      if (c.hasBoard && !invalidReported) {
        invalidReported = true;
        diagnostic('lesson', 'abacus', 'the board the Interpreter committed is not valid, so nothing is drawn');
      }
      return;
    }
    board.element.hidden = false;
    const mode = boardMode(state.supportLevel);
    // During the demonstration the board draws the step's board, and under the banner the board that was right; what the checker sees is untouched.
    const shown = boardVisual(state.display) ?? (state.celebrate ? readCommitted(state.display).board : null) ?? c.board;
    // A mistake that names a column (its label) outlines that column with the danger colour and a "Check here" label.
    const mark = shown === c.board ? state.mark : null;
    board.update({ board: shown, mode, liveText: c.liveText, mistakeColumn: mistakeColumnFor(shown, mark), celebrate: state.celebrate });
    // The value the board shows, as one number above it. Not when the board is hidden (the learner works it out in their head then).
    readout.set(modeStyle(mode).drawn ? boardValue(shown) : null);
    // A counter that moved: the soft wooden click, in the same turn as the drawing (Look bar: a visible and audible response within 100 ms).
    const drawnKey = JSON.stringify(shown.columns.map((col) => [col.upper, col.lower]));
    if (lastDrawnKey !== '' && drawnKey !== lastDrawnKey) host.cue('click');
    lastDrawnKey = drawnKey;
    // Say what the board shows once per change, in every mode but the one where nothing is drawn.
    if (lastLive !== null && lastLive !== c.liveText && c.liveText !== '' && modeStyle(mode).announce) live.say(c.liveText);
    lastLive = c.liveText;
  };

  return {
    update(state) {
      const itemId = state.item?.id ?? null;
      // A correct answer pops the banner and banishes the prompt token of the item it was for; a new mistake is a result for it too.
      // A second right answer while the banner shows brings a new value to hold: the banner restarts (it never stacks).
      const newCorrect = state.celebrate && (!wasCelebrating || state.display !== celebrated);
      if (newCorrect) {
        popper.show(LOOK_CORRECT_TEXT, host.motionOk());
        if (lastItem !== null) promptStage?.onResult(lastItem, 'correct');
      }
      celebrated = state.celebrate ? state.display : null;
      if (state.mark !== null && state.mark !== lastMark && lastItem !== null) promptStage?.onResult(lastItem, 'mistake');
      wasCelebrating = state.celebrate;
      lastMark = state.mark;
      // Writing for the last item is not the answer to the next one.
      if (itemId !== lastItem) store.clear();
      lastItem = itemId;
      last = state;
      touch.controller.setActive(!state.paused);
      draw(state);
      ensurePrompt(state.committed);
      // The result comes before the lesson moves on: the token waits for the next update, which names the item that is on the stage then.
      if (promptStage && !newCorrect) {
        const p = readCommittedPrompt(state.committed);
        if (p.hasPrompt && p.prompt === null && !invalidPromptReported) {
          invalidPromptReported = true;
          diagnostic('lesson', 'abacus', 'the prompt the Interpreter committed is not valid, so no new ghost is drawn');
        }
        promptStage.sync(p.prompt, itemId);
      }
    },
    resize(w, h) {
      size = { w, h };
      const dpr = typeof doc.defaultView?.devicePixelRatio === 'number' ? doc.defaultView.devicePixelRatio : 1;
      board.resize(w, h, dpr);
      hand.resize(w, h, dpr);
    },
    nudge(part) {
      // The column the mistake names shakes once; its outline and "Check here" label come from the board's own drawing.
      const c = committedBoard();
      const column = c === null ? null : mistakeColumnFor(c, part);
      if (column !== null) board.shake(column);
    },
    showStep(next) {
      if (next === null) {
        step = null;
        stepBoard = null;
        target = null;
        paintHand();
        return;
      }
      if (next !== step) {
        // The counter the step moves, from the step before it (or the learner's board for the first), and when the move started.
        const prev = stepBoard ?? committedBoard();
        step = next;
        stepBoard = boardVisual(next.visual);
        target = stepBoard === null ? null : handTarget({ x: 0, y: 0, w: size.w, h: size.h }, prev, stepBoard);
        toBeam = stepBoard !== null && target !== null ? towardBeam(stepBoard, target) : true;
        stepAt = host.now();
      }
      paintHand();
    },
    blocked() {
      return last !== null && !modeStyle(boardMode(last.supportLevel)).drawn ? BOARD_HIDDEN_REASON : null;
    },
    destroy() {
      touch.controller.destroy();
      popper.destroy();
      hand.destroy();
      promptStage?.destroy();
      board.destroy();
      readout.destroy();
      host.element.replaceChildren();
    },
  };
}
