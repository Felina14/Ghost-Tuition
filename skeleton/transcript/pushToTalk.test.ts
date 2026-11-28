import fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import { MAX_PUSH_TO_TALK_MS, MAX_TRANSCRIPT_CHARS, TRANSCRIPT_WAIT_MS } from '../constants';
import { PAUSE_MESSAGE } from '../gate/gate';
import type { SpeechLanguage } from '../types/transcript';
import { normaliseTranscript } from './normalise';
import {
  ALLOWED_MESSAGE, DECLINED_MESSAGE, initialPtt, MIC_DENIED_MESSAGE, MIC_UNSUPPORTED_MESSAGE, NOT_CAUGHT_MESSAGE, NOTHING_HEARD_MESSAGE, pttStep,
  TIMEOUT_MESSAGE, UNAVAILABLE_MESSAGE, type PttEffect, type PttInput, type PttState,
} from './pushToTalk';

const LANGS: SpeechLanguage[] = ['en-IN', 'en-US', 'ta-IN', 'hi-IN'];

function run(inputs: readonly PttInput[], start: PttState = { ...initialPtt(true), explained: true }) {
  let state = start;
  const effects: PttEffect[] = [];
  for (const i of inputs) {
    const r = pttStep(state, i);
    state = r.state;
    effects.push(...r.effects);
  }
  return { state, effects };
}
const types = (e: readonly PttEffect[]): string[] => e.map((x) => x.type);
const press = (t = 0, id = 'c1', language: SpeechLanguage = 'en-IN'): PttInput => ({ kind: 'press', t, id, language });

