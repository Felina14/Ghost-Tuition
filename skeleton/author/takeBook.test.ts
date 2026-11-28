import fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import { MAX_TAKES_PER_ITEM, SIGNER_LABEL_MAX_CHARS } from '../constants';
import { parseRecording } from '../recorder/parse';
import { serializeRecording } from '../recorder/serialize';
import type { Recording } from '../types/lesson';
import { deleteTake, EMPTY_BOOK, fileOf, nextFree, occupied, recordingOf, recordTake, setSigner, slotsOf, takeFileName, type TakeBook } from './takeBook';

/** A small recording that is different for each `x`. */
const rec = (x: number, meta?: Recording['meta']): Recording => ({ formatVersion: 1, frameRate: 20, mode: 'body', hasGap: false, frames: [{ t: 0, pose: [{ x, y: 0.5, z: 0 }] }, { t: 50, pose: [{ x: x + 1, y: 0.5, z: 0 }] }], ...(meta ? { meta } : {}) });

type Action =
  | { readonly kind: 'record'; readonly item: string; readonly x: number; readonly take: number | undefined }
  | { readonly kind: 'delete'; readonly item: string; readonly take: number }
  | { readonly kind: 'signer'; readonly item: string; readonly take: number; readonly label: string };
const item = fc.constantFrom('hello', 'thank-you');
const take = fc.integer({ min: 0, max: MAX_TAKES_PER_ITEM + 1 });
const action: fc.Arbitrary<Action> = fc.oneof(
  { weight: 4, arbitrary: fc.record({ kind: fc.constant('record' as const), item, x: fc.nat(1000), take: fc.option(take, { nil: undefined }) }) },
  { weight: 2, arbitrary: fc.record({ kind: fc.constant('delete' as const), item, take }) },
  { weight: 2, arbitrary: fc.record({ kind: fc.constant('signer' as const), item, take, label: fc.oneof(fc.constantFrom('', ' ', 'Volunteer', ' Teacher '), fc.string({ maxLength: SIGNER_LABEL_MAX_CHARS + 20 })) }) },
);

/** An independent model: a map from item to a map from take number to what is stored. */
type Model = Map<string, Map<number, { x: number; signer?: string }>>;
function step(model: Model, a: Action): { ok: boolean; take?: number } {
  const slots = model.get(a.item) ?? new Map<number, { x: number; signer?: string }>();
  const inRange = (n: number): boolean => Number.isInteger(n) && n >= 1 && n <= MAX_TAKES_PER_ITEM;
  if (a.kind === 'record') {
    let n = a.take;
    if (n === undefined) {
      for (let i = 1; i <= MAX_TAKES_PER_ITEM && n === undefined; i++) if (!slots.has(i)) n = i;
      if (n === undefined) return { ok: false };
    }
    if (!inRange(n)) return { ok: false };
    slots.set(n, { x: a.x });
    model.set(a.item, slots);
    return { ok: true, take: n };
  }
  if (a.kind === 'delete') {
    if (!inRange(a.take) || !slots.has(a.take)) return { ok: false };
    slots.delete(a.take);
    return { ok: true, take: a.take };
  }
  if (!inRange(a.take) || !slots.has(a.take)) return { ok: false };
  const label = a.label.trim();
  if (Array.from(label).length > SIGNER_LABEL_MAX_CHARS) return { ok: false };
  const cur = slots.get(a.take) as { x: number; signer?: string };
  slots.set(a.take, label.length > 0 ? { x: cur.x, signer: label } : { x: cur.x });
  return { ok: true, take: a.take };
}

function apply(book: TakeBook, a: Action) {
  return a.kind === 'record' ? recordTake(book, a.item, rec(a.x), a.take) : a.kind === 'delete' ? deleteTake(book, a.item, a.take) : setSigner(book, a.item, a.take, a.label);
}

