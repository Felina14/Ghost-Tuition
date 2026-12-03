# Design Document

> Note (4 Dec 2026): Bones Sign, Ghost Writer and Air Braille (repo-cleanup), and hand tracking, Author Mode, voice and the server (lean-skeleton), described here were removed; the git history keeps them. Ghost Tuition is now touch and keyboard only, with two apps and Bones as the only teacher.

## Overview

This design implements `requirements.md` of this spec (approved, unchanged). It makes `/skeleton` a real template: it deletes what neither app uses, moves Photo Run's code into `apps/run`, moves Phantom Abacus's code into `apps/abacus`, and adds a build check so the skeleton cannot learn a domain word again.

The rule (Felina, 3 Dec 2026): `/skeleton` holds only what both apps use, or what the host page and the Hub need for both. Nothing in it may know what a rod, a bead, a sum, a lane, a photo or a sticker is.

Almost no new code is written. Three things are new: a stricter `scripts/check-boundaries.mjs`, a handful of small generic hooks on the existing `WorkHost` and `WorkView` (only where a move would otherwise break the lesson screen), and a template change for the scaffold hook. Everything else is a deletion or a plain file move in the working tree. The driver commits each task with git, which records the moves as renames. No git command runs here.

Design goals, in priority order:

1. **Nothing the learner sees changes.** The Hub, Phantom Abacus and Photo Run match the baseline screenshots (`_planning/shots/baseline`) at 1280x720 after every task (Req 1.8, 2.14, 3.8, 4.7).
2. **Every task ends green** (`npm test` and `npm run build`), and no abacus task ends half moved (Req 1.4, 4.6).
3. **Judging is untouched** (correctness.md). No checker, interpreter, lesson-engine or solver rule changes. Moved modules keep their tests, including their fast-check properties.
4. **Small.** If a move is tangled, stop at the last green state and write `TANGLED:` in `tasks.md` (Req 4.10).

Steering followed: product.md, structure.md, tech.md, skeleton-boundary.md, correctness.md, accessibility.md, theme.md.

## Architecture

### What goes, what stays, what moves

| Group | Modules | Fate | Task |
|---|---|---|---|
| Dead code | `checker/pose`, `sequence`, `features`, `landmarks`, `collector`; `player/player.ts`; `types/frame.ts`, `types/handFlags.ts`; dead constants; `a11y/shortcutKey.ts`, `home/tabOrder.ts`, `ui/components/badge.ts`, `reward/`, `illustration/`, illustration half of `manifest/keysIllustration.ts`; the `keys` manifest field; unused `index.ts` exports; ghost coach skin if unused; styleguide page and route; `manifest/print.ts` and `board/move.ts` if only tests use them | delete (found by search, not by this list alone) | 1 |
| Photo Run | `stillImage/`, `stage/playfield.ts`, `mediapipe/` | move to `apps/run` | 2 |
| Generic hooks | `StageArt.layout`, `StageArt.chrome`, the `WorkState` and `WorkView` display fields (see "The three generic hooks") | add to `skeleton/stage/art.ts` and wire in `lessonScreen.ts` | 3 |
| Abacus screen | `board/`, the demo model and view and `demo/handOverlay.ts`, `strokes/` with the touch canvas and typed answer, `practice/`, `freePractice/`, `prompt/`, `stage/lookLayout.ts`, the board styling of `ui/look.css`, `ui/components/valueReadout.ts`, `ui/components/popBanner.ts`, `fx/`; the step player and speed controls stay | move to `apps/abacus` in one task, and delete the Look bar branch | 4 |
| (folded) | tasks 5 and 6 | folded into task 4 | 5, 6 |
| Boundary check | `scripts/check-boundaries.mjs` | extend | 7 |
| Scaffold and docs | `.kiro/hooks/scaffold-app-on-lesson.json`, its template, README, steering | edit | 8 |

