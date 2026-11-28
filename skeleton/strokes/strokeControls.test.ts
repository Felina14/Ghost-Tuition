// @vitest-environment jsdom
import fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import { PAUSE_MESSAGE } from '../gate/gate';
import type { Stroke } from '../types/stroke';
import type { SpeechLanguage, Transcript } from '../types/transcript';
import { createAttemptStore } from './attemptStore';
import { renderStrokeControls, showsEditing, strokeControlsModel, WRITE_BIGGER_NOTICE, type DoneResult } from './strokeControls';
import { DEFAULT_TYPED_LANGUAGE, renderTypedAnswer, showsTypedAnswer, typedLanguage, typedTranscript } from './typedAnswer';

const stroke = (n: number): Stroke => ({ source: 'touch', points: [{ x: n, y: n, t: n }] });
const buttons = (root: HTMLElement): HTMLButtonElement[] => [...root.querySelectorAll('button')];
const byText = (root: HTMLElement, text: string): HTMLButtonElement => {
  const b = buttons(root).find((x) => x.textContent === text);
  if (!b) throw new Error(`no button "${text}"`);
  return b;
};

function setup(opts: { showEditing?: boolean; result?: DoneResult } = {}) {
  const store = createAttemptStore();
  const root = document.createElement('div');
  document.body.append(root);
  const attempts: (readonly Stroke[])[] = [];
  let result: DoneResult = opts.result ?? { notice: null, ignored: null };
  const controls = renderStrokeControls(document, root, {
    store, showEditing: opts.showEditing ?? true, onDone: (a) => (attempts.push(a), result),
  });
  return { store, root, controls, attempts, setResult: (r: DoneResult) => void (result = r) };
}

describe('stroke controls model (pure)', () => {
  it('Clear and Undo-last-stroke are shown unless the App has an Interpreter and no stroke Checker', () => {
    expect(showsEditing({ hasInterpreter: false, hasStrokeChecker: true })).toBe(true);
    expect(showsEditing({ hasInterpreter: true, hasStrokeChecker: true })).toBe(true);
    expect(showsEditing({ hasInterpreter: false, hasStrokeChecker: false })).toBe(true);
    expect(showsEditing({ hasInterpreter: true, hasStrokeChecker: false })).toBe(false);
  });

  it('Done is always available; Clear and Undo need at least one stroke', () => {
    fc.assert(
      fc.property(fc.nat(30), fc.boolean(), (n, editing) => {
        const m = strokeControlsModel(n, editing);
        expect(m.done.enabled).toBe(true);
        expect(m.undo.enabled).toBe(n > 0);
        expect(m.clear.enabled).toBe(n > 0);
        expect(m.showEditing).toBe(editing);
        expect([m.done.label, m.undo.label, m.clear.label].every((l) => l.length > 0)).toBe(true);
      }),
    );
  });
});