describe('SP5: the Author_Mode take book (Req 5.7, 15.5)', () => {
  it('SP5 ✱: any sequence of record, re-record, delete and signer actions matches an independent model, with take numbers always from 1 to the maximum', () => {
    fc.assert(
      fc.property(fc.array(action, { maxLength: 40 }), (actions) => {
        let book: TakeBook = EMPTY_BOOK;
        const model: Model = new Map();
        for (const a of actions) {
          const before = book;
          const out = apply(book, a);
          const want = step(model, a);
          expect(out.ok).toBe(want.ok);
          if (out.ok) {
            book = out.book;
            expect(out.take).toBe(want.take);
          } else expect(book).toBe(before); // an error changes nothing, not even the object
          for (const name of ['hello', 'thank-you']) {
            const nums = occupied(book, name);
            expect(nums.every((n) => Number.isInteger(n) && n >= 1 && n <= MAX_TAKES_PER_ITEM)).toBe(true);
            expect(slotsOf(book, name)).toHaveLength(MAX_TAKES_PER_ITEM);
            const m = model.get(name) ?? new Map();
            expect(nums).toEqual([...m.keys()].sort((p, q) => p - q));
            for (const n of nums) {
              const r = recordingOf(book, name, n);
              expect(r?.frames[0]?.pose?.[0]?.x).toBe((m.get(n) as { x: number }).x);
              expect(r?.meta?.take).toBe(n);
              expect(r?.meta?.signer).toBe((m.get(n) as { signer?: string }).signer);
            }
          }
        }
      }),
    );
  });

  it('SP5: deleting one take never changes another take, nor another item', () => {
    fc.assert(
      fc.property(fc.array(action, { maxLength: 30 }), item, fc.integer({ min: 1, max: MAX_TAKES_PER_ITEM }), (actions, name, n) => {
        let book: TakeBook = EMPTY_BOOK;
        for (const a of actions) {
          const out = apply(book, a);
          if (out.ok) book = out.book;
        }
        const out = deleteTake(book, name, n);
        if (!out.ok) {
          expect(slotsOf(book, name)[n - 1] ?? null).toBeNull();
          return;
        }
        slotsOf(book, name).forEach((slot, i) => {
          if (i === n - 1) expect(slotsOf(out.book, name)[i]).toBeNull();
          else expect(slotsOf(out.book, name)[i]).toBe(slot); // the very same object: not copied, not touched
        });
        for (const other of Object.keys(book).filter((k) => k !== name)) expect(out.book[other]).toBe(book[other]);
      }),
    );
  });

  it('SP5: each saved take parses back equal to what was recorded, with its meta, and re-serialises to the same file', () => {
    fc.assert(
      fc.property(fc.array(action, { maxLength: 30 }), (actions) => {
        let book: TakeBook = EMPTY_BOOK;
        for (const a of actions) {
          const out = apply(book, a);
          if (out.ok) book = out.book;
        }
        for (const name of ['hello', 'thank-you']) {
          for (const n of occupied(book, name)) {
            const f = fileOf(book, name, n);
            const want = recordingOf(book, name, n);
            expect(f).not.toBeNull();
            const parsed = parseRecording(f?.text ?? '');
            expect(parsed.ok && parsed.recording).toEqual(want);
            expect(parsed.ok && serializeRecording(parsed.recording)).toBe(f?.text);
            expect(f?.fileName).toBe(`${name}-take${n}.json`);
          }
        }
      }),
    );
  });

  it('SP5: the files of one item have different names, and a take that is not there has no file', () => {
    fc.assert(
      fc.property(fc.array(action, { maxLength: 30 }), (actions) => {
        let book: TakeBook = EMPTY_BOOK;
        for (const a of actions) {
          const out = apply(book, a);
          if (out.ok) book = out.book;
        }
        const names = occupied(book, 'hello').map((n) => fileOf(book, 'hello', n)?.fileName);
        expect(new Set(names).size).toBe(names.length);
        for (let n = 1; n <= MAX_TAKES_PER_ITEM; n++) if (!occupied(book, 'hello').includes(n)) expect(fileOf(book, 'hello', n)).toBeNull();
        expect(fileOf(book, 'hello', 0)).toBeNull();
        expect(fileOf(book, 'hello', MAX_TAKES_PER_ITEM + 1)).toBeNull();
      }),
    );
  });

  it('records into the lowest free number, fills a gap left by a delete, and says so when all are used', () => {
    let book: TakeBook = EMPTY_BOOK;
    for (let i = 1; i <= MAX_TAKES_PER_ITEM; i++) {
      const r = recordTake(book, 'hello', rec(i));
      expect(r.ok && r.take).toBe(i);
      if (r.ok) book = r.book;
    }
    expect(nextFree(book, 'hello')).toBeNull();
    const full = recordTake(book, 'hello', rec(99));
    expect(full).toEqual({ ok: false, error: `All ${MAX_TAKES_PER_ITEM} takes of "hello" are used. Delete one, or record over one.` });
    const gap = deleteTake(book, 'hello', 3);
    if (!gap.ok) throw new Error('delete failed');
    expect(nextFree(gap.book, 'hello')).toBe(3);
    expect(recordTake(gap.book, 'hello', rec(99))).toMatchObject({ ok: true, take: 3 });
  });

  it('re-recording a take replaces it and drops its signer; the meta of a recording that is stored is dropped, and written again at save', () => {
    const a = recordTake(EMPTY_BOOK, 'hello', rec(1, { take: 4, signer: 'Someone' }));
    if (!a.ok) throw new Error('record failed');
    expect(recordingOf(a.book, 'hello', 1)?.meta).toEqual({ take: 1 });
    const b = setSigner(a.book, 'hello', 1, ' Volunteer ');
    if (!b.ok) throw new Error('signer failed');
    expect(recordingOf(b.book, 'hello', 1)?.meta).toEqual({ take: 1, signer: 'Volunteer' });
    const c = recordTake(b.book, 'hello', rec(2), 1);
    if (!c.ok) throw new Error('re-record failed');
    expect(recordingOf(c.book, 'hello', 1)?.meta).toEqual({ take: 1 });
    expect(recordingOf(c.book, 'hello', 1)?.frames[0]?.pose?.[0]?.x).toBe(2);
    // Clearing a label with empty text.
    const d = setSigner(b.book, 'hello', 1, '   ');
    expect(d.ok && recordingOf(d.book, 'hello', 1)?.meta).toEqual({ take: 1 });
  });

  it('names its errors: a take number out of range, an empty slot and a label that is too long', () => {
    expect(recordTake(EMPTY_BOOK, 'hello', rec(1), 6)).toMatchObject({ ok: false, error: 'Take numbers go from 1 to 5, not 6.' });
    expect(recordTake(EMPTY_BOOK, 'hello', rec(1), 0)).toMatchObject({ ok: false });
    expect(recordTake(EMPTY_BOOK, 'hello', rec(1), 1.5)).toMatchObject({ ok: false });
    expect(deleteTake(EMPTY_BOOK, 'hello', 2)).toEqual({ ok: false, error: 'Take 2 of "hello" has no recording.' });
    expect(setSigner(EMPTY_BOOK, 'hello', 1, 'x')).toEqual({ ok: false, error: 'Take 1 of "hello" has no recording.' });
    const a = recordTake(EMPTY_BOOK, 'hello', rec(1));
    if (!a.ok) throw new Error('record failed');
    expect(setSigner(a.book, 'hello', 1, 'x'.repeat(SIGNER_LABEL_MAX_CHARS + 1))).toMatchObject({ ok: false });
    expect(setSigner(a.book, 'hello', 1, 'x'.repeat(SIGNER_LABEL_MAX_CHARS))).toMatchObject({ ok: true });
  });

  it('names a take file from the item the way a single recording is named, with the take number', () => {
    expect(takeFileName('hello', 2)).toBe('hello-take2.json');
    expect(takeFileName('Thank You', 5)).toBe('thank-you-take5.json');
  });
});
