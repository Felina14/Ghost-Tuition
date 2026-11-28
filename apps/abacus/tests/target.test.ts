import fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import type { Item } from '../../../skeleton/index';
import { readTarget } from '../target';

const item = (target: Item['target']): Item => ({ id: 'x', label: 'x', pass: { consecutiveCorrect: 2 }, ...(target !== undefined ? { target } : {}) });

describe('readTarget', () => {
  it('reads a valid target and applies defaults', () => {
    expect(readTarget(item({ kind: 'show', answer: 7, rods: 1 }))).toEqual({ kind: 'show', answer: 7, start: 0, rods: 1, operands: [], tags: [] });
    expect(readTarget(item({ kind: 'add', operands: [12, 13], start: 12, answer: 25, rods: 2, tags: ['direct'] }))).toEqual({ kind: 'add', operands: [12, 13], start: 12, answer: 25, rods: 2, tags: ['direct'] });
    expect(readTarget(item({ kind: 'complement', answer: 7, rods: 1, start: 3, method: ['set the top bead (+5)'] }))?.method).toEqual(['set the top bead (+5)']);
  });

  it('returns null for a missing or invalid target', () => {
    expect(readTarget(null)).toBeNull();
    expect(readTarget(undefined)).toBeNull();
    expect(readTarget(item(undefined))).toBeNull();
    const bad: Array<Item['target']> = [
      { kind: 'show', answer: 1000, rods: 1 },
      { kind: 'show', answer: -1, rods: 1 },
      { kind: 'show', answer: 1.5, rods: 1 },
      { kind: 'show', answer: '7', rods: 1 },
      { kind: 'show', answer: 7, rods: 0 },
      { kind: 'show', answer: 7, rods: 4 },
      { kind: 'show', answer: 7 },
      { kind: 'divide', answer: 7, rods: 1 },
      { answer: 7, rods: 1 },
      { kind: 'show', answer: 7, rods: 1, start: 1000 },
      { kind: 'show', answer: 7, rods: 1, start: 'a' },
      { kind: 'add', answer: 7, rods: 1, operands: [1, 'b'] },
      { kind: 'add', answer: 7, rods: 1, operands: 3 },
      { kind: 'add', answer: 7, rods: 1, tags: [1] },
      { kind: 'complement', answer: 7, rods: 1, method: [2] },
    ];
    for (const t of bad) expect(readTarget(item(t))).toBeNull();
  });

  it('accepts every integer answer 0..999 and start 0..999 and rejects the rest', () => {
    fc.assert(
      fc.property(fc.integer({ min: -50, max: 1100 }), fc.integer({ min: -50, max: 1100 }), (answer, start) => {
        const r = readTarget(item({ kind: 'show', answer, start, rods: 3 }));
        const ok = answer >= 0 && answer <= 999 && start >= 0 && start <= 999;
        expect(r !== null).toBe(ok);
        if (r) expect([r.answer, r.start]).toEqual([answer, start]);
      }),
    );
  });
});
