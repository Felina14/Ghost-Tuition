import fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import { highlightFor, type PartRef } from './partMatch';

// P25: the highlight matches the `part` text exactly (ignoring case and the spaces at the ends) and nothing else. Fixtures use made-up parts.

const parts: PartRef[] = [
  { id: 's1', part: 'first part' },
  { id: 's2', part: 'Second Part' },
  { id: 's3', part: 'first part' },
  { id: 's4', part: 'first part extra' },
];

describe('P25: mistake highlight matching (Req 13.5, 15.2)', () => {
  it('returns every id whose part equals the body part, in order, ignoring case and end spaces', () => {
    expect(highlightFor('first part', parts)).toEqual(['s1', 's3']);
    expect(highlightFor('  FIRST PART ', parts)).toEqual(['s1', 's3']);
    expect(highlightFor('second part', parts)).toEqual(['s2']);
  });

  it('does not match a part that is longer, shorter or only similar', () => {
    for (const near of ['first', 'part', 'first part extra things', 'first  part', 'firstpart', 'first-part']) expect(highlightFor(near, parts), near).toEqual(near === 'first part extra' ? ['s4'] : []);
    expect(highlightFor('first part extra', parts)).toEqual(['s4']);
  });

  it('matches nothing, and never throws, for a body part that is empty or not text', () => {
    for (const v of ['', '   ', null, undefined, 5, {}, [], true]) expect(highlightFor(v, parts)).toEqual([]);
    expect(highlightFor('first part', [])).toEqual([]);
    expect(highlightFor('first part', [{ id: 'x', part: undefined as unknown as string }])).toEqual([]);
  });

  it('for any body part and any parts: every id returned has an equal part, and every part with an equal part is returned', () => {
    const text = fc.string({ maxLength: 8 });
    fc.assert(
      fc.property(text, fc.array(fc.record({ id: fc.uuid(), part: text }), { maxLength: 8 }), (body, list) => {
        const got = highlightFor(body, list);
        const wanted = list.filter((p) => body.trim().length > 0 && p.part.trim().toLowerCase() === body.trim().toLowerCase()).map((p) => p.id);
        expect(got).toEqual(wanted);
      }),
    );
  });

  it('does not change the parts it is given', () => {
    const frozen = Object.freeze(parts.map((p) => Object.freeze({ ...p })));
    expect(highlightFor('first part', frozen)).toEqual(['s1', 's3']);
  });
});
