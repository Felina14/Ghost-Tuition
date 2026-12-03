# Implementation Plan

> Note (4 Dec 2026): Bones Sign, Ghost Writer and Air Braille (repo-cleanup), and hand tracking, Author Mode, voice and the server (lean-skeleton), described here were removed; the git history keeps them. Ghost Tuition is now touch and keyboard only, with two apps and Bones as the only teacher.

## Conventions for every task

- Follow `.kiro/steering` (skeleton-boundary, correctness, tech, accessibility, theme, structure, product). No App names or App ids in `/skeleton`. Do not change `requirements.md` or `design.md` of this spec.
- Requirement numbers (`Req n.m`) refer to `.kiro/specs/repo-cleanup/requirements.md`. `P<n>` refers to the Correctness Properties P1 to P18 in this spec's `design.md`.
- This spec adds no runtime code and no named constant, so it adds no property test. The existing fast-check tests (router, manifest, Hub, layouts, boundary check) keep their strength and keep running at least 100 cases. The `numRuns` value is set once by `fc.configureGlobal({ numRuns: 100 })` in the Vitest setup file. Do not set it per test. Where a test used a removed app id as one of several sample strings, the generator keeps its shape and only the strings change.
- Pure logic is first: the tests and scripts. Then UI, then content and docs, then the final checks. This spec changes no UI file.
- Deletions are made in the working tree only. A removed app's own tests are deleted in the same task as the app. `npm test` and `npm run build` pass at the end of each task, except for the short window inside tasks 1 to 3 that `design.md` (Decision 8) names. Do tasks 1 to 3 in one session.
- Do not delete `server/`, `power/` or any skeleton code. Candidates go in `candidates.md` only (Req 5.4).
- Tasks marked **(needs human)** cannot be completed or verified by an automated agent. They need a real camera, microphone, AWS credentials, a teacher, or a person looking at the screen. Do the code part where one is listed, then leave the human check open.
- Do not commit or run git, deploy, or create AWS resources as part of any task. Put no credential or secret in any file. The driver commits and supplies the git output.

## Tasks

- [x] 1. Remove the three apps and their own tests
  - [x] 1.1 Delete the app folders
    - Delete `apps/sign`, `apps/ghostwriter` and `apps/braille`, with their code, tests, recordings, READMEs and themes. The host entry loads apps by `import.meta.glob`, so no registry or import edit is needed.
    - _Requirements: 1.1, 1.5_
  - [x] 1.2 Delete the tests whose only subject is a removed app
    - `tests/sign*.test.ts`, `tests/ghostwriter-*.test.ts`, `tests/braille-*.test.ts`, `skeleton/shell/noSignWords.test.ts` and `skeleton/shell/noGhostwriterNames.test.ts`. The rule "no app names in `/skeleton`" stays enforced by `scripts/check-boundaries.mjs` and the tests that keep the removed names in their word lists.
    - _Requirements: 1.2, 1.6_

- [x] 2. Remove the sign tooling, steering, hook and specs
  - [x] 2.1 Remove the sign scripts and their files
    - Remove `sign:release-check` and `sign:confusion` from `package.json`. Delete `scripts/sign-release-check.ts`, `sign-confusion.ts`, `sign-files.ts`, `sign-scripts.test.ts`, `check-sign-lessons.mjs` and `check-sign-lessons.d.mts`. Remove the "sign lesson check" block and its import from `scripts/hooks-scripts.test.ts`. Keep `scripts/hook-file.mjs` (the vitest-related hook uses it) and `scripts/run-ts.mjs` (listed in `candidates.md`).
    - _Requirements: 1.3, 1.4_
  - [x] 2.2 Remove the sign steering and hook, and clean the scaffold-app hook
    - Delete `.kiro/steering/sign-accuracy.md` and `.kiro/hooks/check-sign-citations-on-save.json`. Remove the words "(for sign apps) sign-accuracy.md" from the scaffold-app hook prompt and check that the JSON still parses. Keep the hooks check-boundaries, vitest-related, refresh-stats and scaffold-app, and the steering product, structure, tech, skeleton-boundary, correctness, accessibility and theme.
    - _Requirements: 2.2, 2.4, 2.5, 2.6_
  - [x] 2.3 Delete the removed specs
    - Delete `.kiro/specs/app-sign`, `app-ghostwriter`, `app-braille`, `hand-overlap-tracking` and `immersive-ui`. Keep `visual-design` (`lean-ui` does not cover the styleguide, calibration, recap, Author Mode, coach skins or fonts; `design.md`, Decision 5) and every other spec. Check that no kept test reads a deleted spec path.
    - _Requirements: 2.1, 2.3, 2.7, 3.5_

