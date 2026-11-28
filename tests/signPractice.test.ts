// @vitest-environment jsdom
import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join } from 'node:path';
import fc from 'fast-check';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { stripComments } from '../scripts/check-boundaries.mjs';
import { answerChecker } from '../apps/sign/answer';
import { answerTarget } from '../apps/sign/target';
import { setDiagnosticSink } from '../skeleton/diagnostic';
import type { GateState } from '../skeleton/gate/gate';
import type { LessonEffect } from '../skeleton/lesson/engine';
import { parseManifest } from '../skeleton/manifest/parse';
import { createPracticeLog } from '../skeleton/practice/log';
import type { AttemptObserver, PracticeClock } from '../skeleton/practice/types';
import { createSessionController } from '../skeleton/session/controller';
import type { Item } from '../skeleton/index';
import type { AppRegistration } from '../skeleton/shell/appRegistry';
import { createLessonMount } from '../skeleton/shell/lessonScreen';
import type { LessonMount, LessonMountContext } from '../skeleton/shell/shell';

// P30 (app-sign spec): practice-test mode never changes judging, run with this App's manifest and its own answer Checker. The mode is the Skeleton's, built once for every
// App; this file checks that Bones Sign takes part with a manifest flag and no code of its own. (It lives here, outside `apps/`, because it needs the Skeleton's internals.)
const parsed = parseManifest(readFileSync(join(import.meta.dirname, '../apps/sign/lesson.json'), 'utf8'), { recordingPaths: new Set() });
if (!parsed.ok) throw new Error('apps/sign/lesson.json does not parse');
const manifest = parsed.manifest;
const items = manifest.items;
const ACTIVE: GateState = { phase: 'Active', required: [], nonCameraPath: true, lowSince: null, holdSince: null };
const targetFor = answerTarget(items);

type Op = 'begin' | 'retry' | 'start' | 'correct' | 'mistake' | 'uncertain' | 'loss' | 'resume' | 'undo' | 'abandon';
const arbOps = fc.array(fc.constantFrom<Op>('begin', 'retry', 'start', 'correct', 'mistake', 'uncertain', 'loss', 'resume', 'undo', 'abandon', 'correct', 'mistake'), { maxLength: 50 });
const gloss = (item: Item | null): string => (item ? item.label.toLowerCase() : 'hello');

function run(ops: readonly Op[], observer: AttemptObserver | readonly AttemptObserver[] | undefined) {
  const out = { views: [] as unknown[], coach: [] as string[], shown: [] as string[], effects: [] as LessonEffect[] };
  let t = 0;
  const controller = createSessionController({
    manifest,
    gateState: () => ACTIVE,
    now: () => t,
    coach: {
      startLesson: (id, item, paused) => void out.coach.push(`start:${id}:${item}:${paused}`),
      handleEffect: (e, paused) => void (out.effects.push(e), out.coach.push(`${e.type}:${paused}`)),
      ask: () => undefined,
    },
    avatar: { showResult: (r) => void out.shown.push(r.status), clearResult: () => undefined, onGateEffect: () => undefined },
    transcriptChecker: { checker: answerChecker as never, targetFor: (item: Item) => targetFor(item) as never },
    ...(observer ? { observer } : {}),
  });
  const say = (text: string): void => void controller.onTranscript({ text, language: 'en-US', source: 'typed', timestamp: t });
  for (const op of ops) {
    t += 100;
    const current = controller.view().currentItem;
    switch (op) {
      case 'begin': controller.begin(); break;
      case 'retry': controller.retry(); break;
      case 'start': controller.startAttempt(); break;
      case 'correct': say(gloss(current)); break;
      case 'mistake': say(gloss(current) === 'yes' ? 'no' : 'yes'); break;
      case 'uncertain': say('banana'); break;
      case 'loss': controller.onGateEffect({ type: 'pause' }, ACTIVE); break;
      case 'resume': controller.onGateEffect({ type: 'resume' }, ACTIVE); break;
      case 'undo': controller.undo(); break;
      case 'abandon': controller.abandon(); break;
    }
    out.views.push(JSON.parse(JSON.stringify(controller.view())));
  }
  return out;
}
const clock = (): PracticeClock => ({ now: () => 0, epoch: () => 1_700_000_000_000 });
const throwing: AttemptObserver = {
  attemptStarted: () => { throw new Error('boom'); },
  trackingLoss: () => { throw new Error('boom'); },
  result: () => { throw new Error('boom'); },
};

