# Design Document

> Note (4 Dec 2026): Bones Sign, Ghost Writer and Air Braille (repo-cleanup), and hand tracking, Author Mode, voice and the server (lean-skeleton), described here were removed; the git history keeps them. Ghost Tuition is now touch and keyboard only, with two apps and Bones as the only teacher.

## Overview

This design implements `requirements.md` of this spec (approved, unchanged). It makes the repository match the final scope: **Phantom Abacus (learn) and Photo Run (play) on one skeleton.** Bones Sign, Ghost Writer and Air Braille are removed by deleting files in the working tree. The driver commits the deletions, so git history keeps everything. No history is rewritten.

Four things change, none of them product behaviour:

1. **Delete** the three apps, their tests, the sign tooling, one steering file, one hook and five specs.
2. **Re-point** the shared tests and docs at the two remaining apps.
3. **Ignore rules:** `.claude/` joins `dist/` and `node_modules/` in `.gitignore`; `.kiro` stays tracked.
4. **List, do not delete,** server, power and skeleton code that may now be dead, in `candidates.md`.

Nothing here touches judging, the gate, tracking, voice, a Checker or lesson content (correctness.md). No UI file changes.

Design goals, in priority order:

1. **Nothing the two apps use is removed.** A deletion is allowed only when no Remaining_App, no kept hook and no kept test reads the file. Everything else stays and goes into `candidates.md`.
2. **Every deletion is reversible.** Files are deleted in the working tree only. No git command runs here (Req 1, 4.3).
3. **The suite stays green after each task.** A removed app's tests go in the same task as the app (Req 1.6, 7.1).
4. **Shared tests keep their strength.** A test that named a removed app as data is re-pointed to a Remaining_App, not weakened or dropped (Req 3.1, 3.2).
5. **Small.** No new runtime code, no new dependency, no new test framework. The only new files are this spec's four documents.

Steering followed: product.md, structure.md, tech.md, skeleton-boundary.md, correctness.md, accessibility.md and theme.md. `sign-accuracy.md` is removed with Bones Sign. `theme.md`, `accessibility.md`, `tech.md` and `correctness.md` are not edited (Req 6.2).

## Architecture

### Module layout

Removed, kept and written, by folder. "Removed" means deleted from the working tree.

```
apps/
  abacus/            keep
  run/               keep
  sign/              REMOVE (code, tests, recordings, README, theme)
  ghostwriter/       REMOVE
  braille/           REMOVE
tests/
  sign*.test.ts, ghostwriter-*.test.ts, braille-*.test.ts   REMOVE
  homeCards, lessonsLoad, leanManifest, hubTwoApps, photoRunHub, brand,
  docsConsistency, demonstrationRegistration, final-checks  EDIT (two apps)
scripts/
  sign-release-check.ts, sign-confusion.ts, sign-files.ts, sign-scripts.test.ts,
  check-sign-lessons.mjs, check-sign-lessons.d.mts          REMOVE
  hooks-scripts.test.ts, check-boundaries.test.ts           EDIT (sample data)
  hook-file.mjs, run-ts.mjs, stats.mjs, check-boundaries.mjs  keep, unchanged
skeleton/
  shell/noSignWords.test.ts, noGhostwriterNames.test.ts     REMOVE
  shell/leanHub, leanRoutes, router tests; manifest/immersive.test.ts   EDIT
  everything else    keep (see candidates.md)
server/, power/      keep, listed in candidates.md
.kiro/
  steering/sign-accuracy.md                REMOVE
  hooks/check-sign-citations-on-save.json  REMOVE
  hooks/scaffold-app-on-lesson.json        EDIT (drop two phrases)
  specs/app-sign, app-ghostwriter, app-braille, hand-overlap-tracking,
        immersive-ui                       REMOVE
  specs/visual-design and the others       keep (one-line note on 11 of them)
  specs/repo-cleanup/                      requirements, design, tasks, candidates, .config.kiro
.gitignore           EDIT (add .claude/)
package.json         EDIT (drop two scripts)
README.md, product.md, structure.md        EDIT
```

### How the apps are found, and why deleting is enough

`src/main.ts` runs `import.meta.glob('/apps/*/index.ts', { eager: true })`, and `skeleton/shell/discovery.ts` bundles `apps/*/lesson.json`. Neither names an app. Deleting a folder therefore removes its registration, its manifest and its door with no other edit (Req 1.5). `scripts/stats.mjs` lists the folders under `apps/` that exist, so it needs no edit either (Req 3.3).

