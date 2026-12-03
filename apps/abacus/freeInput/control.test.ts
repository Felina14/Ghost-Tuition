// @vitest-environment jsdom
// The free-input control and the free-practice card (task 8.1 to 8.3), on their own with a fake session. No App is named.
import { afterEach, describe, expect, it } from 'vitest';
import { PAUSE_MESSAGE } from '../../../skeleton/index';
import type { Item } from '../../../skeleton/index';
import type { FreeAskOutcome, FreeInputMessage, FreePracticeView } from './types';
import { FREE_TEXT, passStatus, renderFreeInput, type FreeInputControl } from './control';

const item = (label = '2 to 5'): Item => ({ id: 'free-1', label, pass: { consecutiveCorrect: 1 } });

function setup(o: { outcome?: FreeAskOutcome; playing?: boolean; paused?: boolean } = {}) {
  const root = document.createElement('div');
  document.body.append(root);
  const asked: string[] = [];
  const calls: string[] = [];
  let free: FreePracticeView | null = null;
  let freeMessage: FreeInputMessage | null = null;
  let playing = o.playing ?? false;
  const control: FreeInputControl = renderFreeInput(document, root, {
    label: 'Ask for one',
    hint: 'Try go 2 5',
    idPrefix: 't',
    ask: (text) => {
      asked.push(text);
      return o.outcome ?? 'started';
    },
    retry: () => void calls.push('retry'),
    leave: () => void calls.push('leave'),
    view: () => ({ free, freeMessage, paused: o.paused ?? false }),
    demoPlaying: () => playing,
  });
  const q = <T extends Element>(sel: string): T => root.querySelector(sel) as T;
  const toggle = q<HTMLButtonElement>('.bones-free-toggle');
  const input = q<HTMLInputElement>('input');
  const form = q<HTMLFormElement>('form');
  return {
    root,
    control,
    asked,
    calls,
    toggle,
    input,
    form,
    reason: () => q<HTMLElement>('.bones-free-reason'),
    message: () => q<HTMLElement>('.bones-free-message'),
    card: () => q<HTMLElement>('.bones-free-card'),
    body: () => q<HTMLElement>('.bones-free-body'),
    setFree: (v: FreePracticeView | null) => {
      free = v;
      control.update();
    },
    setMessage: (m: FreeInputMessage) => {
      freeMessage = m;
      control.update();
    },
    setPlaying: (p: boolean) => {
      playing = p;
      control.update();
    },
  };
}
afterEach(() => document.body.replaceChildren());

describe('the free-input control', () => {
  it('is collapsed by default; the toggle says so with aria-expanded and points at the field with aria-controls', () => {
    const t = setup();
    expect(t.toggle.getAttribute('aria-expanded')).toBe('false');
    expect(t.toggle.getAttribute('aria-controls')).toBe(t.body().id);
    expect(t.body().hidden).toBe(true);
    expect(t.toggle.textContent).toContain('Ask for one');
    t.toggle.click();
    expect(t.toggle.getAttribute('aria-expanded')).toBe('true');
    expect(t.body().hidden).toBe(false);
    expect(document.activeElement).toBe(t.input);
  });

  it('has a visible label tied to the field, and the hint and the reason describe it', () => {
    const t = setup();
    const label = t.root.querySelector(`label[for="${t.input.id}"]`);
    expect(label?.textContent).toBe('Ask for one');
    expect(t.input.getAttribute('aria-describedby')).toBe('t-hint t-reason');
    expect(t.root.querySelector('#t-hint')?.textContent).toBe('Try go 2 5');
  });

  it('submits with the keyboard (Enter in the field) and clears the field once an item is being practised', () => {
    const t = setup();
    t.toggle.click();
    t.input.value = ' go 2 5 ';
    t.form.requestSubmit();
    expect(t.asked).toEqual(['go 2 5']);
    expect(t.input.value).toBe('');
  });

  it('keeps the text and asks again for an empty field, without asking the App', () => {
    const t = setup();
    t.input.value = '   ';
    t.form.requestSubmit();
    expect(t.asked).toEqual([]);
    expect(t.message().textContent).toBe(FREE_TEXT.empty);
    expect(t.message().getAttribute('role')).toBe('status');
    expect(t.message().getAttribute('aria-live')).toBe('polite');
  });

  it('shows the message from the free input in the polite live region, as text, and keeps what was typed', () => {
    const t = setup({ outcome: 'message' });
    t.input.value = '<b>hi</b>';
    t.form.requestSubmit();
    t.setMessage({ text: '<img src=x onerror=alert(1)> Try go 2 5', seq: 1 });
    expect(t.message().textContent).toBe('<img src=x onerror=alert(1)> Try go 2 5');
    expect(t.message().querySelector('img')).toBeNull();
    expect(t.input.value).toBe('<b>hi</b>');
  });

  it('is unavailable with a text reason while a demonstration plays, and stays in place and focusable', () => {
    const t = setup({ playing: true });
    const submit = t.form.querySelector('button[type="submit"]') as HTMLButtonElement;
    expect(submit.getAttribute('aria-disabled')).toBe('true');
    expect(submit.disabled).toBe(false);
    expect(t.reason().hidden).toBe(false);
    expect(t.reason().textContent).toBe(FREE_TEXT.demoPlaying);
    t.input.value = 'go 2 5';
    t.form.requestSubmit();
    expect(t.asked).toEqual([]);
    t.setPlaying(false);
    expect(submit.getAttribute('aria-disabled')).toBe('false');
    expect(t.reason().hidden).toBe(true);
  });

  it('gives the reason when the lesson cannot take it now', () => {
    const paused = setup({ outcome: 'gate', paused: true });
    paused.input.value = 'go 2 5';
    paused.form.requestSubmit();
    expect(paused.reason().textContent).toBe(PAUSE_MESSAGE);
    expect(paused.input.value).toBe('go 2 5');
    document.body.replaceChildren();
    const early = setup({ outcome: 'gate' });
    early.input.value = 'go 2 5';
    early.form.requestSubmit();
    expect(early.reason().textContent).toBe(FREE_TEXT.notStarted);
  });

  it('closes with Esc, gives the focus back to the toggle, and does not let Esc reach the page', () => {
    const t = setup();
    t.toggle.click();
    let reached = false;
    document.addEventListener('keydown', () => void (reached = true), { once: true });
    t.input.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
    expect(t.body().hidden).toBe(true);
    expect(t.toggle.getAttribute('aria-expanded')).toBe('false');
    expect(document.activeElement).toBe(t.toggle);
    expect(reached).toBe(false);
  });
});

