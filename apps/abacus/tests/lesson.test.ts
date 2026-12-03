import { readFileSync } from 'node:fs';
import fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import type { Item, JsonObject } from '../../../skeleton/index';
import { applyMove, stateOf, valueOf } from '../soroban';
import { readTarget } from '../target';
import type { BeadMove, BeadState } from '../types';

interface Manifest {
  readonly id: string;
  readonly levels: Array<{ readonly id: string; items: string[] }>;
  readonly items: ReadonlyArray<Item & { readonly demo?: readonly string[] }>;
  readonly [key: string]: unknown;
}

const load = (): Manifest => JSON.parse(readFileSync(new URL('../lesson.json', import.meta.url), 'utf8')) as Manifest;
const manifest = load();

// ---- Independent evaluator (A11) -----------------------------------------------------------------------------------
// Written from the rules of the soroban, not from the App's modules: a decimal digit is `upper` (5) plus `lower` (0 to 4) beads.

const digitOf = (n: number, place: number): number => Math.floor(n / 10 ** place) % 10;

/** Can digit `d` be added to a rod showing `v` using only direct moves (no complement)? */
function directAdd(v: number, d: number): boolean {
  const [vu, vl, du, dl] = [v >= 5, v % 5, d >= 5, d % 5];
  return v + d <= 9 && !(du && vu) && vl + dl <= 4;
}
/** Can digit `d` be taken from a rod showing `v` using only direct moves? */
function directSub(v: number, d: number): boolean {
  const [vu, vl, du, dl] = [v >= 5, v % 5, d >= 5, d % 5];
  return d <= v && !(du && !vu) && dl <= vl;
}
/** True when the whole operation is direct on every rod and never leaves 0..99 (two rods). */
function directOperation(kind: string, a: number, b: number, places: number): boolean {
  for (let p = 0; p < places; p++) {
    const v = digitOf(a, p);
    const d = digitOf(b, p);
    if (d === 0) continue;
    if (kind === 'add' ? !directAdd(v, d) : !directSub(v, d)) return false;
  }
  const result = kind === 'add' ? a + b : a - b;
  return a >= 0 && a <= 99 && b >= 0 && b <= 99 && result >= 0 && result <= 99;
}
/** A five complement on one rod: adding b (1 to 4) to a (0 to 4) when there are not enough bottom beads, with a result of at most 9. */
const isFiveComplement = (a: number, b: number): boolean => a >= 0 && a <= 4 && b >= 1 && b <= 4 && a + b > 4 && a + b <= 9;

function targetOf(it: Item): JsonObject {
  return (it.target ?? {}) as JsonObject;
}