What stays in `/skeleton` after the spec: lesson engine, checker and interpreter interfaces and helpers, session controller, input slots and key delivery, gate, manifest parser, Bones and his bubble, captions, sound, stage layouts and keep-out rectangles, ambient layer, Hub, lesson screen shell, app registry, recap, tokens and shared components (button, card, dock, overlay, panel, stage, status card, tools tray, top bar, info sheet), and `index.ts`.

### Runtime shape after the change

```
src/main.ts -> skeleton/shell (Hub, router, lessonScreen)
                    lessonScreen: top bar, progress row, Bones + bubble, Tools tray, pause,
                                  settings and info sheets, primary action, near-miss pointer
                    mounts  reg.stageArt.mountWork(host)  -> the app's own Work_Area
apps/abacus/index.ts -> stageArt.mountWork -> apps/abacus/work/ (board, hand overlay, demo on the board,
                         touch canvas, typed answer, practice, value readout, pop banner)
apps/run/index.ts    -> stageArt.mountWork -> apps/run/play/work.ts (unchanged)
```

Both apps now reach the lesson screen the same way. `lessonScreen.ts` no longer has a branch for "the Skeleton's own board" and the `ownsWork` flag disappears, because every app owns its work area.

### How the abacus screen is moved without a half-moved state

Re-slicing approved by Felina on 3 Dec 2026, after the `TANGLED:` notes under the old tasks 3, 4 and 5: the abacus screen is one branch of `lessonScreen.ts` (the "Look bar" branch), and its groups use each other, so they cannot move one at a time. The work is done in two tasks:

1. **Task 3: the three generic hooks** (next section), each with a test. They are wired into `lessonScreen.ts` for any app that supplies them. No app supplies them yet, so nothing changes on screen.
2. **Task 4: one move.** The abacus registers `stageArt.mountWork`, `layout` and `chrome`, and its work view draws the board, the hand, the readout and the banner from the work state. In the same task the files move with their tests (plain moves), the Look bar branch of `lessonScreen.ts` is deleted, and the `ownsWork` flag goes, because every app now owns its work area. Tests and build pass, and the driver compares the screenshots before task 5's heading is reached.

### The three generic hooks

None of them names a board, a rod or a bead. All are optional fields in `skeleton/stage/art.ts`: an app that leaves them out (Photo Run today) gets the lean layout and chrome it has now.

**(a) `StageArt.layout`: an app-supplied screen layout.** A pure function the lesson screen calls on every relayout:

```ts
readonly layout?: (input: { readonly vw: number; readonly vh: number; readonly bubbleText: string }) => {
  readonly slots: { readonly bar: UnitRectPx; readonly work: UnitRectPx; readonly teacher: UnitRectPx; readonly bubble: UnitRectPx; readonly action: UnitRectPx; readonly tray: UnitRectPx; readonly side: UnitRectPx };
  readonly keepOut: readonly UnitRectPx[];       // the ambient ghosts stay out of these (the lesson adds an open tray or recap itself)
  readonly bubbleFontPx: number;                  // the bubble's font size, so its whole text fits
  readonly workSize: { readonly w: number; readonly h: number }; // passed to WorkView.resize
};
```

`UnitRectPx` is `{ x, y, w, h }` in CSS pixels (the existing `Rect`). The lesson screen places its slots at these rectangles. A throw, or a non-finite rectangle, is reported once through `diagnostic` and the lean layout is used.

**(b) `StageArt.chrome`: app-supplied chrome flags.**

```ts
readonly chrome?: {
  readonly iconOnlyBar?: boolean;                 // the top bar shows icon buttons only
  readonly primary?: { readonly label: string; readonly action: 'end-attempt' }; // the one primary button, named by the app
  readonly trayRows?: readonly ('pause' | 'motion' | 'keys' | 'demo-controls' | 'retry')[]; // extra Tools tray rows the skeleton already knows how to build
};
```

The primary action keeps the existing rules: disabled with a text reason while paused, before the lesson starts, or while a demonstration plays; replaced by "See your recap" when the lesson is complete.

**(c) The display fields of the work state and the work view.**

