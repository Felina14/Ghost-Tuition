# Design Document

## Overview

This design implements `requirements.md` of this spec. It adds one example app, Rib Xylophone, and the few generic things the Skeleton needs so that the example is only a lesson file, a work area and a checker.

Design goals, in priority order:

1. **Nothing changes without the flag.** With no `?examples=1`, the Hub, Phantom Abacus and Photo Run match the baseline screenshots at 1280x720, and the main bundle holds no example text or code (Req 1.2, 1.8, 14.8).
2. **The Skeleton stays a template.** Every addition is generic, has a user, and contains no `xylophone`, `rib`, `tune`, Bar or note idea (Req 14.6). The boundary check enforces it.
3. **Judging is deterministic and pure** (correctness.md). The checker compares two number lists. The Interpreter only records keys. What Bones says comes from the structured mistake event.
4. **The screen is the brief** (theme.md "Look bar"): Bones large in the middle, eight bars on his chest, one primary button, no scroll at 1280x720, and the MUST NOT APPEAR list absent.
5. **Small.** The example should be a few hundred lines of code. Its line count is reported next to the apps' by `scripts/stats.mjs`, as a proof that a new app is cheap (read-only, no README change).

Steering followed: product.md, structure.md, tech.md, skeleton-boundary.md, correctness.md, accessibility.md, theme.md.

## Architecture

```
examples/
├── README.md                    # what an example is, ?examples=1, how Rib Xylophone is built
└── rib-xylophone/
    ├── lesson.json              # 5 tunes, 2 engine levels, 3 support levels, info sheet text
    ├── checker.ts               # compareTunes, hintLevel, guidedPositions, interpreter, onAppEvent (pure)
    ├── demonstration.ts         # demonstrate(item): one step per note
    ├── constants.ts             # BAR_COUNT, BAR_FREQS_HZ, colours, layout numbers (named, commented)
    ├── theme.css                # decoration only; may override --bones-accent-warm
    ├── work/
    │   ├── index.ts             # mountWork(host) and the stageArt { mountWork, layout, chrome }
    │   ├── layout.ts            # pure layout(vw, vh, bubbleText)
    │   └── board.ts             # the SVG ribcage and eight bars
    ├── index.ts                 # registerApp('rib-xylophone', { interpreter, onAppEvent, demonstrate, stageArt })
    └── tests/                   # Vitest + fast-check
```

Dependency direction: `examples/*` → `skeleton/index.ts` only. The Skeleton never imports an example. The two exceptions are the build-time discovery file and the host entry, which read example files only through a flag-gated lazy `import.meta.glob`.

How the pieces meet at run time:

```
?examples=1 ──► src/main.ts ──► (flag on) import examples/*/index.ts  → registerApp('rib-xylophone', …)
                          └──► (flag on) read examples/*/lesson.json  → discoverRegistry(extra) → Hub door + route

key 1..8 / tap / click ──► host.press('n') ──► Interpreter (records Played_Tune, emits `note`)
                                          └──► onAppEvent ──► compareTunes ──► correct | mistake(bar-n) | none | uncertain
Check_Result ──► lesson engine (progress, support level) ──► bubble text from the event, mark = 'bar-n', teacher pose
Listen again ──► step player ──► showStep(step) on the board ──► light + tone (host.tone)
```

## Named constants (starting values)

All thresholds live in named constants with a comment on how they were chosen, in `examples/rib-xylophone/constants.ts` unless marked Skeleton. Starting values are judged on a screen at 1280x720 and by ear, and may change in a task if a check shows they do not fit.