/** Every rule of requirements 10 to 12 and 20.12 that the file must meet. An empty list means the manifest is good. */
function problems(m: Manifest): string[] {
  const out: string[] = [];
  const ids = m.items.map((i) => i.id);
  if (new Set(ids).size !== ids.length) out.push('duplicate item id');
  for (const id of ids) if (m.levels.filter((l) => l.items.includes(id)).length !== 1) out.push(`item ${id} is not in exactly one level`);
  for (const l of m.levels) for (const id of l.items) if (!ids.includes(id)) out.push(`level ${l.id} names unknown item ${id}`);
  const byId = new Map(m.items.map((i) => [i.id, i]));
  const [l1, l2, l3] = m.levels;
  if (m.levels.length !== 3 || !l1 || !l2 || !l3) return [...out, 'there must be three levels'];

  for (const it of m.items) {
    const t = readTarget(it);
    if (t === null) {
      out.push(`item ${it.id} has an invalid target`);
      continue;
    }
    if (JSON.stringify(it.pass) !== JSON.stringify({ consecutiveCorrect: 2 })) out.push(`item ${it.id} pass is not 2 in a row`);
    if (!Array.isArray(it.demo) || it.demo.length === 0 || !it.demo.every((s) => typeof s === 'string' && s.length > 0)) out.push(`item ${it.id} has no demo steps`);
    if ('recording' in it || 'citation' in it) out.push(`item ${it.id} has a recording or citation`);
    if (t.kind !== 'show' && t.operands.length === 2) {
      const [a, b] = t.operands as [number, number];
      if (t.answer !== (t.kind === 'subtract' ? a - b : a + b)) out.push(`item ${it.id} answer is not its operation`);
      if (t.start !== a) out.push(`item ${it.id} does not start at its first operand`);
    }
  }

  // Level 1
  const expectedOrder = [1, 2, 3, 4, 5, 6, 7, 8, 9, 0].map((n) => `digit-${n}`);
  if (JSON.stringify(l1.items) !== JSON.stringify(expectedOrder)) out.push('level 1 is not digit-1 to digit-9 then digit-0');
  for (const id of l1.items) {
    const t = readTarget(byId.get(id) as Item);
    const n = Number(id.replace('digit-', ''));
    if (!t || t.kind !== 'show' || t.rods !== 1 || t.answer !== n || t.start !== (n === 0 ? 7 : 0)) out.push(`level 1 item ${id} is wrong`);
  }
  // Level 2
  if (l2.items.length !== 12) out.push('level 2 must have twelve items');
  const kinds = l2.items.map((id) => readTarget(byId.get(id) as Item)?.kind);
  if (kinds.filter((k) => k === 'add').length !== 6 || kinds.filter((k) => k === 'subtract').length !== 6) out.push('level 2 must have six additions and six subtractions');
  for (const id of l2.items) {
    const t = readTarget(byId.get(id) as Item);
    if (!t || (t.kind !== 'add' && t.kind !== 'subtract') || t.rods !== 2) {
      out.push(`level 2 item ${id} is wrong`);
      continue;
    }
    if (!t.tags.includes('direct')) out.push(`level 2 item ${id} is not tagged direct`);
    const [a, b] = t.operands as [number, number];
    if (!directOperation(t.kind, a, b, 2)) out.push(`level 2 item ${id} is not direct or leaves 0..99`);
  }
  // Level 3
  if (l3.items.length < 1 || l3.items.length > 8) out.push('level 3 must have 1 to 8 items');
  for (const id of l3.items) {
    const t = readTarget(byId.get(id) as Item);
    if (!t || t.kind !== 'complement' || t.rods !== 1 || t.operands.length !== 2) {
      out.push(`level 3 item ${id} is wrong`);
      continue;
    }
    const [a, b] = t.operands as [number, number];
    if (!isFiveComplement(a, b)) out.push(`level 3 item ${id} is not a five complement within one digit`);
    const c = 5 - b;
    if (!t.method || t.method.length !== 2 || !t.method[0]?.includes('+5') || !t.method[1]?.includes(`-${c}`)) out.push(`level 3 item ${id} method is wrong`);
  }
  return out;
}

describe('lesson.json header (Req 1.2 to 1.6)', () => {
  it('has the fields of the design, in the shapes the Skeleton reads', () => {
    expect(manifest['id']).toBe('abacus');
    expect(manifest['title']).toBe('Phantom Abacus');
    expect(manifest['icon']).toBe('counters');
    expect(manifest['coach']).toBe('bones');
    expect(manifest['order']).toBe(1);
    expect(manifest['featured']).toBe(true);
    expect('practiceTest' in manifest).toBe(false); // the practice-test switch is the App's own code (`?test=1`), not a manifest field
    expect(manifest['inputs']).toEqual(['touch']); // lean-skeleton P66: no voice input
    // No camera (lean-skeleton P66): no landmarkers, mode, hands, pen hand, zones or Air mode.
    for (const k of ['landmarkers', 'normalisation', 'requiredHands', 'penHand', 'zones', 'airOptIn']) expect(k in manifest, k).toBe(false);
    expect(manifest['supportLevels']).toEqual(['visible', 'faded', 'outline', 'invisible']);
    const audience = manifest['audience'] as string;
    expect(Array.from(audience).length).toBeGreaterThanOrEqual(1);
    expect(Array.from(audience).length).toBeLessThanOrEqual(40);
    // The card says it once, as the first lesson note (first-run-fixes), and not in the description.
    expect((manifest['lessonNotes'] as string[])[0]).toBe('A practice companion, not a replacement for teachers.');
    expect(String(manifest['description']).toLowerCase()).not.toMatch(/practice companion/);
  });

  it('declares no speech language (lean-skeleton 4.1: no voice)', () => {
    expect('speechLanguages' in manifest).toBe(false);
  });

  it('needs no citation and carries no recording', () => {
    expect('requiresCitation' in manifest).toBe(false);
    for (const it of manifest.items) {
      expect('recording' in it).toBe(false);
      expect('citation' in it).toBe(false);
    }
  });
});