```ts
interface WorkState {                             // added, all read only
  readonly display: JsonValue | null;             // what to draw instead of `committed`: a demonstration step's visual, or the value held under a result banner
  readonly mark: string | null;                   // the part a mistake names (`bodyPart`), to outline and label; null when none
  readonly celebrate: boolean;                    // a correct result is on show
}
interface WorkView {                              // added, all optional
  nudge?(part: string): void;                     // a mistake names this part: shake it once (the skeleton calls it only when motion is allowed)
  showStep?(step: DemoStep | null, progress01: number): void; // a demonstration step is on show, and how far through it is; null when it is over
  readonly readout?: () => string | null;         // a short value the lesson screen may announce or show above the work; null for none
}
```

The skeleton never reads `display`, `mark` or a step's `visual`; it only passes them on. Judging is unchanged: the Interpreter and the Checker see what they saw before, and nothing in these fields reaches them.

**What stays in the skeleton.** The generic step player (`demo/player.ts`) and the speed controls (`player/controls.ts`) stay: the lesson screen plays any app's steps and puts each caption in Bones's bubble. `DemoStep` becomes `{ caption: string; visual?: JsonValue }`, and `validateDemoSteps` checks only the caption and that `visual` is JSON. The stroke and transcript normalisers and the slot router stay too; they name no domain word.

