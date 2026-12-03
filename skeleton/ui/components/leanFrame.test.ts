// @vitest-environment jsdom
import { describe, expect, it } from 'vitest';
import { createMotionStore } from '../../ambient/motion';
import { STAGE_WIDE_MIN_PX } from '../../constants';
import { button, primaryButtons } from './button';
import { leanFrame } from './leanFrame';
import { MOTION_REDUCED_REASON, motionBarControl } from './motionToggle';
import { topBar } from './topbar';

const doc = document;

/** Everything a keyboard can reach, in DOM order. */
function tabStops(root: HTMLElement): HTMLElement[] {
  return [...root.querySelectorAll<HTMLElement>('button, a[href], input, select, textarea, [tabindex]')].filter((e) => !e.hidden && e.tabIndex >= 0 && !(e as HTMLButtonElement).disabled && !e.closest('[hidden]'));
}

describe('leanFrame (P10)', () => {
  it('has every slot, and the DOM order is the tab order', () => {
    const f = leanFrame(doc, { view: 'sample' });
    expect(f.root.dataset['view']).toBe('sample');
    const order = [...f.root.children];
    const slots = [f.bar, f.work, f.teacher, f.bubble, f.action, f.root.querySelector('.bones-lean-tools')];
    expect(order).toEqual(slots);
    expect(f.bar.tagName).toBe('HEADER');
    expect(f.work.tagName).toBe('MAIN');
    expect(f.tray.toggle.closest('.bones-lean-tools')).not.toBeNull();
    // With one button in the bar, the work, the action and the tray: bar, work, action, tray toggle.
    const b1 = button(doc, { label: 'Back', variant: 'icon' });
    const w = doc.createElement('button');
    w.textContent = 'work';
    const a = button(doc, { label: 'Go', variant: 'primary' });
    f.bar.append(b1);
    f.work.append(w);
    f.setPrimary(a);
    expect(tabStops(f.root)).toEqual([b1, w, a]); // an empty tray has no toggle (lean-skeleton Req 6.2)
    f.tray.add('one', button(doc, { label: 'A tool', variant: 'secondary' }));
    expect(tabStops(f.root)).toEqual([b1, w, a, f.tray.toggle]);
  });

  it('keeps Bones out of the tab order and the bubble live and polite', () => {
    const f = leanFrame(doc, { view: 's' });
    expect(f.teacher.getAttribute('aria-hidden')).toBe('true');
    expect(f.bubble.getAttribute('aria-live')).toBe('polite');
  });

  it('setPrimary twice leaves exactly one primary button', () => {
    const f = leanFrame(doc, { view: 's' });
    f.setPrimary(button(doc, { label: 'Show me', variant: 'primary' }));
    f.setPrimary(button(doc, { label: "I'm done", variant: 'primary' }));
    expect(primaryButtons(f.action)).toHaveLength(1);
    expect(f.action.textContent).toBe("I'm done");
    expect(primaryButtons(f.root)).toHaveLength(1);
  });

  it('follows the viewport width at STAGE_WIDE_MIN_PX and stops after destroy', () => {
    const set = (w: number): void => {
      Object.defineProperty(window, 'innerWidth', { configurable: true, value: w });
    };
    set(STAGE_WIDE_MIN_PX);
    const f = leanFrame(doc, { view: 's' });
    expect(f.root.dataset['wide']).toBe('true');
    set(STAGE_WIDE_MIN_PX - 1);
    window.dispatchEvent(new Event('resize'));
    expect(f.root.dataset['wide']).toBe('false');
    f.setWide(true);
    expect(f.root.dataset['wide']).toBe('true');
    f.destroy();
    set(320);
    window.dispatchEvent(new Event('resize'));
    expect(f.root.dataset['wide']).toBe('true');
    set(1024);
  });
});

describe('motion control in the top bar (task 5.4)', () => {
  it('reads Motion on / Motion off, with aria-pressed and an icon that changes', () => {
    const store = createMotionStore({ reduced: false });
    const bar = topBar(doc, { appName: 'Sample', controls: [motionBarControl(store)] });
    const b = bar.control('motion') as HTMLButtonElement;
    expect(b.textContent).toContain('Motion on');
    expect(b.getAttribute('aria-pressed')).toBe('true');
    const onIcon = b.querySelector('svg')?.innerHTML;
    b.click();
    expect(store.get()).toBe('off');
    bar.add([motionBarControl(store)]);
    const b2 = bar.control('motion') as HTMLButtonElement;
    expect(b2.textContent).toContain('Motion off');
    expect(b2.getAttribute('aria-pressed')).toBe('false');
    expect(b2.querySelector('svg')?.innerHTML).not.toBe(onIcon);
  });

  it('cannot turn motion on under reduced motion, and says why', () => {
    const store = createMotionStore({ reduced: true });
    const bar = topBar(doc, { appName: 'Sample', controls: [motionBarControl(store)] });
    const b = bar.control('motion') as HTMLButtonElement;
    expect(b.textContent).toContain(MOTION_REDUCED_REASON);
    expect(b.title).toContain(MOTION_REDUCED_REASON);
    expect(b.getAttribute('aria-pressed')).toBe('false');
    b.click();
    expect(store.get()).toBe('off');
    expect(store.userOn()).toBe(true);
  });

  it('keeps the fixed order: motion and tools before back', () => {
    const noop = (): void => undefined;
    const bar = topBar(doc, { appName: 'S', controls: [{ id: 'back', label: 'Back', icon: 'back', onClick: noop }] });
    bar.add([
      { id: 'tools', label: 'Tools', icon: 'tools', onClick: noop },
      { id: 'motion', label: 'Motion on', icon: 'motion-on', offIcon: 'motion-off', pressed: true, onClick: noop },
      { id: 'sound', label: 'Sound', icon: 'voice-on', offIcon: 'voice-off', pressed: true, onClick: noop },
    ]);
    expect([...bar.element.querySelectorAll('button')].map((b) => b.dataset['control'])).toEqual(['sound', 'motion', 'tools', 'back']);
  });
});
