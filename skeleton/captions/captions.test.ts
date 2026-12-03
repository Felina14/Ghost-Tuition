// @vitest-environment jsdom
// The captions module (lean-skeleton task 4.3): Bones speaks only through his speech bubble and the captions log, with text built from the
// structured event. P74 (Req 4.6) is the property below. The other tests moved here from the removed voice module, less the relay parts.
import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import { MAX_UNSEEN_FEATURES } from '../constants';
import type { LessonEffect } from '../lesson/engine';
import type { CoachSkinId } from '../types/coach';
import { eventFromEffect, lessonStartEvent, notVisibleEvent, promptEvent, questionEvent } from './builders';
import { createCaptionPanel } from './captionPanel';
import { captionFor, sentence } from './captions';
import { createCaptionCoach } from './coach';
import type { VoiceEvent } from './events';

const mistake: VoiceEvent = { type: 'mistake', coach: 'bones', item: 'hello', code: 'c', bodyPart: 'Left hand', expected: 'chin', actual: 'cheek', hint: 'move to chin' };

const text = fc.string({ maxLength: 40 });
const nonEmpty = fc.string({ minLength: 1, maxLength: 40 }).filter((s) => s.trim().length > 0).map((s) => s.trim());
const coach = fc.constantFrom<CoachSkinId>('bones', 'ghost');
/** Every coach event type that is kept, with the shapes its builder can make (prompt and question text trimmed and non-empty, 1 to 8 body parts). */
const eventArb: fc.Arbitrary<VoiceEvent> = fc.oneof(
  fc.record({ type: fc.constant('lesson-start' as const), coach, lessonId: text, item: text }),
  fc.record({ type: fc.constant('mistake' as const), coach, item: text, code: text, bodyPart: text, expected: text, actual: text, hint: text }),
  fc.record({ type: fc.constant('success' as const), coach, item: text, streak: fc.integer({ min: 0, max: 50 }) }),
  fc.record({ type: fc.constant('question' as const), coach, item: text, text: nonEmpty }),
  fc.record({ type: fc.constant('prompt' as const), coach, item: text, text: nonEmpty }),
  fc.record({ type: fc.constant('not-visible' as const), coach, item: text, bodyParts: fc.array(nonEmpty, { minLength: 1, maxLength: MAX_UNSEEN_FEATURES }) }),
);

describe('P74: the bubble text is a pure function of the structured event', () => {
  it('P74: for any kept event, the text is non-empty, the same for the same event and for an equal copy of it, and does not depend on the item id', () => {
    fc.assert(
      fc.property(eventArb, (event) => {
        const a = captionFor(event);
        expect(a.trim().length).toBeGreaterThan(0);
        expect(captionFor(event)).toBe(a);
        expect(captionFor(structuredClone(event))).toBe(a);
        expect(captionFor({ ...event, item: `${event.item}-other` })).toBe(a); // the item id is not part of the words
      }),
    );
  });

  it('P74: the caption coach shows exactly captionFor of the event its builder makes, so the bubble text depends on the event only', () => {
    const effectArb: fc.Arbitrary<LessonEffect> = fc.oneof(
      fc.record({ type: fc.constant('success' as const), item: text, streak: fc.integer({ min: 0, max: 9 }) }),
      fc.record({ type: fc.constant('mistake' as const), item: text, mistake: fc.record({ code: text, bodyPart: text, expected: text, actual: text, hint: text }) }),
    );
    fc.assert(
      fc.property(coach, fc.array(effectArb, { maxLength: 8 }), fc.boolean(), (id, effects, paused) => {
        const shown: string[] = [];
        const c = createCaptionCoach({ coach: id, showCaption: (t) => void shown.push(t) });
        for (const e of effects) c.handleEffect(e, paused);
        expect(shown).toEqual(effects.map((e) => captionFor(eventFromEffect(e, id) as VoiceEvent)));
      }),
    );
  });
});