**`look.css` is split.** The generic chrome it styles (the icon-only top bar, the primary button and the ask pill beside it, the tray rows, the bubble and Bones's column, the status side) stays in the skeleton, under class names that name no domain word. The board styling (the frame, the counters, the hand, the readout, the banner over the board) moves to `apps/abacus`, imported by the abacus `index.ts` the way its `theme.css` already is.

### Keys

Today `session/keys.ts` delivers the keys that the manifest `keys` field declares. The field goes (Req 2.9), so delivery uses one fixed set, `DELIVERED_KEYS`: Left, Right, Up, Down, B, Enter, Backspace, Escape. They are ordinary keyboard keys, not abacus words. Run reads its keys through `WorkHost.press` from its own listener or from the same set, so its behaviour does not change; task 1 checks this with a test before the field is removed. Delivery keeps its rules: no delivery while a text field has focus, none with Ctrl, Meta or Alt, held-key state for auto-repeat, and shortcuts work with the Tools tray closed.

## Components and Interfaces

### Skeleton public API changes (`skeleton/index.ts`)

- **Removed** (Req 2.5): every export that no app and no skeleton module uses, and the exports of moved modules (board, demo, strokes, practice, prompt, transcript, still image, playfield, segmenter loader, look layout, fx).
- **Kept or added**: `WorkHost` and `WorkView` with the hooks above if added, `DemoStep`, `InterpreterInput`, `StageArt`, `diagnostic`, the Bones, bubble, tray, button and token helpers both apps use.
- `publicApi.test.ts` is updated in each task so it lists exactly the surviving exports (P92).
- No `any` in public types (tech.md).

### The app's work area (`apps/abacus/work/`)

```ts
// apps/abacus/work/index.ts: the abacus's own Work_Area (Req 4.1)
import type { WorkHost, WorkView } from '../../../skeleton'; // public API only
export function mountWork(host: WorkHost): WorkView;
```

- `mountWork` builds the board, the hand overlay, the value readout and the banner inside `host.element`, and returns `update`, `resize`, `nudge`, `showStep` and `readout`. The layout is the app's `stageArt.layout`, moved from `stage/lookLayout.ts`.
- `update(state)` reads `state.committed` (the Interpreter's display JSON) and draws it. It never decides a result.
- The abacus `index.ts` registers `stageArt: { mountWork, locate, label, drawDemo? }`. `locate` and `label` already exist for the wrong-rod outline and label (the near-miss pointer stays in the skeleton, generic).
- The module split inside the app follows the old skeleton folders (`board/`, `demo/`, `strokes/`, `practice/`, `prompt/`, `fx/`, `transcript/`, `ui/`) so that history shows plain renames.

### Constants that move

A constant with no user left in `/skeleton` moves with its code into `apps/abacus/constants.ts` or `apps/run/constants.ts`, with its comment and its test. Constants shared by both stay in `skeleton/constants.ts`. This is found by search at each task (Decision 5).

### `lessonScreen.ts` after the change

It keeps: top bar, progress row, Bones and his speech bubble, the single primary action, near-miss pointer, Tools tray (toggle, collapsed by default, Esc), pause card in the status dock, settings and info sheets, ambient keep-out rectangles, recap, key delivery, and the mounting of `mountWork`. It loses all imports of board, demo, strokes, practice, prompt, value readout, pop banner and fx. Its line count drops by roughly the moved code; the real number is measured in task 9.

### Generic cores kept in the skeleton (Req 4.3)

The step player (`demo/player.ts`, timing only, no board knowledge) and the pop banner (a result banner that pops) were the candidates. The rule:

- **Keep in the skeleton** only if both apps use it, or the code left after removing board knowledge is a clear generic unit used by the lesson screen itself (for example the lesson screen plays the steps and calls `showStep`).
- **Otherwise move it whole** to `apps/abacus`.

Outcome (re-slicing, 3 Dec 2026): the step player and its speed controls are kept, because the skeleton plays the steps and Bones's text and the board only shows them. The pop banner moves with the board, because Photo Run has its own "Caught!" overlay and does not use it.

### Boundary check (`scripts/check-boundaries.mjs`, Req 5)

New exported pure functions, tested without the file system (Req 5.7):

```js
export const DOMAIN_WORDS = ['rod','bead','soroban','abacus','abaci','lane','sticker','photo'];
export const DOMAIN_SCAN_EXTENSIONS = ['.ts','.tsx','.css','.json','.html'];
export const DOMAIN_ALLOW_LIST = []; // { file, word, reason }

/** words(text): lower-cased word tokens of text, split on non-letters and on camelCase humps. */
export function wordTokens(text): { word, line }[];
/** findDomainWords(path, text, allow = DOMAIN_ALLOW_LIST): [{ file, line, word }] after the allow-list. */
export function findDomainWords(path, text, allow);
/** staleAllowEntries(allow, findingsBeforeAllow): entries that match nothing, or have no reason. */
export function checkAllowList(allow, raw);
/** crossAppImports(path, text): [{ file, line, spec, target }] where an app imports another app. */
export function crossAppImports(path, text);
```

How matching works:

- `wordTokens` splits each line on any non-letter character and on lower-to-upper case changes (`renderBead` gives `render`, `bead`; `lane_count` gives `lane`, `count`). A token matches when it equals a Domain_Word or the word plus `s` or `es`. So `photograph`, `planet`, `rodent`, `sticky` and `belane` do not match, and `Beads`, `PHOTOS`, `Soroban's` do.
- Comments are not stripped: the scan reads raw text (Req 5.1). File paths are scanned too, so a file named `bead.ts` in `/skeleton` fails.
- `crossAppImports` reuses `importsOf` and `stripComments` (existing). A relative specifier is resolved against the importing file with POSIX path joining; if it lands in `apps/<b>/` and the file is in `apps/<a>/` with a differing from b, it is a violation. A specifier that contains `apps/<b>` (alias or absolute) is checked the same way. `src/` importing apps is not checked, because the host entry starts the shell.
- The existing rules stay as they are. One rule changes: `@mediapipe/*` is no longer forbidden in an app, because an app that needs a model loads it itself (Req 3.7); it stays forbidden in `/skeleton`. This edit happens in task 2, where it is first needed. The camera, microphone, audio and WebSocket bans in apps are unchanged.
- Messages name file, line and word or import: `skeleton/x.ts:12: domain word "bead" (skeleton must not know what a bead is)`; `apps/run/a.ts:3: imports apps/abacus/b (an app must not import another app)`.

### Scaffold hook and template (Req 6)

The hook still creates `lesson.json`, `checker.ts`, `theme.css`, `index.ts` and `tests/`. It adds `work/index.ts`, a minimal work area:

```ts
import type { WorkHost, WorkView } from '../../../skeleton';
export function mountWork(host: WorkHost): WorkView {
  const root = host.element.ownerDocument.createElement('div');
  host.element.append(root);
  return { update(state) { root.textContent = JSON.stringify(state.committed); } /* + size() as the type requires */ };
}
```

and its `index.ts` registers `stageArt: { mountWork }`. The template has no Domain_Word, imports only the public API, and the hook test builds a sample app in a temporary folder, runs the boundary functions and the typecheck on it, then removes it.

## Data Models

### Named constants

| Constant | Start value | Rationale |
|---|---|---|
| `DOMAIN_WORDS` | `rod, bead, soroban, abacus, abaci, lane, sticker, photo` | The seven words in the brief plus the Latin plural `abaci`. Plurals `s`/`es` are added by the matcher, not listed. |
| `DOMAIN_SCAN_EXTENSIONS` | `.ts .tsx .css .json .html` | Code, styles, manifests and the host page: every place a word can hide. Markdown is not shipped code. |
| `DOMAIN_ALLOW_LIST` | `[]` | The brief prefers none. Each entry needs `file`, `word` and a non-empty `reason`. |
| `DELIVERED_KEYS` | `ArrowLeft, ArrowRight, ArrowUp, ArrowDown, b, B, Enter, Backspace, Escape` | The keys the abacus uses today, now fixed because the `keys` field goes. Generic keyboard keys. |
| `DEMO_STEP_MS` | unchanged | Stays with the step player if the player stays; moves to the app otherwise. |
| `LOOK_BANNER_MS`, `GHOST_*`, look and board constants | unchanged values | Move with their code. Values and comments do not change. |
| Dead constants (`POSE_*`, `HAND_*`, `DTW_*`, `CONFIDENCE_THRESHOLD`, `RECORDING_FRAME_RATE_HZ`, `MIN_SEQUENCE_FRAMES`, `MIN_FEATURE_VISIBLE_FRAMES`, `DEFAULT_POSE_TOLERANCE`, `UNCERTAIN_MARGIN`) | removed | No non-test reader. Deleted with their lines in `constants.test.ts`, `immersiveConstants.test.ts` and `leanConstants.test.ts`. |

Reference numbers (documentation only, not code): before = 564407 bytes bundle, 679 tracked files, 16,638 / 1,150 / 3,571 lines in `/skeleton` / `apps/abacus` / `apps/run`.

### Manifest

`keys` is removed from the `LessonManifest` type, the parser and both `lesson.json` files. A manifest that still has `keys` behaves like any other unknown field (as in lean-skeleton Decision 7). No new rejection rule.

### Public API types

`WorkHost` and `WorkView` gain the optional hooks above only when used. `DemoStep.visual` is `JsonValue`, not a board type. The `DemoVisual` union (`board`, `dots`, `illustration`) moves to the abacus.

## Correctness Properties

Existing judging properties stay green and move with their modules: abacus state and solver, sum judge, board read and slide, stroke normalisation, lesson engine, scoring, cutout verdict, playfield layout. The numbering continues from lean-skeleton (P58 to P79). Each property is one Vitest test, fast-check where marked (100 runs from the shared setup).

| # | Test | Kind | Generators or inputs | Requirements |
|---|---|---|---|---|
| P80 | `findDomainWords` finds every Domain_Word in any case and plural, in code, CSS, JSON, HTML and comments, with the right line number | property | `fc.constantFrom(DOMAIN_WORDS)`, case transform, suffix `''`/`s`/`es`, surrounding text, line position | 5.1, 5.2, 5.8, 5.10 |
| P81 | No hit when the word is part of a longer word | property | domain word with 1 to 5 random letters added before or after (excluding the plural suffixes), plus fixed cases `photograph`, `belane`, `rodent`, `sticky`, `planet` | 5.8 |
| P82 | camelCase and snake_case parts are words: `renderBead`, `bead_row`, `BEAD`, `laneCount` hit; `Planet`, `Photograph` do not | unit | fixed table | 5.1, 5.8 |
| P83 | Allow-list: an exact `{file, word, reason}` entry passes; a different file or word still fails; an entry with an empty reason or one that matches nothing is reported | unit and property | random file and word pairs | 5.3, 5.4 |
| P84 | Real tree: no file under `skeleton/` (path or content) has a Domain_Word, and `DOMAIN_ALLOW_LIST` is empty or every entry has a reason | unit over the real tree | read the repo | 1.2, 5.1, 5.4 |
| P85 | `crossAppImports`: for random app names a and b, a relative import from `apps/a/..` into `apps/b/..` is reported when a differs from b, and not when equal; an import of `skeleton` and a package import pass; a `src/` file importing an app passes | property | `fc.constantFrom` app names, random depth and file names | 5.5, 5.9 |
| P86 | Messages name the file, the line and the word or import | unit | one finding of each kind | 5.10 |
| P87 | Existing boundary tests pass unchanged except the `@mediapipe` rule: forbidden in `skeleton/**`, allowed in `apps/**`; camera, mic, audio, WebSocket and deep imports are still forbidden in apps | unit | existing synthetic files plus new cases | 3.4, 3.7, 5.6 |
| P88 | Move check: for each moved module, its source and test files exist at the new path and no file remains at the old path | unit over the real tree (list in the test, added per task) | path lists | 1.5, 3.1 to 3.3, 4.2 |
| P89 | Removal search: no file outside `node_modules`, `dist` and `.kiro/specs` imports a deleted module or uses a deleted export or constant | unit over the real tree (list grows per task) | path and name lists | 2.1 to 2.8, 2.12 |
| P90 | Key delivery: each key in `DELIVERED_KEYS` is delivered with the tray closed; other keys, Ctrl, Meta, Alt combos and keys typed in a text field are not; auto-repeat follows the held-key rule | property | random key, modifier and focus kind | 2.10, 4.7 |
| P91 | No `keys` field in `skeleton/types`, the parser or either `lesson.json`; a manifest with `keys` parses as with any unknown field | unit | read files and parse | 2.9 |
| P92 | Public API: every name exported from `skeleton/index.ts` has a user outside its own module and tests; none names a moved module | unit over the real tree | read exports, search | 2.5, 3.5, 4.4 |
| P93 | No `@mediapipe` import and no `mediapipe` folder under `skeleton/`; `apps/run` imports it only from its own loader | unit over the real tree | text search | 3.4, 3.5 |
| P94 | Abacus work view: `mountWork` mounts inside `host.element`; `update` with a committed board draws the matching bead and rod positions; a bead click and the Check action reach the host as the same inputs as before | unit (jsdom), fake host | the moved board and view tests, plus one host test | 4.1, 4.7 |
| P95 | `showStep` shows a demonstration step on the same board (47 + 38 as in the baseline); `showStep(null)` returns the board to the learner's state | unit (jsdom) | the existing demo steps for 47 + 38 | 4.7 |
| P96 | Wrong-rod outline and label: `locate` and `label` for the mistake event give the rod rectangle and label text as before (golden values) | unit with golden table | the existing mistake cases | 4.7 |
| P97 | `lessonScreen.ts` imports nothing from the moved folders, and no longer has an `ownsWork` branch | unit over the real tree | read imports | 4.4 |
| P98 | A throwing work view is reported once through `diagnostic` and the area stays empty; the rest of the lesson screen keeps working | unit (jsdom) | view that throws on mount and on update | 4.10 |
| P99 | The three hooks: for any viewport, a supplied `layout` places each slot at its rectangle and a throwing or non-finite one falls back to the lean layout with one diagnostic; `chrome.trayRows` adds exactly the named rows and the tray keeps its rules (collapsed by default, `aria-expanded`, `aria-controls`, Esc returns focus, no toggle when empty); the new `WorkState` fields reach `update`, and `nudge` is called only when motion is allowed; an app that supplies none of them sees the screen it has today | unit and property (jsdom) | random viewports, random row lists including empty, a fake work view | 4.5, 4.7, 4.9 |
| P100 | Scaffold template: the generated sample app has `work/index.ts` that calls `mountWork`, has no Domain_Word, imports only the public API, passes the boundary functions and typechecks | unit | build in a temp folder, then delete | 6.1 to 6.4 |
| P101 | Docs check: README, `structure.md`, `skeleton-boundary.md` and `product.md` contain the rule sentence and the phrase `mountWork`, and no moved module path is listed as in `/skeleton` | unit | read docs | 7.1, 7.2, 7.4 |
| P102 | Stats: `scripts/stats` runs and prints three non-negative counts for `/skeleton`, `apps/abacus` and `apps/run` | unit | run the function | 8.4 |

P84, P88, P89, P92, P93, P97 and P101 are repository checks. Each is added in the task that makes it true, never earlier, so no task leaves a red test (Decision 7). Moved tests keep their old properties: no property is dropped when its module moves.

## Error Handling

| Situation | Behaviour | Req |
|---|---|---|
| The work view throws on mount | Reported once with `diagnostic('lesson', appId, ...)`; the work area stays empty; the rest of the screen keeps working (existing behaviour, tested by P98) | 4.10 |
| The work view throws on update | Reported once; updates stop; the area is left as it is (existing) | 4.10 |
| A move is tangled (a module is used by both the skeleton and the app in a way that cannot be split in one task) | Stop at the last green state, leave the abacus whole, write a `TANGLED:` line in `tasks.md` naming the files and the reason | 4.10 |
| A search finds a user of a file to be deleted | Fix the user in the same task. If that changes behaviour, keep the file and record it | 2.1 to 2.8 |
| A Domain_Word is found in `/skeleton` | The build fails with file, line and word. The fix is to rephrase it. If it cannot be rephrased, add one allow-list entry with a reason | 5.1, 5.3 |
| An allow-list entry has no reason or matches nothing | The check fails and names the entry | 5.3, 5.4 |
| An app imports another app | The build fails with file, line and import | 5.5, 5.10 |
| A generic hook is not needed after all | It is not added; the task records why | 4.9 |
| Screenshots differ after a task | The driver sends a fix round before the next task | 1.8, 4.7 |
| Screenshots cannot be taken | Marked "needs human" in the report | 8.5 |

## Testing Strategy

- **Before each deletion or move** the task runs a text search (grep, no git) for every path and exported name in `skeleton`, `apps`, `src`, `scripts`, `tests` and `.kiro/hooks`. A hit in a kept file is fixed in the same task.
- **After each task** run `npm test` and `npm run build` (typecheck, boundary check, `vite build`). Both pass before the task is done (Req 1.4).
- **Moved modules take their tests with them**, including shell tests that exercise the moved code (for example `boardMount`, `promptMount`, `practiceMount`, `freeMount`, `lookDemo`, `lookFeedback`, `commitMount`). They move to `apps/abacus/tests/` with imports fixed. Tests that exercise only the generic lesson screen stay and are rewritten to use a fake `mountWork`.
- **Property tests** use fast-check with the shared setup (100 runs). For the matcher (P80, P81, P85) the independent reference is a plain list of words and paths, not a second copy of the regular expression (correctness.md).
- **Judging stays deterministic.** The abacus solver, checker and sum judge are not edited. Their tests run unchanged from their new or old paths.
- **Boundary rule tests** include the real tree (P84), so a word that returns fails `npm test` as well as `npm run build`.
- **UI check at 1280x720 after every task**, against the brief. The driver takes the headless screenshots and compares with the baseline. What each must show:
  - Hub: moonlit scene, hero, two doors (Phantom Abacus, Photo Run), no scroll.
  - Abacus at rest: the board fills at least 55% of the screen, Bones with his bubble, progress row, top bar, nothing scrolls, at most 25 words outside the bubble.
  - Abacus mid-demonstration of 47 + 38: Bones's hand moves beads on the same board, the caption is in the bubble.
  - "Your turn", "Correct!" (banner with check icon and text), a wrong answer with the rod outlined in `--danger` plus a text label, the Tools tray (collapsed by default, opens with Tools).
  - Photo Run picker, sticker screen, a run in play, the "Caught!" overlay.
  - In each: dark background, bone-white text, mint only for the learner, pumpkin for the primary button, motion as before and stopped under reduced motion, inactive parts a dimmer shade of their colour.
- **Final task** measures bundle size (sum of `dist/` file sizes), runs `scripts/stats` and reports the numbers with how they were measured. The tracked file count comes from the driver.
- **No network, no AWS.** Tests run offline. Nothing is deployed and no AWS resource is created. No credentials are written.

## Decisions made without the user

1. **Stricter word matching than "whole words".** The matcher also splits camelCase and snake_case, so `renderBead` counts as a hit. A skeleton function called `renderBead` knows what a bead is. The cost is a few more rephrasings; no false positive appears on `photograph` or `planet`.
2. **File paths are scanned too.** A file named after a domain word in `/skeleton` is as bad as one that mentions it. This is one extra line in the scan.
3. **The three hooks (approved by Felina, 3 Dec 2026).** `StageArt.layout`, `StageArt.chrome`, and the `WorkState` and `WorkView` display fields replace the earlier list (`addTool`, `input`, `showStep` one at a time). Stroke and typed-answer delivery from the work area uses the slot router through one passthrough on the existing host, `WorkHost.input(input: InterpreterInput)`, which the touch canvas and the typed answer need once they live in the app; it is part of hook (c), names no domain word, and is tested with it. Because the moved touch canvas and board draw on canvases and listen to pointers, the boundary script's canvas and pointer exemptions list `apps/abacus/board/` and `apps/abacus/strokes/` the way they list Photo Run's drawing folders.
4. **`DemoStep` becomes generic.** It keeps `caption` and an opaque `visual: JsonValue`. The step player stays in the skeleton because the lesson screen plays the steps and Bones's text. This is the simplest way to keep "Bones shows a sequence of steps" generic. If task 4 finds the player used only by the abacus, it moves and the decision is recorded.
5. **Constants move with their code.** A constant used only by moved code moves with its comment and test. Shared constants stay in `skeleton/constants.ts`.
6. **`@mediapipe` rule.** The boundary script now allows it in any app and forbids it in `/skeleton`, rather than naming `apps/run`. The script then names no app, and the requirement (Photo Run may load its model) holds. The edit is made in task 2 so that task is green.
7. **Repository-check tests are added late.** Each is added in the task that makes it true.
8. **Fixed key set.** `DELIVERED_KEYS` is a constant in `session/keys.ts` instead of a per-app declaration. It is the least code that keeps the abacus keys working. An app that needs another key can ask later; that is out of scope.
9. **Stroke and transcript types stay in the skeleton.** The `InterpreterInput` kinds `stroke`, `attempt-end` and `transcript` are generic and part of the public judging types. Only the touch canvas, builder, normaliser, typed-answer control and transcript helper move. If task 5 finds the types unused after the move, they are deleted (Req 2.5).
10. **Tests of the moved shell code move to `apps/abacus/tests/`.** Nothing about them is rewritten except imports and a fake host.
11. **Styleguide mentions.** `theme.md` describes a `/styleguide` route that task 1 deletes. Task 8 removes that section and the sentence in `structure.md` that lists it, as part of the docs update. No other steering text changes except what Req 3.6, 3.7 and 7.1 require.
12. **`tech.md` MediaPipe line.** It says the loader lives in `skeleton/mediapipe/`. Task 2 changes it to say the loader lives in `apps/run`, as part of the same steering edit as `skeleton-boundary.md`.
13. **Allow-list entries need a reason, and a stale entry fails.** This keeps the list honest, and it starts empty.
14. **Line counts.** `scripts/stats` is the only measurement, with its existing counting rule, so "before" and "after" are comparable.
15. **No new UI.** The only visible change allowed anywhere is none. If a move forces a visible change, the task stops and records it as `TANGLED:`.
16. **Re-slicing (approved by Felina, 3 Dec 2026).** The old tasks 3 to 6 are now task 3 (the hooks) and task 4 (one move that deletes the Look bar branch). Tasks 5 and 6 stay as headings marked done, so the boundary check, scaffold, docs and final check keep their numbers 7, 8 and 9.
