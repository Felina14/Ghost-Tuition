# Requirements Document

> Note: hand tracking, Author Mode, voice and the server were removed on 3 Dec 2026 (lean-skeleton). Mentions of them below are historical.

## Introduction

Ghost Tuition's final scope is two apps on one skeleton: **Phantom Abacus** (learn) and **Photo Run** (play). This spec, `repo-cleanup`, removes the three hidden, experimental apps (Bones Sign, Ghost Writer, Air Braille) and everything that exists only for them, and brings the docs and tests in line with the two remaining apps.

Every removal is done by deleting files in the working tree. The driver commits the deletions with git, so history keeps everything. No history is rewritten and this spec runs no git command.

Scope limits:

- Nothing is added except this spec's own files, `candidates.md`, one-line notes and doc edits.
- `server/`, `power/` and skeleton code that only the removed apps used are NOT deleted. They are listed in `candidates.md` for Felina to decide later.
- The `_planning` folder is not tracked and is not touched.
- No judging, tracking, voice or lesson behaviour of the two remaining apps changes.
- No deployment and no AWS resources. No credential or secret goes into any file.

Terms from skeleton-core keep their meaning here.

## Glossary

- **Removed_Apps**: `apps/sign` (Bones Sign), `apps/ghostwriter` (Ghost Writer) and `apps/braille` (Air Braille).
- **Remaining_Apps**: `apps/abacus` (Phantom Abacus) and `apps/run` (Photo Run).
- **Removed_Specs**: `.kiro/specs/app-sign`, `app-ghostwriter`, `app-braille`, `hand-overlap-tracking` and `immersive-ui`.
- **Kept_Specs**: `skeleton-core`, `skeleton-extensions`, `app-abacus`, `abacus-solver`, `camera-mirror-fix`, `first-run-fixes`, `photo-run`, `lean-ui`, and the specs this one does not name (`visual-design`, `home-alive`, `photo-run-polish`, `screens-look`).
- **Removal_Date**: 2 Dec 2026, the date the Removed_Apps are recorded as removed.
- **Sign_Tooling**: the `sign:release-check` and `sign:confusion` npm scripts, `scripts/sign-release-check.ts`, `scripts/sign-confusion.ts`, `scripts/sign-files.ts`, `scripts/sign-scripts.test.ts`, `scripts/check-sign-lessons.mjs` (with its `.d.mts`) and the hook `.kiro/hooks/check-sign-citations-on-save.json`.
- **Candidate**: a folder or module that only the Removed_Apps used, or that no Remaining_App imports, kept for now and listed in `candidates.md`.
- **Tracked_Count**: the output of `git ls-files | wc -l`, supplied by the driver.
- **Ignored_Folders**: `.claude/`, `dist/` and `node_modules/`.

## Requirements

### Requirement 1: Remove the three apps

**User Story:** As the maintainer, I want the three hidden apps gone from the working tree, so that the repository shows only what ships.

#### Acceptance Criteria

1. THE repository SHALL contain no `apps/sign`, `apps/ghostwriter` or `apps/braille` folder, including their tests, recordings, READMEs and themes.
2. THE repository SHALL contain no test file whose only subject is a Removed_App, including `tests/sign*.test.ts`, `tests/ghostwriter-*.test.ts` and `tests/braille-*.test.ts`.
3. THE repository SHALL contain no Sign_Tooling, and `package.json` SHALL contain neither `sign:release-check` nor `sign:confusion`.
4. WHEN a script or hook other than the Sign_Tooling is used by a Remaining_App or by a kept hook, THE repository SHALL keep it (`scripts/hook-file.mjs` stays because the vitest-related hook uses it).
5. THE Skeleton SHALL contain no import of, and no registry entry for, a Removed_App. The host entry loads apps by glob, so deleting the folders SHALL be the only registry change.
6. WHEN the Removed_Apps are deleted, THE Skeleton SHALL still build and every remaining test SHALL pass.

### Requirement 2: Remove specs, steering and the sign hook

**User Story:** As the maintainer, I want the specs and rules of removed work gone, so that nobody follows rules for something that no longer exists.

#### Acceptance Criteria

1. THE repository SHALL contain no Removed_Specs folder.
2. THE repository SHALL contain no `.kiro/steering/sign-accuracy.md`, and no hook, test or doc SHALL reference it.
3. WHERE `.kiro/specs/visual-design` is not fully replaced by `.kiro/specs/lean-ui`, THE repository SHALL keep it.
4. THE repository SHALL contain no `.kiro/hooks/check-sign-citations-on-save.json`.
5. THE repository SHALL keep the steering files product, structure, tech, skeleton-boundary, correctness, accessibility and theme.
6. THE repository SHALL keep the hooks check-boundaries, vitest-related, refresh-stats and scaffold-app, and the scaffold-app hook text SHALL NOT name `sign-accuracy.md` or sign apps.
7. THE repository SHALL keep the Kept_Specs.

### Requirement 3: Cross-app tests and scripts name two apps

**User Story:** As the maintainer, I want the shared tests and scripts to describe the two remaining apps, so that a green suite means the shipped scope is right.

#### Acceptance Criteria

1. THE home-card, every-lesson-loads, boundary-check, stats and docs-consistency tests SHALL expect exactly the Remaining_Apps and no Removed_App.
2. WHEN a shared test uses a Removed_App only as sample data, THE test SHALL use a Remaining_App or a neutral name instead.
3. THE `stats` script SHALL report `skeleton` and each folder under `apps/` that exists, and SHALL NOT fail when a removed folder is missing.
4. THE `check-boundaries` script SHALL keep every rule and still pass for the Remaining_Apps.
5. THE repository SHALL contain no test that reads a deleted file.