### Order of work

The order keeps the suite green at each step. Task 1 deletes the apps and their own tests. Task 2 deletes the tooling, steering, hook and specs. Task 3 fixes the shared tests that still named a removed app. Tasks 4 and 5 are config and docs. Task 6 verifies.

Between tasks 1 and 3 some shared tests fail (they list four apps). That is expected inside the sequence. `tasks.md` task 3 is the point where the suite is green again, and tasks 1 and 3 are done in one working session.

### Named constants

No runtime constant is added. `skeleton/constants.ts` is not touched. The cleanup uses these fixed values. They are written in `requirements.md` and `tasks.md` and are listed here so each has a stated source.

| Name | Value | Rationale |
|---|---|---|
| `REMOVED_APP_FOLDERS` | `apps/sign`, `apps/ghostwriter`, `apps/braille` | The Removed_Apps (Req 1.1). |
| `REMAINING_APP_IDS` | `abacus`, `run` | The route ids of the Remaining_Apps. Every shared test expects exactly these, in this order, because `abacus` is `featured` and `order` 1 and `run` is `order` 2 (Req 3.1). |
| `REMOVED_SPEC_FOLDERS` | `app-sign`, `app-ghostwriter`, `app-braille`, `hand-overlap-tracking`, `immersive-ui` | Req 2.1. |
| `KEPT_SPEC_FOLDERS` | all others under `.kiro/specs`, including `visual-design`, `home-alive`, `photo-run-polish`, `screens-look` | Req 2.7, Decisions 1 and 2. |
| `REMOVAL_NOTE` | `> Note: Bones Sign, Ghost Writer and Air Braille were removed on 2 Dec 2026. Mentions of them below are historical.` | The exact line of Req 6.4. Placed after the title line. |
| `IGNORE_LINES` | `.claude/`, `dist/`, `node_modules/` | Req 4.1. |
| `TRACKED_BEFORE` | 727 | Given by the driver (Req 6.6). |
| `TRACKED_AFTER` | filled in by the driver | Git is not run here (Req 6.6). |

## Components and interfaces

There is no code interface. The "components" are the removal sets and the edits. Each states what it must leave true.

### Removal set A: the three apps (Req 1.1, 1.2, 1.5, 1.6)

Delete the three folders and the app-only tests in `tests/` and `skeleton/shell/`. An app-only test is one whose every assertion is about a Removed_App (file name prefix, or reads `apps/<removed>/`). A test that mixes a Removed_App with a Remaining_App is edited (set C), not deleted.

Leaves true: `discoverRegistry()` returns exactly two apps with no failures. `npm run build` passes.

### Removal set B: tooling, steering, hook, specs (Req 1.3, 1.4, 2.1 to 2.7)

- `package.json`: remove `sign:release-check` and `sign:confusion` only.
- `scripts/`: remove the files in Sign_Tooling. Keep `hook-file.mjs` and `run-ts.mjs`. `run-ts.mjs` has no other user now, but it is a generic helper and is listed in `candidates.md`, not deleted.
- `scripts/hooks-scripts.test.ts`: remove the `sign lesson check` block and its import. The stats and hook-file tests stay.
- Hooks: delete `check-sign-citations-on-save.json`. Keep the other four. Edit the scaffold-app prompt to drop "(for sign apps) sign-accuracy.md". The JSON stays valid.
- Specs: delete the five Removed_Specs. Keep `visual-design` (Decision 1).

Leaves true: no file under `.kiro/hooks`, `scripts/`, `tests/` or the docs names `sign-accuracy.md` (Req 2.2).

### Edit set C: shared tests (Req 3)

Each edit keeps the test's intent and swaps the data.

