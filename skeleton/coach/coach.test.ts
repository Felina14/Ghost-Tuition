// @vitest-environment jsdom
import fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import { askLabel, canvasLabel, heardText, micExplanation, speakerLabel, stillAnsweringNote } from './text';
import { createSessionController } from '../session/controller';
import { lessonControlsModel } from '../session/controls';
import { createCaptionPanel } from '../voice/captionPanel';
import { createVoiceCoach, type CoachDeps } from '../voice/coach';
import { captionFor } from '../voice/captions';
import type { ClientMessage, CoachSkinId, VoiceEvent } from '../voice/events';
import type { GateState } from '../gate/gate';
import type { LessonEffect } from '../lesson/engine';
import type { AppEvent, CheckResult, Interpreter } from '../types/judging';
import type { Item, LessonManifest } from '../types/lesson';
import { expressionFor } from './expression';
import { COACH_SKIN_IDS, getCoachSkin } from './skins';
import { MIC_EXPLANATION } from '../voice/builders';

describe('coach skins (6.1)', () => {
  it('there are exactly two skins, bones and ghost, each with its own id and display name', () => {
    expect([...COACH_SKIN_IDS]).toEqual(['bones', 'ghost']);
    expect(getCoachSkin('bones')).toMatchObject({ id: 'bones', displayName: 'Bones' });
    expect(getCoachSkin('ghost')).toMatchObject({ id: 'ghost', displayName: 'Ghost' });
    expect(getCoachSkin('bones')).not.toBe(getCoachSkin('ghost'));
  });

  it('getCoachSkin returns the same skin for the same id', () => {
    for (const id of COACH_SKIN_IDS) expect(getCoachSkin(id)).toBe(getCoachSkin(id));
  });

  it('every skin has a draw function that draws something for a body frame (the drawing itself is tested in skins.test.ts)', () => {
    const calls: string[] = [];
    const ctx = new Proxy({}, { get: (_t, name) => () => void calls.push(String(name)), set: () => true }) as unknown as CanvasRenderingContext2D;
    for (const id of COACH_SKIN_IDS) {
      const skin = getCoachSkin(id);
      expect(typeof skin.draw).toBe('function');
      calls.length = 0;
      skin.draw(ctx, { mode: 'body', t: 0, confidence: 1, pose: Array.from({ length: 33 }, (_, i) => ({ x: (i % 7) / 4 - 0.7, y: (i % 11) / 4 - 0.5, z: 0 })) }, { x: 0, y: 0, w: 400, h: 300 }, { expression: 'friendly', reducedMotion: true, t: 0, tokens: { bone: '#fff', glow: '#fff', surface: '#000', text: '#fff' } });
      expect(calls.length, id).toBeGreaterThan(5);
    }
  });
});

describe('expressionFor (6.3)', () => {
  const mistake: CheckResult = { status: 'mistake', mistake: { code: 'c', bodyPart: 'b', expected: 'e', actual: 'a', hint: 'h' } };
  it('is friendly by default and for uncertain, encouraging after a mistake, cheering after a correct result', () => {
    expect(expressionFor(null)).toBe('friendly');
    expect(expressionFor({ status: 'uncertain' })).toBe('friendly');
    expect(expressionFor(mistake)).toBe('encouraging');
    expect(expressionFor({ status: 'correct' })).toBe('cheering');
  });

  it('only ever returns one of the three allowed expressions, and the same one for the same result', () => {
    const results = fc.oneof(fc.constant<CheckResult | null>(null), fc.constant<CheckResult | null>({ status: 'correct' }), fc.constant<CheckResult | null>({ status: 'uncertain' }), fc.constant<CheckResult | null>(mistake));
    fc.assert(
      fc.property(results, (r) => {
        const e = expressionFor(r);
        expect(['friendly', 'encouraging', 'cheering']).toContain(e);
        expect(expressionFor(r)).toBe(e);
      }),
    );
  });
});

