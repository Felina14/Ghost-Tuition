import { readFileSync } from 'node:fs';
import fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import { MAX_TAKES_PER_ITEM, parseManifest, printManifest } from '../../../skeleton/index';
import type { LessonManifest } from '../../../skeleton/index';
import { SLOW_MOTION_SPEED } from '../constants';

type Doc = Record<string, any>;
const text = readFileSync(new URL('../lesson.json', import.meta.url), 'utf8');
const doc = (): Doc => JSON.parse(text) as Doc;

/** The sentences that every surface must carry word for word (Req 13.1, 13.2). */
/** The one line the home card shows, as the first lesson note (first-run-fixes): the disclaimer and the scope in one sentence pair. The description does not repeat it. */
const PRACTICE_COMPANION = 'A practice companion, not a replacement for Deaf teachers. Checks single signs only.';
const SINGLE_SIGNS = 'Bones Sign checks single signs: handshape, location, movement and face. It does not understand sentences or grammar.';

const SIGNS = ['hello', 'thank-you', 'please', 'yes', 'no', 'eat', 'drink', 'more', 'help', 'sorry', 'friend', 'good'];
const LEARN = ['hello', 'yes', 'no', 'good', 'thank-you', 'please', 'sorry', 'eat', 'drink', 'more', 'help', 'friend'];
const VOLUNTEER = ['hello', 'friend', 'help', 'thank-you', 'sorry', 'good', 'eat', 'drink'];

/** Takes that exist in the build. Empty today: no recording has been made, so every `recordings` list is empty. */
const ctx = (extra: readonly string[] = []) => ({ recordingPaths: new Set(extra) });
const parse = (d: unknown, paths: readonly string[] = []) => parseManifest(JSON.stringify(d), ctx(paths));

const itemsOf = (d: Doc): Doc[] => d['items'];
const signItems = (d: Doc): Doc[] => itemsOf(d).filter((i) => i['target']?.['kind'] === 'sign');
const askItems = (d: Doc): Doc[] => itemsOf(d).filter((i) => i['target']?.['kind'] === 'ask');

/** Everything wrong with the shape of the lesson, beyond what the Skeleton's parser checks. Empty for the shipped file. */
function shapeViolations(d: Doc): string[] {
  const out: string[] = [];
  const signs = signItems(d);
  if (JSON.stringify(signs.map((i) => i['id']).sort()) !== JSON.stringify([...SIGNS].sort())) out.push('the 12 sign ids');
  const ids = itemsOf(d).map((i) => i['id']);
  if (new Set(ids).size !== ids.length) out.push('repeated item id');
  const known = new Set(ids);
  for (const l of d['levels'] ?? []) for (const id of l['items']) if (!known.has(id)) out.push(`level ${l['id']} lists unknown ${id}`);
  const level = (id: string): string[] | undefined => (d['levels'] ?? []).find((l: Doc) => l['id'] === id)?.['items'];
  if (JSON.stringify(level('learn')) !== JSON.stringify(LEARN)) out.push('learn order');
  if (JSON.stringify(level('volunteer')) !== JSON.stringify(VOLUNTEER)) out.push('volunteer order');
  if (JSON.stringify(level('conversation')) !== JSON.stringify(LEARN.map((s) => `ask-${s}`))) out.push('conversation items');
  for (const i of itemsOf(d)) {
    const n = (i['recordings'] ?? []).length;
    if (!Array.isArray(i['recordings']) || n > MAX_TAKES_PER_ITEM) out.push(`${i['id']} recordings`);
    if (!i['citation']?.['source']) out.push(`${i['id']} citation`);
    if (JSON.stringify(i['pass']) !== JSON.stringify({ consecutiveCorrect: 2 })) out.push(`${i['id']} pass`);
  }
  for (const a of askItems(d)) {
    const s = signs.find((i) => i['id'] === a['target']['sign']);
    if (!s) out.push(`${a['id']} asks about an unknown sign`);
    else {
      if (JSON.stringify(a['recordings']) !== JSON.stringify(s['recordings'])) out.push(`${a['id']} recordings differ from ${s['id']}`);
      if (JSON.stringify(a['citation']) !== JSON.stringify(s['citation'])) out.push(`${a['id']} citation differs from ${s['id']}`);
    }
    if (a['prompt'] !== 'What did I say?') out.push(`${a['id']} prompt`);
  }
  if (d['practiceTest'] !== true) out.push('practiceTest');
  if (d['requiresCitation'] !== true) out.push('requiresCitation');
  if ('featured' in d) out.push('featured');
  if (d['initialSupport'] !== 'normal') out.push('initialSupport');
  if (JSON.stringify(d['demoSpeeds']) !== JSON.stringify({ 'slow-motion': SLOW_MOTION_SPEED, normal: 1 })) out.push('demoSpeeds');
  return out;
}

