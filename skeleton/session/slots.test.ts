import fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import { MIN_STROKE_EXTENT } from '../constants';
import type { GateEffect, GateState } from '../gate/gate';
import { createSession, stepSession } from '../lesson/engine';
import type { AppEvent, Checker, CheckResult, Interpreter } from '../types/judging';
import type { Item, LessonManifest } from '../types/lesson';
import type { Stroke } from '../types/stroke';
import type { Transcript } from '../types/transcript';
import { createSessionController, type SessionController } from './controller';

const items: Item[] = ['a', 'b'].map((id) => ({ id, label: id, pass: { consecutiveCorrect: 1 }, target: { expected: id === 'a' ? 'cat' : 'dog' } }));
const manifest: LessonManifest = { id: 'words', title: 't', description: 'd', order: 0, landmarkers: [], inputs: ['touch', 'voice'], supportLevels: ['full', 'none'], items, levels: [{ id: 'L', items: ['a', 'b'] }] };

const gate = (phase: GateState['phase']): GateState => ({ phase, required: [], nonCameraPath: true, lowSince: null, holdSince: null });
const MISTAKE: CheckResult = { status: 'mistake', mistake: { code: 'wrong', bodyPart: 'word', expected: 'x', actual: 'y', hint: 'try again' } };

interface Spy { calls: unknown[] }
function strokeChecker(spy: Spy): Checker<never, 'stroke'> {
  return { check: (input) => (spy.calls.push(input), input.strokes.length >= 2 ? { status: 'correct' } : MISTAKE) };
}
function transcriptChecker(spy: Spy): Checker<never, 'transcript'> {
  return {
    check: (input, target) => {
      spy.calls.push(input);
      if (input.text.length === 0) return { status: 'uncertain' };
      return input.text === (target as { expected: string }).expected ? { status: 'correct' } : MISTAKE;
    },
  };
}
const interpreter: Interpreter<number> = {
  eventTypes: ['verdict'],
  initial: () => 0,
  step: (s, input) => {
    if (input.kind === 'stroke') return { state: s + 1, events: [] };
    if (input.kind === 'attempt-end') return { state: 0, events: [{ type: 'verdict', payload: { strokes: s } }] };
    if (input.kind === 'transcript') return { state: s, events: [{ type: 'verdict', payload: { text: input.transcript.text } }] };
    return { state: s, events: [] };
  },
  inProgress: (s) => s > 0,
  resetGesture: () => 0,
  committed: () => null,
};
const onAppEvent = (e: AppEvent): CheckResult | null => ((e.payload['strokes'] as number) >= 2 || e.payload['text'] === 'cat' ? { status: 'correct' } : e.payload['strokes'] !== undefined || e.payload['text'] !== undefined ? MISTAKE : null);

const long = (n = 4): Stroke => ({ source: 'touch', points: Array.from({ length: n }, (_, i) => ({ x: i * 0.1, y: i * 0.05, t: i })) });
const tiny = (): Stroke => ({ source: 'air', points: [{ x: 0, y: 0, t: 0 }, { x: MIN_STROKE_EXTENT / 3, y: 0, t: 1 }] });
const said = (text: string, source: Transcript['source'] = 'speech'): Transcript => ({ text, language: 'en-IN', source, timestamp: 1 });

function setup(opts: { stroke?: Spy; transcript?: Spy; withInterpreter?: boolean; phase?: GateState['phase'] } = {}) {
  let g = gate(opts.phase ?? 'Active');
  const shown: string[] = [];
  const effects: string[] = [];
  const controller = createSessionController({
    manifest,
    gateState: () => g,
    now: () => 7,
    coach: { startLesson: () => undefined, handleEffect: (e) => void effects.push(e.type), ask: () => undefined },
    avatar: { showResult: (r) => void shown.push(r.status), clearResult: () => undefined, onGateEffect: (_e: GateEffect, _s: GateState) => undefined },
    ...(opts.stroke ? { strokeChecker: { checker: strokeChecker(opts.stroke), targetFor: (i: Item) => i.target } } : {}),
    ...(opts.transcript ? { transcriptChecker: { checker: transcriptChecker(opts.transcript), targetFor: (i: Item) => i.target } } : {}),
    ...(opts.withInterpreter ? { interpreter: { create: () => ({ name: 'i', interpreter: interpreter as Interpreter<unknown>, phase: 'Fresh' as const, state: 0 }) }, onAppEvent } : {}),
  });
  controller.begin();
  return { controller, shown, effects, setGate: (p: GateState['phase']) => void (g = gate(p)) };
}
const passed = (c: SessionController): string[] => Object.entries(c.view().lesson.items).filter(([, p]) => p.passed).map(([id]) => id);