describe('coach naming text (6.2)', () => {
  it('the helpers use the name they are given', () => {
    expect(speakerLabel('Ghost', 'relay')).toBe('Ghost: ');
    expect(speakerLabel('Ghost', 'local')).toBe('Ghost (text only): ');
    expect(stillAnsweringNote('Ghost')).toBe('Ghost is still answering. Try again in a moment.');
    expect(heardText('Ghost')).toBe('Ghost heard that');
    expect(askLabel('Ghost')).toBe('Ask Ghost a question');
    expect(canvasLabel('Ghost')).toBe('Ghost on the left and your skeleton on the right');
    expect(micExplanation('Ghost')).toContain('Ghost would like to use your microphone');
  });

  it('keeps the existing Bones wording by default', () => {
    expect(MIC_EXPLANATION).toBe(micExplanation('Bones'));
    expect(speakerLabel('Bones', 'relay')).toBe('Bones: ');
    expect(lessonControlsModel({ lesson: {} as never, currentItem: null, started: false, paused: false, attemptInProgress: false, hasResult: false, canStart: true, notice: null }, true).question.label).toBe('Ask Bones a question');
  });

  it('the caption panel labels each line with the coach name given to it', () => {
    const doc = document;
    const ghost = createCaptionPanel(doc, 'Ghost');
    ghost.show('hello', 'relay');
    ghost.show('hi', 'local');
    expect(ghost.element.textContent).toContain('Ghost: hello');
    expect(ghost.element.textContent).toContain('Ghost (text only): hi');
    expect(ghost.element.textContent).not.toContain('Bones');
    const bones = createCaptionPanel(doc);
    bones.show('hello', 'relay');
    expect(bones.element.textContent).toBe('Bones: hello');
  });

  it('the control model uses the coach name for the question label', () => {
    const view = { lesson: {} as never, currentItem: null, started: false, paused: false, attemptInProgress: false, hasResult: false, canStart: true, notice: null };
    expect(lessonControlsModel(view, false, 'Ghost').question.label).toBe('Ask Ghost a question');
  });
});

// Words a learner or an author could type that contain the coach name; excluded so the test can tell the speaker label from the data.
const plain = fc.string({ maxLength: 20 }).filter((s) => !/bones/i.test(s));
const eventArb = (coach: CoachSkinId): fc.Arbitrary<VoiceEvent> =>
  fc.oneof(
    fc.tuple(plain, plain).map(([lessonId, item]): VoiceEvent => ({ type: 'lesson-start', coach, lessonId, item })),
    fc.tuple(plain, plain, plain, plain, plain, plain).map(([item, code, bodyPart, expected, actual, hint]): VoiceEvent => ({ type: 'mistake', coach, item, code, bodyPart, expected, actual, hint })),
    fc.tuple(plain, fc.nat(50)).map(([item, streak]): VoiceEvent => ({ type: 'success', coach, item, streak })),
    fc.tuple(plain, plain).map(([item, text]): VoiceEvent => ({ type: 'question', coach, item, text })),
  );

