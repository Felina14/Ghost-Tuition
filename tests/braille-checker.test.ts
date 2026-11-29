// Air Braille's judging against the Skeleton's Lesson_Engine (app-braille task 5.5, P11 and P15 on Lesson_State). It lives in the host `tests/` folder
// because it reads the engine, which an App is not allowed to import.
import fc from 'fast-check';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { onAppEvent } from '../apps/braille/checker';
import { recapGenerator } from '../apps/braille/recap';
import { CHART, LETTERS, cellOf, itemOf } from '../apps/braille/tests/chartHelpers';
import { createSession, stepSession, type LessonSession } from '../skeleton/lesson/engine';
import type { AppEvent, CheckResult, LessonManifest } from '../skeleton/index';

const ids = ['a', 'b', 'c', 'd', 'e'];
const manifest: LessonManifest = {
  id: 'demo', title: 't', description: 'd', order: 1, landmarkers: ['hands'], normalisation: 'hand', supportLevels: ['guided', 'unguided'],
  items: ids.map((id) => itemOf(id)), levels: [{ id: 'L1', items: ids }],
};

let warn: ReturnType<typeof vi.spyOn>;
beforeEach(() => {
  warn = vi.spyOn(console, 'warn').mockImplementation(() => undefined);
});
afterEach(() => warn.mockRestore());

const chordEvent = (dots: readonly number[], flagged: boolean): AppEvent => ({ type: 'chord-complete', payload: { dots: [...dots], flagged } });
const arbDots = fc.uniqueArray(fc.constantFrom(1, 2, 3, 4, 5, 6), { minLength: 1, maxLength: 6 });
/** One event of a run: a chord (right or wrong, clear or flagged), or a discard, a repeat or a hand guide. */
const arbEvent = fc.oneof(
  fc.tuple(fc.constantFrom(...ids), fc.boolean(), fc.boolean(), arbDots).map(([id, exact, flagged, dots]) => ({ id, event: chordEvent(exact ? cellOf(id) : dots, flagged) })),
  fc.constantFrom('chord-discarded', 'repeat', 'hand-guide').map((type) => ({ id: 'a', event: { type, payload: {} } as AppEvent })),
);

function play(events: readonly { id: string; event: AppEvent }[], skipFlagged: boolean): LessonSession {
  let session = createSession(manifest);
  for (const { id, event } of events) {
    if (skipFlagged && event.type === 'chord-complete' && event.payload['flagged'] === true) continue;
    const item = manifest.items.find((i) => i.id === (session.state.currentItem ?? id)) ?? null;
    const result: CheckResult | null = onAppEvent(event, item, { step: 0, steps: 2, slot: 'event', sessionMistakes: 0 });
    if (result && item) session = stepSession(session, { type: 'result', item: item.id, result }, manifest).session;
  }
  return session;
}

describe('P11 (lesson part): tracking loss and flagged chords never change the lesson (Req 6.6, 8.5, 19.12)', () => {
  it('leaves attempts, mistakes, streaks, Weak_Items and support exactly as if the flagged chords had not happened', () => {
    fc.assert(
      fc.property(fc.array(arbEvent, { maxLength: 40 }), (events) => {
        const withFlagged = play(events, false);
        const without = play(events, true);
        expect(withFlagged.state).toEqual(without.state);
      }),
    );
  });

  it('records no correct, no mistake and no streak change for a flagged chord that matches the letter exactly', () => {
    let session = createSession(manifest);
    const before = session.state;
    for (const id of LETTERS.slice(0, 5)) {
      const result = onAppEvent(chordEvent(cellOf(id), true), itemOf(id), { step: 0, steps: 2, slot: 'event', sessionMistakes: 0 }) as CheckResult;
      expect(result.status).toBe('uncertain');
      session = stepSession(session, { type: 'result', item: 'a', result }, manifest).session;
    }
    expect(session.state).toBe(before);
  });

  it('does not change the lesson for a chord discarded, a repeat or a hand guide', () => {
    const session = createSession(manifest);
    for (const type of ['chord-discarded', 'repeat', 'hand-guide']) expect(onAppEvent({ type, payload: {} }, itemOf('a'), undefined)).toBeNull();
    expect(session.state).toEqual(createSession(manifest).state);
  });
});

describe('P15 (lesson part): building the recap never changes the Lesson_State (Req 12.4)', () => {
  it('leaves the state deeply equal for any lesson run', () => {
    fc.assert(
      fc.property(fc.array(arbEvent, { maxLength: 30 }), (events) => {
        const session = play(events, false);
        const before = JSON.parse(JSON.stringify(session.state)) as unknown;
        const learned = Object.entries(session.state.items).filter(([, p]) => p.passed).map(([id]) => id);
        const practise = Object.entries(session.state.items).filter(([, p]) => !p.passed && p.attempts > 0).map(([id]) => id);
        recapGenerator({ lessonId: 'braille', coach: 'bones', learned, practise, totals: { attempts: 0, mistakes: 0 } });
        expect(JSON.parse(JSON.stringify(session.state))).toEqual(before);
      }),
    );
  });

  it('has the independent chart for every Item of the test lesson', () => {
    for (const id of ids) expect(CHART[id]).toBeDefined();
  });
});