### Requirement 4: Ignore rules

**User Story:** As the maintainer, I want build and tool folders never tracked and the Kiro config never ignored.

#### Acceptance Criteria

1. THE `.gitignore` SHALL contain the lines `.claude/`, `dist/` and `node_modules/`.
2. THE `.gitignore` SHALL NOT ignore `.kiro` or any path under it.
3. IF a file under an Ignored_Folder is tracked, THEN THE spec's tasks.md final report SHALL list it so that the driver runs `git rm --cached` on it.
4. THE repository SHALL contain no Removed_App file or folder inside an Ignored_Folder that is listed for tracking.

### Requirement 5: Candidates list, nothing deleted

**User Story:** As Felina, I want a list of code that may now be dead, so that I decide what goes later.

#### Acceptance Criteria

1. THE spec SHALL include `.kiro/specs/repo-cleanup/candidates.md`.
2. FOR EACH Candidate, THE file SHALL give what it is, whether Phantom Abacus or Photo Run uses it (checked by imports, with the check stated), and a recommendation of keep, remove or decide.
3. THE file SHALL list at least `server/`, `power/`, the sign-specific skeleton helpers, the stroke, pad, air-pen and Braille-related inputs, and the voice transcript paths.
4. THE spec SHALL NOT delete `server/`, `power/` or any skeleton code, and no Candidate SHALL change.

### Requirement 6: Docs match two apps

**User Story:** As a reader, I want README and steering to describe what ships.

#### Acceptance Criteria

1. THE `README.md`, `.kiro/steering/product.md` and `.kiro/steering/structure.md` SHALL describe Phantom Abacus and Photo Run as the apps, and SHALL NOT list a Removed_App as present, hidden or experimental.
2. THE other kept steering files (tech, correctness, accessibility, skeleton-boundary, theme) SHALL NOT be edited by this spec. Their remaining mentions of a Removed_App are listed in `candidates.md`.
3. THE `package.json` scripts and the README script list SHALL NOT name Sign_Tooling.
4. THE top of each Kept_Spec whose text mentions a Removed_App SHALL carry one line: `> Note: Bones Sign, Ghost Writer and Air Braille were removed on 2 Dec 2026. Mentions of them below are historical.`
5. THE body of a Kept_Spec SHALL otherwise stay unchanged.
6. THE final task of `tasks.md` SHALL record the Tracked_Count before (727) and after, as given by the driver.

### Requirement 7: Verification

**User Story:** As the maintainer, I want proof that nothing broke.

#### Acceptance Criteria

1. WHEN each task finishes, THE `npm test` run and the `npm run build` run SHALL pass.
2. THE final report SHALL state what the 1280x720 hub screen shows, because the Hub's doors, cards and counts are checked by the updated tests.
3. IF a UI file changes, THEN THE change SHALL be checked against the Look bar brief in `.kiro/steering/theme.md` at 1280x720.
4. THE spec SHALL end with a "Decisions made without the user" section.

## Decisions made without the user

1. **`visual-design` is kept.** `lean-ui` is a small change on top of `immersive-ui` and `first-run-fixes`. It covers the Hub, the work screens, the camera window and ghosts. It does not cover the styleguide route, calibration, recap, Author Mode, coach skins or fonts, which `visual-design` specifies. `lean-ui` does not fully replace it, so it stays.
2. **`home-alive`, `photo-run-polish` and `screens-look` are kept.** The brief names neither a removal nor a keep for them. Keeping is the reversible choice.
3. **Removed specs leave dangling comment references.** A few skeleton comments point to `immersive-ui` and `hand-overlap-tracking` documents. They are comments only and are left alone, since no skeleton code is touched.
4. **`lean-ui` keeps its text about `immersive-ui`.** Only the one-line note is added, as Requirement 6.4 says.
5. **The sign tooling hook script `scripts/hook-file.mjs` is kept.** The vitest-related hook uses it.
6. **No git command runs.** Tracked-file checks use `.gitignore` and the working tree. The driver supplies `git ls-files | wc -l` and runs `git rm --cached` for anything listed.
7. **Two skeleton tests that only checked for removed-app names in the shell were deleted** (`noSignWords.test.ts`, `noGhostwriterNames.test.ts`), as tests of removed apps. The same rule (no app names in `/skeleton`) is still enforced by `scripts/check-boundaries.mjs`, `home.test.ts`, `styleguide.test.ts` and `sources.test.ts`.
8. **Other steering files are not edited.** `theme.md` (Ghost Writer, `immersive-ui`, "hidden" doors), `accessibility.md` (Air Braille) and `tech.md`/`correctness.md` (Braille examples) still mention removed apps. The brief asked for changes to product, structure and README only, and `theme.md` is the user's precedence file. They are listed in `candidates.md` for Felina.
9. **Notes on kept specs go after the title line**, in `requirements.md` (or `bugfix.md` for bugfix specs), so the document keeps its first heading.
10. **`.claude/` was added to `.gitignore`.** `dist/` and `node_modules/` were already there. Tracked files were looked for in the git index file by text search, not with a git command.
11. **The "after" tracked-file count is left for the driver**, because git is not run here.
12. **One read-only git command was run by mistake** (`git diff --stat`, to size the deletions). It changed nothing. No other git command was run.
13. **`Claude outputs/`** (two tracked screenshots) is listed in `candidates.md`, not deleted.
14. **Router and boundary tests** that used `sign` or `braille` as made-up route ids now use `run` or `abacus`, with the same logic.
