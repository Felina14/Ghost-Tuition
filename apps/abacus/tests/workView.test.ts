// @vitest-environment jsdom
// true-skeleton P94, P95 and P96 (task 4.3.1 to 4.3.3): the abacus's own work view, mounted on a fake host with no lesson screen around it.
// It draws what the Interpreter commits, shows a demonstration step on the same board, and outlines the column a mistake names.
import fc from 'fast-check';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { InterpreterInput, JsonValue, WorkHost, WorkState, WorkView } from '../../../skeleton/index';
import { askSteps } from '../askDemo';
import { boardName, mistakeColumnFor } from '../board/render';
import { readBoard } from '../board/read';
import type { BoardState } from '../board/types';
import { boardValue } from '../board/value';
import { boardVisual } from '../demo/visual';
import { solve } from '../solver';
import { boardStageArt } from '../work/index';
import { mountWork } from '../work/view';
import { boardArb } from '../../../tests/fixtures/boardArb';

beforeEach(() => {
  vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockImplementation((() => new Proxy({}, { get: (_t, n) => (n === 'measureText' ? () => ({ width: 10 }) : n === 'createLinearGradient' ? () => ({ addColorStop: () => undefined }) : () => undefined), set: () => true })) as never);
});
afterEach(() => {
  document.body.replaceChildren();
  vi.restoreAllMocks();
});

function fakeHost(): { host: WorkHost; inputs: InterpreterInput[] } {
  const element = document.createElement('div');
  document.body.append(element);
  const inputs: InterpreterInput[] = [];
  const host: WorkHost = {
    element,
    press: (key) => void inputs.push({ kind: 'key', t: 0, key }),
    tick: () => undefined,
    context: () => undefined,
    retry: () => undefined,
    input: (i) => void inputs.push(i),
    tone: () => undefined,
    now: () => 0,
    frames: { request: () => 1, cancel: () => undefined },
    after: () => () => undefined,
    motionOk: () => false,
    cue: () => undefined,
  };
  return { host, inputs };
}

const committedOf = (board: BoardState, live = 'Shows it.'): JsonValue => ({ board: board as unknown as JsonValue, live: { text: live } });
const stateOf = (committed: JsonValue, over: Partial<WorkState> = {}): WorkState => ({
  committed, item: { id: 'i0', target: null }, supportLevel: 'visible', paused: false, display: null, mark: null, celebrate: false, ...over,
});
const canvasName = (host: WorkHost): string => host.element.querySelector('canvas.bones-board-canvas')?.getAttribute('aria-label') ?? '';
const readout = (host: WorkHost): string => host.element.querySelector('.bones-value-number')?.textContent ?? '';

describe('P94: the abacus work view mounts in host.element and draws what is committed', () => {
  it('is the work view the abacus registers', () => {
    expect(boardStageArt.mountWork).toBe(mountWork);
  });

  it('puts every element it makes inside host.element, and removes them on destroy', () => {
    const { host } = fakeHost();
    const view = mountWork(host);
    view.update(stateOf(committedOf({ columns: [{ upper: 0, lower: 2, value: 2, label: '1s' }], inUse: 1, selected: null, highlight: null })));
    expect(host.element.querySelector('figure.bones-board')).not.toBeNull();
    expect(host.element.querySelector('canvas.bones-touch-canvas')).not.toBeNull();
    expect(document.body.querySelectorAll('canvas.bones-board-canvas')).toHaveLength(1);
    view.destroy();
    expect(host.element.childElementCount).toBe(0);
  });

  it('for any committed board, names the board as boardName does and shows its value above it', () => {
    fc.assert(
      // Only boards the Interpreter could commit (a column with no label is not one: the view draws nothing for it and says so once).
      fc.property(boardArb(1, 4).filter((b) => readBoard(b) !== null), (board) => {
        const { host } = fakeHost();
        const view = mountWork(host);
        view.update(stateOf(committedOf(board, 'Live words.')));
        expect(canvasName(host)).toBe(boardName(board, 'Live words.'));
        expect(readout(host)).toContain(String(boardValue(board)));
        view.destroy();
        host.element.remove();
      }),
    );
  });

  it('a tap on the board reaches the host as one stroke input', () => {
    const { host, inputs } = fakeHost();
    const view = mountWork(host);
    view.update(stateOf(committedOf({ columns: [{ upper: 0, lower: 0, value: 0, label: '1s' }], inUse: 1, selected: null, highlight: null })));
    view.resize?.(600, 600);
    const touch = host.element.querySelector('canvas.bones-touch-canvas') as HTMLCanvasElement;
    touch.getBoundingClientRect = () => ({ left: 0, top: 0, width: 600, height: 600, right: 600, bottom: 600, x: 0, y: 0, toJSON: () => ({}) }) as DOMRect;
    touch.setPointerCapture = () => undefined;
    for (const type of ['pointerdown', 'pointerup']) {
      const e = new Event(type, { bubbles: true, cancelable: true });
      for (const [k, v] of Object.entries({ pointerId: 1, isPrimary: true, clientX: 300, clientY: 300, timeStamp: 1 })) Object.defineProperty(e, k, { value: v });
      touch.dispatchEvent(e);
    }
    const strokes = inputs.filter((i) => i.kind === 'stroke');
    expect(strokes).toHaveLength(1);
    view.destroy();
  });

  it('says why Check cannot be pressed only when the board is not drawn', () => {
    const { host } = fakeHost();
    const view = mountWork(host);
    const c = committedOf({ columns: [{ upper: 0, lower: 1, value: 1, label: '1s' }], inUse: 1, selected: null, highlight: null });
    view.update(stateOf(c));
    expect(view.blocked?.()).toBeNull();
    view.update(stateOf(c, { supportLevel: 'invisible' }));
    expect(view.blocked?.()).toMatch(/hidden/);
    view.destroy();
  });
});

