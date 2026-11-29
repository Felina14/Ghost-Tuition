// @vitest-environment jsdom
import fc from 'fast-check';
import { afterEach, describe, expect, it } from 'vitest';
import type { ReadoutSpec } from '../types/lesson';
import { indicatorStates, READOUT_DOWN, READOUT_MARK_TEXT, READOUT_UP, renderReadout } from './readout';

// G4: the live readout. Fixtures use made-up rows.

afterEach(() => void (document.body.innerHTML = ''));

const spec: ReadoutSpec = {
  title: 'Things',
  rows: [
    { id: 'r1', label: 'First thing', part: 'first part' },
    { id: 'r2', label: 'Second thing', part: 'second part' },
    { id: 'r3', label: 'Third thing', part: 'third part' },
  ],
};

function mount() {
  const root = document.createElement('div');
  document.body.append(root);
  const view = renderReadout(document, root, spec);
  const row = (id: string): HTMLElement => root.querySelector(`.bones-readout-row[data-id="${id}"]`) as HTMLElement;
  return { root, view, row, live: () => root.querySelector('.bones-readout-live')?.textContent ?? '' };
}

describe('indicatorStates', () => {
  it('is on only for a row the Interpreter said true for, and off for everything else, including no data', () => {
    fc.assert(
      fc.property(fc.option(fc.dictionary(fc.constantFrom('r1', 'r2', 'r3', 'zz'), fc.oneof(fc.boolean(), fc.integer(), fc.string(), fc.constant(null))), { nil: null }), (raw) => {
        const states = indicatorStates(spec.rows, raw);
        expect(Object.keys(states)).toEqual(['r1', 'r2', 'r3']);
        for (const r of spec.rows) expect(states[r.id]).toBe(raw !== null && raw[r.id] === true);
      }),
    );
  });
});

describe('the readout (Req 13.4, 13.5, 14.4, 15.2)', () => {
  it('has a named group, one row per indicator with its label, a shape and the word "up", and an empty live line', () => {
    const t = mount();
    expect(t.root.querySelector('[role="group"]')?.getAttribute('aria-labelledby')).toBe(t.root.querySelector('.bones-readout-title')?.id);
    expect(t.root.querySelector('.bones-readout-title')?.textContent).toBe('Things');
    for (const r of spec.rows) {
      const row = t.row(r.id);
      expect(row.querySelector('.bones-readout-label')?.textContent).toBe(r.label);
      expect(row.querySelector('.bones-readout-word')?.textContent).toBe(READOUT_UP);
      expect(row.querySelector('svg')).not.toBeNull();
      expect(row.dataset['down']).toBe('false');
    }
    expect(t.live()).toBe('');
  });

  it('shows a row as down with the word "down" and a filled state, and as up again, and says only what changed, politely', () => {
    const t = mount();
    t.view.update({ states: { r1: true }, mistakePart: null });
    expect(t.row('r1').querySelector('.bones-readout-word')?.textContent).toBe(READOUT_DOWN);
    expect(t.row('r1').dataset['down']).toBe('true');
    expect(t.row('r2').dataset['down']).toBe('false');
    expect(t.live()).toBe('First thing down');
    t.view.update({ states: { r1: true, r3: true }, mistakePart: null });
    expect(t.live()).toBe('Third thing down');
    t.view.update({ states: {}, mistakePart: null });
    expect(t.live()).toBe('First thing up. Third thing up');
    t.view.update({ states: {}, mistakePart: null });
    expect(t.live()).toBe('First thing up. Third thing up'); // no change, no new line
    const live = t.root.querySelector('.bones-readout-live') as HTMLElement;
    expect(live.getAttribute('role')).toBe('status');
    expect(live.getAttribute('aria-live')).toBe('polite');
  });

  it('says nothing when it is first drawn, and says what changed from the all-up start', () => {
    const t = mount();
    expect(t.live()).toBe('');
    t.view.update({ states: { r2: true }, mistakePart: null });
    expect(t.live()).toBe('Second thing down');
  });

  it('shows every row as up for no data, for junk and for an Interpreter that gives nothing', () => {
    const t = mount();
    t.view.update({ states: { r1: true, r2: true }, mistakePart: null });
    t.view.update({ states: null, mistakePart: null });
    expect(t.view.shown()).toEqual({ r1: false, r2: false, r3: false });
    t.view.update({ states: { r1: 'yes', r2: 1 }, mistakePart: null });
    expect(t.view.shown()).toEqual({ r1: false, r2: false, r3: false });
  });

  it('outlines and labels the row a mistake points at, with text, and only that row', () => {
    const t = mount();
    t.view.update({ states: {}, mistakePart: 'Second Part' });
    expect(t.row('r2').dataset['marked']).toBe('true');
    expect(t.row('r2').querySelector('.bones-readout-mark')?.hasAttribute('hidden')).toBe(false);
    expect(t.row('r2').querySelector('.bones-readout-mark-text')?.textContent).toBe(READOUT_MARK_TEXT);
    expect(t.row('r1').dataset['marked']).toBe('false');
    expect(t.row('r1').querySelector('.bones-readout-mark')?.hasAttribute('hidden')).toBe(true);
    t.view.update({ states: {}, mistakePart: 'nothing like it' });
    expect([...t.root.querySelectorAll('.bones-readout-row')].every((r) => (r as HTMLElement).dataset['marked'] === 'false')).toBe(true);
  });

  it('for any sequence of states the rows show exactly the latest state, and the live line names exactly the rows that changed in the last update', () => {
    const arb = fc.array(fc.dictionary(fc.constantFrom('r1', 'r2', 'r3'), fc.boolean()), { minLength: 1, maxLength: 12 });
    fc.assert(
      fc.property(arb, (sequence) => {
        document.body.innerHTML = '';
        const t = mount();
        let before = indicatorStates(spec.rows, null);
        let line = '';
        sequence.forEach((states) => {
          t.view.update({ states, mistakePart: null });
          const after = indicatorStates(spec.rows, states);
          const changed = spec.rows.filter((r) => after[r.id] !== before[r.id]).map((r) => `${r.label} ${after[r.id] ? READOUT_DOWN : READOUT_UP}`);
          if (changed.length > 0) line = changed.join('. ');
          for (const r of spec.rows) expect(t.row(r.id).dataset['down']).toBe(String(after[r.id]));
          expect(t.live()).toBe(line);
          before = after;
        });
      }),
    );
  });

  it('removes itself on destroy', () => {
    const t = mount();
    t.view.destroy();
    expect(t.root.querySelector('.bones-readout')).toBeNull();
  });
});