| File | Edit |
|---|---|
| `tests/lessonsLoad.test.ts` | Expect exactly 2 apps, `abacus` first. The "unknown field" negative control uses `run`'s manifest. The "hidden apps" test becomes "every loaded app is on the hub". |
| `tests/leanManifest.test.ts` | `appFolders` equals `['abacus', 'run']`. The "hidden" tests become "no app is hidden". |
| `tests/hubTwoApps.test.ts` | Loaded ids sorted equal `['abacus', 'run']`. Direct routes for both. |
| `tests/homeCards.test.ts` | Remove the Bones Sign wording tests and the note-count checks on removed apps. |
| `tests/photoRunHub.test.ts`, `apps/run/tests/manifest.test.ts` | Replace "hidden apps stay off the hub" with "the hub lists the two apps". |
| `tests/brand.test.ts`, `tests/docsConsistency.test.ts`, `tests/final-checks.test.ts` | Practice-companion checks read `README.md` and `apps/abacus/README.md` only. |
| `tests/demonstrationRegistration.test.ts` | Abacus registers a `demonstrate` hook. |
| `skeleton/shell/leanHub.test.ts`, `leanRoutes.test.ts`, `router.test.ts`, `skeleton/manifest/immersive.test.ts` | Route ids in sample data become `abacus` and `run`. The camera-explanation case that used a hidden camera app is removed, since no camera-first app remains (Decision 3). |
| `scripts/check-boundaries.test.ts` | Sample app id `abacus` in place of `sign`. Same rule results. |

Leaves true: no shared test reads a deleted file (Req 3.5).

### Ignore rules (Req 4)

`.gitignore` gets the line `.claude/`. The existing `homeFinal` test already asserts that `.kiro` is not ignored. Tracked-file detection needs git, so the design uses a text search of `.git/index` for the three folders, and asks the driver to confirm with `git ls-files .claude dist node_modules`. Any file that command lists goes into the final report for `git rm --cached`.

### Candidates list (Req 5)

`candidates.md` has one row per Candidate: what it is, whether Abacus or Photo Run uses it with the check stated, and keep, remove or decide. The check has two parts, because reachability from the host entry cannot tell dead code from live code (every skeleton module is reachable through the shell):

1. **Import check.** Both apps import only `skeleton/index`. Each imported name is mapped to the module that exports it.
2. **Manifest check.** The shell switches code on from `lesson.json` keys. A module that only a missing key turns on (`steps`, `keys`, `pad`, `readout`, `takes`, `recording`, `citation`) is a candidate.

No Candidate is changed (Req 5.4).

### Docs (Req 6)

- `README.md`: remove the two sign script rows, the stats rows of removed apps (refreshed by `npm run stats -- --write`), the Air Braille limits block and the "Experimental apps" section. Add a short "Removed apps" note that points at this spec and at `candidates.md`.
- `product.md`: scope paragraph says the three apps were removed on 2 Dec 2026. The audience and the app table list only the two apps.
- `structure.md`: the `apps/` tree lists `abacus/` and `run/`.
- Each Kept_Spec that mentions a removed app gets `REMOVAL_NOTE` after its title line. Nothing else in the spec changes (Req 6.5).

### How it uses the skeleton API

It does not call it. No `/skeleton` file is edited. The skeleton boundary stays as it was: apps import only `skeleton/index`, and `/skeleton` names no app (skeleton-boundary.md). The boundary check (`scripts/check-boundaries.mjs`) runs unchanged and is the guard that the removal left no import of a removed app (Req 1.5, 3.4). The tests that forbid app names in `/skeleton` (`home.test.ts`, `styleguide.test.ts`, `sources.test.ts`, `lookFinal.test.ts`, `cameraMirrorFinal.test.ts`) are kept, and their word lists still include the removed names, so a future leak of those names is still caught.

## Correctness properties

The cleanup adds no judging logic, so there is nothing for fast-check to generate. The properties below are example-based checks over the real files, plus the existing property tests that keep passing. Tests sit where they already are. Where a requirement has no test, it is checked by the listed inspection and by the final report (Decision 2).

