// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { DEMO_STEP_MS } from '../constants';
import { createDemoPlayer } from './player';
import type { DemoStep } from './model';
import { cellIllustration, createDemoView } from './view';

// first-run-fixes 5.4: the view of a generated demonstration and of the placeholder, in jsdom with a fake clock and a fake canvas.

const board = { columns: [{ upper: 0 as const, lower: 2 as const, value: 2, label: 'Rod 0' }], inUse: 1, selected: null, highlight: null };
const stroke = { points: [[0, 0], [1, 1]] as [number, number][], says: 'Down' };
const COLORS = { line: '#fff', number: '#000', glow: '#0ff', font: 'sans-serif' };

let painted = 0;
beforeEach(() => {
  painted = 0;
  vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockImplementation((() =>
    new Proxy({}, { get: (_t, n) => (n === 'measureText' ? () => ({ width: 10 }) : () => void painted++), set: () => true })) as never);
});
afterEach(() => {
  document.body.innerHTML = '';
  vi.restoreAllMocks();
});

function setup(steps: readonly DemoStep[]) {
  let t = 0;
  const clock = { now: () => t };
  const player = createDemoPlayer(steps, { clock, reducedMotion: false });
  const view = createDemoView({ doc: document, character: () => document.createElementNS('http://www.w3.org/2000/svg', 'svg'), colors: () => COLORS });
  document.body.append(view.element);
  return { view, player, advance: (ms: number) => void (t += ms) };
}

