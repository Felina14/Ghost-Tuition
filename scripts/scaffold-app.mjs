// The new-app template (true-skeleton Req 6, design.md "Scaffold hook and template"). The scaffold-app hook runs this script when an
// apps/<name>/lesson.json or examples/<name>/lesson.json is created: it writes the files an app needs that do not exist yet, and never overwrites one.
//
//   node scripts/scaffold-app.mjs apps/<name>
//   node scripts/scaffold-app.mjs examples/<name>
//
// An app is a lesson.json, a checker module, a theme and its index.ts (skeleton-boundary.md), plus its own work area mounted through
// `stageArt.mountWork`. Every file imports only the Skeleton's public entry. Nothing here names an existing app or a domain word.
import { existsSync, mkdirSync, writeFileSync } from 'node:fs';
import { basename, dirname, join } from 'node:path';
import { pathToFileURL } from 'node:url';

/** The public entry as seen from an app's own folder (apps/<name>/). A file one folder deeper gets one more `../`. */
export const DEFAULT_SKELETON_IMPORT = '../../skeleton/index';

/** An app id is the folder name: lower-case letters, digits and dashes, starting with a letter (the route id rule). */
export const APP_ID_PATTERN = /^[a-z][a-z0-9-]*$/;

/** The folders a new app may be scaffolded in: an app under apps/ or an example under examples/ (rib-xylophone Req 2.5). Both sit two levels under the repository root, so the template's import path is the same. */
export const SCAFFOLD_DIR_PATTERN = /(^|\/)(apps|examples)\/[^/]+\/?$/;

/**
 * The files of a new app, keyed by their path inside the app folder. `skeleton` is the import specifier of the public entry from the app folder; the
 * default fits apps/<name>/, and a test that builds the app somewhere else passes its own. Pure.
 */
