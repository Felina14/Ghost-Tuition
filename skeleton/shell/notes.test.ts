import fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import { PLAYBACK_SPEED_MAX, PLAYBACK_SPEED_MIN } from '../constants';
import { initialLessonState } from '../lesson/engine';
import { lessonControlsModel } from '../session/controls';
import type { SessionView } from '../session/controller';
import type { Item, LessonManifest, Recording } from '../types/lesson';
import { citationLine, demoSpeedFor, itemNoticeRows, lessonNoteRows, pickerOptions, unavailableRows } from './notes';

// SP6 (pure parts): the words and numbers the lesson screen shows about takes, notes, citations and unavailable levels. Generic fixtures, made-up ids.
const base = (over: Partial<LessonManifest> = {}): LessonManifest => ({
  id: 'demo', title: 't', description: 'd', order: 1, landmarkers: ['pose'], normalisation: 'body', supportLevels: ['slow', 'normal'],
  items: [{ id: 'a', label: 'a', recordings: ['r/1.json', 'r/2.json', 'r/3.json'], pass: { consecutiveCorrect: 1 } }], levels: [{ id: 'L1', items: ['a'] }], ...over,
});
const rec = (meta?: Recording['meta']): Recording => ({ formatVersion: 1, frameRate: 20, mode: 'body', hasGap: false, frames: [{ t: 0, pose: [{ x: 0, y: 0, z: 0 }] }], ...(meta ? { meta } : {}) });

describe('SP6: the take picker lists exactly the takes that loaded', () => {
  it('lists each loaded take by its number in the manifest, with the signer when the file has one', () => {
    const opts = pickerOptions([rec(), rec({ signer: 'Volunteer' }), rec()], [0, 1, 2]);
    expect(opts).toEqual([{ value: 0, label: 'Take 1' }, { value: 1, label: 'Take 2 (Volunteer)' }, { value: 2, label: 'Take 3' }]);
  });

  it('a take that failed to load is not offered and its number is not reused', () => {
    expect(pickerOptions([rec(), rec()], [0, 2]).map((o) => o.label)).toEqual(['Take 1', 'Take 3']);
  });

  it('SP6 property: one option for every loaded take, in order, with values 0..n-1 and unique labels', () => {
    fc.assert(
      fc.property(fc.uniqueArray(fc.integer({ min: 0, max: 4 }), { maxLength: 5 }).map((a) => [...a].sort((x, y) => x - y)), (index) => {
        const takes = index.map(() => rec());
        const opts = pickerOptions(takes, index);
        expect(opts).toHaveLength(takes.length);
        expect(opts.map((o) => o.value)).toEqual(takes.map((_t, i) => i));
        expect(new Set(opts.map((o) => o.label)).size).toBe(opts.length);
        expect(opts.map((o) => o.label)).toEqual(index.map((i) => `Take ${i + 1}`));
      }),
    );
  });
});

describe('SP6: the demonstration speed follows the support level, inside the Player\'s range', () => {
  it('is the manifest\'s speed for the level, and 1 for a level it does not list', () => {
    const m = base({ demoSpeeds: { slow: 0.5 } });
    expect(demoSpeedFor(m, 0)).toBe(0.5);
    expect(demoSpeedFor(m, 1)).toBe(1);
    expect(demoSpeedFor(base(), 0)).toBe(1);
    expect(demoSpeedFor(m, 7)).toBe(1);
  });

  it('SP6 property: always equals the listed speed clamped to [PLAYBACK_SPEED_MIN, PLAYBACK_SPEED_MAX]', () => {
    fc.assert(
      fc.property(fc.double({ min: -50, max: 50, noNaN: true }), fc.integer({ min: 0, max: 1 }), (speed, level) => {
        const m = base({ demoSpeeds: { slow: speed, normal: speed } });
        const got = demoSpeedFor(m, level);
        expect(got).toBe(Math.max(PLAYBACK_SPEED_MIN, Math.min(speed, PLAYBACK_SPEED_MAX)));
        expect(got >= PLAYBACK_SPEED_MIN && got <= PLAYBACK_SPEED_MAX).toBe(true);
      }),
    );
  });
});

