// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { DEMO_STEP_MS } from '../constants';
import { createDemoPlayer } from './player';
import type { DemoStep } from './model';
import { createDemoView } from './view';

// first-run-fixes 5.4: the view of a generated demonstration and of the placeholder, in jsdom with a fake clock and a fake canvas.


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
  const view = createDemoView({ doc: document, character: () => document.createElementNS('http://www.w3.org/2000/svg', 'svg') });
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

  it('shows a step with the coach, the caption "Step 1 of 2: …" and a screen-reader caption, follows the player, and draws no visual (it is the App\'s, true-skeleton task 4)', () => {
    const steps: DemoStep[] = [{ caption: 'Nothing is set yet', visual: { kind: 'picture', at: 0 } }, { caption: 'Move two up', visual: { kind: 'picture', at: 2 } }];
    const { view, player } = setup(steps);
    view.showGenerated(steps, player);
    expect(view.element.querySelector('.bones-demo-coach svg')).not.toBeNull();
    expect(view.element.querySelector('.bones-demo-coach')?.getAttribute('aria-hidden')).toBe('true');
    expect(view.element.querySelector('.bones-demo-visual')?.hasAttribute('hidden')).toBe(true);
    expect(view.element.querySelector('.bones-demo-step')?.textContent).toBe('Step 1 of 2: Nothing is set yet');
    expect(view.element.querySelector('[aria-live="polite"]')?.textContent).toBe('Nothing is set yet');
    player.step(1);
    expect(view.element.querySelector('.bones-demo-step')?.textContent).toBe('Step 2 of 2: Move two up');
    expect(view.element.querySelector('[aria-live="polite"]')?.textContent).toBe('Move two up');
  });

  it('a single step shows its caption without "Step 1 of 1"', () => {
    const { view, player } = setup([{ caption: 'Only this' }]);
    view.showGenerated([{ caption: 'Only this' }], player);
    expect(view.element.querySelector('.bones-demo-step')?.textContent).toBe('Only this');
    expect(view.element.querySelector('.bones-demo-visual')?.hasAttribute('hidden')).toBe(true); // a text step has no picture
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
    const steps: DemoStep[] = [{ caption: 'one', visual: { kind: 'picture', at: 1 } }];
    const { view, player } = setup(steps);
    view.showGenerated(steps, player);
    view.showPlaceholder('nothing yet');
    expect((view.element.querySelector('.bones-demo-step') as HTMLElement).hidden).toBe(true);
    expect((view.element.querySelector('.bones-demo-placeholder') as HTMLElement).hidden).toBe(false);
    view.showGenerated(steps, player);
    expect((view.element.querySelector('.bones-demo-placeholder') as HTMLElement).hidden).toBe(true);
    expect(view.element.querySelector('.bones-demo-placeholder')?.textContent).toBe('');
    expect(view.element.querySelector('.bones-demo-step')?.textContent).toBe('one');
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