describe('the demonstration view', () => {
  it('is hidden until it shows something, and clear hides it again', () => {
    const { view, player } = setup([{ caption: 'one' }]);
    expect(view.element.hidden).toBe(true);
    expect(view.mode()).toBe('none');
    view.showGenerated([{ caption: 'one' }], player);
    expect(view.element.hidden).toBe(false);
    view.clear();
    expect([view.element.hidden, view.mode()]).toEqual([true, 'none']);
    expect(view.element.querySelector('svg')).toBeNull(); // no coach drawn when nothing is shown
  });

  it('shows a board step with the coach, the caption "Step 1 of 2: …" and a screen-reader caption, and follows the player', () => {
    const steps: DemoStep[] = [{ caption: 'The abacus is empty', visual: { kind: 'board', board } }, { caption: 'Push 2 beads up', visual: { kind: 'board', board } }];
    const { view, player } = setup(steps);
    view.showGenerated(steps, player);
    expect(view.element.querySelector('.bones-demo-coach svg')).not.toBeNull();
    expect(view.element.querySelector('.bones-demo-coach')?.getAttribute('aria-hidden')).toBe('true');
    expect(view.element.querySelector('figure.bones-board')).not.toBeNull();
    expect(view.element.querySelector('.bones-demo-step')?.textContent).toBe('Step 1 of 2: The abacus is empty');
    expect(view.element.querySelector('[aria-live="polite"]')?.textContent).toBe('The abacus is empty');
    player.step(1);
    expect(view.element.querySelector('.bones-demo-step')?.textContent).toBe('Step 2 of 2: Push 2 beads up');
    expect(view.element.querySelector('[aria-live="polite"]')?.textContent).toBe('Push 2 beads up');
  });

  it('a single step shows its caption without "Step 1 of 1"', () => {
    const { view, player } = setup([{ caption: 'Only this' }]);
    view.showGenerated([{ caption: 'Only this' }], player);
    expect(view.element.querySelector('.bones-demo-step')?.textContent).toBe('Only this');
    expect(view.element.querySelector('.bones-demo-visual')?.hasAttribute('hidden')).toBe(true); // a text step has no picture
  });

  it('draws strokes on a canvas named by the caption: whole and numbered at rest, one by one while it plays', () => {
    const steps: DemoStep[] = [{ caption: 'Write A', visual: { kind: 'strokes', strokes: [stroke], drawn: 1 } }];
    const { view, player, advance } = setup(steps);
    view.showGenerated(steps, player);
    const canvas = view.element.querySelector('canvas') as HTMLCanvasElement;
    expect(canvas.getAttribute('aria-label')).toBe('Write A');
    expect(painted).toBeGreaterThan(0); // the static sequence at rest
    player.play();
    advance(300);
    player.tick();
    const before = painted;
    view.tick();
    expect(painted).toBeGreaterThan(before); // a frame of the demonstration
    const again = painted;
    view.tick();
    expect(painted).toBe(again); // nothing moved, so nothing is repainted
    advance(DEMO_STEP_MS * 3);
    player.tick();
    expect(player.state()).toBe('Ended');
  });

  it('draws the six-dot cell with its numbers as text and the raised dots filled, and says which are raised', () => {
    const steps: DemoStep[] = [{ caption: 'The letter d is dots 1, 4 and 5', visual: { kind: 'dots', on: [1, 4, 5] } }];
    const { view, player } = setup(steps);
    view.showGenerated(steps, player);
    const shapes = [...view.element.querySelectorAll('.bones-illus-shape')];
    expect(shapes).toHaveLength(6);
    expect(shapes.map((s) => s.querySelector('.bones-illus-label')?.textContent)).toEqual(['1', '2', '3', '4', '5', '6']);
    expect(shapes.map((s) => s.classList.contains('bones-illus-shape--on'))).toEqual([true, false, false, true, true, false]);
    expect(view.element.querySelector('.bones-illus-caption')?.textContent).toBe('Raised dots: 1, 4, 5');
  });

  it('cellIllustration lights exactly the dots it is given, and says so for none', () => {
    expect(cellIllustration([]).caption).toBe('No dots are raised');
    expect(cellIllustration([2]).shapes.filter((s) => s.on).map((s) => s.label)).toEqual(['2']);
  });

  it('shows the picture of an illustration visual', () => {
    const steps: DemoStep[] = [{ caption: 'See', visual: { kind: 'illustration', illustration: { caption: 'Three dots', shapes: [{ id: 'a', kind: 'dot', x: 0.5, y: 0.5, label: '1', part: 'dot 1', on: true }] } } }];
    const { view, player } = setup(steps);
    view.showGenerated(steps, player);
    expect(view.element.querySelectorAll('.bones-illus-shape')).toHaveLength(1);
  });

  it('shows the placeholder as a note with the coach and no canvas, no step line and no danger styling', () => {
    const { view } = setup([]);
    view.showPlaceholder("Bones hasn't learned this sign yet - record it in Author Mode");
    const note = view.element.querySelector('.bones-demo-placeholder') as HTMLElement;
    expect(view.mode()).toBe('placeholder');
    expect(note.getAttribute('role')).toBe('note');
    expect(note.hidden).toBe(false);
    expect(note.textContent).toBe("Bones hasn't learned this sign yet - record it in Author Mode");
    expect(view.element.querySelector('.bones-demo-coach svg')).not.toBeNull();
    expect(view.element.querySelector('canvas')).toBeNull();
    expect((view.element.querySelector('.bones-demo-step') as HTMLElement).hidden).toBe(true);
    expect(view.element.outerHTML).not.toMatch(/danger|mistake|outline/i);
  });

  it('goes from a generated demonstration to the placeholder and back without leaving the old one behind', () => {
    const steps: DemoStep[] = [{ caption: 'one', visual: { kind: 'board', board } }];
    const { view, player } = setup(steps);
    view.showGenerated(steps, player);
    view.showPlaceholder('nothing yet');
    expect(view.element.querySelector('figure.bones-board')).toBeNull();
    expect((view.element.querySelector('.bones-demo-placeholder') as HTMLElement).hidden).toBe(false);
    view.showGenerated(steps, player);
    expect((view.element.querySelector('.bones-demo-placeholder') as HTMLElement).hidden).toBe(true);
    expect(view.element.querySelector('.bones-demo-placeholder')?.textContent).toBe('');
    expect(view.element.querySelector('figure.bones-board')).not.toBeNull();
  });

  it('stops listening to a player once another demonstration or the placeholder replaces it', () => {
    const steps: DemoStep[] = [{ caption: 'a' }, { caption: 'b' }];
    const { view, player } = setup(steps);
    view.showGenerated(steps, player);
    view.showPlaceholder('x');
    player.step(1);
    expect(view.element.querySelector('.bones-demo-step')?.textContent).toBe('');
  });
});
