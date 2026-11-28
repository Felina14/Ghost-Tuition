// @vitest-environment jsdom
import { afterEach, describe, expect, it } from 'vitest';
import { ignoresShortcutKey } from '../a11y/shortcutKey';
import { TALK_KEY } from '../constants';
import type { Transcript } from '../types/transcript';
import { createCaptionPanel } from '../voice/captionPanel';
import type { ClientMessage, SpeechLanguage } from '../voice/events';
import type { MicCapture, MicSession } from '../voice/mic';
import { initialPtt, MIC_DENIED_MESSAGE, MIC_UNSUPPORTED_MESSAGE } from './pushToTalk';
import { createAnswerPushToTalk } from './pushToTalkClient';
import { LANGUAGE_NAMES, languageLabel, renderTalkControl, talkControlModel } from './talkControl';

const made: { destroy(): void }[] = [];
afterEach(() => {
  while (made.length > 0) made.pop()!.destroy();
  document.body.innerHTML = '';
});

function mount(opts: { languages?: SpeechLanguage[]; explained?: boolean; micError?: string; active?: boolean } = {}) {
  const sent: ClientMessage[] = [];
  const delivered: Transcript[] = [];
  let opens = 0;
  const session: MicSession = { close: () => undefined };
  const capture: MicCapture = {
    open: () => {
      opens++;
      return opts.micError ? Promise.reject(Object.assign(new Error('x'), { name: opts.micError })) : Promise.resolve(session);
    },
  };
  let n = 0;
  const caption = createCaptionPanel(document);
  const ptt = createAnswerPushToTalk({ capture, send: (m) => (sent.push(m), true), newId: () => `c${++n}`, now: () => 0, initialActive: opts.active ?? true, deliver: (t) => void delivered.push(t), showHearing: (t) => caption.hearing(t) });
  const root = document.createElement('div');
  document.body.append(root);
  const control = renderTalkControl(document, root, { ptt, languages: opts.languages ?? ['en-IN', 'ta-IN', 'hi-IN'], explanation: 'Bones would like to use your microphone.' });
  made.push(control, { destroy: () => ptt.dispose() });
  const el = control.element;
  const button = [...el.querySelectorAll('button')].find((b) => b.textContent?.includes('Hold to talk') || b.textContent?.includes('Stop')) as HTMLButtonElement;
  const select = el.querySelector('select') as HTMLSelectElement;
  const note = el.querySelector('p[role="status"]') as HTMLElement;
  const explain = el.querySelector('[role="group"][aria-label="Why the microphone is needed"]') as HTMLElement;
  const byText = (t: string): HTMLButtonElement => [...el.querySelectorAll('button')].find((b) => b.textContent === t) as HTMLButtonElement;
  const settle = async (): Promise<void> => void (await Promise.resolve(), await Promise.resolve(), await Promise.resolve());
  if (opts.explained !== false) {
    button.click();
    byText('Allow microphone').click();
  }
  const key = (type: 'keydown' | 'keyup', k: string, init: KeyboardEventInit = {}, target: EventTarget = document.body): KeyboardEvent => {
    const e = new KeyboardEvent(type, { key: k, bubbles: true, cancelable: true, ...init });
    target.dispatchEvent(e);
    return e;
  };
  const pointer = (type: string): void => void button.dispatchEvent(Object.assign(new Event(type, { bubbles: true, cancelable: true }), { pointerId: 1 }));
  return { control, ptt, el, button, select, note, explain, byText, sent, delivered, opens: () => opens, settle, key, pointer, caption, root };
}