describe('the free-practice card', () => {
  const view = (o: Partial<FreePracticeView> = {}): FreePracticeView => ({ item: item(), phase: 'practising', lastStatus: null, lastText: null, ...o });

  it('is hidden without a pass and names the item during one', () => {
    const t = setup();
    expect(t.card().hidden).toBe(true);
    t.setFree(view());
    expect(t.card().hidden).toBe(false);
    expect(t.card().getAttribute('role')).toBe('group');
    expect(t.card().querySelector('.bones-free-title')?.textContent).toBe('2 to 5');
  });

  it('tells every state with an icon and text, never colour alone; a correct result with no note says "Correct!"', () => {
    const t = setup();
    const cases: [Partial<FreePracticeView>, string, string][] = [
      [{}, 'practising', FREE_TEXT.practising],
      [{ lastStatus: 'correct', phase: 'solved' }, 'correct', 'Correct!'],
      [{ lastStatus: 'correct', phase: 'solved', lastText: 'Correct - we are practising the direct method' }, 'correct', 'Correct - we are practising the direct method'],
      [{ lastStatus: 'mistake', lastText: 'Make it 5' }, 'mistake', 'Make it 5'],
      [{ lastStatus: 'uncertain' }, 'uncertain', FREE_TEXT.uncertain],
    ];
    for (const [o, kind, text] of cases) {
      t.setFree(view(o));
      expect(t.card().dataset['status']).toBe(kind);
      expect(t.card().querySelector('.bones-free-status-text')?.textContent).toBe(text);
      expect(t.card().querySelector('.bones-free-status-icon svg')).not.toBeNull();
      expect(t.card().querySelector('.bones-free-status')?.getAttribute('aria-live')).toBe('polite');
    }
  });

  it('never uses wrong-words for a correct pass', () => {
    for (const lastText of [null, 'Correct - we are practising the five-complement method']) {
      const st = passStatus(view({ lastStatus: 'correct', phase: 'solved', lastText }));
      expect(st.text).not.toMatch(/wrong|incorrect|error/i);
    }
  });

  it('has two secondary actions: try again, and back to the lesson (which returns focus to the toggle)', () => {
    const t = setup();
    t.setFree(view());
    const buttons = [...t.card().querySelectorAll('button')];
    expect(buttons.map((b) => b.textContent)).toEqual([FREE_TEXT.retry, FREE_TEXT.leave]);
    expect(buttons.every((b) => b.classList.contains('bones-btn--secondary'))).toBe(true);
    buttons[0]?.click();
    buttons[1]?.click();
    expect(t.calls).toEqual(['retry', 'leave']);
    expect(document.activeElement).toBe(t.toggle);
  });

  it('is built from text nodes: an item label with markup shows as text', () => {
    const t = setup();
    t.setFree(view({ item: item('<script>x</script>') }));
    expect(t.card().querySelector('.bones-free-title')?.textContent).toBe('<script>x</script>');
    expect(t.card().querySelector('script')).toBeNull();
  });
});