/** Violations of the disclaimer rules (P27). */
function disclaimerViolations(d: Doc): string[] {
  const out: string[] = [];
  if (/practice companion/i.test(String(d['description']))) out.push('description repeats the practice-companion sentence (the card says it once)');
  if (!(d['lessonNotes'] ?? []).includes(PRACTICE_COMPANION)) out.push('lessonNotes lacks the practice-companion sentence');
  if (!(d['lessonNotes'] ?? []).includes(SINGLE_SIGNS)) out.push('lessonNotes lacks the single-signs sentence');
  for (const i of itemsOf(d)) {
    const reviewed = i['target']?.['status'] === 'reviewed';
    const has = (i['notices'] ?? []).some((n: Doc) => n['text'] === 'Not yet reviewed by a signer' && typeof n['icon'] === 'string' && n['icon'].length > 0);
    // A sign is not reviewed (and shows the notice) until a person sets it; a question follows its sign, and is not reviewed on its own account.
    const status = i['target']?.['kind'] === 'ask' ? itemsOf(d).find((s) => s['id'] === i['target']['sign'])?.['target']?.['status'] : i['target']?.['status'];
    if (status !== 'reviewed' && !has) out.push(`${i['id']} lacks the notice`);
    if (status === 'reviewed' && has && !reviewed && i['target']?.['kind'] === 'sign') out.push(`${i['id']} keeps the notice`);
  }
  // No text outside the single-signs sentence mentions sentences, grammar or fluency, so nothing claims them.
  const strings: string[] = [];
  const collect = (v: unknown): void => {
    if (typeof v === 'string') strings.push(v);
    else if (Array.isArray(v)) v.forEach(collect);
    else if (v && typeof v === 'object') Object.values(v).forEach(collect);
  };
  collect({ ...d, lessonNotes: (d['lessonNotes'] ?? []).filter((n: string) => n !== SINGLE_SIGNS) });
  for (const s of strings) if (/\b(sentences?|grammar|fluen(?:t|cy)|certified|recogni[sz]es? sentences?)\b/i.test(s)) out.push(`claims: ${s.slice(0, 40)}`);
  return out;
}

/** Violations of the "pending data is empty" rule (P28). */
function pendingViolations(d: Doc): string[] {
  const out: string[] = [];
  const hasSay = (v: unknown): boolean => (typeof v === 'object' && v !== null ? Object.entries(v).some(([k, x]) => k === 'say' || hasSay(x)) : false);
  for (const i of signItems(d)) {
    const t = i['target'];
    if (t['status'] === 'pending-recording') {
      if (Object.keys(t['features']).length > 0) out.push(`${i['id']} has features while pending`);
      if ((i['recordings'] ?? []).length > 0) out.push(`${i['id']} has recordings while pending-recording`);
      if (hasSay(t)) out.push(`${i['id']} has say text while pending`);
    }
    if (t['status'] === 'reviewed' && !(typeof t['reviewedBy'] === 'string' && t['reviewedBy'].trim().length > 0)) out.push(`${i['id']} is reviewed without reviewedBy`);
    if (t['status'] !== 'reviewed' && 'reviewedBy' in t) out.push(`${i['id']} has reviewedBy but is not reviewed`);
  }
  return out;
}