describe('P52 coach naming', () => {
  it('a ghost caption never names the speaker "Bones", and captionFor is deterministic', () => {
    fc.assert(
      fc.property(eventArb('ghost'), (event) => {
        const a = captionFor(event, 'ghost');
        expect(captionFor(event, 'ghost')).toBe(a);
        expect(a).not.toMatch(/bones/i);
      }),
    );
  });

  it('every line the panel shows for a ghost is labelled "Ghost", for both caption sources', () => {
    fc.assert(
      fc.property(eventArb('ghost'), fc.constantFrom<'local' | 'relay'>('local', 'relay'), (event, source) => {
        const panel = createCaptionPanel(document, getCoachSkin('ghost').displayName);
        panel.show(captionFor(event, 'ghost'), source);
        const text = panel.element.textContent ?? '';
        expect(text.startsWith('Ghost')).toBe(true);
        expect(text).not.toMatch(/bones/i);
      }),
    );
  });

  it('the wording built from the display name never contains the other coach\'s name', () => {
    for (const id of COACH_SKIN_IDS) {
      const name = getCoachSkin(id).displayName;
      const other = getCoachSkin(id === 'ghost' ? 'bones' : 'ghost').displayName;
      for (const text of [speakerLabel(name, 'relay'), speakerLabel(name, 'local'), stillAnsweringNote(name), heardText(name), askLabel(name), canvasLabel(name), micExplanation(name)]) {
        expect(text).toContain(name);
        expect(text).not.toContain(other);
      }
    }
  });

  it('the voice coach puts the chosen coach on every event it sends, and the question-cooldown note uses its name', () => {
    fc.assert(
      fc.property(fc.constantFrom<CoachSkinId>('bones', 'ghost'), (coach) => {
        const sent: ClientMessage[] = [];
        const notes: string[] = [];
        let t = 0;
        const deps: CoachDeps = {
          coach, now: () => t, send: (m) => (sent.push(m), true), connect: () => undefined, closeSocket: () => undefined, newId: () => 'i',
          showCaption: () => undefined, showNote: (x) => void notes.push(x), playAudio: () => undefined, onVoiceEventSent: () => undefined,
        };
        const vc = createVoiceCoach(deps);
        vc.onRelayMessage({ v: 1, type: 'ready', sessionId: 's' }, false);
        vc.startLesson('L', 'a', false);
        vc.handleEffect({ type: 'success', item: 'a', streak: 1 }, false);
        vc.handleEffect({ type: 'mistake', item: 'a', mistake: { code: 'c', bodyPart: 'b', expected: 'e', actual: 'a', hint: 'h' } }, false);
        vc.ask('a', 'why?', false);
        t = 100;
        vc.ask('a', 'again?', false); // inside the cooldown
        expect(sent.length).toBeGreaterThanOrEqual(4);
        for (const m of sent) if (m.type === 'voice_event') expect(m.event.coach).toBe(coach);
        expect(notes.join()).toContain(getCoachSkin(coach).displayName);
      }),
    );
  });
});

// P42: the whole lesson glue, once per skin.
const ITEMS: Item[] = ['a', 'b', 'c'].map((id) => ({ id, label: id, pass: { consecutiveCorrect: 2 } }));
const MANIFEST: LessonManifest = { id: 'm', title: 't', description: 'd', order: 0, landmarkers: [], inputs: ['touch'], supportLevels: ['full', 'mid', 'none'], items: ITEMS, levels: [{ id: 'L1', items: ['a', 'b'] }, { id: 'L2', items: ['c'] }] };
const ACTIVE: GateState = { phase: 'Active', required: [], nonCameraPath: true, lowSince: null, holdSince: null, cameraless: true };

/** Key c, m or u produce a verdict event; the App's rule turns it into a Check_Result. */
const verdictInterpreter: Interpreter<null> = {
  eventTypes: ['verdict'],
  initial: () => null,
  step: (s, input) => ({ state: s, events: input.kind === 'key' && 'cmu'.includes(input.key) ? [{ type: 'verdict', payload: { key: input.key } }] : [] }),
  inProgress: () => false,
  resetGesture: (s) => s,
  committed: () => null,
};
const toResult = (e: AppEvent): CheckResult | null =>
  e.payload['key'] === 'c' ? { status: 'correct' }
    : e.payload['key'] === 'm' ? { status: 'mistake', mistake: { code: 'wrong', bodyPart: 'word', expected: 'cat', actual: 'cap', hint: 'listen again' } }
      : { status: 'uncertain' };