| Constant | Start | Why |
|---|---|---|
| `BAR_COUNT` | 8 | The brief: eight ribs. |
| `MIN_TUNE_NOTES` / `MAX_TUNE_NOTES` | 4 / 8 | The brief. 8 is within the Skeleton's `MAX_DEMO_STEPS` (12), one step per note. |
| `TUNE_COUNT` | 5 | The brief. |
| `BAR_FREQS_HZ` | `[262, 294, 330, 392, 440, 523, 587, 659]` | A major pentatonic scale over two octaves (C D E G A C D E). Any order of these sounds pleasant, which suits a child pressing wrong bars. Strictly rising. |
| `TONE_MS` | 450 | Long enough to hear a pitch, short enough that a quick tune does not smear. |
| `BAR_LIT_MS` | 450 | A lit Bar stays lit as long as its tone. With motion off the lit state is steady until the next note. |
| `BAR_COLOURS` | `#ff6b6b #ff8e53 #ffa94d #ffc145 #ffd166 #f4a261 #e76f51 #ff9aa2` | Eight distinct warm hues (coral to amber to rose). Decoration, so they live in `theme.css` as `--rib-1` to `--rib-8`; the test table in `constants.ts` mirrors them and a test checks the CSS agrees. Tuned by the contrast test. |
| `BAR_UNLIT_MIX` | 0.55 | Share of the Bar's colour mixed with `--bones-bg-night` when the Bar is not lit, so it is a dimmer shade of itself and never grey. |
| `BAR_HEIGHT_FRACTIONS` | `[1, .93, .86, .79, .72, .65, .58, .5]` | Bar 1 longest, Bar 8 shortest, like a xylophone. |
| `MIN_HIT_PX` | 44 | Minimum touch target (accessibility.md, theme.md). |
| `RIB_NARROW_PX` | 600 | Below this width the Bars go into two rows of four. |
| `TEACHER_RATTLE_MS` | 450 | Length of the shake. Under 3 flashes per second. |
| `GUIDE_RING_PX` | 3 | The ring of a guided Bar, in addition to a dot, so the Guide is not colour alone. |
| `HINT_LEVEL_COUNT` | 4 | The brief. |
| `FIRST_LEVEL_SUPPORT` | `['all-lit', 'first-lit', 'none']` | The support level names in `lesson.json`, index 0 is level 1. |
| `UNKNOWN_SUPPORT_HINT_LEVEL` | 3 | An unknown support name gives no Guide, so help never leaks. |
| `MARK_LABEL` | `Try bar N` | The text outline label (3 words). |
| `MAX_WORDS_OUTSIDE_BUBBLE` | 25 | theme.md Look bar. |
| Layout slots at 1280x720 | `teacher {x:520,y:56,w:240,h:240}`, `work {x:200,y:260,w:880,h:400}`, `bubble {x:80,y:64,w:420,h:170}`, `action {x:480,y:664,w:320,h:56}`, `bar {x:0,y:0,w:1280,h:48}` | Union of teacher and work is 880 by 604 px, about 57.7% of 1280x720 (at least 55%). Scaled and re-flowed by `layout()` for other viewports. |

Skeleton constants added (generic): `TONE_FREQ_MIN_HZ = 80`, `TONE_FREQ_MAX_HZ = 2000`, `TONE_DUR_MAX_MS = 1000` (a tone outside these is clamped), `EXAMPLES_FLAG_PARAM = 'examples'`, `EXAMPLES_FLAG_VALUE = '1'`, `TEACHER_RATTLE_CLASS`. Existing constants reused: `LOOK_RESPONSE_MS` (100), `MAX_DEMO_STEPS` (12), `DEMO_SPEED_MIN` and `DEMO_SPEED_MAX`, `DEMO_STEP_MS` (2000), `NOTE_MAX_CHARS` (160), `MAX_INFO_CHARS` (600), `MAX_AUDIENCE_CHARS` (80).

Known limit: a demonstration step lasts `DEMO_STEP_MS` divided by the speed, so at the fastest speed (2) each note takes 1000 ms. An 8-note tune therefore takes 8 seconds. That is slow but acceptable for a child's first listening; judge it on a device. A per-step duration is NOT added (YAGNI); if the device check says it is too slow, a later spec adds one generically.

## Components

### 1. The examples switch (Skeleton and host entry)

- `skeleton/shell/examples.ts` (new, pure): `examplesEnabled(search: string): boolean`. Uses `URLSearchParams`; true only when `get('examples') === '1'`. Total: any string, never throws.
- `skeleton/shell/discovery.ts`: keeps its eager glob of `/apps/*/lesson.json` unchanged. Adds a lazy glob `import.meta.glob('/examples/*/lesson.json', { query: '?raw', import: 'default' })`, and `loadExampleManifests(): Promise<Record<string, string>>` that resolves every loader. `discoverRegistry(extra?: Record<string, string>)` merges `extra` with the bundled manifests. Without `extra` it returns exactly what it returns today.
- `skeleton/shell/registry.ts`: `appIdOf` reads the folder from `/apps/<n>/` or `/examples/<n>/`. When two entries share an id or route, an entry from `apps/` always wins; the example is dropped and reported through `diagnostic` (Req 1.7). The Hub lists apps first, then examples, each by `(order, id)`.
- `src/main.ts`: `const exampleModules = import.meta.glob('/examples/*/index.ts')` (lazy, so Vite splits each into its own chunk). When `examplesEnabled(window.location.search)` is true, the host awaits `loadExampleManifests()` and every module loader, then calls `discoverRegistry(extra)` and creates the shell. When it is false, the code path is the synchronous one it is today.
- The router and `shell.ts` need no change: they read the registry, so an unregistered example route is an unknown route, which shows the Hub with the locked-door line (Req 1.3).
- The flag lives in `location.search`; every link in the Hub and the lesson is hash-only (`#/rib-xylophone`), so the flag is kept (Req 1.6).
- Hub layout: `hubLayout` already takes a door count. Task 1 checks three doors at 1280x720 and 360x640. If it overflows, the layout is fixed generically for any count (Req 1.9).