describe('SP6: notes, notices, citations and unavailable levels are icon plus text', () => {
  it('gives each lesson note, item notice and unavailable level a row with an icon and its words', () => {
    const m = base({
      lessonNotes: ['First note.', 'Second note.'],
      levels: [{ id: 'L1', items: ['a'] }, { id: 'L2', items: ['a'], unavailable: 'Not yet available: waiting' }],
      items: [{ id: 'a', label: 'a', recordings: [], notices: [{ icon: 'warning', text: 'Not yet checked' }], pass: { consecutiveCorrect: 1 } }],
    });
    expect(lessonNoteRows(m)).toEqual([{ icon: 'spark', text: 'First note.' }, { icon: 'spark', text: 'Second note.' }]);
    expect(itemNoticeRows(m.items[0])).toEqual([{ icon: 'warning', text: 'Not yet checked' }]);
    expect(unavailableRows(m)).toEqual([{ icon: 'hourglass', text: 'L2: Not yet available: waiting' }]);
    for (const row of [...lessonNoteRows(m), ...itemNoticeRows(m.items[0]), ...unavailableRows(m)]) expect(row.icon.length > 0 && row.text.length > 0).toBe(true);
  });

  it('has no rows when the manifest has none', () => {
    expect(lessonNoteRows(base())).toEqual([]);
    expect(itemNoticeRows(null)).toEqual([]);
    expect(itemNoticeRows(base().items[0])).toEqual([]);
    expect(unavailableRows(base())).toEqual([]);
  });

  it('shows the citation as a line of visible text, with a link only for a web address', () => {
    const item = (citation: Item['citation']): Item => ({ id: 'a', label: 'a', ...(citation ? { citation } : {}), pass: { consecutiveCorrect: 1 } });
    expect(citationLine(item({ source: 'A dictionary', url: 'https://example.org/e', variant: 'form 1' }))).toEqual({ text: 'Source: A dictionary (form 1)', href: 'https://example.org/e' });
    expect(citationLine(item({ source: 'A dictionary' }))).toEqual({ text: 'Source: A dictionary' });
    expect(citationLine(item({ source: 'A dictionary', url: 'javascript:alert(1)' }))).toEqual({ text: 'Source: A dictionary, entry: javascript:alert(1)' });
    expect(citationLine(item({ source: 'A dictionary', url: 'page 12' }))?.href).toBeUndefined();
    expect(citationLine(item(undefined))).toBeNull();
    expect(citationLine(null)).toBeNull();
  });

  it('SP6 property: a link is made only for an http or https address', () => {
    fc.assert(
      fc.property(fc.string({ maxLength: 40 }), (url) => {
        const line = citationLine({ id: 'a', label: 'a', citation: { source: 's', url }, pass: { consecutiveCorrect: 1 } });
        if (line?.href !== undefined) expect(/^https?:\/\//i.test(line.href)).toBe(true);
        expect(line?.text.length).toBeGreaterThan(0);
      }),
    );
  });
});

describe('SP6: the demonstration controls are available in every session state', () => {
  const m = base();
  const item = m.items[0] as Item;
  const view = (over: Partial<SessionView>): SessionView => ({ lesson: initialLessonState(m), currentItem: item, started: true, paused: false, attemptInProgress: false, hasResult: false, canStart: true, notice: null, ...over });

  it('SP6 property: for any combination of started, paused, in progress, result and notice, an item with takes has its demonstration', () => {
    fc.assert(
      fc.property(fc.boolean(), fc.boolean(), fc.boolean(), fc.boolean(), fc.boolean(), (started, paused, attemptInProgress, hasResult, canStart) => {
        const model = lessonControlsModel(view({ started, paused, attemptInProgress, hasResult, canStart }), true);
        expect(model.demo.available).toBe(true);
        expect(model.demo.speeds.map((s) => s.value)).toContain(PLAYBACK_SPEED_MIN);
      }),
    );
  });

  it('an item with an empty list of takes has none, and a single recording still has one', () => {
    expect(lessonControlsModel(view({ currentItem: { ...item, recordings: [] } }), true).demo.available).toBe(false);
    expect(lessonControlsModel(view({ currentItem: { id: 'b', label: 'b', recording: 'r/b.json', pass: { consecutiveCorrect: 1 } } }), true).demo.available).toBe(true);
  });
});