describe('Push_To_Talk state machine (14.1)', () => {
  it('first press shows the microphone explanation and records nothing; Allow then lets the next press record', () => {
    const a = run([press()], initialPtt(true));
    expect(a.state.phase).toBe('Explaining');
    expect(a.effects).toEqual([]);
    const b = run([{ kind: 'allow' }], a.state);
    expect(b.state).toMatchObject({ phase: 'Idle', explained: true });
    expect(b.effects).toEqual([{ type: 'message', text: ALLOWED_MESSAGE }]);
    const c = run([press(5, 'x', 'ta-IN')], b.state);
    expect(c.state).toMatchObject({ phase: 'Recording', captureId: 'x', language: 'ta-IN', since: 5 });
    expect(c.effects).toEqual([{ type: 'clearPartial' }, { type: 'startCapture', id: 'x', language: 'ta-IN' }]);
  });

  it('Not now leaves the microphone off and says that typing works; the explanation is shown again next time', () => {
    const a = run([press(), { kind: 'decline' }], initialPtt(true));
    expect(a.state).toMatchObject({ phase: 'Idle', explained: false });
    expect(a.effects).toEqual([{ type: 'message', text: DECLINED_MESSAGE }]);
    expect(run([press()], a.state).state.phase).toBe('Explaining');
  });

  it('release stops the capture and waits; the final result delivers exactly one speech Transcript in the language chosen at the start', () => {
    const r = run([press(0, 'c1', 'hi-IN'), { kind: 'release', t: 1200 }, { kind: 'final', t: 1500, id: 'c1', text: '  नमस्ते  ' }]);
    expect(r.state.phase).toBe('Idle');
    expect(types(r.effects)).toEqual(['clearPartial', 'startCapture', 'stopCapture', 'clearPartial', 'deliver']);
    expect(r.effects.at(-1)).toEqual({ type: 'deliver', transcript: { text: 'नमस्ते', language: 'hi-IN', source: 'speech', timestamp: 1500 } });
  });

  it('a second final for the same capture delivers nothing', () => {
    const r = run([press(), { kind: 'release', t: 10 }, { kind: 'final', t: 20, id: 'c1', text: 'cat' }, { kind: 'final', t: 30, id: 'c1', text: 'cat' }]);
    expect(r.effects.filter((e) => e.type === 'deliver')).toHaveLength(1);
  });

  it('a final that arrives before release, or for another id, delivers nothing', () => {
    expect(run([press(), { kind: 'final', t: 5, id: 'c1', text: 'cat' }]).effects.some((e) => e.type === 'deliver')).toBe(false);
    expect(run([press(), { kind: 'release', t: 5 }, { kind: 'final', t: 6, id: 'other', text: 'cat' }]).effects.some((e) => e.type === 'deliver')).toBe(false);
  });

  it('an empty final delivers no Transcript and asks the learner to try again (Req 6.13)', () => {
    for (const text of ['', '   ', '\n\t', '\u00a0']) {
      const r = run([press(), { kind: 'release', t: 1 }, { kind: 'final', t: 2, id: 'c1', text }]);
      expect(r.effects.some((e) => e.type === 'deliver')).toBe(false);
      expect(r.effects).toContainEqual({ type: 'message', text: NOT_CAUGHT_MESSAGE });
      expect(r.state.phase).toBe('Idle');
    }
  });

  it('partial results only show a preview, while recording or waiting, and never become a Transcript', () => {
    const r = run([press(), { kind: 'partial', id: 'c1', text: 'ca' }, { kind: 'release', t: 3 }, { kind: 'partial', id: 'c1', text: 'cat' }, { kind: 'partial', id: 'zzz', text: 'no' }, { kind: 'partial', id: 'c1', text: '  ' }]);
    expect(r.effects.filter((e) => e.type === 'showPartial')).toEqual([{ type: 'showPartial', text: 'ca' }, { type: 'showPartial', text: 'cat' }]);
    expect(r.effects.some((e) => e.type === 'deliver')).toBe(false);
    expect(run([{ kind: 'partial', id: 'c1', text: 'x' }]).effects).toEqual([]); // nothing in progress
  });

  it('a recording stops by itself after MAX_PUSH_TO_TALK_MS, as if released (Req 6.9)', () => {
    const short = run([press(0), { kind: 'tick', t: MAX_PUSH_TO_TALK_MS - 1 }]);
    expect(short.state.phase).toBe('Recording');
    const long = run([press(0), { kind: 'tick', t: MAX_PUSH_TO_TALK_MS }]);
    expect(long.state).toMatchObject({ phase: 'Waiting', since: MAX_PUSH_TO_TALK_MS });
    expect(long.effects).toContainEqual({ type: 'stopCapture', id: 'c1' });
    // The wait for the transcript counts from the stop, not from the press.
    expect(run([press(0), { kind: 'tick', t: MAX_PUSH_TO_TALK_MS }, { kind: 'tick', t: MAX_PUSH_TO_TALK_MS + TRANSCRIPT_WAIT_MS - 1 }]).state.phase).toBe('Waiting');
  });

  it('waiting TRANSCRIPT_WAIT_MS for a transcript fails with a message that points to typing', () => {
    const r = run([press(0), { kind: 'release', t: 100 }, { kind: 'tick', t: 100 + TRANSCRIPT_WAIT_MS }]);
    expect(r.state).toMatchObject({ phase: 'Failed', failure: 'timeout', captureId: null });
    expect(r.effects.at(-1)).toEqual({ type: 'message', text: TIMEOUT_MESSAGE });
    expect(TIMEOUT_MESSAGE).toContain('type your answer');
    // A late final after the timeout is ignored.
    expect(run([{ kind: 'final', t: 9e9, id: 'c1', text: 'cat' }], r.state).effects).toEqual([]);
  });

  it('the language is fixed at the start of a capture: nothing in the machine can change it until the next press', () => {
    const a = run([press(0, 'c1', 'ta-IN')]);
    expect(a.state.language).toBe('ta-IN');
    const b = run([{ kind: 'tick', t: 100 }, { kind: 'partial', id: 'c1', text: 'a' }, { kind: 'release', t: 200 }], a.state);
    expect(b.state.language).toBe('ta-IN');
    expect(run([{ kind: 'press', t: 300, id: 'c2', language: 'en-US' }], b.state).state.language).toBe('ta-IN'); // a press while waiting is ignored
  });

  it('only one capture at a time: pressing while recording, waiting or explaining does nothing', () => {
    for (const s of [run([press()]).state, run([press(), { kind: 'release', t: 1 }]).state, run([press()], initialPtt(true)).state]) {
      const r = run([{ kind: 'press', t: 9, id: 'again', language: 'en-US' }], s);
      expect(r.state).toBe(s);
      expect(r.effects).toEqual([]);
    }
  });

  it('when the gate leaves Active a recording stops with nothing delivered, and a late final is ignored (Req 6.15)', () => {
    const r = run([press(), { kind: 'partial', id: 'c1', text: 'ca' }, { kind: 'gate', active: false }, { kind: 'gate', active: true }, { kind: 'final', t: 5, id: 'c1', text: 'cat' }]);
    expect(r.state.phase).toBe('Idle');
    expect(r.effects).toContainEqual({ type: 'stopCapture', id: 'c1' });
    expect(r.effects.some((e) => e.type === 'deliver')).toBe(false);
  });

  it('when the gate leaves Active while waiting, the final that comes later is dropped', () => {
    const r = run([press(), { kind: 'release', t: 1 }, { kind: 'gate', active: false }, { kind: 'final', t: 2, id: 'c1', text: 'cat' }, { kind: 'gate', active: true }, { kind: 'final', t: 3, id: 'c1', text: 'cat' }]);
    expect(r.effects.some((e) => e.type === 'deliver')).toBe(false);
    expect(r.state.phase).toBe('Idle');
  });

  it('pressing while the gate is not Active records nothing and says the lesson is paused', () => {
    const r = run([press()], { ...initialPtt(false), explained: true });
    expect(r.state.phase).toBe('Idle');
    expect(r.effects).toEqual([{ type: 'message', text: PAUSE_MESSAGE }]);
  });

  it('microphone denied or missing fails with a message that points to typing, and further presses repeat it without recording', () => {
    for (const [kind, failure, text] of [['micDenied', 'denied', MIC_DENIED_MESSAGE], ['micUnsupported', 'unsupported', MIC_UNSUPPORTED_MESSAGE]] as const) {
      const r = run([press(), { kind }]);
      expect(r.state).toMatchObject({ phase: 'Failed', failure, captureId: null });
      expect(r.effects.at(-1)).toEqual({ type: 'message', text });
      expect(text).toContain('type your answer');
      const again = run([press(9, 'c2')], r.state);
      expect(again.effects).toEqual([{ type: 'message', text }]);
      expect(again.state.phase).toBe('Failed');
    }
  });

  it('a Relay failure of this capture fails it and stops the microphone; one for another capture is ignored', () => {
    const rec = run([press(), { kind: 'unavailable' }]);
    expect(rec.state).toMatchObject({ phase: 'Failed', failure: 'unavailable' });
    expect(rec.effects).toContainEqual({ type: 'stopCapture', id: 'c1' });
    expect(rec.effects.at(-1)).toEqual({ type: 'message', text: UNAVAILABLE_MESSAGE });
    const wait = run([press(), { kind: 'release', t: 1 }, { kind: 'unavailable', id: 'c1' }]);
    expect(wait.state.failure).toBe('unavailable');
    expect(wait.effects.filter((e) => e.type === 'stopCapture')).toHaveLength(1); // already stopped by the release
    expect(run([press(), { kind: 'unavailable', id: 'other' }]).state.phase).toBe('Recording');
    expect(run([{ kind: 'unavailable' }]).effects).toEqual([]);
  });

  it('after a failure that is not about the microphone the learner can try again at once', () => {
    const failed = run([press(), { kind: 'unavailable' }]).state;
    const again = run([press(9, 'c2', 'en-US')], failed);
    expect(again.state).toMatchObject({ phase: 'Recording', captureId: 'c2' });
    expect(run([{ kind: 'dismiss' }], failed).state.phase).toBe('Idle');
    expect(run([{ kind: 'dismiss' }]).state.phase).toBe('Idle');
  });

  it('a capture stopped before any audio was sent ends quietly with a message', () => {
    const r = run([press(), { kind: 'release', t: 1 }, { kind: 'aborted', id: 'c1' }]);
    expect(r.state.phase).toBe('Idle');
    expect(r.effects.at(-1)).toEqual({ type: 'message', text: NOTHING_HEARD_MESSAGE });
    expect(run([press(), { kind: 'release', t: 1 }, { kind: 'aborted', id: 'zzz' }]).state.phase).toBe('Waiting');
  });

  it('the Transcript text is normalised and cut to the limit', () => {
    const long = 'a'.repeat(MAX_TRANSCRIPT_CHARS + 40);
    const r = run([press(), { kind: 'release', t: 1 }, { kind: 'final', t: 2, id: 'c1', text: ` ${long} ` }]);
    const d = r.effects.find((e) => e.type === 'deliver');
    expect(d).toBeDefined();
    if (d?.type === 'deliver') expect(d.transcript.text).toBe(normaliseTranscript(long));
  });

  it('never changes the state it was given', () => {
    const s = run([press()]).state;
    const copy = JSON.parse(JSON.stringify(s));
    for (const i of [{ kind: 'release', t: 1 }, { kind: 'gate', active: false }, { kind: 'unavailable' }, { kind: 'tick', t: 1e9 }] as PttInput[]) pttStep(s, i);
    expect(s).toEqual(copy);
  });
});

