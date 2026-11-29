// The contract between Ghost Writer and the Skeleton registries (app-ghostwriter Req 1.8, 16.2; task 10.3). It lives in the host `tests/` folder,
// not in apps/ghostwriter, because it must read the Skeleton's internal registries, which an App is not allowed to import.
import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import '../apps/ghostwriter/index';
import { GREETING } from '../apps/ghostwriter/hints';
import { getChecker } from '../skeleton/checker/registry';
import { setDiagnosticSink } from '../skeleton/diagnostic';
import { getInterpreter } from '../skeleton/interpreter/registry';
import { createSessionController, type SessionController } from '../skeleton/session/controller';
import { getAppRegistration, hasNonCameraPath, registerApp } from '../skeleton/shell/appRegistry';
import { parseManifest } from '../skeleton/manifest/parse';
import type { GateState } from '../skeleton/gate/gate';
import type { AttemptObserver } from '../skeleton/practice/types';
import type { Item, ItemStep, LessonManifest, StepContext } from '../skeleton/types/lesson';
import type { CheckResult } from '../skeleton/types/judging';
import type { Stroke } from '../skeleton/types/stroke';
import type { Transcript } from '../skeleton/types/transcript';

const reg = getAppRegistration('ghostwriter');
const manifest: LessonManifest = (() => {
  const r = parseManifest(readFileSync(new URL('../apps/ghostwriter/lesson.json', import.meta.url), 'utf8'), { recordingPaths: new Set() });
  if (!r.ok) throw new Error(JSON.stringify(r.errors));
  return r.manifest;
})();
const item = (id: string): Item => manifest.items.find((i) => i.id === id) as Item;
const ctx = (over: Partial<StepContext> = {}): StepContext => ({ step: 0, steps: 2, slot: 'stroke', sessionMistakes: 0, ...over });

describe('Ghost Writer registration (Req 1.8)', () => {
  it('registers the stroke Checker, the transcript Checker, the recap and the non-camera path, and nothing else', () => {
    expect(reg).toBeDefined();
    expect(reg?.strokeChecker?.checker).toBeDefined();
    expect(typeof reg?.strokeChecker?.targetFor).toBe('function');
    expect(reg?.transcriptChecker?.checker).toBeDefined();
    expect(typeof reg?.transcriptChecker?.targetFor).toBe('function');
    expect(typeof reg?.recap).toBe('function');
    expect(reg?.nonCameraPath).toBe(true);
    expect(hasNonCameraPath('ghostwriter')).toBe(true);
    // No Interpreter, no frame Checker, no event rule and no features: the Skeleton's ordered steps carry what a word needs.
    expect(reg?.interpreter).toBeUndefined();
    expect(reg?.onAppEvent).toBeUndefined();
    expect(reg?.checker).toBeUndefined();
    expect(reg?.features).toBeUndefined();
  });

  it('stores the two Checkers in their own slots under the App id, and no Interpreter', () => {
    expect(getChecker('ghostwriter', 'stroke')).toBeDefined();
    expect(getChecker('ghostwriter', 'transcript')).toBeDefined();
    expect(getChecker('ghostwriter', 'frame')).toBeUndefined();
    expect(getInterpreter('ghostwriter')).toBeUndefined();
  });

  it('rejects a second registration under the same id, naming it', () => {
    expect(() => registerApp('ghostwriter', { nonCameraPath: true })).toThrow(/ghostwriter/);
  });

  it('asks each Checker for its target with the second argument, the step context (G1)', () => {
    const word = item('amma');
    const write = reg?.strokeChecker?.targetFor(word, ctx({ step: 1, steps: 5 })) as { glyph: string; firstMistake: boolean } | null;
    expect(write?.glyph).toBe('m');
    expect(write?.firstMistake).toBe(true);
    expect((reg?.strokeChecker?.targetFor(word, ctx({ step: 1, steps: 5, sessionMistakes: 2 })) as { firstMistake: boolean }).firstMistake).toBe(false);
    // Without the context, or for the other slot, a stroke Checker has no target (and the Checker then says `uncertain`).
    expect(reg?.strokeChecker?.targetFor(word)).toBeNull();
    expect(reg?.strokeChecker?.targetFor(word, ctx({ step: 4, steps: 5, slot: 'transcript' }))).toBeNull();
    const say = reg?.transcriptChecker?.targetFor(word, ctx({ step: 4, steps: 5, slot: 'transcript' })) as { forms: string[]; language: string } | null;
    expect(say).toEqual({ language: 'en-IN', forms: ['amma'] });
    expect(reg?.transcriptChecker?.targetFor(word, ctx({ step: 0, steps: 5, slot: 'stroke' }))).toBeNull();
  });

  it('gives a recap that asks for a rhyme and a beat, and nothing else', () => {
    const r = reg?.recap?.({ lessonId: 'ghostwriter', coach: 'ghost', learned: ['A'], practise: [], totals: { attempts: 2, mistakes: 0 } });
    expect(Object.keys(r ?? {}).sort()).toEqual(['beatBpm', 'creativeStyle', 'plainText']);
    expect(r?.creativeStyle).toBe('rhyme');
  });
});