describe('captionFor', () => {
  it('builds text from the event fields', () => {
    // screens-look review: an Item id is never shown, and a mistake is one message, the hint, with no part label.
    expect(captionFor({ type: 'lesson-start', coach: 'bones', lessonId: 'demo', item: 'hello' })).toBe("Welcome! Let's practise.");
    expect(captionFor(mistake)).toBe('Almost. move to chin.');
    expect(captionFor({ ...mistake, hint: '' })).toBe('Almost. Try again.');
    expect(captionFor({ type: 'success', coach: 'bones', item: 'hello', streak: 3 })).toBe('Correct! 3 in a row.');
    expect(captionFor({ type: 'success', coach: 'bones', item: 'hello', streak: 1 })).toBe('Correct! Nice work.');
    expect(captionFor({ type: 'question', coach: 'bones', item: 'hello', text: 'why?' })).toBe('You asked: "why?".');
  });

  it('names no voice, speech or microphone (lean-skeleton: there is none)', () => {
    fc.assert(fc.property(eventArb, (event) => {
      const safe = { ...event, ...('text' in event ? { text: 'x' } : {}), ...('hint' in event ? { hint: 'x' } : {}), ...('bodyParts' in event ? { bodyParts: ['x'] } : {}) } as VoiceEvent;
      expect(captionFor(safe)).not.toMatch(/spoken|speech|voice|microphone/i);
    }));
  });
});

describe('the event builders', () => {
  it('map engine effects to events, and give nothing for the effects Bones does not speak about', () => {
    expect(eventFromEffect({ type: 'mistake', item: 'hello', mistake: { code: 'c', bodyPart: 'Left hand', expected: 'chin', actual: 'cheek', hint: 'move to chin' } })).toEqual(mistake);
    expect(eventFromEffect({ type: 'success', item: 'hello', streak: 2 }, 'ghost')).toEqual({ type: 'success', coach: 'ghost', item: 'hello', streak: 2 });
    expect(eventFromEffect({ type: 'item-passed', item: 'hello' })).toBeUndefined();
    expect(eventFromEffect({ type: 'lesson-complete' })).toBeUndefined();
  });

  it('trim the text of a lesson start, question and prompt, and give nothing for an empty one', () => {
    expect(lessonStartEvent('demo', 'hello')).toEqual({ type: 'lesson-start', coach: 'bones', lessonId: 'demo', item: 'hello' });
    expect(questionEvent('hello', '  why?  ')).toEqual({ type: 'question', coach: 'bones', item: 'hello', text: 'why?' });
    expect(questionEvent('hello', '   ')).toBeUndefined();
    expect(promptEvent('q1', '  What did I say?  ', 'ghost')).toEqual({ type: 'prompt', coach: 'ghost', item: 'q1', text: 'What did I say?' });
    expect(promptEvent('q1', '   ')).toBeUndefined();
    fc.assert(fc.property(nonEmpty, (t) => captionFor(promptEvent('i', t) as VoiceEvent) === t));
  });

  it('list each unseen body part once and at most MAX_UNSEEN_FEATURES of them, and nothing when there is nothing to name', () => {
    expect(notVisibleEvent('hello', [{ feature: 'a', bodyPart: 'hand' }, { feature: 'b', bodyPart: ' hand ' }, { feature: 'c', bodyPart: 'face' }], 'ghost')).toEqual({ type: 'not-visible', coach: 'ghost', item: 'hello', bodyParts: ['hand', 'face'] });
    const many = Array.from({ length: MAX_UNSEEN_FEATURES + 4 }, (_, i) => ({ feature: `f${i}`, bodyPart: `part ${i}` }));
    expect(notVisibleEvent('i', many)).toMatchObject({ bodyParts: many.slice(0, MAX_UNSEEN_FEATURES).map((m) => m.bodyPart) });
    expect(notVisibleEvent('i', [])).toBeUndefined();
    expect(notVisibleEvent('i', [{ feature: 'f', bodyPart: '  ' }])).toBeUndefined();
    expect(captionFor(notVisibleEvent('hello', [{ feature: 'f', bodyPart: 'right hand' }]) as VoiceEvent)).toContain('right hand');
  });
});

