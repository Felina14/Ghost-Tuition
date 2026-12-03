// true-skeleton P89 (Req 2.1 to 2.8, 2.12): repository check over the real tree. What task 1 deleted is gone, and nothing still imports it or uses its names.
// The lists grow in later tasks of the spec. Every name is built from pieces so that this file never matches its own search.
import { existsSync, readdirSync, readFileSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';

const root = join(import.meta.dirname, '..');
const SELF = 'tests/trueSkeletonRemoved.test.ts';

function walk(dir: string, out: string[] = []): string[] {
  for (const name of readdirSync(join(root, dir))) {
    if (name === 'node_modules' || name === 'dist' || name.startsWith('.')) continue;
    const rel = `${dir}/${name}`;
    if (statSync(join(root, rel)).isDirectory()) walk(rel, out);
    else out.push(rel);
  }
  return out;
}
const sources = ['skeleton', 'apps', 'src', 'scripts', 'tests'].flatMap((d) => walk(d)).filter((p) => /\.(ts|tsx|mjs|css|json)$/.test(p) && p !== SELF);
const text = new Map(sources.map((p) => [p, readFileSync(join(root, p), 'utf8')]));
/** Tests that name removed things only to assert that they are gone. */
const ASSERTS_ABSENCE = ['skeleton/shell/shell.test.ts', 'skeleton/constants.test.ts', 'skeleton/session/keys.test.ts'];
const code = (re: RegExp): string[] => [...text].filter(([p, t]) => /\.(ts|tsx|mjs)$/.test(p) && !ASSERTS_ABSENCE.includes(p) && re.test(t)).map(([p]) => p);

/** Files and folders that task 1 deleted. */
const DELETED_PATHS = [
  ...['pose', 'sequence', 'features', 'landmarks', 'collector'].map((n) => `skeleton/checker/${n}.ts`),
  'skeleton/player/player.ts',
  'skeleton/types/frame.ts',
  'skeleton/types/handFlags.ts',
  'skeleton/a11y/shortcutKey.ts',
  'skeleton/board/move.ts',
  'skeleton/home/tabOrder.ts',
  'skeleton/ui/components/badge.ts',
  'skeleton/manifest/keysIllustration.ts',
  'skeleton/reward',
  'skeleton/illustration',
  'skeleton/shell/styleguide.ts',
  'skeleton/shell/route.ts',
  'skeleton/coach/bones.ts',
  'skeleton/coach/ghost.ts',
  'skeleton/coach/motion.ts',
];

/** Module paths that no import may name any more (the last path segments). */
const DELETED_MODULES = ['checker/' + 'pose', 'checker/' + 'sequence', 'checker/' + 'features', 'checker/' + 'landmarks', 'checker/' + 'collector', 'player/' + 'player', 'types/' + 'frame', 'types/' + 'handFlags', 'shortcut' + 'Key', 'home/' + 'tabOrder', 'components/' + 'badge', 'keys' + 'Illustration', 'illustration/' + 'illustration', 'shell/' + 'styleguide', 'shell/' + 'route'];

/** Names that went with them: functions, types and constants that no file may use. */
const DELETED_NAMES = [
  'compare' + 'Pose', 'compare' + 'Sequence', 'judge' + 'Features', 'create' + 'Player', 'collector' + 'Step', 'IDLE_' + 'COLLECTOR', 'bind' + 'Checker', 'start' + 'Attempt', 'on' + 'Deliver', 'Delivered' + 'Frame',
  'Normalised' + 'Frame', 'Landmark' + 'Frame', 'Hand' + 'Flags', 'has' + 'HandFlags', 'occlusion' + 'Aware', 'render' + 'Illustration', 'cell' + 'Illustration', 'render' + 'Styleguide', 'validate' + 'Keys', 'filter' + 'Key\\b', 'release' + 'AllKeys',
  'POSE_' + 'LEFT_', 'POSE_' + 'RIGHT_', 'POSE_' + 'CONTACT_DISTANCE', 'HAND_' + 'WRIST', 'HAND_' + 'MIDDLE_MCP', 'HAND_' + 'HOLD_MS', 'DTW_' + 'MATCH_THRESHOLD', 'DTW_' + 'BAND_FRACTION', 'DTW_' + 'M(?:IN|AX)_TIME_SCALE',
  'CONFIDENCE_' + 'THRESHOLD', 'RECORDING_' + 'FRAME_RATE_HZ', 'MIN_' + 'SEQUENCE_FRAMES', 'MIN_' + 'FEATURE_VISIBLE_FRAMES', 'DEFAULT_' + 'POSE_TOLERANCE', 'UNCERTAIN_' + 'MARGIN', 'DEFAULT_' + 'ATTEMPT_WINDOW_MS',
  'GHOST_' + 'BOB_', 'BONES_' + 'SWAY_', 'MAX_' + 'TAKES_PER_ITEM', 'MAX_' + 'DECLARED_KEYS', 'STYLEGUIDE_' + 'ROUTE_',
];

describe('P89: what true-skeleton task 1 removed is gone', () => {
  it('the deleted files and folders no longer exist', () => {
    for (const p of DELETED_PATHS) expect(existsSync(join(root, p)), p).toBe(false);
  });

  it('no file imports a deleted module', () => {
    for (const m of DELETED_MODULES) {
      const re = new RegExp(`from\\s+['"][^'"]*${m.replace(/\//g, '\\/')}(?:\\.ts)?['"]|import\\(\\s*['"][^'"]*${m.replace(/\//g, '\\/')}['"]`);
      expect(code(re), m).toEqual([]);
    }
  });

  it('no file uses a deleted name', () => {
    for (const n of DELETED_NAMES) expect(code(new RegExp(`\\b${n}`)), n).toEqual([]);
  });

  it('the session controller has no attempt collector, no frame Checker and no Start step, and the Public API has no camera-era helper', () => {
    const controller = text.get('skeleton/session/controller.ts') ?? '';
    expect(controller).not.toMatch(/collector|armed|needResume|deps\.checker/);
    const index = text.get('skeleton/index.ts') ?? '';
    expect(index).not.toMatch(/checker\/|player\/|POSE_|HAND_|DTW_/);
  });

  it('the app registration has no frame Checker and no `features` hook', () => {
    const reg = text.get('skeleton/shell/appRegistry.ts') ?? '';
    expect(reg).not.toMatch(/readonly checker\?|readonly features\?/);
  });

  it('there is no styleguide page: the Hub, the app routes and nothing else (the old hash is an unknown route)', () => {
    expect(code(/\bstyleguide\b/i).filter((p) => !p.endsWith('.test.ts'))).toEqual([]);
  });
});