describe('P30: practice-test mode never changes judging, with this App\'s manifest and answer Checker (Req 16.5, 16.6)', () => {
  it('gives identical lesson states, support changes, captions and effects with the mode off, on, and on with a recorder that throws', () => {
    fc.assert(
      fc.property(arbOps, (ops) => {
        const before = setDiagnosticSink(() => undefined);
        try {
          const off = run(ops, undefined);
          const on = run(ops, createPracticeLog(clock(), 1000));
          const broken = run(ops, throwing);
          expect(on).toEqual(off);
          expect(broken).toEqual(off);
        } finally {
          setDiagnosticSink(before);
        }
      }),
    );
  });

  it('records one row for every result the lesson judged, uncertain ones included, with the item and the mistake code, and never a landmark or a word the learner said', () => {
    fc.assert(
      fc.property(arbOps, (ops) => {
        const log = createPracticeLog(clock(), 1000);
        const out = run(ops, log);
        expect(log.records().map((r) => r.verdict)).toEqual(out.shown);
        for (const r of log.records()) {
          expect(Object.keys(r).sort()).toEqual(['durationMs', 'itemId', 'mistakeCode', 'timestamp', 'trackingLossCount', 'verdict']);
          expect(items.map((i) => i.id)).toContain(r.itemId);
          expect(r.mistakeCode).toBe(r.verdict === 'mistake' ? 'answer.wrong' : '');
        }
      }),
    );
  });

  it('a result with nothing seen does not change the lesson, but is still one row of the log (so the measured accuracy counts it)', () => {
    const log = createPracticeLog(clock(), 1000);
    const out = run(['begin', 'uncertain'], log);
    expect(log.records().map((r) => r.verdict)).toEqual(['uncertain']);
    expect(out.effects).toEqual([]);
  });
});

describe('P30: Bones Sign takes part with a manifest flag and no code of its own (Req 1.4, 16.1, 16.7)', () => {
  it('sets practiceTest in lesson.json', () => {
    expect(manifest.practiceTest).toBe(true);
  });

  it("has no practice-test code: no source file of the App's names the mode, its log, its query or its tally", () => {
    const root = join(import.meta.dirname, '../apps/sign');
    const walk = (dir: string): string[] => readdirSync(dir).flatMap((n) => (statSync(join(dir, n)).isDirectory() ? (n === 'tests' || n === 'recordings' ? [] : walk(join(dir, n))) : /\.ts$/.test(n) ? [join(dir, n)] : []));
    const files = walk(root);
    expect(files.length).toBeGreaterThan(10);
    for (const f of files) expect(/practiceTest|practiceLog|practiceEnabled|practice-test|PRACTICE_QUERY|test=1|attemptsTo(?:Csv|Json)|AttemptRecord|\btally/i.test(stripComments(readFileSync(f, 'utf8'))), f).toBe(false);
  });
});

describe('P30: on the lesson screen the mode is hidden unless the manifest allows it and the address has test=1', () => {
  let mounts: LessonMount[] = [];
  beforeEach(() => {
    vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockImplementation((() => new Proxy({}, { get: (_t, n) => (n === 'measureText' ? () => ({ width: 10 }) : () => undefined), set: () => true })) as never);
  });
  afterEach(() => {
    mounts.forEach((m) => m.unmount());
    mounts = [];
    document.body.innerHTML = '';
    vi.restoreAllMocks();
  });
  const mount = (search: string | undefined, practiceTest: boolean) => {
    const container = document.createElement('div');
    document.body.append(container);
    const win = { requestAnimationFrame: () => 1, cancelAnimationFrame: () => undefined, devicePixelRatio: 1, setInterval: () => 1, clearInterval: () => undefined, crypto: { randomUUID: () => 'id' }, URL: { createObjectURL: () => 'blob:x', revokeObjectURL: () => undefined }, Blob, matchMedia: undefined, ...(search !== undefined ? { location: { search } } : {}) } as unknown as Window & typeof globalThis;
    const m = { ...manifest, practiceTest, landmarkers: [], normalisation: undefined } as typeof manifest;
    const registration = { transcriptChecker: { checker: answerChecker, targetFor: (i: Item) => targetFor(i) } } as unknown as AppRegistration;
    const ctx: LessonMountContext = { app: { id: 'sign', title: m.title, description: m.description, manifest: m, path: '/apps/sign/lesson.json' }, registration, camera: false, container, gateState: () => ACTIVE, newSession: () => undefined };
    const mounted = createLessonMount({ win, doc: document, clock: { now: () => 0 }, recordings: {}, relayUrl: null })(ctx);
    mounts.push(mounted);
    mounted.start();
    return container;
  };

  it('is absent without the flag or without the query, and shows the tally and the three controls with both', () => {
    for (const [search, flag] of [[undefined, true], ['', true], ['?test=0', true], ['?test=1', false]] as const) {
      const c = mount(search, flag);
      expect(c.querySelector('.bones-practice'), `${String(search)} ${String(flag)}`).toBeNull();
      expect(c.textContent).not.toContain('Download CSV');
    }
    const on = mount('?test=1', true);
    const region = on.querySelector('.bones-practice') as HTMLElement;
    expect(region.querySelector('[role="status"]')?.textContent).toBe('Attempts 0, Correct 0, Mistake 0, Uncertain 0');
    expect([...region.querySelectorAll('button')].map((b) => b.textContent)).toEqual(['Download CSV', 'Download JSON', 'Clear log']);
  });
});