### 2. Boundary, scaffold and tooling

- `scripts/check-boundaries.mjs`: a helper `appRootOf(path)` returns the app or example folder of a path. The rules that read `apps/` use it, so examples get the same import rules, the same canvas rule (no owners listed) and the cross-import rule (app to example, example to app, example to example). `skeleton-apps-import` also reports `examples/`, except in `skeleton/shell/discovery.ts`. `readAppIds` and `readAppNames` also read `examples/*/lesson.json`, so the Skeleton may not contain `rib-xylophone` or `Rib Xylophone`. The domain word list gains `xylophone`, `rib` and `tune`. Before adding them, search `/skeleton` for existing whole-word uses; rephrase them (the allow-list stays empty).
- `scripts/scaffold-app.mjs`: the argument pattern becomes `(^|/)(apps|examples)/[^/]+/?$`. The template is unchanged: `examples/<name>/` is at the same depth as `apps/<name>/`, so `../../skeleton/index` still resolves.
- `.kiro/hooks/scaffold-app-on-lesson.json`: matcher `(^|/)(apps|examples)/[^/]+/lesson\\.json$`; the prompt says `<apps-or-examples>/<name>`; the README row step reads "only for an app under apps/; none for an example". `.kiro/hooks/check-boundaries-on-save.json`: matcher `(^|/)(apps|examples)/`. A test in `scripts/hooks-scripts.test.ts` style checks both matchers against sample paths.
- `tsconfig.json` `include` and `vitest.config.ts` `include` gain `examples`.

### 3. The lesson file

`examples/rib-xylophone/lesson.json` after the fix (the notes below are the existing ones; they are plain bar numbers, original to this lesson):

```
tune-1  [1,3,5,3]                 level short-tunes
tune-2  [2,4,6,4,2]               level short-tunes
tune-3  [5,5,3,1,3,5]             level short-tunes
tune-4  [8,6,7,5,6,4,5]           level longer-tunes   "longer": true
tune-5  [1,2,4,7,8,6,3,1]         level longer-tunes   "longer": true
```

- `supportLevels`: `["all-lit", "first-lit", "none"]`, `initialSupport: "all-lit"`. The engine raises the level on a streak of correct tunes and lowers it after mistakes, which is the fading help of the brief.
- `levels`: two engine levels (`short-tunes`, `longer-tunes`) with each item once. The earlier file listed `tune-1` to `tune-3` in three levels. The engine skips a passed item, so the second and third level could never be reached. Hint Levels 1 to 3 therefore come from the support level and Hint Level 4 from the item's `longer` mark (Req 6.1).
- `demoSpeeds`: `{ "all-lit": 1, "first-lit": 1.5, "none": 2 }`.
- `keyHints` and `lessonNotes` are removed. `infoSheet` (at most `MAX_INFO_CHARS` characters) holds: the keys 1 to 8, that the tunes are original, and "A practice companion, not a replacement for teachers."
- No `demo` text on items, no `doorArt` (the door shows the `star` icon), `order: 3`, `inputs: ["touch"]`.

### 4. The checker (`checker.ts`, pure)

```ts
export type Bar = 1 | 2 | 3 | 4 | 5 | 6 | 7 | 8;
export type Verdict =
  | { kind: 'correct' }
  | { kind: 'incomplete'; next: number }                       // position of the next note
  | { kind: 'wrong'; position: number; tryBar: Bar | null }    // tryBar null: an extra note after the end
  | { kind: 'uncertain' };

export function tuneOf(item: Item | null): readonly Bar[] | null;     // reads target.notes, validates
export function compareTunes(played: readonly number[], tune: readonly number[]): Verdict;
export function hintLevel(supportLevel: string, item: Item | null): 1 | 2 | 3 | 4;
export function guidedPositions(level: 1 | 2 | 3 | 4, length: number): readonly number[];
export function onAppEvent(event: AppEvent, item: Item | null): CheckResult | null;
```

