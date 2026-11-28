import { readFileSync } from 'node:fs';
import fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import { parseManifest, parseRecording } from '../../../skeleton/index';
import type { LessonManifest } from '../../../skeleton/index';
import { releaseCheck, type ReleaseRule, type TakeFile } from '../releaseCheck';
import { formatReleaseReport } from '../reports';

type Doc = Record<string, any>;
const shipped = (): Doc => JSON.parse(readFileSync(new URL('../lesson.json', import.meta.url), 'utf8')) as Doc;
const NOT_REVIEWED = 'Not yet reviewed by a signer';
const SIGNS = ['hello', 'yes', 'no', 'good', 'thank-you', 'please', 'sorry', 'eat', 'drink', 'more', 'help', 'friend'];

const parse = (doc: Doc): LessonManifest => {
  const listed = new Set<string>((doc['items'] as Doc[]).flatMap((i) => i['recordings'] ?? []));
  const r = parseManifest(JSON.stringify(doc), { recordingPaths: listed });
  if (!r.ok) throw new Error(JSON.stringify(r.errors));
  return r.manifest;
};

// Take files, written by hand: a recording that parses, one that is not JSON, and a valid recording of the hands only.
const GOOD = JSON.stringify({ formatVersion: 1, frameRate: 20, mode: 'body', hasGap: false, frames: [{ t: 0, pose: [{ x: 0, y: 0, z: 0 }] }] });
const BAD = '{ not json';
const HAND = JSON.stringify({ formatVersion: 1, frameRate: 20, mode: 'hand', hasGap: false, frames: [{ t: 0, hands: { right: [{ x: 0, y: 0, z: 0 }] } }] });
type FileKind = 'good' | 'bad' | 'hand' | 'missing' | 'absent';
const textOf = (k: FileKind): string | null => (k === 'good' ? GOOD : k === 'bad' ? BAD : k === 'hand' ? HAND : null);

interface Plan {
  readonly source: 'real' | 'placeholder';
  readonly url: boolean;
  readonly variant: boolean;
  readonly takes: readonly FileKind[];
  readonly status: 'pending-recording' | 'pending-review' | 'reviewed';
  readonly by: boolean;
  readonly signNotice: boolean;
  readonly askNotice: boolean;
}
const plan: fc.Arbitrary<Plan> = fc.record({
  source: fc.constantFrom('real', 'placeholder'),
  url: fc.boolean(),
  variant: fc.boolean(),
  takes: fc.array(fc.constantFrom<FileKind>('good', 'good', 'good', 'bad', 'hand', 'missing', 'absent'), { maxLength: 5 }),
  status: fc.constantFrom('pending-recording', 'pending-review', 'reviewed'),
  by: fc.boolean(),
  signNotice: fc.boolean(),
  askNotice: fc.boolean(),
});
/** A plan for a sign that meets every rule (the notice follows the status). */
const READY: Plan = { source: 'real', url: true, variant: true, takes: ['good', 'good', 'good'], status: 'reviewed', by: true, signNotice: false, askNotice: false };

/** Builds the manifest and the take files for one plan per sign. */
function build(plans: Record<string, Plan>, unavailable: boolean) {
  const doc = shipped();
  const files: Record<string, TakeFile[]> = {};
  for (const item of doc['items'] as Doc[]) {
    const id: string = item['target']['kind'] === 'ask' ? item['target']['sign'] : item['id'];
    const p = plans[id] as Plan;
    const isAsk = item['target']['kind'] === 'ask';
    const paths = p.takes.map((_k, i) => `recordings/${id}-take${i + 1}.json`);
    item['recordings'] = paths;
    // (The manifest parser itself rejects a citation with no source, so a missing source can only be a placeholder here.)
    item['citation'] = { source: p.source === 'real' ? 'A public ASL dictionary' : 'ASL dictionary entry to be chosen (pending)', ...(p.url ? { url: 'https://example.org/entry' } : {}), ...(p.variant ? { variant: 'dictionary form' } : {}) };
    item['notices'] = (isAsk ? p.askNotice : p.signNotice) ? [{ icon: 'warning', text: NOT_REVIEWED }] : [];
    if (!isAsk) {
      item['target']['status'] = p.status;
      if (p.by) item['target']['reviewedBy'] = 'a signer, 2026-11-30';
      else delete item['target']['reviewedBy'];
      files[id] = p.takes.map((k, i) => ({ path: paths[i] as string, text: textOf(k) })).filter((_f, i) => p.takes[i] !== 'absent');
    }
  }
  const conversation = (doc['levels'] as Doc[]).find((l) => l['id'] === 'conversation') as Doc;
  if (unavailable) conversation['unavailable'] = 'Not yet available: signs are waiting for review';
  else delete conversation['unavailable'];
  return { manifest: parse(doc), files };
}