describe('the caption coach', () => {
  it('shows one caption for each lesson start, result, question, unseen notice and prompt, and nothing for an empty one', () => {
    const shown: string[] = [];
    const c = createCaptionCoach({ showCaption: (t) => void shown.push(t) });
    c.startLesson('demo', 'a', false);
    c.handleEffect({ type: 'success', item: 'a', streak: 1 }, false);
    c.handleEffect({ type: 'item-passed', item: 'a' }, false);
    c.ask('a', '  why?  ', false);
    c.ask('a', '   ', false);
    c.notifyUnseen('a', [{ feature: 'f', bodyPart: 'right hand' }], false);
    c.notifyUnseen('a', [], false);
    c.sayPrompt('a', 'Show 3', false, 'notice');
    c.sayPrompt('a', '  ', false);
    expect(shown).toHaveLength(5);
    expect(shown[0]).toBe("Welcome! Let's practise.");
    expect(shown[1]).toBe('Correct! Nice work.');
    expect(shown[2]).toBe('You asked: "why?".');
    expect(shown[3]).toContain('right hand');
    expect(shown[4]).toBe('Show 3');
  });

  it('shows the same caption for a repeated result: there is no voice cooldown any more', () => {
    const shown: string[] = [];
    const c = createCaptionCoach({ showCaption: (t) => void shown.push(t) });
    const e: LessonEffect = { type: 'mistake', item: 'a', mistake: { code: 'c', bodyPart: 'b', expected: 'e', actual: 'x', hint: 'Try 3' } };
    c.handleEffect(e, false);
    c.handleEffect(e, false);
    expect(shown).toEqual(['Almost. Try 3.', 'Almost. Try 3.']);
  });

  it('the captions module imports no lesson engine, checker or interpreter at runtime, and no network or audio code', () => {
    const dir = import.meta.dirname;
    const files = readdirSync(dir).filter((f) => f.endsWith('.ts') && !f.endsWith('.test.ts'));
    expect(files.sort()).toEqual(['builders.ts', 'captionPanel.ts', 'captions.ts', 'coach.ts', 'events.ts']);
    for (const f of files) {
      const code = readFileSync(join(dir, f), 'utf8');
      for (const line of code.split('\n').filter((l) => /^import\s/.test(l))) {
        if (/from '\.\.\/(lesson|checker|interpreter|gate)\//.test(line)) expect(line, `${f}: ${line}`).toMatch(/^import type /);
      }
      expect(code, f).not.toMatch(/WebSocket|AudioContext|getUserMedia|fetch\(/);
    }
  });
});

describe('Caption_Panel', () => {
  it('is a polite live log with a label, and each line says in words who spoke', () => {
    const p = createCaptionPanel(document, 'Ghost');
    expect(p.element.getAttribute('role')).toBe('log');
    expect(p.element.getAttribute('aria-live')).toBe('polite');
    expect(p.element.getAttribute('aria-label')).toBe('Captions');
    p.show('Hello');
    expect(p.element.textContent).toBe('Ghost (text only): Hello');
  });

  it('keeps the newest 20 lines and can be cleared', () => {
    const p = createCaptionPanel(document);
    for (let i = 0; i < 25; i++) p.show(`line ${i}`);
    expect(p.element.childElementCount).toBe(20);
    expect(p.element.firstElementChild?.textContent).toContain('line 5');
    p.clear();
    expect(p.element.childElementCount).toBe(0);
  });
});

describe('sentence (screens-look review: no doubled full stop)', () => {
  it('ends once, never with ".." and keeps "!", "?" and an ellipsis', () => {
    expect(sentence('Try again')).toBe('Try again.');
    expect(sentence('Try again.')).toBe('Try again.');
    expect(sentence('Try again..')).toBe('Try again.');
    expect(sentence('Well done!')).toBe('Well done!');
    expect(sentence('Wait...')).toBe('Wait...');
    expect(sentence('One.. two.')).toBe('One. two.');
    expect(sentence('  ')).toBe('');
    fc.assert(
      fc.property(fc.array(fc.constantFrom('a', 'b', ' ', '.', '!'), { maxLength: 30 }), (cs) => {
        expect(/(?<!\.)\.\.(?!\.)/.test(sentence(cs.join('')))).toBe(false);
      }),
    );
  });
});
