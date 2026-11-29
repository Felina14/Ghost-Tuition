import fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import { BEAT_MAX_BPM, BEAT_MIN_BPM } from '../constants';
import type { SessionRecap } from '../types/recap';
import { recapSpeakMessage } from '../voice/builders';
import { resolveRequest } from './plain';

// `beatBpm` on a recap request (app-ghostwriter task 8.1): checked, and ignored with a diagnostic when it is not a tempo.

const recap: SessionRecap = { lessonId: 'l', coach: 'ghost', learned: ['a'], practise: ['b'], totals: { attempts: 2, mistakes: 1 } };
const run = (value: unknown) => {
  const notes: string[] = [];
  const request = resolveRequest(recap, () => value as never, (m) => void notes.push(m));
  return { request, notes };
};

describe('beatBpm', () => {
  it('a tempo in range is kept, with no diagnostic', () => {
    fc.assert(
      fc.property(fc.double({ min: BEAT_MIN_BPM, max: BEAT_MAX_BPM, noNaN: true }), (bpm) => {
        const r = run({ plainText: 'Text', creativeStyle: 'rhyme', beatBpm: bpm });
        expect(r.request).toEqual({ plainText: 'Text', creativeStyle: 'rhyme', beatBpm: bpm });
        expect(r.notes).toEqual([]);
      }),
    );
  });

  it('a value that is not a tempo is ignored with one diagnostic, and the rest of the request is used', () => {
    const bad: unknown[] = [BEAT_MIN_BPM - 1, BEAT_MAX_BPM + 1, 0, -90, Number.NaN, Number.POSITIVE_INFINITY, '90', null, true, {}, [90]];
    for (const v of bad) {
      const r = run({ plainText: 'Text', creativeStyle: 'story', beatBpm: v });
      expect(r.request, String(v)).toEqual({ plainText: 'Text', creativeStyle: 'story' });
      expect(r.notes, String(v)).toHaveLength(1);
      expect(r.notes[0]).toContain('beatBpm');
    }
  });

  it('with no beatBpm the request and the flow are as before', () => {
    expect(run({ plainText: 'Text' })).toEqual({ request: { plainText: 'Text' }, notes: [] });
    expect(resolveRequest(recap, undefined, () => undefined)).toEqual({ plainText: 'Today you learned: a. Keep practising: b.' });
  });

  it('a request with another unknown field is still refused and the default recap is used', () => {
    const r = run({ plainText: 'Text', beatBpm: 90, tempo: 90 });
    expect(r.request).toEqual({ plainText: 'Today you learned: a. Keep practising: b.' });
    expect(r.notes).toHaveLength(1);
  });

  it('an over-long text still falls back to the default recap, whatever the tempo', () => {
    const r = run({ plainText: 'x'.repeat(5000), beatBpm: 90 });
    expect(r.request).toEqual({ plainText: 'Today you learned: a. Keep practising: b.' });
  });
});

describe('recapSpeakMessage', () => {
  it('builds the read-aloud request with the coach and the text as given', () => {
    expect(recapSpeakMessage('s1', 'ghost', 'A chant')).toEqual({ v: 1, type: 'recap_speak', id: 's1', coach: 'ghost', text: 'A chant' });
  });
});
