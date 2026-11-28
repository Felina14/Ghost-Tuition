import fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import { ungradableCaption, unseenCaption } from './text';

// hand-overlap-tracking, task 6.1: the fixed "could not see" wording. No language model is involved in any of these.
describe('unseenCaption', () => {
  it('names one, two and three body parts, and asks the learner to turn a little or slow down', () => {
    expect(unseenCaption([{ bodyPart: 'right hand' }])).toBe("I couldn't see your right hand clearly. Try turning a little, or slow down, then try again.");
    expect(unseenCaption([{ bodyPart: 'right hand' }, { bodyPart: 'face' }])).toContain('your right hand and face clearly');
    expect(unseenCaption([{ bodyPart: 'right hand' }, { bodyPart: 'left hand' }, { bodyPart: 'face' }])).toContain('your right hand, left hand and face clearly');
  });

  it('names a body part once, ignores blanks, and is never an accusation', () => {
    expect(unseenCaption([{ bodyPart: 'hand' }, { bodyPart: ' hand ' }, { bodyPart: '' }])).toContain('your hand clearly');
    for (const text of [unseenCaption([{ bodyPart: 'hand' }]), unseenCaption([])]) {
      expect(text).not.toMatch(/mistake|wrong|incorrect/i);
      expect(text).toMatch(/turning a little, or slow down/);
    }
  });

  it('is the same for every coach name (the caption panel adds the speaker)', () => {
    const parts = [{ bodyPart: 'hand' }];
    expect(unseenCaption(parts, 'Ghost')).toBe(unseenCaption(parts, 'Bones'));
  });

  it('property: deterministic, contains every body part, and ends with the same request', () => {
    const name = fc.stringMatching(/^[a-z]{3,10}( [a-z]{3,10})?$/);
    fc.assert(
      fc.property(fc.array(fc.record({ bodyPart: name }), { minLength: 1, maxLength: 8 }), (unseen) => {
        const a = unseenCaption(unseen);
        expect(unseenCaption(unseen)).toBe(a);
        for (const u of unseen) expect(a).toContain(u.bodyPart);
        expect(a.endsWith('then try again.')).toBe(true);
      }),
    );
  });
});

describe('ungradableCaption', () => {
  it('is null for an item that can be fully graded', () => {
    expect(ungradableCaption({ level: 'full', ungradable: [] })).toBeNull();
  });

  it('names what cannot be checked for a partly gradable item and points at the demonstration', () => {
    const text = ungradableCaption({ level: 'partial', ungradable: [{ bodyPart: 'left hand' }] }, 'Bones');
    expect(text).toBe("I can't check your left hand for this one yet. I'll check the rest. Watch Bones and practise.");
  });

  it('says the whole item cannot be checked for demo-only, using the coach name', () => {
    expect(ungradableCaption({ level: 'demo-only', ungradable: [{ bodyPart: 'hand' }] }, 'the ghost')).toBe("I can't check this one yet. Watch the ghost and practise.");
    expect(ungradableCaption({ level: 'partial', ungradable: [] })).toBe("I can't check this one yet. Watch Bones and practise.");
  });
});