- `compareTunes` walks `played` against `tune` and returns at the first difference (`wrong`, `position`, `tryBar = tune[position]`). If every played note matches: equal length gives `correct`, shorter gives `incomplete`, longer gives `wrong` at `tune.length` with `tryBar: null`. An invalid tune or a played value outside 1 to 8 gives `uncertain`.
- `onAppEvent(event, item)` handles the event type `note`. It reads `payload.played`, calls `compareTunes`, and maps the Verdict (Req 5.7). Mistake: `{ code: 'wrong-note', bodyPart: 'bar-<tryBar>', expected: String(tryBar), actual: String(played[position]), hint: 'Try bar <tryBar>.' }`. A `wrong` with `tryBar: null` gives `uncertain`, because there is no bar to name, so the learner is never told off for a case the lesson cannot explain.
- `guidedPositions(1, n)` is `[0..n-1]`; `(2, n)` is `[0]`; `(3, n)` and `(4, n)` are `[]`. `hintLevel` follows Req 6.1.
- The Interpreter (same file): state `{ played: Bar[] }`; `eventTypes: ['note']`; `step` handles `context` (clear) and `key` with `'1'` to `'8'` and `repeat !== true` (append, emit one `note` event, ignore beyond `MAX_TUNE_NOTES`); `inProgress` is `played.length > 0`; `resetGesture` clears; `committed` is `{ played }`. Task 3 reads the lesson controller's use of `resetGesture` and `context` after a result; if the lesson does not reset after a mistake, the work view calls `host.context()` when the Rattle ends (Req 7.5). That choice is written as a `DECISION:`.

### 5. The rib board (`work/`)

