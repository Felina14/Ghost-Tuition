import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { parseManifest } from '../../../skeleton/index';

// first-run-fixes P-F10 (task 3.6, example-based over the real file): the hands an item lists in `requiredHands` agree with the hands its target says carry the sign.
// One-handed signs need only the dominant hand (the right hand for now: left-handed signers are out of scope), two-handed signs need both. The spoken-question items
// ("ask-…") are answered by voice, so they list nothing and keep the manifest's list.

const DOMINANT = ['right'];
const BOTH = ['left', 'right'];

const parsed = parseManifest(readFileSync(new URL('../lesson.json', import.meta.url), 'utf8'), { recordingPaths: new Set() });

describe('Bones Sign: requiredHands agrees with target.hands (P-F10)', () => {
  it('loads', () => {
    expect(parsed.ok, parsed.ok ? '' : JSON.stringify(parsed.errors)).toBe(true);
  });

  it('every sign item lists exactly the dominant hand for "one" and both hands for "two"', () => {
    if (!parsed.ok) throw new Error('lesson.json did not load');
    const signs = parsed.manifest.items.filter((i) => (i.target as { kind?: string } | undefined)?.kind === 'sign');
    expect(signs.length).toBeGreaterThan(0);
    for (const item of signs) {
      const hands = (item.target as { hands?: string }).hands;
      expect(['one', 'two'], item.id).toContain(hands);
      expect([...(item.requiredHands ?? [])].sort(), item.id).toEqual(hands === 'two' ? BOTH : DOMINANT);
    }
  });

  it('the manifest default is the dominant hand, and the question items do not list hands of their own', () => {
    if (!parsed.ok) throw new Error('lesson.json did not load');
    expect(parsed.manifest.requiredHands).toEqual(DOMINANT);
    for (const item of parsed.manifest.items.filter((i) => (i.target as { kind?: string } | undefined)?.kind !== 'sign')) expect(item.requiredHands, item.id).toBeUndefined();
  });

  it('has the placeholder wording for an item with no demonstration, naming the sign', () => {
    if (!parsed.ok) throw new Error('lesson.json did not load');
    expect(parsed.manifest.noDemoText).toBe("Bones hasn't learned this sign yet - record it in Author Mode");
  });
});