describe('P26: lesson.json is a valid manifest with the right shape', () => {
  it('parses with the Skeleton parser and round-trips through the printer', () => {
    const r = parse(doc());
    expect(r.ok, JSON.stringify(r.ok ? '' : r.errors)).toBe(true);
    if (!r.ok) return;
    const again = parseManifest(printManifest(r.manifest), ctx());
    expect(again.ok).toBe(true);
    if (again.ok) expect(again.manifest).toEqual(r.manifest);
  });

  it('has the declared fields of Requirement 1', () => {
    const r = parse(doc());
    if (!r.ok) throw new Error('does not parse');
    const m: LessonManifest = r.manifest;
    expect([m.id, m.title, m.coach, m.normalisation]).toEqual(['sign', 'Bones Sign', 'bones', 'body']);
    expect([...m.landmarkers]).toEqual(['pose', 'hands', 'face']);
    expect([...(m.requiredHands ?? [])]).toEqual(['right']);
    expect([...(m.inputs ?? [])]).toEqual(['voice']);
    expect(m.speechLanguages?.length).toBe(1);
    expect([...m.supportLevels]).toEqual(['slow-motion', 'normal']);
    expect(m.initialSupport).toBe('normal');
    expect(m.icon).toBe('hands');
    expect((m.audience ?? '').length).toBeGreaterThan(0);
    expect((m.audience ?? '').length).toBeLessThanOrEqual(80);
    expect(m.items).toHaveLength(24);
    expect(m.levels.map((l) => l.id)).toEqual(['learn', 'volunteer', 'conversation']);
    expect(m.levels[2]?.unavailable).toBeTruthy();
    expect(m.levels[0]?.unavailable).toBeUndefined();
  });

  it('has the right shape: ids, levels, orders, takes, citations, questions, flags', () => {
    expect(shapeViolations(doc())).toEqual([]);
  });

  it('holds only the Volunteer Level signs from the 12, never "my name", "water" or "play"', () => {
    const d = doc();
    const volunteer = d['levels'][1]['items'] as string[];
    for (const id of volunteer) expect(SIGNS).toContain(id);
    for (const bad of ['name', 'water', 'play', 'my-name']) expect(volunteer).not.toContain(bad);
    expect(JSON.stringify(volunteer)).toBe(JSON.stringify(VOLUNTEER));
  });

  it('every volunteer sign has a short use caption, and no other sign has one', () => {
    for (const i of signItems(doc())) {
      const cap = i['target']['volunteerCaption'];
      if (VOLUNTEER.includes(i['id'])) expect(typeof cap === 'string' && cap.length > 0 && cap.length < 60, i['id']).toBe(true);
      else expect(cap, i['id']).toBeUndefined();
    }
  });

  it('P26: any one mutation of the file is rejected (by the parser or by the shape rules)', () => {
    const mutations: ((d: Doc, k: number) => void)[] = [
      (d, k) => (signItems(d)[k % 12]!['recordings'] = Array.from({ length: MAX_TAKES_PER_ITEM + 1 }, (_v, n) => `recordings/x${n}.json`)),
      (d, k) => delete signItems(d)[k % 12]!['citation'],
      (d, k) => (signItems(d)[k % 12]!['citation']['source'] = ''),
      (d, k) => (itemsOf(d)[(k % 11) + 1]!['id'] = itemsOf(d)[0]!['id']),
      (d, k) => d['levels'][k % 3]['items'].push('nobody'),
      (d, k) => d['levels'][k % 2]['items'].reverse(),
      (d, k) => d['levels'][1]['items'].splice(k % 8, 1),
      (d, k) => (signItems(d)[k % 12]!['pass'] = { consecutiveCorrect: 1 }),
      (d, k) => (askItems(d)[k % 12]!['citation']['source'] = 'something else'),
      (d, k) => (askItems(d)[k % 12]!['recordings'] = ['recordings/other.json']),
      (d, k) => (askItems(d)[k % 12]!['prompt'] = 'Say it'),
      (d) => (d['practiceTest'] = false),
      (d) => delete d['requiresCitation'],
      (d) => (d['featured'] = true),
      (d) => (d['demoSpeeds']['slow-motion'] = 0.75),
      (d) => (d['initialSupport'] = 'slow-motion'),
      (d) => delete d['initialSupport'],
      (d) => (d['landmarkers'] = ['pose']),
      (d, k) => (d['items'] = d['items'].filter((_i: Doc, n: number) => n !== k % 24)),
    ];
    fc.assert(
      fc.property(fc.integer({ min: 0, max: mutations.length - 1 }), fc.nat(1000), (which, k) => {
        const d = doc();
        mutations[which]!(d, k);
        const parsed = parse(d);
        expect(!parsed.ok || shapeViolations(d).length > 0, `mutation ${which}`).toBe(true);
      }),
    );
  });
});