describe('Done, Clear and Undo-last-stroke controls', () => {
  it('are native buttons with text labels, in Done, Undo, Clear order, inside a labelled group', () => {
    const s = setup();
    expect(buttons(s.root).map((b) => [b.tagName, b.type, b.textContent])).toEqual([['BUTTON', 'button', 'Done'], ['BUTTON', 'button', 'Undo last stroke'], ['BUTTON', 'button', 'Clear']]);
    expect(s.controls.element.getAttribute('role')).toBe('group');
    expect(s.controls.element.getAttribute('aria-label')).toBe('Writing controls');
  });

  it('Undo and Clear are aria-disabled (and still focusable) with nothing written, and enabled once a stroke exists', () => {
    const s = setup();
    const undo = byText(s.root, 'Undo last stroke');
    const clear = byText(s.root, 'Clear');
    expect([undo.getAttribute('aria-disabled'), clear.getAttribute('aria-disabled')]).toEqual(['true', 'true']);
    expect(undo.disabled).toBe(false); // aria-disabled keeps keyboard focus
    s.store.add(stroke(1));
    expect([undo.getAttribute('aria-disabled'), clear.getAttribute('aria-disabled')]).toEqual(['false', 'false']);
    undo.click();
    expect(s.store.state().strokes).toEqual([]);
    expect(undo.getAttribute('aria-disabled')).toBe('true');
    undo.click(); // does nothing
    expect(s.store.state().strokes).toEqual([]);
  });

  it('Undo removes only the last stroke, Clear empties the buffer, and neither delivers anything', () => {
    const s = setup();
    [1, 2, 3].forEach((n) => s.store.add(stroke(n)));
    byText(s.root, 'Undo last stroke').click();
    expect(s.store.state().strokes.map((x) => x.points[0]!.t)).toEqual([1, 2]);
    byText(s.root, 'Clear').click();
    expect(s.store.state().strokes).toEqual([]);
    expect(s.attempts).toEqual([]);
  });

  it('are hidden for an App with an Interpreter and no stroke Checker, and Done stays', () => {
    const s = setup({ showEditing: false });
    expect(byText(s.root, 'Undo last stroke').hidden).toBe(true);
    expect(byText(s.root, 'Clear').hidden).toBe(true);
    expect(byText(s.root, 'Done').hidden).toBe(false);
    const shown = setup({ showEditing: true });
    expect(byText(shown.root, 'Clear').hidden).toBe(false);
  });

  it('Done passes the whole attempt in order and empties the buffer once it was delivered', () => {
    const s = setup();
    [1, 2].forEach((n) => s.store.add(stroke(n)));
    byText(s.root, 'Done').click();
    expect(s.attempts).toHaveLength(1);
    expect(s.attempts[0]!.map((x) => x.points[0]!.t)).toEqual([1, 2]);
    expect(s.store.state().strokes).toEqual([]);
    expect(s.controls.notice()).toBe('');
  });

  it('Done with an attempt that cannot be normalised shows "Please write a bit bigger" with an icon, and keeps the writing', () => {
    const s = setup({ result: { notice: 'write-bigger', ignored: null } });
    s.store.add(stroke(1));
    byText(s.root, 'Done').click();
    expect(s.controls.notice()).toBe(WRITE_BIGGER_NOTICE);
    expect(WRITE_BIGGER_NOTICE).toBe('Please write a bit bigger');
    const status = s.root.querySelector('[role="status"]') as HTMLElement;
    expect(status.querySelector('[aria-hidden="true"]')?.textContent?.trim()).not.toBe(''); // an icon, not only words
    expect(status.textContent).toContain('Please write a bit bigger');
    expect(s.store.state().strokes).toHaveLength(1);
    // A new stroke means the learner has moved on: the notice goes away.
    s.store.add(stroke(2));
    expect(s.controls.notice()).toBe('');
    expect(status.textContent).toBe('');
  });

  it('Done on an empty buffer still reports, so the learner is told what to do', () => {
    const s = setup({ result: { notice: 'write-bigger', ignored: null } });
    byText(s.root, 'Done').click();
    expect(s.attempts).toEqual([[]]);
    expect(s.controls.notice()).toBe(WRITE_BIGGER_NOTICE);
  });

  it('Done while the gate is not Active says so and keeps what was written', () => {
    const s = setup({ result: { notice: null, ignored: 'gate' } });
    s.store.add(stroke(1));
    byText(s.root, 'Done').click();
    expect(s.controls.notice()).toBe(PAUSE_MESSAGE);
    expect(s.store.state().strokes).toHaveLength(1);
    s.setResult({ notice: null, ignored: null });
    byText(s.root, 'Done').click();
    expect(s.store.state().strokes).toEqual([]);
    expect(s.controls.notice()).toBe('');
  });

  it('Undo and Clear remove a notice', () => {
    const s = setup({ result: { notice: 'write-bigger', ignored: null } });
    s.store.add(stroke(1));
    byText(s.root, 'Done').click();
    byText(s.root, 'Clear').click();
    expect(s.controls.notice()).toBe('');
  });

  it('destroy removes the controls and stops listening to the buffer', () => {
    const s = setup();
    s.controls.destroy();
    expect(s.root.querySelector('button')).toBeNull();
    s.store.add(stroke(1)); // must not throw
  });
});