export function appTemplate(id, { skeleton = DEFAULT_SKELETON_IMPORT } = {}) {
  if (!APP_ID_PATTERN.test(id)) throw new Error(`"${id}" is not a valid app id (lower-case letters, digits and dashes, starting with a letter)`);
  const deeper = `../${skeleton}`;
  return {
    'checker.ts': `// The checker of ${id}: a small Interpreter and the rule that judges what it reports. Pure: the same input always gives the same result.
// TODO: replace the counting example with what this app teaches. Keep the three statuses, and return \`uncertain\` whenever the code cannot tell.
import type { AppEvent, CheckResult, Interpreter, Item, JsonValue } from '${skeleton}';

/** The smallest value the example counts to. */
export const MIN_VALUE = 0;
/** The largest value the example counts to. Nine keeps one digit on screen; change it with the rule. */
export const MAX_VALUE = 9;

export interface State {
  readonly value: number;
}

/** Up and Down change the value; Enter gives it as the answer. Every other input is ignored. */
export const interpreter: Interpreter<State> = {
  eventTypes: ['answered'],
  initial: () => ({ value: MIN_VALUE }),
  step(state, input) {
    if (input.kind === 'context') return { state: { value: MIN_VALUE }, events: [] };
    if (input.kind !== 'key' || input.repeat === true) return { state, events: [] };
    if (input.key === 'ArrowUp') return { state: { value: Math.min(MAX_VALUE, state.value + 1) }, events: [] };
    if (input.key === 'ArrowDown') return { state: { value: Math.max(MIN_VALUE, state.value - 1) }, events: [] };
    if (input.key === 'Enter') return { state, events: [{ type: 'answered', payload: { value: state.value } }] };
    return { state, events: [] };
  },
  inProgress: () => false,
  resetGesture: (state) => state,
  committed: (state): JsonValue => ({ value: state.value }),
};

/** The answer an item asks for (\`target.answer\`), or null when the item has none the rule can read. */
export function answerOf(item: Item | null): number | null {
  const answer = item?.target?.['answer'];
  return typeof answer === 'number' && Number.isInteger(answer) ? answer : null;
}

/** Judges an \`answered\` event. No readable answer or value gives \`uncertain\`, never \`mistake\`. Other events give no result. */
export function onAppEvent(event: AppEvent, item: Item | null): CheckResult | null {
  if (event.type !== 'answered') return null;
  const expected = answerOf(item);
  const actual = event.payload['value'];
  if (expected === null || typeof actual !== 'number') return { status: 'uncertain' };
  if (actual === expected) return { status: 'correct' };
  return { status: 'mistake', mistake: { code: 'wrong-value', bodyPart: 'value', expected: String(expected), actual: String(actual), hint: \`Make it \${expected}.\` } };
}
`,
    'theme.css': `/*
 * Theme of ${id}. Decoration only, scoped to this app's screens. An app may override only --bones-accent-warm and add decoration; it keeps the dark
 * background, the bone-white characters and the single mint learner accent, and uses the shared tokens (--bones-*) for every value (theme.md).
 */
[data-app='${id}'] {
  /* --bones-accent-warm: var(--bones-accent-warm); */
}
`,
    'work/index.ts': `// The work area of ${id}, mounted by the lesson through \`stageArt.mountWork\`. Output only: it draws what the Interpreter commits and never judges.
// TODO: draw this app's own work here. Send any touch to the lesson with \`host.input\` or \`host.press\`.
import type { WorkHost, WorkState, WorkView } from '${deeper}';

export function mountWork(host: WorkHost): WorkView {
  const root = host.element.ownerDocument.createElement('p');
  root.className = 'bones-work-sample';
  host.element.append(root);
  return {
    update(state: WorkState) {
      root.textContent = JSON.stringify(state.committed);
    },
    destroy() {
      root.remove();
    },
  };
}
`,
    'index.ts': `// Registration of ${id} with the Skeleton. Code only. The host entry loads every apps/*/index.ts, so nothing else needs editing.
import { registerApp } from '${skeleton}';
import './theme.css';
import { interpreter, onAppEvent } from './checker';
import { mountWork } from './work/index';

registerApp('${id}', {
  interpreter,
  onAppEvent: (event, item) => onAppEvent(event, item),
  stageArt: { mountWork },
});
`,
    'tests/checker.test.ts': `// The checker of ${id}: the three statuses and the bounds of the value. fast-check runs each property 100 times (the shared setup).
import fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import type { Item } from '${deeper}';
import { interpreter, MAX_VALUE, MIN_VALUE, onAppEvent } from '../checker';

const item = (target?: Record<string, unknown>): Item => ({ id: 'i1', label: 'One', pass: { consecutiveCorrect: 1 }, ...(target ? { target: target as never } : {}) });
const answered = (value: unknown) => ({ type: 'answered', payload: { value } as never });

describe('the checker', () => {
  it('is correct for the answer and a mistake for any other value', () => {
    fc.assert(fc.property(fc.integer({ min: MIN_VALUE, max: MAX_VALUE }), fc.integer({ min: MIN_VALUE, max: MAX_VALUE }), (answer, value) => {
      expect(onAppEvent(answered(value), item({ answer }))?.status).toBe(value === answer ? 'correct' : 'mistake');
    }));
  });

  it('is uncertain, never a mistake, when the item has no readable answer', () => {
    fc.assert(fc.property(fc.oneof(fc.constant(undefined), fc.string(), fc.double()), fc.integer(), (answer, value) => {
      fc.pre(!(typeof answer === 'number' && Number.isInteger(answer)));
      expect(onAppEvent(answered(value), item(answer === undefined ? undefined : { answer }))).toEqual({ status: 'uncertain' });
    }));
  });

  it('keeps the value between its bounds for any keys', () => {
    fc.assert(fc.property(fc.array(fc.constantFrom('ArrowUp', 'ArrowDown', 'Enter', 'x')), (keys) => {
      let s = interpreter.initial();
      for (const key of keys) s = interpreter.step(s, { kind: 'key', t: 0, key }).state;
      expect(s.value).toBeGreaterThanOrEqual(MIN_VALUE);
      expect(s.value).toBeLessThanOrEqual(MAX_VALUE);
    }));
  });
});
`,
  };
}

/** Writes the template into `appDir` (an apps/<name> folder), skipping every file that exists. Returns the files created and skipped. */
export function scaffoldApp(appDir, opts = {}) {
  const id = basename(appDir);
  const files = appTemplate(id, opts);
  const created = [];
  const skipped = [];
  for (const [rel, text] of Object.entries(files)) {
    const full = join(appDir, rel);
    if (existsSync(full)) {
      skipped.push(rel);
      continue;
    }
    mkdirSync(dirname(full), { recursive: true });
    writeFileSync(full, text);
    created.push(rel);
  }
  return { created, skipped };
}

const isMain = process.argv[1] !== undefined && import.meta.url === pathToFileURL(process.argv[1]).href;
if (isMain) {
  const dir = process.argv[2];
  if (!dir || !SCAFFOLD_DIR_PATTERN.test(dir)) {
    console.error('Usage: node scripts/scaffold-app.mjs apps/<name> | examples/<name>');
    process.exit(1);
  }
  const { created, skipped } = scaffoldApp(dir.replace(/\/$/, ''));
  for (const f of created) console.log(`created ${f}`);
  for (const f of skipped) console.log(`kept ${f} (it exists)`);
}