describe('P95: a demonstration step shows on the same board, and the board is the learner\'s again after', () => {
  const sum = { start: 47, operator: '+' as const, operand: 38 };
  const solved = solve(sum);
  if (!solved.ok) throw new Error('47 + 38 must be solvable');
  const steps = askSteps(sum, solved);

  it('draws each step of 47 + 38 on the one board, from 47 to 85, then the learner\'s board again', () => {
    const { host } = fakeHost();
    const view: WorkView = mountWork(host);
    view.resize?.(600, 600);
    const learner = boardVisual(steps[0]?.visual) as BoardState;
    const c = committedOf(learner, 'Your board.');
    view.update(stateOf(c));
    const values: number[] = [];
    for (const step of steps) {
      view.update(stateOf(c, { display: step.visual ?? null }));
      view.showStep?.(step, 0.5);
      const shown = boardVisual(step.visual) as BoardState;
      expect(canvasName(host)).toBe(boardName(shown, 'Your board.'));
      values.push(boardValue(shown));
      // Still one board: the step is drawn on it, never on a second one.
      expect(host.element.querySelectorAll('canvas.bones-board-canvas')).toHaveLength(1);
    }
    expect(values[0]).toBe(47);
    expect(values[values.length - 1]).toBe(85);
    view.showStep?.(null, 1);
    view.update(stateOf(c));
    expect(canvasName(host)).toBe(boardName(learner, 'Your board.'));
    view.destroy();
  });

  // A touch on the board while the demonstration plays stops it: tests/lookDemo.test.ts ("stops on a key, a touch on the board or the tray opening")
  // covers it on the real lesson screen, where the listener lives (the work host, capture phase).
});

describe('P96: the wrong-rod outline and label come from the mistake\'s body part (golden table)', () => {
  const board: BoardState = {
    columns: [
      { upper: 0, lower: 3, value: 3, label: 'ones rod' },
      { upper: 1, lower: 0, value: 50, label: 'tens rod' },
      { upper: 0, lower: 0, value: 0, label: 'hundreds rod' },
    ],
    inUse: 3, selected: null, highlight: null,
  };
  const GOLDEN: readonly (readonly [string | null, number | null])[] = [
    ['ones rod', 0],
    ['tens rod', 1],
    ['hundreds rod', 2],
    ['thousands rod', null],
    ['Tens rod', null], // exact label only
    ['', null],
    [null, null],
  ];

  it('picks the column whose label is exactly the body part, else none', () => {
    for (const [part, column] of GOLDEN) expect(mistakeColumnFor(board, part), String(part)).toBe(column);
  });

  it('names the marked column in the board\'s accessible name, with the outline drawn on it', () => {
    const { host } = fakeHost();
    const view = mountWork(host);
    view.update(stateOf(committedOf(board, 'Shows 53.'), { mark: 'tens rod' }));
    expect(canvasName(host)).toBe(boardName(board, 'Shows 53.', 1));
    view.update(stateOf(committedOf(board, 'Shows 53.'), { mark: 'a finger' }));
    expect(canvasName(host)).toBe(boardName(board, 'Shows 53.', null));
    view.destroy();
  });
});