describe('strokes, Done and Transcripts reach the lesson only through a Checker or an Interpreter (15.1)', () => {
  it('Done with a normalisable attempt is judged by the stroke Checker and the Check_Result changes the lesson', () => {
    const spy: Spy = { calls: [] };
    const s = setup({ stroke: spy });
    const out = s.controller.onDone([long(), long(5)]);
    expect(out).toEqual({ notice: null, ignored: null });
    expect(spy.calls).toHaveLength(1);
    expect(passed(s.controller)).toEqual(['a']);
    expect(s.shown).toEqual(['correct']);
    expect(s.effects).toContain('success');
    // The Checker got normalised strokes: coordinates in 0..1 and no source.
    const given = spy.calls[0] as { strokes: { points: { x: number; y: number }[] }[] };
    expect(Object.keys(given.strokes[0]!)).toEqual(['points']);
    expect(given.strokes.every((st) => st.points.every((p) => p.x >= 0 && p.x <= 1 && p.y >= 0 && p.y <= 1))).toBe(true);
  });

  it('a mistake from the stroke Checker counts as a mistake; the lesson records it', () => {
    const s = setup({ stroke: { calls: [] } });
    s.controller.onDone([long()]);
    expect(s.controller.view().lesson.items['a']).toMatchObject({ attempts: 1, mistakes: 1, passed: false });
    expect(s.shown).toEqual(['mistake']);
  });

  it('an attempt that is too small gives the write-bigger notice, calls no Checker and changes nothing', () => {
    const spy: Spy = { calls: [] };
    const s = setup({ stroke: spy });
    const before = s.controller.view().lesson;
    expect(s.controller.onDone([tiny()])).toEqual({ notice: 'write-bigger', ignored: null });
    expect(s.controller.onDone([])).toEqual({ notice: 'write-bigger', ignored: null });
    expect(spy.calls).toEqual([]);
    expect(s.controller.view().lesson).toBe(before);
  });

  it('Done while the gate is Paused or Calibrating is ignored: no Checker call and no change', () => {
    for (const phase of ['Paused', 'Calibrating'] as const) {
      const spy: Spy = { calls: [] };
      const s = setup({ stroke: spy, phase });
      const before = s.controller.view().lesson;
      expect(s.controller.onDone([long(), long()])).toMatchObject({ ignored: 'gate' });
      expect(spy.calls).toEqual([]);
      expect(s.controller.view().lesson).toBe(before);
    }
  });

  it('a spoken or typed Transcript is judged by the transcript Checker; correct passes, wrong is a mistake, uncertain changes nothing', () => {
    const spy: Spy = { calls: [] };
    const s = setup({ transcript: spy });
    expect(s.controller.onTranscript(said('dog'))).toEqual({ ignored: null }); // wrong for item a
    expect(s.controller.view().lesson.items['a']).toMatchObject({ attempts: 1, mistakes: 1 });
    const before = s.controller.view().lesson;
    s.controller.onTranscript(said('')); // the Checker says uncertain
    expect(s.controller.view().lesson).toBe(before);
    s.controller.onTranscript(said('cat', 'typed')); // typed takes the same path
    expect(passed(s.controller)).toEqual(['a']);
    expect(spy.calls).toHaveLength(3);
    expect(s.controller.view().currentItem?.id).toBe('b'); // and the next item is now the one being judged
    s.controller.onTranscript(said('dog'));
    expect(passed(s.controller)).toEqual(['a', 'b']);
  });

  it('a Transcript for an App with no slot is discarded: no change', () => {
    const s = setup({ stroke: { calls: [] } });
    const before = s.controller.view().lesson;
    expect(s.controller.onTranscript(said('cat'))).toEqual({ ignored: 'no-slot' });
    expect(s.controller.view().lesson).toBe(before);
  });

  it('a Transcript while Paused is not judged and does not change the lesson', () => {
    const spy: Spy = { calls: [] };
    const s = setup({ transcript: spy });
    s.setGate('Paused');
    const before = s.controller.view().lesson;
    expect(s.controller.onTranscript(said('cat'))).toEqual({ ignored: 'gate' });
    expect(spy.calls).toEqual([]);
    expect(s.controller.view().lesson).toBe(before);
    s.setGate('Active');
    s.controller.onTranscript(said('cat'));
    expect(passed(s.controller)).toEqual(['a']);
  });

  it('an Interpreter receives strokes, and the end of the attempt turns them into an App_Event that the App\'s rule judges', () => {
    const s = setup({ withInterpreter: true });
    s.controller.onStroke(long());
    s.controller.onStroke(long());
    expect(s.controller.view().lesson.items['a']!.attempts).toBe(0); // strokes alone judge nothing
    s.controller.onDone([long(), long()]);
    expect(passed(s.controller)).toEqual(['a']);
  });

  it('an Interpreter receives a Transcript as an input and the App\'s rule turns its event into a result', () => {
    const s = setup({ withInterpreter: true });
    s.controller.onTranscript(said('cat'));
    expect(passed(s.controller)).toEqual(['a']);
    s.controller.onTranscript(said('oops'));
    expect(s.controller.view().lesson.items['b']).toMatchObject({ attempts: 1, mistakes: 1 });
  });

  it('strokes are not delivered outside Active', () => {
    const s = setup({ withInterpreter: true, phase: 'Paused' });
    const before = s.controller.view().lesson;
    s.controller.onStroke(long());
    s.controller.onDone([long(), long()]);
    expect(s.controller.view().lesson).toBe(before);
  });

  it('the controller notifies subscribers when a Transcript changes the lesson', () => {
    const s = setup({ transcript: { calls: [] } });
    let n = 0;
    s.controller.subscribe(() => void n++);
    s.controller.onTranscript(said('cat'));
    expect(n).toBeGreaterThan(0);
  });
});