// ---- P48 ------------------------------------------------------------------------------------------

type Op =
  | { k: 'press'; lang: number }
  | { k: 'allow' } | { k: 'decline' } | { k: 'release' } | { k: 'dismiss' }
  | { k: 'tick'; ms: number }
  | { k: 'gate'; active: boolean }
  | { k: 'partial'; who: 'current' | 'old' | 'other'; text: string }
  | { k: 'final'; who: 'current' | 'old' | 'other'; text: string }
  | { k: 'unavailable'; who: 'current' | 'old' | 'other' | 'none' }
  | { k: 'micDenied' } | { k: 'micUnsupported' }
  | { k: 'aborted'; who: 'current' | 'old' | 'other' };

const who = fc.constantFrom<'current' | 'old' | 'other'>('current', 'current', 'old', 'other');
const spoken = fc.oneof(fc.constantFrom('', ' ', '\n', 'cat', '  dog ', 'தமிழ்', 'नमस्ते', 'x'.repeat(MAX_TRANSCRIPT_CHARS + 20)), fc.string({ unit: 'binary', maxLength: 20 }));
const opArb: fc.Arbitrary<Op> = fc.oneof(
  { weight: 8, arbitrary: fc.integer({ min: 0, max: 3 }).map((lang): Op => ({ k: 'press', lang })) },
  { weight: 1, arbitrary: fc.constant<Op>({ k: 'allow' }) },
  { weight: 1, arbitrary: fc.constant<Op>({ k: 'decline' }) },
  { weight: 6, arbitrary: fc.constant<Op>({ k: 'release' }) },
  { weight: 1, arbitrary: fc.constant<Op>({ k: 'dismiss' }) },
  { weight: 3, arbitrary: fc.oneof(fc.integer({ min: 0, max: 900 }), fc.constantFrom(MAX_PUSH_TO_TALK_MS, TRANSCRIPT_WAIT_MS, MAX_PUSH_TO_TALK_MS - 1, TRANSCRIPT_WAIT_MS - 1)).map((ms): Op => ({ k: 'tick', ms })) },
  // The gate is mostly Active, as in a real lesson, with the occasional loss.
  { weight: 2, arbitrary: fc.constantFrom(true, true, true, false).map((active): Op => ({ k: 'gate', active })) },
  { weight: 3, arbitrary: fc.tuple(who, spoken).map(([w, text]): Op => ({ k: 'partial', who: w, text })) },
  { weight: 8, arbitrary: fc.tuple(who, spoken).map(([w, text]): Op => ({ k: 'final', who: w, text })) },
  { weight: 1, arbitrary: fc.constantFrom<'current' | 'old' | 'other' | 'none'>('current', 'old', 'other', 'none').map((w): Op => ({ k: 'unavailable', who: w })) },
  { weight: 1, arbitrary: fc.constant<Op>({ k: 'micDenied' }) },
  { weight: 1, arbitrary: fc.constant<Op>({ k: 'micUnsupported' }) },
  { weight: 1, arbitrary: who.map((w): Op => ({ k: 'aborted', who: w })) },
);