describe('A11: the lesson content (Req 1.5, 10.1, 10.3, 11.3, 11.4, 12.3, 20.12)', () => {
  it('meets every rule of levels 1 to 3', () => {
    expect(problems(manifest)).toEqual([]);
  });

  it('has the sizes and order the requirements give', () => {
    expect(manifest.levels.map((l) => [l.id, l.items.length])).toEqual([['digits', 10], ['add-sub', 12], ['five-complement', 6]]);
    expect(manifest.levels[0]?.items).toEqual(['digit-1', 'digit-2', 'digit-3', 'digit-4', 'digit-5', 'digit-6', 'digit-7', 'digit-8', 'digit-9', 'digit-0']);
    expect(manifest.items).toHaveLength(28);
  });

  it('puts every item in exactly one level, once', () => {
    const all = manifest.levels.flatMap((l) => l.items);
    expect(all).toHaveLength(manifest.items.length);
    expect(new Set(all).size).toBe(all.length);
  });

  it('gives every item an answer equal to its operation, by an independent evaluator', () => {
    fc.assert(
      fc.property(fc.constantFrom(...manifest.items), (it) => {
        const t = readTarget(it);
        expect(t).not.toBeNull();
        if (!t) return;
        if (t.kind === 'show') expect(t.answer).toBe(it.id === 'digit-0' ? 0 : Number(it.id.replace('digit-', '')));
        else {
          const [a, b] = t.operands as [number, number];
          expect(t.answer).toBe(t.kind === 'subtract' ? a - b : a + b);
          expect(it.label).toBe(`${a} ${t.kind === 'subtract' ? '-' : '+'} ${b}`);
        }
      }),
    );
  });

  it('has only direct problems in level 2, within 0..99, checked per digit', () => {
    for (const id of manifest.levels[1]!.items) {
      const t = readTarget(manifest.items.find((i) => i.id === id)!)!;
      const [a, b] = t.operands as [number, number];
      expect(directOperation(t.kind, a, b, 2), id).toBe(true);
      for (const n of [a, b, t.start, t.answer]) {
        expect(n).toBeGreaterThanOrEqual(0);
        expect(n).toBeLessThanOrEqual(99);
      }
      expect(t.tags).toContain('direct');
    }
  });

  it('reaches every answer from its start with legal bead moves, and level 3 really needs the complement', () => {
    const move = (rod: 0 | 1 | 2, bead: 'upper' | 'lower', direction: 'set' | 'remove', count: number): BeadMove => ({ rod, bead, direction, count });
    for (const it of manifest.items) {
      const t = readTarget(it)!;
      let s: BeadState = stateOf(t.start);
      const apply = (m: BeadMove): void => {
        const r = applyMove(s, m);
        expect(r.ok, `${it.id}: ${JSON.stringify(m)}`).toBe(true);
        s = r.state;
      };
      if (t.kind === 'show') {
        // Show the digit on rod 0 from `start`: clear it first when it is not empty, then set it.
        const from = s[0];
        if (from.upper === 1) apply(move(0, 'upper', 'remove', 1));
        if (from.lower > 0) apply(move(0, 'lower', 'remove', from.lower));
        if (t.answer >= 5) apply(move(0, 'upper', 'set', 1));
        if (t.answer % 5 > 0) apply(move(0, 'lower', 'set', t.answer % 5));
      } else if (t.kind === 'complement') {
        const [a, b] = t.operands as [number, number];
        // The direct move is not possible: there are not enough bottom beads.
        expect(applyMove(stateOf(a), move(0, 'lower', 'set', b)).ok, `${it.id} direct set`).toBe(false);
        apply(move(0, 'upper', 'set', 1));
        apply(move(0, 'lower', 'remove', 5 - b));
      } else {
        const [, b] = t.operands as [number, number];
        for (const rod of [1, 0] as const) {
          const d = digitOf(b, rod);
          const dir = t.kind === 'add' ? 'set' : 'remove';
          if (d >= 5) apply(move(rod, 'upper', dir, 1));
          if (d % 5 > 0) apply(move(rod, 'lower', dir, d % 5));
        }
      }
      expect(valueOf(s), it.id).toBe(t.answer);
    }
  });

  it('keeps the demo steps in plain words, with the finger named for every move', () => {
    for (const it of manifest.items) {
      const steps = it.demo ?? [];
      expect(steps.length, it.id).toBeGreaterThan(0);
      for (const s of steps) expect(s.length, `${it.id}: ${s}`).toBeLessThanOrEqual(120);
      for (const s of steps.filter((x) => /^(Push|Pull)\b/.test(x))) expect(s, `${it.id}: ${s}`).toMatch(/\b(thumb|index finger)\b/);
      // The right finger for the move named: pushing bottom beads up uses the thumb, everything else uses the index finger.
      for (const s of steps.filter((x) => /^Push \d bottom beads? up/.test(x))) expect(s).toContain('thumb');
      for (const s of steps.filter((x) => /^Pull/.test(x) || /top bead/.test(x))) expect(s).toContain('index finger');
    }
  });

  it('keeps level 1 on one rod, with only digit-0 starting off the empty rod', () => {
    for (const id of manifest.levels[0]!.items) {
      const t = readTarget(manifest.items.find((i) => i.id === id)!)!;
      expect(t.rods).toBe(1);
      expect(t.start).toBe(id === 'digit-0' ? 7 : 0);
    }
  });

  it('fails when the content is damaged: a wrong answer, a shared item, a non-direct problem, a ninth complement, a changed order', () => {
    const clone = (): Manifest => structuredClone(manifest);
    const mutations: ReadonlyArray<(m: Manifest) => void> = [
      (m) => ((m.items[11]!.target as { answer: number }).answer += 1),
      (m) => m.levels[1]!.items.push(m.levels[0]!.items[0]!),
      (m) => {
        const t = m.items.find((i) => i.id === 'p-11-plus-22')!.target as { operands: number[]; answer: number };
        t.operands = [11, 29];
        t.answer = 40;
      },
      (m) => {
        // 86 - 37 needs a borrow on the ones rod (6 - 7), so it is not a direct move.
        const t = m.items.find((i) => i.id === 'p-86-minus-31')!.target as { operands: number[]; answer: number };
        t.operands = [86, 37];
        t.answer = 49;
      },
      (m) => m.levels[2]!.items.push('digit-5', 'digit-6', 'digit-7'),
      (m) => m.levels[0]!.items.reverse(),
      (m) => ((m.items[0] as { demo?: string[] }).demo = []),
      (m) => ((m.items[3] as { pass: unknown }).pass = { consecutiveCorrect: 3 }),
      (m) => {
        const t = m.items.find((i) => i.id === 'c-3-plus-4')!.target as { operands: number[]; answer: number };
        t.operands = [1, 3];
        t.answer = 4;
      },
      (m) => ((m.items[10]!.target as { rods: number }).rods = 3),
      (m) => ((m.items[5] as { id: string }).id = 'digit-1'),
      (m) => (m.items[12]!.target as { tags: string[] }).tags.pop(),
    ];
    fc.assert(
      fc.property(fc.integer({ min: 0, max: mutations.length - 1 }), (k) => {
        const m = clone();
        mutations[k]!(m);
        expect(problems(m).length).toBeGreaterThan(0);
      }),
    );
    for (let k = 0; k < mutations.length; k++) {
      const m = clone();
      mutations[k]!(m);
      expect(problems(m).length, `mutation ${k}`).toBeGreaterThan(0);
    }
  });

  it('the independent evaluator agrees with the soroban on single-digit moves', () => {
    for (let v = 0; v <= 9; v++)
      for (let d = 1; d <= 9; d++) {
        const lowerSet = applyMove(stateOf(v), { rod: 0, bead: 'lower', direction: 'set', count: d % 5 || 1 });
        const viaMoves = (() => {
          let s = stateOf(v);
          if (d >= 5) {
            const r = applyMove(s, { rod: 0, bead: 'upper', direction: 'set', count: 1 });
            if (!r.ok) return false;
            s = r.state;
          }
          if (d % 5 > 0) {
            const r = applyMove(s, { rod: 0, bead: 'lower', direction: 'set', count: d % 5 });
            if (!r.ok) return false;
          }
          return true;
        })();
        expect(directAdd(v, d), `add ${d} to ${v}`).toBe(viaMoves);
        void lowerSet;
      }
  });
});
