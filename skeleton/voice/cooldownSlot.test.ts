import fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import { VOICE_EVENT_COOLDOWN_MS } from '../constants';
import { cooldownKey, cooldownStep, EMPTY_COOLDOWN } from './cooldown';
import type { VoiceEvent } from './events';

// The cooldown slot (G6): a notice and the prompt of the same item each get their own window, so both are spoken. Without a slot the key is as it always was.

const prompt = (item: string, text = 'hi'): VoiceEvent => ({ type: 'prompt', coach: 'bones', item, text });

describe('cooldown slots (Req 9.1, 9.4)', () => {
  it('keeps the old key for a line with no slot', () => {
    expect(cooldownKey(prompt('i0'))).toBe(JSON.stringify(['i0', 'prompt']));
    expect(cooldownKey(prompt('i0'), '')).toBe(JSON.stringify(['i0', 'prompt']));
    expect(cooldownKey(prompt('i0'), 'notice')).not.toBe(cooldownKey(prompt('i0')));
  });

  it('lets a notice through right after a prompt of the same item, and a second prompt is still dropped', () => {
    const first = cooldownStep(EMPTY_COOLDOWN, prompt('i0'), 1000, false);
    if (!first.send) throw new Error('expected send');
    const notice = cooldownStep(first.state, prompt('i0', 'I read it'), 1100, false, 'notice');
    expect(notice.send).toBe(true);
    if (!notice.send) return;
    expect(cooldownStep(notice.state, prompt('i0'), 1200, false).send).toBe(false);
    expect(cooldownStep(notice.state, prompt('i0', 'again'), 1200, false, 'notice').send).toBe(false);
  });

  it('applies the same window to a slot as to any line, for any times', () => {
    fc.assert(
      fc.property(fc.integer({ min: 0, max: 100000 }), fc.integer({ min: 0, max: 2 * VOICE_EVENT_COOLDOWN_MS }), (t0, dt) => {
        const a = cooldownStep(EMPTY_COOLDOWN, prompt('i0'), t0, false, 'notice');
        if (!a.send) throw new Error('expected send');
        expect(cooldownStep(a.state, prompt('i0'), t0 + dt, false, 'notice').send).toBe(dt >= VOICE_EVENT_COOLDOWN_MS);
      }),
    );
  });
});