type Step = { k: 'key'; key: 'c' | 'm' | 'u' } | { k: 'undo' } | { k: 'redo' } | { k: 'abandon' } | { k: 'ask'; text: string } | { k: 'tick'; ms: number };
const stepArb: fc.Arbitrary<Step> = fc.oneof(
  { weight: 6, arbitrary: fc.constantFrom<'c' | 'm' | 'u'>('c', 'm', 'u').map((key): Step => ({ k: 'key', key })) },
  { weight: 1, arbitrary: fc.constant<Step>({ k: 'undo' }) },
  { weight: 1, arbitrary: fc.constant<Step>({ k: 'redo' }) },
  { weight: 1, arbitrary: fc.constant<Step>({ k: 'abandon' }) },
  { weight: 1, arbitrary: fc.string({ minLength: 1, maxLength: 8 }).map((text): Step => ({ k: 'ask', text })) },
  { weight: 2, arbitrary: fc.integer({ min: 0, max: 8000 }).map((ms): Step => ({ k: 'tick', ms })) },
);

function runWith(coach: CoachSkinId, steps: readonly Step[]) {
  let now = 0;
  const sent: ClientMessage[] = [];
  const captions: string[] = [];
  const effects: LessonEffect[] = [];
  const shown: string[] = [];
  const voice = createVoiceCoach({
    coach, now: () => now, send: (m) => (sent.push(m), true), connect: () => undefined, closeSocket: () => undefined, newId: () => 'id',
    showCaption: (t) => void captions.push(t), showNote: () => undefined, playAudio: () => undefined, onVoiceEventSent: () => undefined,
  });
  voice.onRelayMessage({ v: 1, type: 'ready', sessionId: 's' }, false);
  const controller = createSessionController({
    manifest: MANIFEST,
    gateState: () => ACTIVE,
    now: () => now,
    coach: { startLesson: (...a) => voice.startLesson(...a), handleEffect: (e, p) => (effects.push(e), voice.handleEffect(e, p)), ask: (...a) => voice.ask(...a) },
    avatar: { showResult: (r) => void shown.push(r.status), clearResult: () => undefined, onGateEffect: () => undefined },
    interpreter: { create: () => ({ name: 'v', interpreter: verdictInterpreter as Interpreter<unknown>, phase: 'Fresh', state: null }) },
    onAppEvent: toResult,
  });
  controller.begin();
  const views: unknown[] = [JSON.parse(JSON.stringify(controller.view()))];
  for (const s of steps) {
    switch (s.k) {
      case 'key': controller.key(s.key); break;
      case 'undo': controller.undo(); break;
      case 'redo': controller.redo(); break;
      case 'abandon': controller.abandon(); break;
      case 'ask': controller.ask(s.text); break;
      case 'tick': now += s.ms; break;
    }
    views.push(JSON.parse(JSON.stringify(controller.view())));
  }
  return { views, effects, shown, sent, captions };
}

const stripCoach = (m: ClientMessage): unknown => (m.type === 'voice_event' ? { ...m, event: { ...m.event, coach: undefined } } : m);

describe('P42 skin independence', () => {
  it('the whole lesson glue gives identical Lesson_States, effects, results and voice events (apart from the coach field) with either skin', () => {
    fc.assert(
      fc.property(fc.array(stepArb, { maxLength: 60 }), (steps) => {
        const a = runWith('bones', steps);
        const b = runWith('ghost', steps);
        expect(b.views).toEqual(a.views); // Lesson_State, current item, notices, flags after every step
        expect(b.effects).toEqual(a.effects);
        expect(b.shown).toEqual(a.shown);
        expect(b.sent.map(stripCoach)).toEqual(a.sent.map(stripCoach));
        for (const m of a.sent) if (m.type === 'voice_event') expect(m.event.coach).toBe('bones');
        for (const m of b.sent) if (m.type === 'voice_event') expect(m.event.coach).toBe('ghost');
        expect(b.captions).toEqual(a.captions); // the caption wording does not depend on the skin
      }),
    );
  });

  it('the harness really exercises the lesson: a run of correct answers passes items and sends events', () => {
    const r = runWith('ghost', ['c', 'c', 'c', 'c', 'c', 'c'].map((_, i): Step => ({ k: 'key', key: i < 6 ? 'c' : 'm' })));
    expect(r.effects.some((e) => e.type === 'item-passed')).toBe(true);
    expect(r.sent.some((m) => m.type === 'voice_event')).toBe(true);
  });
});