describe('P48 Push_To_Talk delivers at most one Transcript per capture', () => {
  let deliveredTotal = 0;
  let captures = 0;
  it('for any sequence of inputs: one Transcript at most per capture, never from an empty, partial, stale or late-after-pause result, in the language fixed at the start', () => {
    fc.assert(
      fc.property(fc.array(opArb, { minLength: 20, maxLength: 80 }), fc.constantFrom(true, true, true, false), (ops, explained) => {
        let state: PttState = { ...initialPtt(true), explained };
        let t = 0;
        let n = 0;
        const ids: string[] = []; // every capture id used, oldest first
        const lang = new Map<string, SpeechLanguage>();
        const gateLeft = new Set<string>(); // captures that were in progress when the gate left Active
        const delivered = new Set<string>();
        const pick = (w: 'current' | 'old' | 'other'): string => (w === 'other' ? 'zzz' : w === 'current' ? (state.captureId ?? ids.at(-1) ?? 'none') : (ids.length > 1 ? ids[0]! : 'old-none'));

        for (const op of ops) {
          t += op.k === 'tick' ? op.ms : 1;
          const prev = state;
          let input: PttInput;
          switch (op.k) {
            case 'press': { const id = `c${++n}`; input = { kind: 'press', t, id, language: LANGS[op.lang]! }; break; }
            case 'release': input = { kind: 'release', t }; break;
            case 'tick': input = { kind: 'tick', t }; break;
            case 'gate': input = { kind: 'gate', active: op.active }; break;
            case 'partial': input = { kind: 'partial', id: pick(op.who), text: op.text }; break;
            case 'final': input = { kind: 'final', t, id: pick(op.who), text: op.text }; break;
            case 'unavailable': input = op.who === 'none' ? { kind: 'unavailable' } : { kind: 'unavailable', id: pick(op.who) }; break;
            case 'aborted': input = { kind: 'aborted', id: pick(op.who) }; break;
            default: input = { kind: op.k };
          }
          const r = pttStep(prev, input);
          state = r.state;

          // Bookkeeping from the effects.
          for (const e of r.effects) {
            if (e.type === 'startCapture') {
              expect(['Idle', 'Failed'], 'a capture starts only from Idle or a recoverable failure').toContain(prev.phase);
              expect(prev.active).toBe(true);
              expect(input.kind).toBe('press');
              if (input.kind === 'press') expect(e.language).toBe(input.language); // the language of the press
              ids.push(e.id);
              captures += 1;
              lang.set(e.id, e.language);
            }
            if (e.type === 'stopCapture') expect(e.id).toBe(prev.captureId);
          }
          if (input.kind === 'gate' && !input.active) {
            if (prev.captureId !== null && (prev.phase === 'Recording' || prev.phase === 'Waiting')) gateLeft.add(prev.captureId);
            // No capture survives the gate leaving Active.
            expect(state.phase === 'Recording' || state.phase === 'Waiting').toBe(false);
            expect(state.captureId).toBeNull();
          }

          const delivers = r.effects.filter((e) => e.type === 'deliver');
          expect(delivers.length).toBeLessThanOrEqual(1);
          if (input.kind === 'partial') expect(delivers).toHaveLength(0); // previews are never Transcripts
          if (delivers.length === 1) {
            const d = delivers[0]!;
            if (d.type !== 'deliver') throw new Error('unreachable');
            expect(input.kind).toBe('final');
            if (input.kind !== 'final') continue;
            // Exactly the capture we were waiting for, while the lesson was running.
            expect(prev.phase).toBe('Waiting');
            expect(prev.active).toBe(true);
            expect(input.id).toBe(prev.captureId);
            expect(gateLeft.has(input.id)).toBe(false);
            expect(delivered.has(input.id), 'one Transcript per capture').toBe(false);
            delivered.add(input.id);
            deliveredTotal += 1;
            // Never from an empty result; the text is the normalised final text; the language is the one fixed at the start.
            expect(normaliseTranscript(input.text).length).toBeGreaterThan(0);
            expect(d.transcript.text).toBe(normaliseTranscript(input.text));
            expect(d.transcript.language).toBe(lang.get(input.id));
            expect(d.transcript.source).toBe('speech');
            expect(Array.from(d.transcript.text).length).toBeLessThanOrEqual(MAX_TRANSCRIPT_CHARS);
          }
          if (input.kind === 'final' && delivers.length === 0 && prev.phase === 'Waiting' && prev.active && input.id === prev.captureId) {
            expect(normaliseTranscript(input.text)).toBe(''); // the only reason a matching final delivers nothing
          }

          // The language never changes during a capture.
          if (prev.captureId !== null && state.captureId === prev.captureId) expect(state.language).toBe(prev.language);
          // A recording that has lasted the limit does not continue.
          if (input.kind === 'tick' && prev.phase === 'Recording' && t - prev.since >= MAX_PUSH_TO_TALK_MS) expect(state.phase).not.toBe('Recording');
          // A wait that has lasted the limit fails.
          if (input.kind === 'tick' && prev.phase === 'Waiting' && t - prev.since >= TRANSCRIPT_WAIT_MS) expect(state.phase).toBe('Failed');
          // One capture at a time.
          if (prev.phase === 'Recording' || prev.phase === 'Waiting') expect(r.effects.filter((e) => e.type === 'startCapture')).toHaveLength(0);
          // A capture id exists only while Recording or Waiting.
          expect(state.captureId !== null).toBe(state.phase === 'Recording' || state.phase === 'Waiting');
        }
      }),
    );
  });

  it('the property above is not vacuous: it started many captures and delivered many Transcripts', () => {
    expect(captures).toBeGreaterThan(100);
    // Over 40 runs the total was between 23 and about 50, and one run in the full suite gave 19, so 20 made this check flaky (found while
    // verifying hand-overlap-tracking). 10 still proves that many Transcripts were delivered.
    expect(deliveredTotal).toBeGreaterThan(10);
  });

  it('is deterministic: the same inputs from the same state give the same result', () => {
    fc.assert(
      fc.property(fc.array(fc.constantFrom<PttInput>({ kind: 'release', t: 5 }, { kind: 'tick', t: 99999 }, { kind: 'gate', active: false }, { kind: 'allow' }, { kind: 'unavailable' }), { maxLength: 6 }), (inputs) => {
        const start = run([press(0, 'c1', 'ta-IN')]).state;
        expect(run(inputs, start)).toEqual(run(inputs, start));
      }),
    );
  });
});