| ID | Property | Test or check | Requirement |
|---|---|---|---|
| P1 | The registry loads exactly the two apps, with no failures, and `abacus` is featured and first. | `tests/lessonsLoad.test.ts` ("has no failures…", "loads each of the two apps…"); `tests/leanManifest.test.ts` ("every real apps/*/lesson.json loads…") | 1.1, 1.5, 3.1 |
| P2 | No app is hidden, and the Hub lists `abacus` then `run`. | `tests/leanManifest.test.ts` ("shows exactly Phantom Abacus and Photo Run…"); `tests/hubTwoApps.test.ts`; `tests/photoRunHub.test.ts`; `skeleton/shell/leanHub.test.ts` | 3.1 |
| P3 | Both apps have a direct route and an unknown id is not a route. | `tests/hubTwoApps.test.ts` ("every loaded app still has a direct route"); `skeleton/shell/router.test.ts` | 1.5, 3.2 |
| P4 | Home cards of the two apps keep the wording and note rules. | `tests/homeCards.test.ts`; `tests/lessonsLoad.test.ts` (home page for the real registry) | 3.1 |
| P5 | The READMEs keep the "practice companion" statement, and no old card text returns. | `tests/docsConsistency.test.ts`; `tests/brand.test.ts`; `tests/final-checks.test.ts` | 3.1, 6.1 |
| P6 | The boundary check keeps every rule. Sample ids moved to `abacus` give the same results. | `scripts/check-boundaries.test.ts`; the `Boundary check passed.` line of `npm run build` | 3.4, 1.5 |
| P7 | The stats table lists the skeleton first, then each app folder that exists, and the README has both markers. | `scripts/hooks-scripts.test.ts` ("lists the skeleton first…", "the real README has both markers") | 3.3 |
| P8 | The vitest-related hook helper still works. | `scripts/hooks-scripts.test.ts` (hook-file tests) | 1.4 |
| P9 | `.kiro` is not git-ignored. | `tests/homeFinal.test.ts` (".kiro is not git-ignored") | 4.2 |
| P10 | `.gitignore` has the three folder lines. | Inspection of `.gitignore`; the driver's `git ls-files .claude dist node_modules` prints nothing | 4.1, 4.3, 4.4 |
| P11 | Demonstrate hook still registered for abacus. | `tests/demonstrationRegistration.test.ts` | 3.1 |
| P12 | Spec documents that tests read still exist and parse: `photo-run`, `lean-ui`, `skeleton-core`, `skeleton-extensions`, `screens-look`, `home-alive`, `app-abacus`, `abacus-solver`. | `tests/photoRunFinal`, `leanManifest` (P18 block), `final-checks`, `extensions-checkpoint`, `lookFinal`, `homeFinal`, `abacus-final`, `apps/abacus/tests/solverSpec` | 2.7, 3.5, 6.5 |
| P13 | The removed folders, tooling, steering, hook and specs are gone, and no file names `sign-accuracy.md`. | Inspection: `ls apps .kiro/specs .kiro/hooks .kiro/steering scripts`, and a text search for `sign-accuracy`, `apps/sign`, `check-sign`, `sign:` over everything except the history notes | 1.1 to 1.3, 2.1 to 2.6 |
| P14 | Every Kept_Spec that mentions a removed app has the one-line note, once. | Inspection: a text search for `REMOVAL_NOTE` and for the removed app names, compared | 6.4, 6.5 |
| P15 | `candidates.md` lists server, power, the sign-specific helpers, the stroke, pad, air-pen and Braille inputs and the voice transcript paths, each with a check statement and a recommendation. | Inspection against Req 5.3 | 5.1 to 5.3 |
| P16 | No Candidate changed. | Inspection: `server/`, `power/` and `skeleton/` hold no edit from this spec (the only `skeleton/` edits are test files named in set C) | 5.4 |
| P17 | The whole suite and the build pass after each task. | `npm test` (all files), `npm run build` (`tsc --noEmit`, server typecheck, boundary check, `vite build`), `npm --prefix server test` | 1.6, 7.1 |
| P18 | The Hub screen is unchanged: two doors, no paragraph, no scroll at 1280x720. | `skeleton/shell/leanHub.test.ts`, `tests/lookHome.test.ts`, `tests/homeDoors.test.ts`, `tests/homeFinal.test.ts` (nothing scrolls) | 7.2, 7.3 |

## Error handling

- **A shared test still names a removed app.** It fails with a file-not-found or a missing-door error. The fix is an edit in set C, never a skipped or deleted test of a remaining behaviour.
- **A deleted file is read by a kept test.** `npx vitest run` fails on that test. The fix is to re-point the test or, if it only checks the removed thing, delete it with the removed app (Req 3.5).
- **A spec file a test reads is deleted.** The test fails when it runs. Only Removed_Specs are deleted, and none of them is read by a kept test (checked by searching `tests/`, `skeleton/`, `scripts/` and `apps/` for their paths).
- **`tasks.md-E` and other stray backup files** inside a removed spec go with the folder. None is left behind.
- **A skeleton comment points at a deleted spec.** It is a comment only. It stays, and is listed in `candidates.md` (Decision 4).
- **A tracked file is under an ignored folder.** The design cannot see it without git. The driver's command output decides, and any file listed is reported for `git rm --cached` (Req 4.3).
- **The README stats table is stale.** `npm run stats -- --write` rewrites it between the markers. A stale table fails no test, so the final task runs it.
- **A hook JSON becomes invalid after an edit.** The scaffold-app hook is parsed as JSON after the edit.
- **The tracked count after is unknown.** `tasks.md` task 6 leaves the field for the driver rather than guessing.
- **A mistaken git command.** None may run. If one runs by accident, it is read-only, changes nothing, and is recorded in the Decisions of `requirements.md`.