- `mountWork(host)` returns a `WorkView` with `update`, `resize`, `nudge`, `showStep`, `blocked` and `destroy`. Output only.
- `board.ts` builds one inline SVG: a bone-white ribcage and spine (rounded shapes, `--bones-bone`, soft `--glow-bone`), and eight Bars inside it. Each Bar is an element `<g role="button" tabindex="0" aria-label="Bar 3" data-bar="3">` (not a `<button>`, Req 11.3) with a rounded rect, the number, a guide ring and dot (hidden unless guided) and an outline/label (hidden unless marked). Bones's head is the Skeleton's teacher character in the teacher slot, above.
- `update(state)` draws from `state`: `committed.played` (which Bars have been played and the next position), `display` (the demonstration's lit Bar, if any), `mark` (`bar-3` outlines and labels Bar 3 with `MARK_LABEL`), `celebrate` (all lit steady plus a check icon), `supportLevel` and `item.target` (to call `hintLevel`, `guidedPositions` and draw the Guide). A throw in drawing is reported once by the Skeleton's `callWork`.
- One path for all three inputs (Req 11.1, 11.2). A click, or Enter or Space on a focused Bar, calls `host.press(String(n))`. A key `1` to `8` is delivered to the Interpreter by the Skeleton in the same way. In both cases the Interpreter appends the Bar and commits `{ played }`. The board lights a Bar and requests its tone in one function, `ring(n)`, which it calls when `committed.played` grows by one note (from `update`), and also straight from a click or Enter/Space so the response does not wait for the lesson. The board remembers which note it already rang (the length of `played` it has seen, and a one-note "rung by click" mark that the next `update` consumes), so a note is never rung twice. Task 3 checks, against the real lesson, that `update` runs within `LOOK_RESPONSE_MS` of a key; if it does not, the board listens for the same keys itself through the lesson's `host.press` path only, never through its own key handler, and writes a `DECISION:` line.
- `showStep(step, progress01)`: when the step changes, light `step.visual.bar` and request its tone; `showStep(null)` clears the light. `blocked()` returns null.
- `nudge(part)`: the board shakes the named Bar once when motion is allowed. The teacher's Rattle is the Skeleton's `mistakePose: 'rattle'`.
- `layout(input)` is pure: from the viewport to slots, keep-out rectangles, bubble font and work size (table above). Below `RIB_NARROW_PX` the Bars go in two rows of four and the teacher shrinks into the top corner; slots are always inside the viewport and never overlap the bubble (Req 13.2).
- `chrome`: `{ iconOnlyBar: true, primary: { label: 'Listen again', action: 'replay-demo' }, trayRows: ['pause', 'motion', 'demo-controls'], sound: true, mistakePose: 'rattle' }`.
- `theme.css`: scoped to `[data-app='rib-xylophone']`. Defines `--rib-1` to `--rib-8` and the decoration of the board. May override `--bones-accent-warm` only.

### 6. The demonstration (`demonstration.ts`)

`demonstrate(item)`: from `tuneOf(item)`, returns `notes.map(n => ({ caption: 'Bar ' + n, visual: { bar: n } }))`, or `null` when the tune is invalid. The Skeleton's step player plays it; the board draws each step. The "Your turn" prompt after it is the Skeleton's existing one.

## How the app uses the Skeleton public API

| Need | Public API used | Notes |
|---|---|---|
| Register | `registerApp(id, { interpreter, onAppEvent, demonstrate, stageArt })` | Same call as the apps. No `doorPreview`, no `extras`, no recap generator (the default recap). |
| Types | `Interpreter`, `AppEvent`, `CheckResult`, `Item`, `JsonValue`, `DemoStep`, `WorkHost`, `WorkView`, `WorkState`, `StageLayout`, `StageLayoutInput`, `StageChrome`, `StageArt`, `Rect` | Types only. |
| Draw | `h`, `svgEl`, `iconSvg`, `contrast`, `parseTokens` | The same building blocks the abacus board uses. Colours come from tokens and `theme.css`. |
| Judge | none | The checker is the app's own pure module. |
| Teach | the lesson engine, step player, bubble, captions, recap | Not touched by the app. |
| Sound | `WorkHost.tone(freqHz, durMs)` (new, generic) | The app never touches an audio context (boundary rule). |
| Input | `WorkHost.press(key)`, `WorkHost.context()` | Same as the road in Photo Run. No pointer listeners (boundary rule); a tap is a `click`. |
| Layout and chrome | `StageArt.layout`, `StageArt.chrome` | The hooks added in true-skeleton. |

## What the Skeleton lacked

Each item is generic, has a user in this spec, and uses no domain word. A task adds each one with a test and a `DECISION:` line.

1. **A flag-gated extra source of apps** (Req 1, 14.5). `examplesEnabled`, the lazy example manifest loader, `discoverRegistry(extra)`, the registry reading `/examples/<n>/`, and the lazy glob in the host entry. The skeleton file names no example.
2. **A primary action that replays the demonstration** (Req 14.1). `StageChrome.primary.action` today is only `'end-attempt'`. It gains `'replay-demo'`: the label is the app's own; it calls the step player's replay (the same call as the small replay button on the bubble); it is disabled with a reason in words while the demonstration plays or the lesson is paused; at the end of the lesson it opens the recap, like the other action. The existing small replay icon on the bubble stays for the screens that have no such primary action, and is hidden on a screen whose primary is `replay-demo`, so the replay is not offered twice.
3. **A pitched tone** (Req 9, 14.2). `SoundOutput.playTone(freqHz, durMs)`: a soft sine through the same lazy audio context, gain `CUE_GAIN`, edges `EDGE_SEC`, frequency clamped to `TONE_FREQ_MIN_HZ`..`TONE_FREQ_MAX_HZ` and length to `TONE_DUR_MAX_MS`, silent when sound is off or the context is blocked, and never throws. `WorkHost.tone(freqHz, durMs)` calls it when the chrome asks for sound (`chrome.sound`), as `cue` does. The five fixed cues stay.
4. **A teacher rattle on a mistake** (Req 14.3). The lesson already tilts the teacher on a mistake on a Look bar screen (`setPose('tilt')`, `bones-pose--tilt`). `StageChrome.mistakePose?: 'tilt' | 'rattle'` (default `'tilt'`) adds a `bones-pose--rattle` class for `TEACHER_RATTLE_MS`, with a small left-right shake in `look.css` under `html[data-motion='on']`, and the still tilt pose otherwise.
5. **Focus after the replay action** (Req 11.4, 14.4). `OWN_KEY_TAGS` in `session/keys.ts` includes `BUTTON`, so after a click on any button the keys 1 to 8 would be dropped. After `replay-demo` runs, the lesson moves focus to the work host (`tabindex="-1"`, an accessible name from the app's `aria-label` on the host or the lesson title). The rule for the other actions is not changed.
6. **Registry and tooling reading `examples/`** (Req 2). Generic path handling only, as listed in Components 1 and 2.
7. **Checked, not added unless it fails**: the Hub with three doors (Req 1.9).
8. **Not added (YAGNI)**: a per-step demonstration duration (see "Known limit"), a hint-level field in `WorkState` (the app derives it from `supportLevel` and the item's target), and a generic "tune" or "sequence" checker (the app's checker is 40 lines of its own).

## Correctness Properties

Numbering continues the earlier specs (P1 to P102). Each property is one fast-check test in a file next to the module it tests, run with the shared `numRuns` of 100 from the Vitest setup file. A property over a finite table is exhaustive over the table.

| Property | Statement | Where | Requirement |
|---|---|---|---|
| P103 | Examples flag: `examplesEnabled` is true exactly when the query has `examples=1`. Over arbitrary query strings (parameter order, other parameters, repeated `examples`, `examples=0`, `examples=true`, `examples=1&examples=0`, an empty string) it never throws and equals the reference `new URLSearchParams(q).get('examples') === '1'`. | `skeleton/shell/examples.test.ts` | 1.1 |
| P104 | Registry with and without the flag: with no `extra` the registry equals today's (the two apps' manifests only, same order, no diagnostics added); with `extra` the example is listed after the apps; an example with an app's id or route is dropped and named in one diagnostic; the result does not depend on the order of the texts. The route of an example id is `unknown` without it and `app` with it. | `skeleton/shell/registry.test.ts`, `tests/examplesSwitch.test.ts` | 1.2 to 1.7 |
| P105 | Hub and bundle with no flag: the Hub built from `discoverRegistry()` has exactly the doors of Phantom Abacus and Photo Run, `bundledManifests` has no key under `/examples/`, and the host entry source reaches `examples/` only through lazy globs. | `tests/examplesSwitch.test.ts` | 1.2, 1.8, 14.8 |
| P106 | Boundary check on examples: for synthetic files, every forbidden use that is reported in `apps/x/…` is reported in `examples/x/…`; an app-to-example, example-to-app and example-to-example import is reported; a Skeleton import of `examples/` is reported except in `discovery.ts`; the ids and titles of `examples/*/lesson.json` are forbidden in the Skeleton; the words `xylophone`, `rib` and `tune` (whole words, plurals, any case) are reported in the Skeleton and `ribbon` and `attribute` are not. | `scripts/check-boundaries.test.ts` | 2.1 to 2.4 |
| P107 | Scaffold paths: `apps/<id>` and `examples/<id>` with a valid id are accepted and write the same file names; any other folder and any invalid id is refused; no existing file is changed. Hook matchers: the scaffold matcher matches `apps/a/lesson.json` and `examples/a/lesson.json` and nothing else (`apps/a/b/lesson.json`, `lesson.json`, `examples/a/lesson.json.bak`); the save matcher matches both folders. | `scripts/scaffold-app.test.ts`, `scripts/hooks-scripts.test.ts` | 2.5 to 2.7 |
| P108 | A tune played back exactly is always correct: for any tune of 1 to 8 bars in 1 to 8, `compareTunes(tune, tune)` is `correct`; every proper prefix is `incomplete` with `next` equal to the prefix length; through the Interpreter and `onAppEvent`, pressing the tune's keys in order ends with exactly one `correct` result and no `mistake`. | `examples/rib-xylophone/tests/checker.test.ts` | 5.2, 5.3, 5.7, 7.1 |
| P109 | One wrong note is always caught and names the right bar: for any tune, any position `i` and any bar `b` different from `tune[i]`, playing `tune[0..i-1]` then `b` gives `wrong` with `position = i` and `tryBar = tune[i]`, as soon as `b` is played (before the tune ends); through `onAppEvent` it is a `mistake` with `bodyPart = 'bar-' + tune[i]` and a hint that contains that bar's number. Any notes that follow do not change the first wrong position. | same | 5.4, 5.7, 5.8 |
| P110 | Uncertain is never a mistake: for a tune that is not a list of 1 to 8 integers in 1 to 8 (wrong type, empty, 9 or more notes, 0, 9, 1.5, NaN, a string), and for a played list with such a value, the Verdict is `uncertain` and the Check_Result is `uncertain`. An extra note after a complete tune gives `uncertain` as a result, not `mistake`. | same | 5.5, 5.6, 5.7 |
| P111 | Hints never increase from level to level: for every tune length from 1 to 8, `guidedPositions(level, n).length` does not increase from level 1 to 4, and `guidedPositions(L+1, n)` is a subset of `guidedPositions(L, n)`. Level 1 guides every position, level 2 only position 0, levels 3 and 4 none. `hintLevel` gives 4 for a `longer` item whatever the support level, 1 to 3 for `all-lit`, `first-lit` and `none` otherwise, and 3 for any other string. Run through the real lesson engine, a streak of correct tunes only moves the support level towards `none`, so for the same tune length the guided positions never increase along the streak. | same | 6.1 to 6.5 |
| P112 | Interpreter: for any sequence of keys, `played` holds only bars from keys `1` to `8` that were not repeats, never more than `MAX_TUNE_NOTES`; every accepted key emits exactly one `note` event whose `played` equals the committed list; `context` clears it; a key outside `1` to `8`, a repeat, and any modifier combination change nothing (the combination part is the Skeleton's key rule, P90). | `examples/rib-xylophone/tests/interpreter.test.ts` | 7.1 to 7.4 |
| P113 | The lesson file: parses with the Skeleton's manifest parser; five items, each tune 4 to 8 bars in 1 to 8, all different, none a strictly rising or falling run of the scale and none equal to another item reversed; each item in exactly one level; the items marked `longer` are exactly those of 7 and 8 bars and exactly those of `longer-tunes`; support levels and `demoSpeeds` match (speed rises as help falls, inside the Skeleton's range); `audience` at most 80 characters; no `keyHints`, `lessonNotes` or `demo`; `infoSheet` at most `MAX_INFO_CHARS` and contains "1 to 8" and "practice companion". | `examples/rib-xylophone/tests/lesson.test.ts` | 4.1 to 4.7 |
| P114 | Demonstration: for any valid tune of 1 to 8 bars, `demonstrate` gives one step per note in order, each caption non-blank and at most `NOTE_MAX_CHARS`, each visual plain JSON with the bar, the list passes `validateDemoSteps`; an invalid target gives `null`. | `examples/rib-xylophone/tests/demonstration.test.ts` | 10.1, 10.6 |
| P115 | Sound: `BAR_FREQS_HZ` has 8 values, strictly rising, all inside `TONE_FREQ_MIN_HZ`..`TONE_FREQ_MAX_HZ`. The Skeleton's `playTone` clamps any finite or non-finite frequency and length into the named ranges, schedules one oscillator for each call when sound is on, none when off, and never throws when the context cannot be made (fake `AudioContext`). | `examples/rib-xylophone/tests/sound.test.ts`, `skeleton/sound/sound.test.ts` | 9.1 to 9.4 |
| P116 | Layout: for any viewport from 320x480 up, every slot is inside the viewport with positive size, the slots do not overlap the bubble, the Bars never scroll; at 1280x720 the Play_Area is at least 55% of the viewport and each Bar is at least `MIN_HIT_PX` square; at 360x640 the Bars are two rows of four, each at least `MIN_HIT_PX` square; the bubble font makes the text fit or reports that it does not. | `examples/rib-xylophone/tests/layout.test.ts` | 13.1, 13.2 |
| P117 | Colours: the eight Bar colours are distinct and warm (red channel at least as large as the blue channel); the number on every Bar has at least 4.5:1 contrast lit and unlit; each unlit Bar is a dimmer shade of its own colour (same hue within 10 degrees, lower lightness, saturation above 0.15, so never grey); each Bar has at least 3:1 against `--bones-bg-night`; `theme.css` agrees with `BAR_COLOURS`; `theme.css` overrides no token other than `--bones-accent-warm`. | `examples/rib-xylophone/tests/colours.test.ts` | 8.2 to 8.5 |
| P118 | Work view (jsdom): a click, and Enter and Space, on Bar n and the key `n` all lead to the same input to the Interpreter; the Bar gets its lit state synchronously (within `LOOK_RESPONSE_MS` on the lesson's fake clock) with sound on and with sound off; a tone is requested once per note, never twice for a key; `mark = 'bar-3'` outlines Bar 3 and shows the label "Try bar 3" with motion on and off; `celebrate` shows all Bars lit with a check icon; the Guide shows exactly the `guidedPositions` of the Hint_Level, as ring and dot; bars are not `<button>` elements; a throwing `update` is reported once. | `examples/rib-xylophone/tests/workView.test.ts` | 8.1 to 8.9, 11.1 to 11.3, 11.5, 11.6 |
| P119 | Lesson screen (jsdom, real lesson screen with the example registered): the primary button is exactly one and reads "Listen again"; it replays the demonstration; it is disabled with a reason while the demonstration plays; keys `1` to `8` still reach the Interpreter after the button was clicked; a wrong note gives a `mistake` pose class and the bubble text names the bar; a right tune gives the correct bubble and counts in progress; a touch on the board stops the demonstration. | `tests/ribXylophoneScreen.test.ts` | 10.2 to 10.5, 11.4 to 11.9, 12.1 to 12.4 |
| P120 | Screen brief: at rest on the real lesson screen, the visible text outside the bubble (excluding elements with `aria-hidden` and the bubble) has at most `MAX_WORDS_OUTSIDE_BUBBLE` words and the number of words does not exceed 25 after a mistake label is shown; no element has a bordered grey panel (no `--bones-bg-panel` or grey background on the board or its ancestors up to the stage, no `border` on them); no visible text matches a key list (`1 to 8`, `Backspace`, `Enter:`) or a disclaimer (`practice companion`, `replacement for teachers`); every top-bar control has an accessible name and a 44 px hit area; `:focus-visible` rule exists; the reduced-motion media query disables the Rattle, the sweep and the glow pulse. | `tests/ribXylophoneScreen.test.ts`, `examples/rib-xylophone/tests/screen.test.ts` | 12.5, 13.3 to 13.8 |
| P121 | Generic additions: `replay-demo` calls the player's replay once and is hidden on the bubble's own replay button; with no `mistakePose` the mistake pose is `tilt` as today (an app that supplies none of the options sees the same DOM, tested on the abacus and Photo Run lesson fixtures); with `rattle` the class is added only when motion is allowed and removed after `TEACHER_RATTLE_MS`; focus moves to the work host after `replay-demo` and not after other actions. | `skeleton/shell/*.test.ts` | 14.1, 14.3, 14.4, 14.8 |
| P122 | Skeleton stays clean: no file under `skeleton/` contains `xylophone`, `rib`, `tune`, `rib-xylophone` or an example title as a whole word (exhaustive over the new files and the boundary check's own run); every new Public_API export has a user; `publicApi.test.ts` lists them. | `tests/ribXylophoneRepo.test.ts` | 14.6, 14.7, 2.3, 2.4 |
| P123 | Docs: `examples/README.md` exists and names `?examples=1`, the three parts and the Skeleton additions; the main README has one line with `?examples=1` and its app table has exactly the two apps; `structure.md` mentions `examples/`. | `tests/ribXylophoneRepo.test.ts` | 15.1 to 15.3, 2.9 |

## Error handling

- Flag on but an example fails to load (a module throws, the manifest is invalid): the failure is reported through `diagnostic` and the registry's `failures`, the example door is left out, and the Hub still works with the two apps. With the flag off none of this code runs.
- A tune the checker cannot read gives `uncertain`, never a mistake. The demonstration for it is `null`, so the Skeleton's placeholder line shows.
- A work view that throws is reported once and the rest of the screen keeps working, as for the other apps.
- Audio unavailable: silent, the Bar still lights, no error shown.

## Testing strategy

- **Unit and property tests** (Vitest and fast-check): P103 to P115 and P121 are pure or near-pure. Correctness-critical logic has property tests as the spec lists: the three the brief names are P108 (a tune played back exactly is always correct), P109 (one wrong note is always caught and names the right bar) and P111 (the hints shown never increase from level to level). P110 covers `uncertain` and P112 covers the Interpreter.
- **jsdom tests** for the work view and the real lesson screen (P118 to P120), using the same fixtures the abacus and Photo Run tests use for the lesson screen. The MUST NOT APPEAR list is checked there wherever a test can see it: words outside the bubble, grey panel styles, key list and disclaimer text, and the primary button count.
- **Layout tests** as pure functions at 1280x720 and 360x640 (P116). Honest limit: the repository has no browser test runner, so "nothing scrolls" is checked on the layout function and the stylesheet, plus a person's look.
- **Repository tests** (P105, P122, P123) and the **boundary check** run by the build (P106).
- **By hand and by the Driver** (marked "needs human" in tasks.md): the baseline screenshots with the flag off (unchanged), the Hub with three doors with the flag on, Rib_Xylophone at 1280x720 (the screen at rest, mid-demonstration, "Your turn", a right note, a wrong note with its label, the celebration, the Tools tray, a phone), the sound by ear on a real device, and the speed of the demonstration.
- Verify current API details for anything new (Vitest, fast-check, Vite `import.meta.glob`, Web Audio) with Context7 before writing code that depends on them (tech.md). This spec adds no new dependency.