- [x] 3. Re-point the shared tests at two apps
  - [x] 3.1 Edit the cross-app tests
    - `tests/lessonsLoad`, `leanManifest`, `hubTwoApps`, `homeCards`, `photoRunHub`, `brand`, `docsConsistency`, `demonstrationRegistration`, `final-checks`; `apps/run/tests/manifest.test.ts`; `skeleton/shell/leanHub`, `leanRoutes`, `router`; `skeleton/manifest/immersive.test.ts`. Each now expects exactly Phantom Abacus then Photo Run, or uses them (or neutral ids) as sample data, as the edit table in `design.md` says. The camera-first case in `leanRoutes.test.ts` is dropped (design Decision 3).
    - _Requirements: 3.1, 3.2, 3.5_
  - [x] 3.2 Edit the boundary-check test data
    - `scripts/check-boundaries.test.ts` uses `abacus` as the sample app id. The same rule results are expected, so every rule is still covered. `scripts/stats.mjs` needs no change: it lists the folders that exist. Confirm both with a run.
    - _Requirements: 3.3, 3.4_
  - [x] 3.3 Checkpoint: run `npx tsc --noEmit` and the full test suite
    - Both pass.
    - _Requirements: 1.6, 7.1_

- [x] 4. UI: confirm the screens did not change
  - [x] 4.1 Confirm that no UI file changed
    - Nothing under `skeleton/ui`, `skeleton/shell` (other than test files), `src` or `index.html` was edited. So the Hub and the two app screens are as the Look bar left them.
    - _Requirements: 7.3_
  - [x] 4.2 Check the Hub against its brief at 1280x720
    - Covered by `skeleton/shell/leanHub.test.ts`, `tests/lookHome.test.ts`, `tests/homeDoors.test.ts` and `tests/homeFinal.test.ts` (P18). The screen shows the moonlit night, Bones waving, the title, one line, and exactly two doors, Phantom Abacus and Photo Run. It must not show a third door, a "Make your own lesson" door, a paragraph, a disclaimer or a load error, and it must not scroll.
    - _Requirements: 7.2, 7.3_
  - [ ] 4.3 Look at the Hub and one lesson screen in a real browser at 1280x720 **(needs human)**
    - The repo has no browser test runner, so the layout functions and the stylesheet stand in for it. A person confirms there is no scroll and no leftover mention of a removed app on screen.
    - _Requirements: 7.2, 7.3_

- [x] 5. Content and docs
  - [x] 5.1 Ignore rules
    - Add `.claude/` to `.gitignore` (`dist/` and `node_modules/` were already there). `.kiro` is not ignored; `tests/homeFinal.test.ts` asserts it. Without running git, search `.git/index` as text for paths under the three folders: none found. The driver confirms with `git ls-files .claude dist node_modules`; anything it prints goes into the final report for `git rm --cached`.
    - _Requirements: 4.1, 4.2, 4.3, 4.4_
  - [x] 5.2 Update `README.md`, `product.md` and `structure.md`
    - Two apps only. Remove the two sign script rows, the removed apps' stats rows (run `npm run stats -- --write`), the Air Braille limits block and the "Experimental apps" section. Add a short "Removed apps" note that points at this spec and at `candidates.md`. Keep the practice-companion statement. Do not edit the other steering files (they are listed in `candidates.md`).
    - _Requirements: 6.1, 6.2, 6.3_
  - [x] 5.3 Add the removal note to the kept specs
    - After the title line of `requirements.md` (or `bugfix.md`) in every kept spec that mentions a removed app: `> Note: Bones Sign, Ghost Writer and Air Braille were removed on 2 Dec 2026. Mentions of them below are historical.` Change nothing else in those specs.
    - _Requirements: 6.4, 6.5_
  - [x] 5.4 Write `candidates.md`
    - One row per candidate: what it is, whether Phantom Abacus or Photo Run uses it (import check and manifest check, both stated), and keep, remove or decide. It includes `server/`, `power/`, the sign-specific helpers, the stroke, pad, air-pen and Braille-related inputs, and the voice transcript paths. Nothing in it is changed.
    - _Requirements: 5.1, 5.2, 5.3, 5.4_

- [ ] 6. Final checks
  - [x] 6.1 Run `npm test`, `npm run build` and `npm --prefix server test`
    - All pass: the build runs `tsc --noEmit`, the server typecheck, the boundary check and `vite build`. Nothing in the suite needs a camera, microphone, network or AWS call. (P1 to P9, P11, P12, P17.)
    - _Requirements: 1.6, 3.4, 7.1_
  - [x] 6.2 Search checks (P13 to P16)
    - Case-insensitive search, excluding `node_modules`, `dist`, `.git`, `_planning`, `.claude` and `Claude outputs`, for `apps/(sign|ghostwriter|braille)`, `sign-accuracy`, `check-sign`, `sign:(release|confusion)` and the three app names. Only the allowed hits listed in `design.md` remain. Confirm the removal note is in every kept spec that mentions a removed app, and that `candidates.md` meets Req 5.3.
    - _Requirements: 1.1, 1.3, 2.2, 5.3, 6.4_
  - [ ] 6.3 Record the tracked-file count **(needs human)**
    - `git ls-files | wc -l`, supplied by the driver because git is not run here:
      - Before: **727**
      - After: **_to be filled in by the driver_**
    - Files for the driver to untrack with `git rm --cached`: none found by the text search (task 5.1). The driver's `git ls-files .claude dist node_modules` output decides.
    - _Requirements: 4.3, 6.6_
  - [x] 6.4 Final report
    - State what the 1280x720 Hub shows (task 4.2) and that no UI file changed; list the open **(needs human)** checks (4.3, 6.3); end with the "Decisions made without the user" section of `requirements.md` and `design.md`.
    - _Requirements: 7.2, 7.4_