describe('typed answer (pure helpers)', () => {
  it('is shown for an App that declares touch, air or voice, and for no other', () => {
    expect(showsTypedAnswer(['touch'])).toBe(true);
    expect(showsTypedAnswer(['air'])).toBe(true);
    expect(showsTypedAnswer(['voice'])).toBe(true);
    expect(showsTypedAnswer(['touch', 'voice'])).toBe(true);
    expect(showsTypedAnswer([])).toBe(false);
    expect(showsTypedAnswer(undefined)).toBe(false);
  });

  it('uses the first speech language the App lists, or en-US', () => {
    expect(typedLanguage(['ta-IN', 'en-IN'])).toBe('ta-IN');
    expect(typedLanguage([])).toBe(DEFAULT_TYPED_LANGUAGE);
    expect(typedLanguage(undefined)).toBe('en-US');
  });

  it('builds a typed Transcript from normalised text, and none when nothing is left', () => {
    expect(typedTranscript('  cat  ', 'en-IN', 12)).toEqual({ text: 'cat', language: 'en-IN', source: 'typed', timestamp: 12 });
    expect(typedTranscript('e\u0301', 'en-US', 0)?.text).toBe('\u00e9');
    expect(typedTranscript('   ', 'en-US', 0)).toBeNull();
    expect(typedTranscript('', 'hi-IN', 0)).toBeNull();
    fc.assert(
      fc.property(fc.string(), (s) => {
        const t = typedTranscript(s, 'ta-IN', 3);
        if (t !== null) {
          expect(t.source).toBe('typed');
          expect(t.text).toBe(t.text.trim());
          expect(t.text.length).toBeGreaterThan(0);
        } else expect(s.normalize('NFC').trim()).toBe('');
      }),
    );
  });
});

describe('typed answer control', () => {
  function mount(language: SpeechLanguage = 'en-IN', outcome?: { ignored: 'gate' | 'no-slot' | 'no-item' | null }) {
    const root = document.createElement('div');
    document.body.append(root);
    const delivered: Transcript[] = [];
    let t = 100;
    const control = renderTypedAnswer(document, root, { language, now: () => t++, deliver: (x) => (delivered.push(x), outcome) });
    const input = root.querySelector('input') as HTMLInputElement;
    const form = root.querySelector('form') as HTMLFormElement;
    return { root, control, delivered, input, form, submit: root.querySelector('button[type="submit"]') as HTMLButtonElement, note: root.querySelector('[role="status"]') as HTMLElement };
  }

  it('is a labelled form with a text input and a submit button, reachable by keyboard', () => {
    const m = mount();
    expect(m.input.type).toBe('text');
    expect(m.input.closest('label')?.textContent).toContain('Type your answer');
    expect(m.submit.textContent).toBe('Submit answer');
    expect(m.input.tabIndex).toBe(0);
    expect(m.submit.tabIndex).toBe(0);
    expect(m.form.getAttribute('aria-label')).toBe('Type your answer');
    expect(m.input.maxLength).toBe(200);
  });

  it('delivers a typed Transcript with the language and a timestamp, then clears the box', () => {
    const m = mount('ta-IN');
    m.input.value = '  தமிழ்  ';
    m.form.dispatchEvent(new Event('submit', { cancelable: true, bubbles: true }));
    expect(m.delivered).toEqual([{ text: 'தமிழ்', language: 'ta-IN', source: 'typed', timestamp: 100 }]);
    expect(m.input.value).toBe('');
    expect(m.note.textContent).toBe('');
  });

  it('submitting with Enter works (the form submits)', () => {
    const m = mount();
    m.input.value = 'dog';
    m.form.requestSubmit();
    expect(m.delivered.map((d) => d.text)).toEqual(['dog']);
  });

  it('delivers nothing for an empty answer, says so, and keeps focus on the box', () => {
    const m = mount();
    m.input.value = '   ';
    m.form.requestSubmit();
    expect(m.delivered).toEqual([]);
    expect(m.note.textContent).toBe('Please type an answer first.');
    expect(document.activeElement).toBe(m.input);
  });

  it('keeps what was typed when the gate is not Active, and says why', () => {
    const m = mount('en-US', { ignored: 'gate' });
    m.input.value = 'cat';
    m.form.requestSubmit();
    expect(m.delivered).toHaveLength(1);
    expect(m.input.value).toBe('cat');
    expect(m.note.textContent).toBe(PAUSE_MESSAGE);
  });

  it('clears the box when the answer was delivered, including when no slot wanted it', () => {
    for (const ignored of [null, 'no-slot', 'no-item'] as const) {
      const m = mount('en-US', { ignored });
      m.input.value = 'cat';
      m.form.requestSubmit();
      expect(m.input.value, String(ignored)).toBe('');
    }
  });

  it('destroy removes the form', () => {
    const m = mount();
    m.control.destroy();
    expect(m.root.querySelector('form')).toBeNull();
  });
});
