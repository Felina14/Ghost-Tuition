// The contract between Air Braille and the Skeleton registries (app-braille Req 1.8, 15.2; task 11.2, 11.4). It lives in the host `tests/` folder, not in
// apps/braille, because it must read the Skeleton's internal registries, which an App is not allowed to import.
import { readFileSync } from 'node:fs';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import '../apps/braille/index';
import { getChecker } from '../skeleton/checker/registry';
import { getInterpreter } from '../skeleton/interpreter/registry';
import { parseManifest } from '../skeleton/manifest/parse';
import { getAppRegistration, hasNonCameraPath, registerApp } from '../skeleton/shell/appRegistry';
import type { Item, LessonManifest, StepContext } from '../skeleton/types/lesson';

const reg = getAppRegistration('braille');
const manifest: LessonManifest = (() => {
  const r = parseManifest(readFileSync(new URL('../apps/braille/lesson.json', import.meta.url), 'utf8'), { recordingPaths: new Set() });
  if (!r.ok) throw new Error(JSON.stringify(r.errors));
  return r.manifest;
})();
const item = (id: string): Item => manifest.items.find((i) => i.id === id) as Item;
const ctx = (over: Partial<StepContext> = {}): StepContext => ({ step: 0, steps: 2, slot: 'event', sessionMistakes: 0, support: 'guided', ...over });

let warn: ReturnType<typeof vi.spyOn>;
beforeEach(() => {
  warn = vi.spyOn(console, 'warn').mockImplementation(() => undefined);
});
afterEach(() => warn.mockRestore());

describe('Air Braille registration (Req 1.8)', () => {
  it('registers the Interpreter, the rule, the transcript Checker, the two hooks, the demonstration hook, the recap and the non-camera path, and nothing else', () => {
    expect(reg).toBeDefined();
    expect(Object.keys(reg ?? {}).sort()).toEqual(['demonstrate', 'interpreter', 'nonCameraPath', 'noticeFor', 'onAppEvent', 'promptFor', 'recap', 'transcriptChecker']);
    expect(hasNonCameraPath('braille')).toBe(true);
    expect(getInterpreter('braille')).toBe(reg?.interpreter);
    expect(getChecker('braille', 'transcript')).toBe(reg?.transcriptChecker?.checker);
    expect(getChecker('braille')).toBeUndefined(); // no frame Checker: there is no hand recording to grade
    expect(getChecker('braille', 'stroke')).toBeUndefined();
  });

  it('refuses a second registration under the same id', () => {
    expect(() => registerApp('braille', { nonCameraPath: true })).toThrow(/already registered/);
  });

  it('declares exactly the event types the Interpreter can emit', () => {
    expect([...(reg?.interpreter?.eventTypes ?? [])].sort()).toEqual(['chord-complete', 'chord-discarded', 'hand-guide', 'repeat']);
  });
});

describe('the hooks accept what the Skeleton gives them (Req 15.2)', () => {
  it('judges a chord event with the step context as the third argument, and gives no result for the other events', () => {
    const chord = (dots: number[], flagged = false) => ({ type: 'chord-complete', payload: { dots, flagged } });
    expect(reg?.onAppEvent?.(chord([1, 4]), item('c'), ctx())).toEqual({ status: 'correct' });
    expect(reg?.onAppEvent?.(chord([1, 4]), item('c'))).toEqual({ status: 'correct' });
    expect(reg?.onAppEvent?.(chord([1, 4], true), item('c'), ctx())).toEqual({ status: 'uncertain' });
    const wrong = reg?.onAppEvent?.(chord([1]), item('c'), ctx({ sessionMistakes: 2 }));
    expect(wrong?.status).toBe('mistake');
    if (wrong?.status === 'mistake') {
      expect(wrong.mistake.code).toBe('dot-missing');
      expect(wrong.mistake.bodyPart).toBe('right index finger');
      expect(wrong.mistake.hint).toContain('one dot at a time'); // the context's mistake count chose the wording
    }
    for (const type of ['chord-discarded', 'repeat', 'hand-guide']) expect(reg?.onAppEvent?.({ type, payload: {} }, item('c'), ctx())).toBeNull();
  });

  it('words a step for the Item and the support level, and an event for the learner', () => {
    expect(reg?.promptFor?.(item('c'), ctx({ support: 'guided' }))).toContain('dots 1 and 4');
    expect(reg?.promptFor?.(item('c'), ctx({ support: 'unguided' }))).not.toMatch(/\d/);
    expect(reg?.promptFor?.(item('c'), ctx({ step: 1, slot: 'transcript' }))).toContain('Say the letter');
    expect(reg?.noticeFor?.({ type: 'chord-complete', payload: { dots: [1, 4], flagged: false } }, item('c'), ctx())).toBe('I read dots 1 and 4, the letter c.');
    expect(reg?.noticeFor?.({ type: 'repeat', payload: {} }, item('c'), ctx())).toBe(reg?.promptFor?.(item('c'), ctx()));
  });

  it('judges a spoken or typed letter with the transcript Checker and the target the registration builds', () => {
    const target = reg?.transcriptChecker?.targetFor(item('c'), ctx({ step: 1, slot: 'transcript' }));
    expect(reg?.transcriptChecker?.checker.check({ text: 'See', language: 'en-US', source: 'speech', timestamp: 1 }, target as never)).toEqual({ status: 'correct' });
    expect(reg?.transcriptChecker?.checker.check({ text: 'bee', language: 'en-US', source: 'typed', timestamp: 1 }, target as never)).toEqual({ status: 'uncertain' });
  });

  it('turns a Session_Recap into plain text only, with no creative style and no beat', () => {
    const r = reg?.recap?.({ lessonId: 'braille', coach: 'bones', learned: ['a', 'c'], practise: ['b'], totals: { attempts: 3, mistakes: 1 } });
    expect(r).toEqual({ plainText: 'You learned a: dot 1; c: dots 1 and 4. Practise b: dots 1 and 2.' });
  });
});

describe('the manifest and the registration fit together', () => {
  it('has a declared key for every key the Interpreter reads, and no key the pen or the talk key use', () => {
    expect(manifest.keys).toEqual(expect.arrayContaining(['f', 'd', 's', 'j', 'k', 'l', 'r', 'h']));
    expect(manifest.keys).not.toContain('p');
    expect(manifest.keys).not.toContain('t');
  });

  it('has the indicator ids of the Interpreter as the ids of the readout rows', () => {
    const s = reg?.interpreter?.initial();
    const ids = Object.keys((reg?.interpreter?.indicators?.(s as never) ?? {}) as object);
    expect(ids).toEqual(manifest.readout?.rows.map((r) => r.id));
  });
});