describe('P27: every surface carries the two disclaimer sentences and the badge', () => {
  it('holds for the shipped file', () => {
    expect(disclaimerViolations(doc())).toEqual([]);
  });

  it('has the exact sentences, and a notice with an icon and text on every item that is not reviewed', () => {
    const d = doc();
    expect(d['lessonNotes']).toEqual([PRACTICE_COMPANION, SINGLE_SIGNS]);
    expect(d['description']).not.toMatch(/practice companion/i);
    expect(d['lessonNotes'][0]).toMatch(/not a replacement for Deaf teachers/);
    expect(d['lessonNotes'][0]).toMatch(/single signs only/);
    for (const i of itemsOf(d)) expect(i['notices'], i['id']).toEqual([{ icon: 'warning', text: 'Not yet reviewed by a signer' }]);
  });

  it('P27: removing a sentence, dropping a notice or adding a claim is always caught', () => {
    const mutations: ((d: Doc, k: number) => void)[] = [
      (d) => (d['description'] += ' A practice companion, not a replacement for Deaf teachers.'),
      (d) => (d['lessonNotes'] = d['lessonNotes'].filter((n: string) => n !== PRACTICE_COMPANION)),
      (d) => (d['lessonNotes'] = d['lessonNotes'].filter((n: string) => n !== SINGLE_SIGNS)),
      (d, k) => (itemsOf(d)[k % 24]!['notices'] = []),
      (d, k) => (itemsOf(d)[k % 24]!['notices'][0]['text'] = 'Reviewed'),
      (d) => (d['description'] += ' It understands sentences.'),
      (d, k) => (itemsOf(d)[k % 24]!['label'] = 'fluent hello'),
    ];
    fc.assert(
      fc.property(fc.integer({ min: 0, max: mutations.length - 1 }), fc.nat(1000), (which, k) => {
        const d = doc();
        mutations[which]!(d, k);
        expect(disclaimerViolations(d).length, `mutation ${which}`).toBeGreaterThan(0);
      }),
    );
  });
});

describe('P28: pending signs claim nothing', () => {
  it('holds for the shipped file: no features, no takes, no say text, no reviewer, status pending-recording', () => {
    expect(pendingViolations(doc())).toEqual([]);
    for (const i of signItems(doc())) {
      expect(i['target']).toMatchObject({ kind: 'sign', status: 'pending-recording', hands: 'one', touches: false, variant: '', features: {} });
      expect(i['recordings']).toEqual([]);
      expect(i['citation']).not.toHaveProperty('url');
    }
  });

  it('P28: features, takes, say text on a pending sign, or a missing reviewer, are always caught', () => {
    const mutations: ((d: Doc, k: number) => void)[] = [
      (d, k) => (signItems(d)[k % 12]!['target']['features'] = { location: { zone: 'chin' } }),
      (d, k) => (signItems(d)[k % 12]!['target']['features'] = { handshape: { say: 'a flat hand' } }),
      (d, k) => (signItems(d)[k % 12]!['recordings'] = ['recordings/a.json']),
      (d, k) => (signItems(d)[k % 12]!['target']['status'] = 'reviewed'),
      (d, k) => (signItems(d)[k % 12]!['target']['status'] = 'pending-review') && (signItems(d)[k % 12]!['target']['reviewedBy'] = 'x'),
      (d, k) => (signItems(d)[k % 12]!['target']['reviewedBy'] = 'a signer'),
    ];
    fc.assert(
      fc.property(fc.integer({ min: 0, max: mutations.length - 1 }), fc.nat(1000), (which, k) => {
        const d = doc();
        mutations[which]!(d, k);
        expect(pendingViolations(d).length, `mutation ${which}`).toBeGreaterThan(0);
      }),
    );
  });

  it('accepts a reviewed sign that has its reviewer, features and takes', () => {
    const d = doc();
    const s = signItems(d)[0]!;
    s['target']['status'] = 'reviewed';
    s['target']['reviewedBy'] = 'Deaf reviewer, 2026-11-30';
    s['target']['features'] = { location: { zone: 'forehead' } };
    s['recordings'] = ['recordings/hello-take1.json'];
    expect(pendingViolations(d)).toEqual([]);
  });
});