describe('talk control model (pure)', () => {
  it('Hold to talk with a hollow icon by default; Stop with a filled icon while recording; pressed only while recording', () => {
    const idle = talkControlModel(initialPtt(true));
    const rec = talkControlModel({ ...initialPtt(true), phase: 'Recording', captureId: 'c', language: 'en-IN' });
    expect([idle.label, idle.pressed, idle.languageLocked]).toEqual(['Hold to talk', false, false]);
    expect([rec.label, rec.pressed, rec.languageLocked]).toEqual(['Stop', true, true]);
    expect(idle.icon).not.toBe(rec.icon);
    expect(rec.status).toContain('Listening');
  });

  it('is disabled and says why when the microphone is not allowed or not there, and while the answer is being worked out', () => {
    const denied = talkControlModel({ ...initialPtt(true), phase: 'Failed', failure: 'denied' });
    const missing = talkControlModel({ ...initialPtt(true), phase: 'Failed', failure: 'unsupported' });
    const waiting = talkControlModel({ ...initialPtt(true), phase: 'Waiting', captureId: 'c', language: 'en-IN' });
    expect([denied.disabled, denied.status]).toEqual([true, MIC_DENIED_MESSAGE]);
    expect([missing.disabled, missing.status]).toEqual([true, MIC_UNSUPPORTED_MESSAGE]);
    expect(waiting.disabled).toBe(true);
    expect(waiting.languageLocked).toBe(true);
    expect(talkControlModel({ ...initialPtt(true), phase: 'Failed', failure: 'unavailable' }).disabled).toBe(false); // can try again
  });

  it('names every language in text next to its code', () => {
    expect(languageLabel('ta-IN')).toBe('Tamil (ta-IN)');
    expect(languageLabel('hi-IN')).toBe('Hindi (hi-IN)');
    expect(languageLabel('en-IN')).toBe('English (India) (en-IN)');
    expect(Object.keys(LANGUAGE_NAMES).sort()).toEqual(['en-IN', 'en-US', 'hi-IN', 'ta-IN']);
  });

  it('ignoresShortcutKey is true for text fields, selects and modifier keys only', () => {
    const base = { ctrlKey: false, metaKey: false, altKey: false };
    for (const tag of ['input', 'textarea', 'select']) expect(ignoresShortcutKey({ target: document.createElement(tag), ...base })).toBe(true);
    expect(ignoresShortcutKey({ target: document.createElement('button'), ...base })).toBe(false);
    expect(ignoresShortcutKey({ target: document.body, ...base, ctrlKey: true })).toBe(true);
  });
});