// The lesson only ever changes through the Check_Results the Checker returned: replaying exactly those results through the
// Lesson_Engine gives the same Lesson_State (no other path exists for a Transcript).
describe('judging is unchanged: the lesson equals the Check_Results of the Checker, replayed', () => {
  const op = fc.oneof(
    fc.constantFrom('cat', 'dog', '', 'cow', 'cat ').map((text) => ({ k: 'say' as const, text })),
    fc.constantFrom<GateState['phase']>('Active', 'Paused', 'Calibrating', 'Active').map((phase) => ({ k: 'gate' as const, phase })),
  );
  it('for any mix of answers and gate changes', () => {
    fc.assert(
      fc.property(fc.array(op, { maxLength: 40 }), (ops) => {
        const results: CheckResult[] = [];
        const checker: Checker<never, 'transcript'> = {
          check: (input, target) => {
            const r: CheckResult = input.text.trim().length === 0 ? { status: 'uncertain' } : input.text.trim() === (target as { expected: string }).expected ? { status: 'correct' } : MISTAKE;
            results.push(r);
            return r;
          },
        };
        let g = gate('Active');
        const controller = createSessionController({
          manifest, gateState: () => g, now: () => 0,
          coach: { startLesson: () => undefined, handleEffect: () => undefined, ask: () => undefined },
          avatar: { showResult: () => undefined, clearResult: () => undefined, onGateEffect: () => undefined },
          transcriptChecker: { checker, targetFor: (i: Item) => i.target },
        });
        controller.begin();
        // Reference: the Lesson_Engine fed only the results the Checker returned while the gate was Active.
        let ref = createSession(manifest);
        for (const o of ops) {
          if (o.k === 'gate') { g = gate(o.phase); continue; }
          const before = results.length;
          const item = controller.view().lesson.currentItem;
          controller.onTranscript(said(o.text));
          if (g.phase !== 'Active') expect(results.length).toBe(before); // never judged outside Active
          else if (results.length > before && item !== null) ref = stepSession(ref, { type: 'result', item, result: results.at(-1)! }, manifest).session;
        }
        expect(controller.view().lesson).toEqual(ref.state);
      }),
    );
  });
});
