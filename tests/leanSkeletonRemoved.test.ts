// lean-skeleton P63 (Req 8.2, 3.8, 9.8): no import of a removed module remains. A search over the working tree, excluding `node_modules`, `dist`,
// `.git` and `.kiro/specs`, for every removed import path, removed export name and removed package name. Absence checks in tests (this file, the
// P64, P77 and P78 tests) may name a removed thing as text to prove it is gone; only an import, or code outside a test, counts as a use.
import { existsSync, readdirSync, readFileSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { importsOf, stripComments } from '../scripts/check-boundaries.mjs';

const root = join(import.meta.dirname, '..');
const SKIP = new Set(['node_modules', 'dist', '.git']);
function walk(dir: string, out: string[] = []): string[] {
  for (const name of readdirSync(join(root, dir))) {
    if (SKIP.has(name)) continue;
    const rel = dir === '.' ? name : `${dir}/${name}`;
    if (rel === '.kiro/specs') continue;
    if (statSync(join(root, rel)).isDirectory()) walk(rel, out);
    else out.push(rel);
  }
  return out;
}
const files = walk('.');
const code = files.filter((p) => /\.(ts|tsx|mts|mjs|js|cjs)$/.test(p));
const isTest = (p: string): boolean => /\.test\.[cm]?[jt]sx?$/.test(p);
const read = (p: string): string => readFileSync(join(root, p), 'utf8');

/** Import paths of the folders and files lean-skeleton deleted (tasks 1 to 6), as they would appear in an import specifier. */
const REMOVED_IMPORTS: readonly RegExp[] = [
  /(^|\/)skeleton\/(tracker|zones|author|recorder|voice|pad|readout|cutout)(\/|$)/,
  /(^|\.\/|\.\.\/)(tracker|zones|author|recorder|voice|pad|readout)\//,
  /(^|\/)server\//,
  /(^|\/)power\//,
  /scripts\/run-ts(\.mjs)?$/,
  /airGesture$/,
  /checker\/takes$/,
  /gate\/handNotices$/,
  /strokes\/(airPen|airPenController|penControl|guide|guideDraw|guideView)$/,
  /shell\/(takes|requiredForItem)$/,
  /ui\/components\/(airSwitch|preview|checklist|banner)$/,
  /avatar\/(trail|regions)$/,
  /transcript\/(pushToTalk|pushToTalkClient|talkControl)$/,
  /recap\/(relayAdapter|beat|beatPlayer|webBeatAudio|chant|chantView)$/,
  /(session|manifest)\/steps$/,
  /manifest\/keysPad$/,
];

/** Names the deleted modules exported. None may appear in code outside a test. */
const REMOVED_EXPORTS = [
  'createTracker', 'createMediaPipeFactory', 'createBrowserCameraSource', 'toAnatomicalSide', 'toDisplayX', 'sideOfRawX', 'sideOfDisplayX', 'displayBand',
  'displayIsMirrored', 'rawXToBoxX', 'zoneAt', 'zoneIndexAtRawX', 'frameRect', 'mountAuthorScreen', 'closestTake', 'takeDistances', 'symmetricDistance',
  'parseRecording', 'framesOfRecording', 'createRecorder', 'createVoiceClient', 'createVoiceCoach', 'resolveRelayUrl', 'validateRelayMessage',
  'createBrowserMicCapture', 'createPushToTalk', 'createAnswerPushToTalk', 'renderTalkControl', 'createAudioOutput', 'createRecapRelay', 'voiceEventMessage',
  'helloMessage', 'audioStartMessage', 'startVoiceMode', 'cooldownStep', 'typedLanguage', 'takePicker', 'pickerOptions', 'authorCard',
  'MAX_PUSH_TO_TALK_MS', 'TRANSCRIPT_WAIT_MS', 'TALK_KEY', 'PEN_KEY', 'VOICE_EVENT_COOLDOWN_MS', 'MIRRORED_PREVIEW', 'HANDEDNESS_SWAPPED_FOR_UNMIRRORED_INPUT',
  'SIDE_BORDER_TOLERANCE', 'HAND_NOTICE_MS', 'AUTHOR_ROUTE_ID',
];

/** Packages only the removed server used. None may be imported or depended on. */
const REMOVED_PACKAGES = [/^@aws-sdk\//, /^@smithy\//, /^ws$/, /^esbuild$/];

describe('P63: no import of a removed module remains', () => {
  it('P63: searches the working tree, not node_modules, dist, .git or .kiro/specs', () => {
    expect(code.length).toBeGreaterThan(300);
    expect(code.some((p) => p.startsWith('node_modules/') || p.startsWith('dist/') || p.startsWith('.kiro/specs/'))).toBe(false);
    for (const gone of ['server', 'power', 'skeleton/tracker', 'skeleton/zones', 'skeleton/author', 'skeleton/recorder', 'skeleton/voice', 'skeleton/cutout', '.kiro/specs/camera-mirror-fix', '.dockerignore']) {
      expect(existsSync(join(root, gone)), gone).toBe(false);
    }
  });

  it('P63: no file imports a removed path or a removed package', () => {
    const hits: string[] = [];
    for (const p of code) {
      // A test may hold an import line inside a string, as a synthetic bad file for the boundary check; only its own import statements count.
      const specs = isTest(p)
        ? [...stripComments(read(p)).matchAll(/^\s*(?:import|export)\b[^'"`;]*?\bfrom\s*['"]([^'"]+)['"]|^\s*import\s*['"]([^'"]+)['"]/gm)].map((m) => ({ spec: (m[1] ?? m[2]) as string }))
        : importsOf(stripComments(read(p)));
      for (const { spec } of specs) {
        if (REMOVED_IMPORTS.some((re) => re.test(spec)) || REMOVED_PACKAGES.some((re) => re.test(spec))) hits.push(`${p}: ${spec}`);
      }
    }
    expect(hits).toEqual([]);
  });

  it('P63: no code outside a test names a removed export', () => {
    const hits: string[] = [];
    for (const p of code.filter((x) => !isTest(x))) {
      const text = stripComments(read(p));
      for (const n of REMOVED_EXPORTS) if (new RegExp(`\\b${n}\\b`).test(text)) hits.push(`${p}: ${n}`);
    }
    expect(hits).toEqual([]);
  });

  it('P63: package.json depends on no removed package and runs no removed script', () => {
    const pkg = JSON.parse(read('package.json')) as { dependencies?: Record<string, string>; devDependencies?: Record<string, string>; scripts?: Record<string, string> };
    const deps = [...Object.keys(pkg.dependencies ?? {}), ...Object.keys(pkg.devDependencies ?? {})];
    expect(deps.filter((d) => REMOVED_PACKAGES.some((re) => re.test(d)))).toEqual([]);
    expect(Object.values(pkg.scripts ?? {}).join('\n')).not.toMatch(/server|run-ts|power\//);
  });
});
