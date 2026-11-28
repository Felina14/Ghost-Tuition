// @vitest-environment jsdom
import { describe, expect, it, vi } from 'vitest';
import { MIC_EXPLANATION } from './builders';
import { createCaptionPanel } from './captionPanel';
import { MIC_UNAVAILABLE_NOTE, renderTalkControl, type MicAvailability, type PushToTalk } from './mic';

describe('Caption_Panel', () => {
  it('is a polite live log with a label', () => {
    const p = createCaptionPanel(document);
    expect(p.element.getAttribute('role')).toBe('log');
    expect(p.element.getAttribute('aria-live')).toBe('polite');
    expect(p.element.getAttribute('aria-label')).toBe('Captions');
  });
  it('shows relay and local captions, each saying in words who spoke', () => {
    const p = createCaptionPanel(document);
    p.show('Nice work', 'relay');
    p.show('Correct! Nice work on hello.', 'local');
    expect([...p.element.children].map((c) => c.textContent)).toEqual(['Bones: Nice work', 'Bones (text only): Correct! Nice work on hello.']);
    expect(p.element.children[0]?.className).toContain('bones-caption-relay');
    expect(p.element.children[1]?.className).toContain('bones-caption-local');
  });
  it('a streamed utterance grows in place until it is final, then a new utterance starts a new line', () => {
    const p = createCaptionPanel(document);
    p.show('Great', 'relay', { utteranceId: 'u1', final: false });
    p.show('Great job on', 'relay', { utteranceId: 'u1', final: false });
    p.show('Great job on hello.', 'relay', { utteranceId: 'u1', final: true });
    expect(p.element.childElementCount).toBe(1);
    expect(p.element.textContent).toBe('Bones: Great job on hello.');
    p.show('Again', 'relay', { utteranceId: 'u1', final: false });
    expect(p.element.childElementCount).toBe(2);
  });
  it('keeps the newest 20 lines and can be cleared', () => {
    const p = createCaptionPanel(document);
    for (let i = 0; i < 30; i++) p.show(`line ${i}`, 'local');
    expect(p.element.childElementCount).toBe(20);
    expect(p.element.firstElementChild?.textContent).toContain('line 10');
    p.clear();
    expect(p.element.childElementCount).toBe(0);
  });
});

describe('talk control and microphone explanation', () => {
  function fakePtt(initial: MicAvailability = 'unknown') {
    let availability = initial;
    const calls: string[] = [];
    const ptt: PushToTalk = {
      availability: () => availability,
      press: async () => void calls.push('press'),
      release: () => void calls.push('release'),
      dispose: () => void calls.push('dispose'),
    };
    return { ptt, calls, set: (a: MicAvailability) => void (availability = a) };
  }
  function mount(initial: MicAvailability = 'unknown') {
    document.body.innerHTML = '<div id="r"></div>';
    const root = document.getElementById('r') as HTMLElement;
    const f = fakePtt(initial);
    const control = renderTalkControl(document, root, f.ptt, MIC_EXPLANATION);
    const talk = [...root.querySelectorAll('button')].find((b) => b.textContent === 'Hold to talk') as HTMLButtonElement;
    const explain = root.querySelector('[role="group"]') as HTMLElement;
    const btn = (label: string) => [...root.querySelectorAll('button')].find((b) => b.textContent === label) as HTMLButtonElement;
    return { root, f, control, talk, explain, btn };
  }
  const key = (el: Element, type: 'keydown' | 'keyup', k: string, repeat = false): void => void el.dispatchEvent(new KeyboardEvent(type, { key: k, repeat, bubbles: true, cancelable: true }));

  it('explains why the microphone is needed before anything is requested', () => {
    const m = mount();
    expect(m.explain.hidden).toBe(true);
    key(m.talk, 'keydown', ' ');
    expect(m.explain.hidden).toBe(false);
    expect(m.explain.textContent).toContain(MIC_EXPLANATION);
    expect(m.f.calls).toEqual([]); // the browser prompt has not been triggered
    expect(document.activeElement).toBe(m.btn('Allow microphone'));
  });

  it('after "Allow microphone", holding Space or Enter presses and letting go releases', () => {
    const m = mount();
    key(m.talk, 'keydown', ' ');
    m.btn('Allow microphone').click();
    expect(m.explain.hidden).toBe(true);
    expect(document.activeElement).toBe(m.talk);
    key(m.talk, 'keydown', ' ');
    key(m.talk, 'keydown', ' ', true); // key repeat does nothing
    expect(m.f.calls).toEqual(['press']);
    expect(m.talk.getAttribute('aria-pressed')).toBe('true');
    expect(m.root.textContent).toContain('Listening');
    key(m.talk, 'keyup', ' ');
    expect(m.f.calls).toEqual(['press', 'release']);
    expect(m.talk.getAttribute('aria-pressed')).toBe('false');
    key(m.talk, 'keydown', 'Enter');
    key(m.talk, 'keyup', 'Enter');
    expect(m.f.calls).toEqual(['press', 'release', 'press', 'release']);
  });

  it('works with the pointer too, and a pointer leaving or the button losing focus lets go', () => {
    const m = mount();
    m.talk.dispatchEvent(new Event('pointerdown', { cancelable: true }));
    m.btn('Allow microphone').click();
    m.talk.dispatchEvent(new Event('pointerdown', { cancelable: true }));
    m.talk.dispatchEvent(new Event('pointerleave'));
    m.talk.dispatchEvent(new Event('pointerdown', { cancelable: true }));
    m.talk.dispatchEvent(new Event('blur'));
    expect(m.f.calls).toEqual(['press', 'release', 'press', 'release']);
  });

  it('"Not now" and Escape close the explanation without using the microphone', () => {
    const m = mount();
    key(m.talk, 'keydown', ' ');
    m.btn('Not now').click();
    expect(m.explain.hidden).toBe(true);
    expect(m.root.textContent).toContain('type your question instead');
    key(m.talk, 'keydown', ' ');
    expect(m.explain.hidden).toBe(false);
    document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' }));
    expect(m.explain.hidden).toBe(true);
    expect(m.f.calls).toEqual([]);
  });

  it('when the microphone is denied or unsupported the button is unavailable, it says so, and nothing is pressed', () => {
    for (const a of ['denied', 'unsupported'] as const) {
      const m = mount(a);
      expect(m.talk.getAttribute('aria-disabled')).toBe('true');
      expect(m.root.textContent).toContain(MIC_UNAVAILABLE_NOTE);
      key(m.talk, 'keydown', ' ');
      expect(m.f.calls).toEqual([]);
      expect(m.explain.hidden).toBe(true);
    }
  });

  it('is built from native buttons only, and destroy lets go and removes everything', () => {
    const m = mount();
    expect(m.root.querySelectorAll('[role="button"], [tabindex]').length).toBe(0);
    key(m.talk, 'keydown', ' ');
    m.btn('Allow microphone').click();
    key(m.talk, 'keydown', ' ');
    const spy = vi.fn();
    m.control.destroy();
    expect(m.root.childElementCount).toBe(0);
    expect(m.f.calls.at(-1)).toBe('release');
    spy();
  });
});
