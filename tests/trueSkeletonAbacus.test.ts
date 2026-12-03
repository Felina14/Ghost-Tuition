// @vitest-environment jsdom
// true-skeleton task 4 repository checks: P88 and P89 extended to the abacus move (4.4), P97 and P92 (4.3.4), and P98 on the abacus's own chrome (4.3.5).
import { existsSync, readdirSync, readFileSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import * as api from '../skeleton/index';
import { setDiagnosticSink } from '../skeleton/diagnostic';
import type { GateState } from '../skeleton/gate/gate';
import type { AppRegistration } from '../skeleton/shell/appRegistry';
import { createLessonMount } from '../skeleton/shell/lessonScreen';
import type { LessonMount } from '../skeleton/shell/shell';
import type { Interpreter, JsonValue } from '../skeleton/types/judging';
import type { LessonManifest } from '../skeleton/types/lesson';
import { boardStageArt } from '../apps/abacus/work/index';
import { mountLookScreen } from './fixtures/lookScreen';

const root = join(import.meta.dirname, '..');
const read = (p: string): string => readFileSync(join(root, p), 'utf8');
function walk(dir: string, out: string[] = []): string[] {
  for (const name of readdirSync(join(root, dir))) {
    if (name === 'node_modules' || name === 'dist' || name.startsWith('.')) continue;
    const rel = `${dir}/${name}`;
    if (statSync(join(root, rel)).isDirectory()) walk(rel, out);
    else out.push(rel);
  }
  return out;
}

const BOARD_FILES = [
  'draw', 'draw.test', 'layout', 'layout.test', 'look', 'look.test', 'lozenge', 'lozenge.test', 'mode', 'mode.test', 'neutral.test', 'read', 'read.test',
  'render', 'render.test', 'renderLook.test', 'shade', 'shade.test', 'slide', 'slide.test', 'slideView.test', 'types', 'value', 'value.test',
];
/** The abacus modules that moved out of the Skeleton in task 4: where they were, and where they are now. */
const MOVED: readonly (readonly [string, string])[] = [
  ...BOARD_FILES.map((f) => [`skeleton/board/${f}.ts`, `apps/abacus/board/${f}.ts`] as const),
  ...['sparks', 'sparks.test'].map((f) => [`skeleton/fx/${f}.ts`, `apps/abacus/fx/${f}.ts`] as const),
  ...['model', 'model.test', 'read', 'read.test', 'render', 'render.test', 'stage', 'stage.test'].map((f) => [`skeleton/prompt/${f}.ts`, `apps/abacus/prompt/${f}.ts`] as const),
  ...['attempt', 'attempt.test', 'attemptStore', 'attemptStore.test', 'builder', 'builder.test', 'touch', 'touch.test', 'touchBrowser.test', 'touchCanvas'].map(
    (f) => [`skeleton/strokes/${f}.ts`, `apps/abacus/strokes/${f}.ts`] as const,
  ),
  ['skeleton/demo/handOverlay.ts', 'apps/abacus/demo/handOverlay.ts'],
  ['skeleton/demo/handOverlay.test.ts', 'apps/abacus/demo/handOverlay.test.ts'],
  ['skeleton/stage/lookLayout.ts', 'apps/abacus/work/lookLayout.ts'],
  ['skeleton/stage/lookLayout.test.ts', 'apps/abacus/work/lookLayout.test.ts'],
  ['skeleton/ui/components/valueReadout.ts', 'apps/abacus/work/valueReadout.ts'],
  ['skeleton/ui/components/popBanner.ts', 'apps/abacus/work/popBanner.ts'],
  ...['boardMount', 'promptMount', 'freeMount', 'lookDemo', 'lookFeedback', 'lookOnce', 'lookResponse'].map((f) => [`skeleton/shell/${f}.test.ts`, `tests/${f}.test.ts`] as const),
];
/** Removed outright: the Skeleton's own stroke controls (the abacus draws its own touch surface now) and the emptied folders. */
const REMOVED = ['skeleton/strokes/strokeControls.ts', 'skeleton/board', 'skeleton/fx', 'skeleton/prompt'];
/** The old import paths of the moved modules, as a Skeleton file would write them. */
const MOVED_IMPORT = /from\s+['"](?:\.\.?\/)+(?:board|fx|prompt)\/|from\s+['"][^'"]*(?:stage\/lookLayout|components\/valueReadout|components\/popBanner|demo\/handOverlay|strokes\/(?:touchCanvas|touch|builder|attempt|attemptStore|strokeControls))['"]/;

describe('P88 (task 4): the abacus modules moved with their tests', () => {
  it('each file is at its new path and no longer at the old one', () => {
    for (const [from, to] of MOVED) {
      expect(existsSync(join(root, from)), from).toBe(false);
      expect(existsSync(join(root, to)), to).toBe(true);
    }
  });

  it('the board styling moved to the App\'s stylesheet, and the Skeleton\'s look.css keeps only the generic chrome', () => {
    expect(existsSync(join(root, 'apps/abacus/work/board.css'))).toBe(true);
    expect(read('skeleton/ui/look.css')).not.toMatch(/\.bones-board|\.bones-prompt|\.bones-value-/);
  });

  it('the constants only they used moved to apps/abacus/board/constants.ts', () => {
    const skeleton = read('skeleton/constants.ts');
    const abacus = read('apps/abacus/board/constants.ts');
    for (const n of ['BOARD_BEAM_Y', 'BOARD_COUNTER_H', 'PROMPT_MAX_CHARS', 'BANISH_MS', 'LOOK_BEAD_SLIDE_MS', 'LOOK_REF_FRAME_H_PX', 'MAX_STROKE_POINTS']) {
      expect(skeleton, n).not.toMatch(new RegExp(`export const ${n}\\b`));
      expect(abacus, n).toMatch(new RegExp(`export const ${n}\\b`));
    }
  });
});

describe('P89 (task 4): the removed paths are gone', () => {
  it('no removed file or folder exists', () => {
    for (const p of REMOVED) expect(existsSync(join(root, p)), p).toBe(false);
  });
});

describe('P97: the Skeleton imports none of the moved modules, and the lesson screen has no ownsWork branch', () => {
  const code = walk('skeleton').filter((p) => /\.(ts|mjs)$/.test(p));

  it('no Skeleton file, test or not, imports a moved path or anything under apps/', () => {
    for (const f of code) {
      const text = read(f);
      expect(text, f).not.toMatch(MOVED_IMPORT);
      if (!f.endsWith('.test.ts')) expect(text, f).not.toMatch(/from\s+['"][^'"]*\/apps\//);
    }
  });

  it('lessonScreen.ts has no ownsWork flag and draws no board itself', () => {
    const s = read('skeleton/shell/lessonScreen.ts');
    expect(s).not.toMatch(/\bownsWork\b/);
    expect(s).not.toMatch(/\brenderBoard\b|\bboardVisual\b|\bmountTouchCanvas\b|\bcreateHandOverlay\b|\bpopBanner\b|\bvalueReadout\b/);
  });
});

describe('P92: every public export has a user, and none names a moved module', () => {
  const index = read('skeleton/index.ts').replace(/\/\*[\s\S]*?\*\//g, '').replace(/\/\/.*$/gm, '');
  /** Each exported name and the file it comes from. */
  const exportsOf = (): { name: string; from: string }[] => {
    const out: { name: string; from: string }[] = [];
    for (const m of index.matchAll(/export\s+(?:type\s+)?\{([^}]*)\}\s*from\s*['"]([^'"]+)['"]/g)) {
      for (const part of (m[1] as string).split(',')) {
        const name = part.trim().replace(/^type\s+/, '').split(/\s+as\s+/).pop()?.trim();
        if (name) out.push({ name, from: `skeleton/${(m[2] as string).replace(/^\.\//, '')}.ts` });
      }
    }
    return out;
  };
  /**
   * A type whose only user is another exported type that an App fills in, so the App never needs to write its name. Each entry has the type that uses it.
   * Chosen by hand; a new entry needs a reason.
   */
  const PART_OF: Readonly<Record<string, string>> = { StageSlots: 'StageLayout.slots' };

  it('reads at least the runtime names from the index', () => {
    const names = new Set(exportsOf().map((e) => e.name));
    for (const n of Object.keys(api)) expect(names.has(n), n).toBe(true);
  });

  it('each name is used outside the index, its own module and the public API test', () => {
    const files = [...walk('skeleton'), ...walk('apps'), ...walk('examples'), ...walk('src'), ...walk('tests')].filter((p) => /\.ts$/.test(p));
    const texts = files.map((f) => [f, read(f)] as const);
    const unused: string[] = [];
    for (const { name, from } of exportsOf()) {
      if (PART_OF[name] !== undefined) continue;
      const word = new RegExp(`\\b${name}\\b`);
      const own = from.replace(/\.ts$/, '');
      const users = texts.filter(([f, t]) => f !== 'skeleton/index.ts' && f !== 'skeleton/publicApi.test.ts' && f !== from && f !== `${own}.test.ts` && word.test(t));
      if (users.length === 0) unused.push(name);
    }
    expect(unused).toEqual([]);
  });

  it('the index re-exports nothing from a moved folder', () => {
    expect(index).not.toMatch(/from\s+['"]\.\/(?:board|fx|prompt)\/|lookLayout|valueReadout|popBanner|handOverlay|touchCanvas|strokeControls/);
  });
});

describe('P98: a throwing abacus work view is reported once and the rest of the screen keeps working', () => {
  const ACTIVE: GateState = { phase: 'Active' };
  const manifest: LessonManifest = {
    id: 'fixture', title: 'Fixture', description: 'd', order: 0, supportLevels: ['visible'], inputs: ['touch'],
    items: [{ id: 'i0', label: 'Show 2', pass: { consecutiveCorrect: 1 } }], levels: [{ id: 'L', items: ['i0'] }],
  };
  const interpreter: Interpreter<null> = {
    eventTypes: ['x'], initial: () => null, step: (s) => ({ state: s, events: [] }), inProgress: () => false, resetGesture: (s) => s, committed: (): JsonValue => null,
  };
  let mounts: LessonMount[] = [];
  beforeEach(() => {
    vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockImplementation((() => new Proxy({}, { get: () => () => undefined, set: () => true })) as never);
  });
  afterEach(() => {
    mounts.forEach((m) => m.unmount());
    mounts = [];
    document.body.replaceChildren();
    vi.restoreAllMocks();
  });

  for (const where of ['mount', 'update'] as const) {
    it(`on ${where}: one diagnostic, the work area is left as it is, and the bubble, Check and the Tools tray are still there`, () => {
      const lines: string[] = [];
      const prev = setDiagnosticSink((l) => void lines.push(l));
      try {
        const mountWork = where === 'mount' ? () => { throw new Error('boom'); } : () => ({ update: () => { throw new Error('bad'); }, destroy: () => undefined });
        const registration = { interpreter, stageArt: { ...boardStageArt, mountWork } } as unknown as AppRegistration;
        const win = {
          requestAnimationFrame: () => 1, cancelAnimationFrame: () => undefined, devicePixelRatio: 1, setInterval: () => 1, clearInterval: () => undefined,
          setTimeout: (f: () => void, ms: number) => setTimeout(f, ms), clearTimeout: (id: number) => clearTimeout(id), innerWidth: 1280, innerHeight: 720,
          crypto: { randomUUID: () => 'id' }, URL: { createObjectURL: () => 'blob:x', revokeObjectURL: () => undefined }, Blob, matchMedia: undefined,
        } as unknown as Window & typeof globalThis;
        const container = document.createElement('div');
        document.body.append(container);
        const m = createLessonMount({ win, doc: document, clock: { now: () => 0 } })({
          app: { id: manifest.id, title: manifest.title, description: 'd', manifest, path: '/apps/fixture/lesson.json' }, registration, container, gateState: () => ACTIVE, newSession: () => undefined,
        });
        mounts.push(m);
        m.start();
        const threw = lines.filter((l) => l.includes(where === 'mount' ? 'work view threw while it was mounted' : 'work view threw while it was updated'));
        expect(threw).toHaveLength(1);
        expect(container.querySelector('.bones-work-view canvas')).toBeNull();
        expect(container.querySelector('.bones-lean-bubble')).not.toBeNull();
        expect(container.querySelector('.bones-look-check')).not.toBeNull();
        const toggle = container.querySelector('.bones-tray-toggle') as HTMLButtonElement;
        expect(toggle).not.toBeNull();
        toggle.click();
        expect(toggle.getAttribute('aria-expanded')).toBe('true');
      } finally {
        setDiagnosticSink(prev);
      }
    });
  }
});

describe('P94 (on the lesson screen): Check on the abacus work view reaches the Interpreter as the end of the attempt, as before', () => {
  afterEach(() => {
    document.body.replaceChildren();
    vi.restoreAllMocks();
  });

  it('a key moves the board, and Check sends attempt-end and shows Correct!', () => {
    const t = mountLookScreen();
    t.key('ArrowUp');
    t.key('ArrowUp');
    expect(t.value()).toContain('2');
    t.check().click();
    expect(t.inputs).toContain('attempt-end');
    expect(t.container.textContent).toContain('Correct!');
    t.mounted.unmount();
  });
});