## Testing strategy

- **Existing suite is the guard.** After each task, `npx vitest run` and `npx tsc --noEmit` pass. At the end, `npm run build` (typecheck, server typecheck, boundary check, build) and `npm --prefix server test` also pass.
- **Property tests stay.** The fast-check tests of the two apps, the router, the manifest, the hub and the layouts are unchanged in strength. Where a property test used a removed app id as one of several sample strings (`router.test.ts`), the generator keeps its shape and the strings change.
- **No new test file.** A guard test for "the removed folders do not exist" would test the absence of files and would itself be one more file to keep. The boundary check and the registry tests already fail if a removed app comes back half-wired. P13 to P16 are inspections and are written into the final report (Decision 2).
- **Search checks (inspection).** Case-insensitive search over the repository, excluding `node_modules`, `dist`, `.git`, `_planning`, `.claude` and `Claude outputs`, for `apps/(sign|ghostwriter|braille)`, `sign-accuracy`, `check-sign`, `sign:(release|confusion)` and the three app names. Allowed hits: the `REMOVAL_NOTE` lines, the kept specs' historical text, the "no app names in the skeleton" word lists in tests, `candidates.md`, the README "Removed apps" note and `product.md`'s one sentence.
- **UI check.** No UI file changes. The Hub at 1280x720 is covered by P18. This is a unit check on the layout functions and the stylesheet, not a browser run (the repo has no browser test runner). A person looking at the page remains open and is stated as such in the report.
- **No AWS calls, no deployment, no secrets** in any test or file. The server tests run with fakes.

## Decisions made without the user

1. **No runtime constants.** The cleanup adds no code, so the "named constants" table lists fixed values with their sources instead. Adding constants to `skeleton/constants.ts` for a file cleanup would be new scope.
2. **No guard test for the deletions.** The checks for "the folders are gone" and "the notes are present" are inspections in the final report. A test over absent files would be one more file to maintain, and the existing registry and boundary tests already fail on a half-removed app. If you want one, it is a small `tests/repoCleanup.test.ts` that reads the constants in the table above.
3. **The camera-first case in `leanRoutes.test.ts` is dropped, not rewritten.** It used Bones Sign as the one hidden app that opened the camera at a route. No remaining app does, so there is nothing to test. Abacus's camera is behind an off-by-default Air mode, which the same test file and `cameraMirrorAirMode.test.ts` still cover.
4. **Dangling comments stay.** Skeleton and test comments that cite `immersive-ui`, `hand-overlap-tracking` or the removed app specs are not edited, so no skeleton file changes. They are listed in `candidates.md`.
5. **`visual-design` stays.** `lean-ui` does not cover the styleguide, calibration, recap, Author Mode, coach skins or fonts. Decision 1 of `requirements.md` has the full reasoning.
6. **`home-alive`, `photo-run-polish` and `screens-look` stay.** The brief did not name them. Keeping is the reversible choice.
7. **`scripts/run-ts.mjs` stays**, although only the removed sign scripts used it. It is a generic helper (it runs a TypeScript script), and it is listed in `candidates.md` for Felina to decide.
8. **Task order accepts a short red window.** Deleting an app before editing the shared tests that list it makes some tests fail for a moment. The alternative (edit the shared tests first, delete after) would need tests that expect a folder that still exists and are about to be wrong. One session runs tasks 1 to 3 together and the suite is green at the end of task 3.
9. **Tracked-file detection uses a text search of `.git/index`**, because git is not run. This can miss a file whose name does not appear as plain text, so the driver's `git ls-files` output is the final word.
10. **The test-to-requirement map points at existing tests by file and test title.** A title can change later. The file name is the stable part.
