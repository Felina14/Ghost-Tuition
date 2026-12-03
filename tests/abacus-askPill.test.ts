// @vitest-environment jsdom
import { describe, expect, it } from 'vitest';
import { visibleWords } from '../skeleton/a11y/wordCount';
import { FREE_TEXT, renderFreeInput } from '../apps/abacus/freeInput/control';

describe('the free input as a pill (screens-look Req 2.11)', () => {
  const make = (playing = false) => {
    document.body.innerHTML = '';
    const root = document.createElement('div');
    const detail = document.createElement('div');
    document.body.append(root, detail);
    const said: string[] = [];
    const c = renderFreeInput(document, root, {
      label: 'Ask Bones a question', hint: 'Try 47 + 38', idPrefix: 'p',
      ask: () => 'gate', retry: () => undefined, leave: () => undefined,
      view: () => ({ free: null, freeMessage: null, paused: false }),
      demoPlaying: () => playing,
      inline: { detail }, notify: (t) => void said.push(t),
    });
    return { root, detail, said, c };
  };

  it('is one field with its label as the placeholder and no toggle; the words under it are for screen readers only', () => {
    const t = make();
    expect(t.root.querySelector('.bones-free-toggle')).toBeNull();
    const input = t.root.querySelector('input') as HTMLInputElement;
    expect(input.placeholder).toBe('Ask Bones a question');
    expect(t.root.querySelector('.bones-free-body')?.hasAttribute('hidden')).toBe(false);
    expect(t.root.querySelector('button[type="submit"]')?.getAttribute('aria-label')).toBe(FREE_TEXT.submit);
    expect(visibleWords(document.body)).toBe(4); // the placeholder only
    expect(t.detail.querySelector('.bones-free-card')).not.toBeNull();
  });

  it('says a reason in the bubble only when the learner asks, never on a quiet update', () => {
    const t = make(true);
    t.c.update();
    expect(t.said).toEqual([]);
    const input = t.root.querySelector('input') as HTMLInputElement;
    input.value = '1 + 1';
    (input.closest('form') as HTMLFormElement).requestSubmit();
    expect(t.said).toEqual([FREE_TEXT.demoPlaying]);
  });
});