describe('push-to-talk control and language selector (14.3)', () => {
  it('is a group with a native select and a native button, reachable by keyboard, with the key hint in text', () => {
    const t = mount();
    expect(t.el.getAttribute('role')).toBe('group');
    expect(t.button.tagName).toBe('BUTTON');
    expect(t.button.type).toBe('button');
    expect(t.button.tabIndex).toBe(0);
    expect(t.select.tagName).toBe('SELECT');
    expect(t.select.closest('label')?.textContent).toContain('Language');
    expect(t.el.textContent).toContain(`hold ${TALK_KEY.toUpperCase()}`);
  });

  it('lists only the App\'s languages, as "Name (code)", the first being the default', () => {
    const t = mount({ languages: ['ta-IN', 'hi-IN'] });
    expect([...t.select.options].map((o) => [o.value, o.textContent])).toEqual([['ta-IN', 'Tamil (ta-IN)'], ['hi-IN', 'Hindi (hi-IN)']]);
    expect(t.select.value).toBe('ta-IN');
    expect(t.control.language()).toBe('ta-IN');
    t.select.value = 'hi-IN';
    expect(t.control.language()).toBe('hi-IN');
  });

  it('shows the microphone explanation before the first permission prompt, with Allow and Not now, and does not open the microphone', () => {
    const t = mount({ explained: false });
    expect(t.explain.hidden).toBe(true);
    t.button.click();
    expect(t.explain.hidden).toBe(false);
    expect(t.explain.textContent).toContain('would like to use your microphone');
    expect(t.opens()).toBe(0);
    expect(document.activeElement).toBe(t.byText('Allow microphone'));
    expect(t.byText('Allow microphone').type).toBe('button');
    expect(t.byText('Not now').type).toBe('button');
  });

  it('Allow hides the explanation, moves focus back to the talk button and invites the next press; Not now offers typing', () => {
    const t = mount({ explained: false });
    t.button.click();
    t.byText('Allow microphone').click();
    expect(t.explain.hidden).toBe(true);
    expect(document.activeElement).toBe(t.button);
    expect(t.note.textContent).toContain('hold the talk button');
    const u = mount({ explained: false });
    u.button.click();
    u.byText('Not now').click();
    expect(u.explain.hidden).toBe(true);
    expect(u.note.textContent).toContain('type your answer');
    expect(u.opens()).toBe(0);
  });

  it('Escape closes the explanation like Not now', () => {
    const t = mount({ explained: false });
    t.button.click();
    expect(t.key('keydown', 'Escape').defaultPrevented).toBe(true);
    expect(t.explain.hidden).toBe(true);
    expect(t.key('keydown', 'Escape').defaultPrevented).toBe(false); // nothing open now
  });

  it('keyboard: activating the focused button (a click with no pointer) starts, and activating again stops, with aria-pressed and the text following', async () => {
    const t = mount();
    t.button.click();
    await t.settle();
    expect(t.opens()).toBe(1);
    expect(t.button.getAttribute('aria-pressed')).toBe('true');
    expect(t.button.textContent).toContain('Stop');
    expect(t.note.textContent).toContain('Listening');
    expect(t.sent[0]).toMatchObject({ type: 'audio_start', purpose: 'answer', language: 'en-IN' });
    t.button.click();
    expect(t.button.getAttribute('aria-pressed')).toBe('false');
    expect(t.sent.at(-1)?.type).toBe('audio_end');
    expect(t.note.textContent).toContain('Working out');
    expect(t.button.getAttribute('aria-disabled')).toBe('true'); // waiting for the answer
  });

  it('pointer: pressing starts, letting go stops, and the click that follows a pointer press is ignored', async () => {
    const t = mount();
    t.pointer('pointerdown');
    await t.settle();
    expect(t.ptt.state().phase).toBe('Recording');
    t.pointer('pointerup');
    expect(t.ptt.state().phase).toBe('Waiting');
    const click = new MouseEvent('click', { bubbles: true, detail: 1 });
    t.button.dispatchEvent(click);
    expect(t.ptt.state().phase).toBe('Waiting'); // not toggled again
  });

  it('pointer leaving the button while held stops it', async () => {
    const t = mount();
    t.pointer('pointerdown');
    await t.settle();
    t.pointer('pointerleave');
    expect(t.ptt.state().phase).toBe('Waiting');
  });

  it('the key T works as hold to talk anywhere on the page, and is ignored in text fields and with modifiers', async () => {
    const t = mount();
    const field = document.createElement('input');
    document.body.append(field);
    t.key('keydown', TALK_KEY, {}, field);
    t.key('keydown', TALK_KEY, { ctrlKey: true });
    t.key('keydown', 'x');
    expect(t.ptt.state().phase).toBe('Idle');
    t.key('keydown', TALK_KEY);
    await t.settle();
    expect(t.ptt.state().phase).toBe('Recording');
    t.key('keydown', TALK_KEY, { repeat: true });
    t.key('keyup', TALK_KEY);
    expect(t.ptt.state().phase).toBe('Waiting');
    expect(t.sent.filter((m) => m.type === 'audio_start')).toHaveLength(1);
  });

  it('a key held while the window loses focus is released, so the microphone cannot stay on', async () => {
    const t = mount();
    t.key('keydown', TALK_KEY);
    await t.settle();
    window.dispatchEvent(new Event('blur'));
    expect(t.ptt.state().phase).toBe('Waiting');
  });

  it('the language is locked during a capture and free again after it', async () => {
    const t = mount();
    t.button.click();
    await t.settle();
    expect(t.select.disabled).toBe(true);
    t.button.click();
    expect(t.select.disabled).toBe(true); // waiting
    t.ptt.onRelayMessage({ v: 1, type: 'transcript', id: 'c2', text: 'cat', language: 'en-IN', final: true });
    expect(t.select.disabled).toBe(false);
  });

  it('uses the language selected when pressed, and delivers the final Transcript in that language', async () => {
    const t = mount();
    t.select.value = 'ta-IN';
    t.button.click();
    await t.settle();
    t.button.click();
    const id = (t.sent[0] as { id: string }).id;
    t.ptt.onRelayMessage({ v: 1, type: 'transcript', id, text: 'வணக்கம்', language: 'ta-IN', final: true });
    expect(t.sent[0]).toMatchObject({ language: 'ta-IN' });
    expect(t.delivered).toEqual([{ text: 'வணக்கம்', language: 'ta-IN', source: 'speech', timestamp: 0 }]);
  });

  it('shows the live preview as "Hearing: …" in the Caption_Panel, and removes it when the answer is final', async () => {
    const t = mount();
    t.button.click();
    await t.settle();
    t.ptt.onRelayMessage({ v: 1, type: 'transcript', id: 'c2', text: 'ca', language: 'en-IN', final: false });
    expect(t.caption.element.textContent).toBe('Hearing: ca');
    t.ptt.onRelayMessage({ v: 1, type: 'transcript', id: 'c2', text: 'cat', language: 'en-IN', final: false });
    expect(t.caption.element.childElementCount).toBe(1); // updated in place
    expect(t.caption.element.textContent).toBe('Hearing: cat');
    t.button.click();
    t.ptt.onRelayMessage({ v: 1, type: 'transcript', id: 'c2', text: 'cat', language: 'en-IN', final: true });
    expect(t.caption.element.childElementCount).toBe(0);
  });

  it('microphone denied: the button says why in words, is disabled, and the learner is told to type', async () => {
    const t = mount({ micError: 'NotAllowedError' });
    t.button.click();
    await t.settle();
    expect(t.button.getAttribute('aria-disabled')).toBe('true');
    expect(t.note.textContent).toBe(MIC_DENIED_MESSAGE);
    expect(t.note.textContent).toContain('type your answer');
    t.button.click();
    expect(t.opens()).toBe(1);
  });

  it('after a failure that is not about the microphone the button is usable again, and a new press clears the message', async () => {
    const t = mount();
    t.button.click();
    await t.settle();
    t.ptt.onRelayMessage({ v: 1, type: 'unavailable', reason: 'x', retryable: true, scope: 'transcribe', id: 'c2' });
    expect(t.note.textContent).toContain('type your answer');
    expect(t.button.getAttribute('aria-disabled')).toBe('false');
    t.button.click();
    await t.settle();
    expect(t.note.textContent).toContain('Listening');
  });

  it('an empty answer shows "I did not catch that" and delivers nothing', async () => {
    const t = mount();
    t.button.click();
    await t.settle();
    t.button.click();
    t.ptt.onRelayMessage({ v: 1, type: 'transcript', id: 'c2', text: ' ', language: 'en-IN', final: true });
    expect(t.note.textContent).toContain('did not catch that');
    expect(t.delivered).toEqual([]);
  });

  it('pressing while the gate is not Active says the lesson is paused and records nothing', () => {
    const t = mount({ active: false });
    t.button.click();
    expect(t.note.textContent).toContain('Paused');
    expect(t.opens()).toBe(0);
  });

  it('destroy removes the control and its key listeners', async () => {
    const t = mount();
    t.control.destroy();
    expect(document.body.contains(t.el)).toBe(false);
    t.key('keydown', TALK_KEY);
    await t.settle();
    expect(t.ptt.state().phase).toBe('Idle');
  });
});

describe('Caption_Panel live preview', () => {
  it('shows one "Hearing: …" line, updated in place, removed by null or by empty text, and cleared with the panel', () => {
    const p = createCaptionPanel(document);
    p.hearing('hel');
    p.hearing('hello');
    expect(p.element.textContent).toBe('Hearing: hello');
    expect(p.element.childElementCount).toBe(1);
    p.show('Bones: hi', 'local');
    p.hearing('again');
    expect(p.element.childElementCount).toBe(2);
    p.hearing(null);
    expect([...p.element.children].some((c) => c.textContent?.startsWith('Hearing'))).toBe(false);
    p.hearing('   ');
    expect([...p.element.children].some((c) => c.textContent?.startsWith('Hearing'))).toBe(false);
    p.hearing('x');
    p.clear();
    expect(p.element.childElementCount).toBe(0);
    p.hearing('y');
    expect(p.element.textContent).toBe('Hearing: y');
  });
});