/** The rules a plan should fail, written from the requirements and not from the code under test. */
function expectedRules(p: Plan): ReleaseRule[] {
  const out: ReleaseRule[] = [];
  if (p.source === 'placeholder') out.push('citation.source');
  if (!p.url) out.push('citation.url');
  if (!p.variant) out.push('citation.variant');
  if (p.takes.length < 3 || p.takes.length > 5) out.push('takes.count');
  for (const k of p.takes) {
    if (k === 'missing' || k === 'absent') out.push('take.missing');
    if (k === 'bad') out.push('take.parse');
    if (k === 'hand') out.push('take.mode');
  }
  if (p.status !== 'reviewed') out.push('status');
  if (!p.by) out.push('reviewedBy');
  return out.sort();
}

describe('P24: the release check (Req 3.1, 3.2, 3.5, 21.3)', () => {
  it('P24: every sign passes exactly when it meets every rule, and each failure names its missing item', () => {
    fc.assert(
      fc.property(fc.array(plan, { minLength: 12, maxLength: 12 }), (plans) => {
        const byId = Object.fromEntries(SIGNS.map((id, i) => [id, plans[i] as Plan]));
        // Keep the notice and the level consistent here, so that only the sign rules are in play.
        const consistent = Object.fromEntries(Object.entries(byId).map(([id, p]) => [id, { ...p, signNotice: p.status !== 'reviewed', askNotice: p.status !== 'reviewed' }]));
        const unavailable = !Object.values(consistent).some((p) => p.status === 'reviewed');
        const { manifest, files } = build(consistent, unavailable);
        const report = releaseCheck(manifest, files);
        expect(report.consistency).toEqual([]);
        for (const s of report.signs) {
          const p = consistent[s.id] as Plan;
          expect(s.failures.map((f) => f.rule).sort(), s.id).toEqual(expectedRules(p));
          for (const f of s.failures) expect(f.message.length).toBeGreaterThan(0);
        }
        expect(report.ok).toBe(report.signs.every((s) => s.failures.length === 0));
        expect(report.signs.map((s) => s.id)).toEqual(manifest.items.filter((i) => (i.target as Doc)['kind'] === 'sign').map((i) => i.id));
      }),
    );
  });

  it('P24: a sign that meets every rule has no failure, and all twelve ready means the release check passes', () => {
    const { manifest, files } = build(Object.fromEntries(SIGNS.map((id) => [id, READY])), false);
    const report = releaseCheck(manifest, files);
    expect(report.signs.every((s) => s.failures.length === 0)).toBe(true);
    expect(report).toMatchObject({ ok: true, consistency: [], pending: [] });
    expect(report.reviewed).toEqual(report.signs.map((s) => s.id));
  });

  it('P24: one sign short of ready fails the whole check, and says which', () => {
    fc.assert(
      fc.property(fc.integer({ min: 0, max: 11 }), fc.constantFrom('url', 'variant', 'takes', 'status', 'by', 'source'), (n, what) => {
        const broken: Plan = { ...READY, ...(what === 'url' ? { url: false } : what === 'variant' ? { variant: false } : what === 'takes' ? { takes: ['good', 'good'] as FileKind[] } : what === 'status' ? { status: 'pending-review' as const, signNotice: true, askNotice: true } : what === 'by' ? { by: false } : { source: 'placeholder' as const }) };
        const plans = Object.fromEntries(SIGNS.map((id, i) => [id, i === n ? broken : READY]));
        const { manifest, files } = build(plans, false);
        const report = releaseCheck(manifest, files);
        expect(report.ok).toBe(false);
        expect(report.signs.filter((s) => s.failures.length > 0).map((s) => s.id)).toEqual([SIGNS[n]]);
      }),
    );
  });

  it('P24: the notice and the level follow the statuses; any disagreement is reported and fails the check', () => {
    fc.assert(
      fc.property(fc.array(fc.boolean(), { minLength: 12, maxLength: 12 }), fc.array(fc.boolean(), { minLength: 12, maxLength: 12 }), fc.array(fc.boolean(), { minLength: 12, maxLength: 12 }), fc.boolean(), (reviewed, signNotice, askNotice, unavailable) => {
        const plans = Object.fromEntries(SIGNS.map((id, i) => [id, { ...READY, status: reviewed[i] ? ('reviewed' as const) : ('pending-review' as const), by: true, signNotice: signNotice[i] as boolean, askNotice: askNotice[i] as boolean }]));
        const { manifest, files } = build(plans, unavailable);
        const report = releaseCheck(manifest, files);
        let expected = 0;
        SIGNS.forEach((_id, i) => {
          expected += (signNotice[i] === !reviewed[i] ? 0 : 1) + (askNotice[i] === !reviewed[i] ? 0 : 1);
        });
        expected += unavailable === !reviewed.some(Boolean) ? 0 : 1;
        expect(report.consistency).toHaveLength(expected);
        // Takes, citation and reviewer are all fine here, so the only thing that can fail the check is a status that is not reviewed or a disagreement.
        expect(report.ok).toBe(reviewed.every(Boolean) && expected === 0);
      }),
    );
  });

  it('P24: the shipped manifest agrees with itself, and fails the release check while any sign is pending', () => {
    const doc = shipped();
    const files = Object.fromEntries((doc['items'] as Doc[]).filter((i) => i['target']['kind'] === 'sign').map((i) => [i['id'], (i['recordings'] as string[]).map((path) => ({ path, text: null }))]));
    const report = releaseCheck(parse(doc), files);
    expect(report.consistency).toEqual([]);
    expect(report.signs).toHaveLength(12);
    if (report.pending.length > 0) expect(report.ok).toBe(false);
    expect(report.ok).toBe(report.signs.every((s) => s.failures.length === 0));
    // Nothing here may be marked reviewed by anyone but a person.
    for (const s of report.signs) expect(s.status === 'reviewed' ? ((doc['items'] as Doc[]).find((i) => i['id'] === s.id) as Doc)['target']['reviewedBy'] : 'n/a').toBeTruthy();
  });

  it('P24: it does not change the manifest it was given, and gives the same report twice', () => {
    const { manifest, files } = build(Object.fromEntries(SIGNS.map((id) => [id, READY])), false);
    const before = JSON.stringify(manifest);
    const a = releaseCheck(manifest, files);
    expect(JSON.stringify(manifest)).toBe(before);
    expect(releaseCheck(manifest, files)).toEqual(a);
  });

  it('P24: a take file the manifest lists but the caller did not supply is missing', () => {
    const { manifest } = build(Object.fromEntries(SIGNS.map((id) => [id, READY])), false);
    const report = releaseCheck(manifest, {});
    expect(report.ok).toBe(false);
    expect(report.signs.every((s) => s.failures.filter((f) => f.rule === 'take.missing').length === 3)).toBe(true);
  });

  it('the good, bad and hand-only files are what the tests say they are', () => {
    expect(parseRecording(GOOD).ok).toBe(true);
    expect(parseRecording(BAD).ok).toBe(false);
    const hand = parseRecording(HAND);
    expect(hand.ok && hand.recording.mode).toBe('hand');
  });
});

describe('formatReleaseReport', () => {
  it('says that all signs are pending, lists each failing sign with its missing items, and ends with the verdict', () => {
    const doc = shipped();
    const files = Object.fromEntries((doc['items'] as Doc[]).filter((i) => i['target']['kind'] === 'sign').map((i) => [i['id'], []]));
    const text = formatReleaseReport(releaseCheck(parse(doc), files));
    expect(text).toContain('All 12 signs are pending');
    expect(text).toContain('Reviewed: 0 of 12.');
    expect(text).toContain('FAIL  hello');
    expect(text).toContain('citation.url');
    expect(text.trim().endsWith('do not offer this app to learners yet.')).toBe(true);
  });

  it('prints ok lines and a pass when every sign is ready', () => {
    const { manifest, files } = build(Object.fromEntries(SIGNS.map((id) => [id, READY])), false);
    const text = formatReleaseReport(releaseCheck(manifest, files));
    expect(text).toContain('ok    hello');
    expect(text).not.toContain('FAIL');
    expect(text.trim().endsWith('The release check passed.')).toBe(true);
  });
});