// ---- The whole chain with the real lesson: Skeleton controller, router, steps and the App's Checkers ----------------------------------------

const ACTIVE: GateState = { phase: 'Active', required: [], nonCameraPath: true, lowSince: null, holdSince: null };
const said = (text: string, language: Transcript['language'] = 'en-IN', source: Transcript['source'] = 'typed'): Transcript => ({ text, language, source, timestamp: 5 });

/** The strokes of one step as the learner would draw them: the guide, moved and scaled on the canvas. */
function drawn(step: ItemStep, opts: { reverse?: number } = {}): Stroke[] {
  return (step.guide?.strokes ?? []).map((s, i) => {
    const pts = opts.reverse === i ? [...s.points].reverse() : s.points;
    return { source: 'touch' as const, points: pts.map(([x, y], k) => ({ x: 0.15 + x * 0.4, y: 0.1 + y * 0.4, t: k * 10 })) };
  });
}

function session(itemId: string) {
  const only = item(itemId);
  const m: LessonManifest = { ...manifest, items: [only], levels: [{ id: 'L', items: [itemId] }] };
  const records: string[] = [];
  const hints: string[] = [];
  const prompts: string[] = [];
  const observer: AttemptObserver = { attemptStarted: () => undefined, trackingLoss: () => undefined, result: (_i, o) => void records.push(`${o.verdict}${o.mistakeCode ? `:${o.mistakeCode}` : ''}`) };
  const controller: SessionController = createSessionController({
    manifest: m,
    gateState: () => ACTIVE,
    now: () => 1,
    observer,
    coach: {
      startLesson: () => undefined,
      handleEffect: (e) => void (e.type === 'mistake' && hints.push(e.mistake.hint)),
      ask: () => undefined,
      sayPrompt: (_i, text) => void prompts.push(text),
    },
    avatar: { showResult: (_r: CheckResult) => undefined, clearResult: () => undefined, onGateEffect: () => undefined },
    strokeChecker: { checker: reg?.strokeChecker?.checker as never, targetFor: reg?.strokeChecker?.targetFor as never },
    transcriptChecker: { checker: reg?.transcriptChecker?.checker as never, targetFor: reg?.transcriptChecker?.targetFor as never },
  });
  controller.begin();
  const steps = only.steps ?? [];
  return { controller, records, hints, prompts, steps, progress: () => controller.view().lesson.items[itemId] };
}

