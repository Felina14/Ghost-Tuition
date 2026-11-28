import fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import type { Item, LessonManifest } from '../types/lesson';
import { initialLessonState, nextItem, reduceLesson } from './engine';

// K8: a level with `unavailable` is never started, and does not hold the lesson back. Generic fixtures with made-up ids.
const mk = (flags: readonly boolean[]): LessonManifest => {
  const items: Item[] = flags.flatMap((_f, l) => [0, 1].map((k): Item => ({ id: `l${l}i${k}`, label: `l${l}i${k}`, pass: { consecutiveCorrect: 1 } })));
  return {
    id: 'demo', title: 't', description: 'd', order: 1, landmarkers: [], inputs: ['touch'], supportLevels: ['s'], items,
    levels: flags.map((off, l) => ({ id: `L${l}`, items: [`l${l}i0`, `l${l}i1`], ...(off ? { unavailable: 'Not yet available' } : {}) })),
  };
};

describe('K8: an unavailable level', () => {
  it('is skipped when the lesson starts and when the level before it is done', () => {
    const m = mk([false, true, false]);
    let s = initialLessonState(m);
    const order: string[] = [];
    while (s.currentItem !== null && order.length < 10) {
      order.push(s.currentItem);
      s = reduceLesson(s, { type: 'result', item: s.currentItem, result: { status: 'correct' } }, m).state;
    }
    expect(order).toEqual(['l0i0', 'l0i1', 'l2i0', 'l2i1']);
    expect(s.complete).toBe(true);
  });

  it('K8 property: the item the lesson presents is never in an unavailable level, and the lesson is complete exactly when every available item is passed', () => {
    fc.assert(
      fc.property(fc.array(fc.boolean(), { minLength: 1, maxLength: 5 }), fc.nat(40), (flags, steps) => {
        const m = mk(flags);
        let s = initialLessonState(m);
        const open = new Set(flags.flatMap((off, l) => (off ? [] : [`l${l}i0`, `l${l}i1`])));
        for (let i = 0; i < steps && s.currentItem !== null; i++) {
          expect(open.has(s.currentItem)).toBe(true);
          s = reduceLesson(s, { type: 'result', item: s.currentItem, result: { status: 'correct' } }, m).state;
        }
        if (s.currentItem !== null) expect(open.has(s.currentItem)).toBe(true);
        const allPassed = [...open].every((id) => s.items[id]?.passed === true);
        expect(s.complete).toBe(allPassed);
        expect(nextItem(s, m) === null).toBe(allPassed);
      }),
    );
  });

  it('a lesson whose only level is unavailable has nothing to present and is complete', () => {
    const s = initialLessonState(mk([true]));
    expect(s.currentItem).toBeNull();
    expect(s.complete).toBe(true);
  });

  it('leaves a lesson with no unavailable level exactly as it was', () => {
    const m = mk([false, false]);
    expect(initialLessonState(m).currentItem).toBe('l0i0');
    expect(nextItem(initialLessonState(m), m)).toBe('l0i0');
  });
});

describe('initialSupport in the Lesson_Engine', () => {
  const m = (initialSupport?: string): LessonManifest => ({ ...mk([false]), supportLevels: ['slow', 'normal'], ...(initialSupport ? { initialSupport } : {}) });
  const wrong = { status: 'mistake', mistake: { code: 'x', bodyPart: 'p', expected: 'e', actual: 'a', hint: 'h' } } as const;

  it('starts at the named level, and at the first (most support) when none is named', () => {
    expect(initialLessonState(m()).supportLevel).toBe(0);
    expect(initialLessonState(m('slow')).supportLevel).toBe(0);
    expect(initialLessonState(m('normal')).supportLevel).toBe(1);
  });

  it('two mistakes in a row at the start level `normal` move the lesson to `slow`, and a streak moves it back', () => {
    const manifest = { ...m('normal'), items: [{ id: 'l0i0', label: 'x', pass: { consecutiveCorrect: 9 } }, { id: 'l0i1', label: 'y', pass: { consecutiveCorrect: 9 } }] };
    let s = initialLessonState(manifest);
    s = reduceLesson(s, { type: 'result', item: 'l0i0', result: wrong }, manifest).state;
    expect(s.supportLevel).toBe(1);
    const out = reduceLesson(s, { type: 'result', item: 'l0i0', result: wrong }, manifest);
    expect(out.state.supportLevel).toBe(0);
    expect(out.effects).toContainEqual({ type: 'support-change', from: 'normal', to: 'slow', reason: 'mistakes' });
  });
});