describe('the whole chain with the real lesson (Req 5, 8, 9)', () => {
  it('a letter: write it, say the word, one correct record; two in a row pass the Item', () => {
    const s = session('a');
    for (let round = 0; round < 2; round++) {
      s.controller.onDone(drawn(s.steps[0] as ItemStep));
      expect(s.controller.view().step?.progress).toBe('Say apple');
      expect(s.records).toHaveLength(round); // the writing alone commits nothing
      s.controller.onTranscript(said('Apple!'));
    }
    expect(s.records).toEqual(['correct', 'correct']);
    expect(s.progress()).toMatchObject({ attempts: 2, mistakes: 0, passed: true });
  });

  it('a word: one writing step per Glyph, progress as "Letter n of m", then the word, one correct record', () => {
    const s = session('amma');
    const lines: string[] = [];
    for (let i = 0; i < 4; i++) {
      lines.push(s.controller.view().step?.progress ?? '');
      s.controller.onDone(drawn(s.steps[i] as ItemStep));
    }
    expect(lines).toEqual(['Letter 1 of 4: a', 'Letter 2 of 4: m', 'Letter 3 of 4: m', 'Letter 4 of 4: a']);
    expect(s.records).toEqual([]);
    s.controller.onTranscript(said('amma'));
    expect(s.records).toEqual(['correct']);
  });

  it('a reversed stroke is a stroke-order mistake with the greeting first, then the "Boo!" line; it starts the word again', () => {
    const s = session('amma');
    s.controller.onDone(drawn(s.steps[0] as ItemStep));
    s.controller.onDone(drawn(s.steps[1] as ItemStep, { reverse: 0 })); // the stem of the first m, the other way
    expect(s.records).toEqual(['mistake:stroke-order']);
    expect(s.hints[0]?.startsWith(GREETING)).toBe(true);
    expect(s.controller.view().step?.index).toBe(0);
    s.controller.retry();
    s.controller.onDone(drawn(s.steps[0] as ItemStep, { reverse: 0 })); // the stem of the a, the other way
    expect(s.records).toEqual(['mistake:stroke-order', 'mistake:stroke-order']);
    expect(s.hints[1]?.startsWith('Boo!')).toBe(true);
    expect(s.progress()).toMatchObject({ attempts: 2, mistakes: 2 });
  });

  it('a different letter is a shape mistake; unclear writing and a different spoken word are uncertain and change nothing', () => {
    const s = session('amma');
    s.controller.onDone(drawn((item('b').steps as ItemStep[])[0] as ItemStep)); // a B where an a is asked for
    expect(s.records).toEqual(['mistake:shape']);
    s.controller.retry();
    expect(s.controller.onDone([])).toMatchObject({ notice: 'write-bigger' });
    expect(s.records).toHaveLength(1);
    for (let i = 0; i < 4; i++) s.controller.onDone(drawn(s.steps[i] as ItemStep));
    s.controller.onTranscript(said('mama'));
    expect(s.records.at(-1)).toBe('uncertain');
    expect(s.controller.view().step?.index).toBe(4);
    expect(s.progress()?.attempts).toBe(1);
    s.controller.onTranscript(said('Amma.'));
    expect(s.records.at(-1)).toBe('correct');
  });

  it('a Transcript before the writing is done, and a Done while saying, are ignored with a notice and judge nothing', () => {
    const s = session('amma');
    expect(s.controller.onTranscript(said('amma'))).toMatchObject({ notice: 'write-first' });
    for (let i = 0; i < 4; i++) s.controller.onDone(drawn(s.steps[i] as ItemStep));
    expect(s.controller.onDone(drawn(s.steps[0] as ItemStep))).toMatchObject({ notice: 'say-now' });
    expect(s.records).toEqual([]);
  });

  it('a Tamil word is judged the same way: its Glyphs and the spoken word, in decomposed Unicode too, or typed in Latin letters', () => {
    const s = session('ta-amma');
    for (let i = 0; i < 3; i++) s.controller.onDone(drawn(s.steps[i] as ItemStep));
    s.controller.onTranscript(said('அம்மா'.normalize('NFD'), 'ta-IN', 'speech'));
    expect(s.records).toEqual(['correct']);
    const t = session('ta-appa');
    for (let i = 0; i < 3; i++) t.controller.onDone(drawn(t.steps[i] as ItemStep));
    t.controller.onTranscript(said('appa', 'ta-IN'));
    expect(t.records).toEqual(['correct']);
  });

  it('says the item line and the step lines, in the ghost voice, and no diagnostic is reported for a correct attempt', () => {
    const lines: string[] = [];
    const previous = setDiagnosticSink((l) => lines.push(l));
    try {
      const s = session('appa');
      for (let i = 0; i < 4; i++) s.controller.onDone(drawn(s.steps[i] as ItemStep));
      s.controller.onTranscript(said('appa'));
      expect(s.prompts.slice(0, 3)).toEqual(["Let's write appa, one letter at a time!", 'First letter: a', 'Next letter: p']);
      expect(lines).toEqual([]);
    } finally {
      setDiagnosticSink(previous);
    }
  });
});
