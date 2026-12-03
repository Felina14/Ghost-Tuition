# Requirements Document

> Note: hand tracking, Author Mode, voice and the server were removed on 3 Dec 2026 (lean-skeleton). Mentions of them below are historical.

*(This note is the form the spec asks every kept spec to carry. It is written here only because this spec describes the removal itself.)*

## Introduction

Approved by Felina on 3 Dec 2026. Ghost Tuition is Phantom Abacus (learn) and Photo Run (play) on one skeleton. Bones Sign, Ghost Writer and Air Braille were removed by `repo-cleanup`; `.kiro/specs/repo-cleanup/candidates.md` lists the module inventory.

**Goal:** everything left in `/skeleton` is used by both apps, and the site is fully static with no server. The product is touch and keyboard only: no camera, no microphone, no server. Photos never leave the device.

All removals are made by deleting files in the working tree. The driver commits them with git, one commit per task, so history keeps everything. This spec adds no feature. The look and behaviour of the three screens (Home, Phantom Abacus, Photo Run) do not change, except that the controls and copy for removed parts disappear.

The spec is delivered as at most 8 top-level tasks. Each task leaves tests and build green. A removed module's tests are removed in the same task as the module, and cross-app tests are updated in the same task.

## Glossary

- **Skeleton**: the `/skeleton` folder and its public entry `skeleton/index.ts`.
- **Hand_Tracking**: everything that reads the camera or landmarks: the camera tracker, the hand and pose landmarkers, the hand overlay, zones, the coordinate-convention module (`skeleton/tracker/convention.ts`), the camera preview, calibration, camera permission flows and the Air_Mode.
- **Air_Mode**: the abacus mode where the learner moves beads in the air, with its toggle, copy and gesture code.
- **Author_Mode**: the `#/author` route and its camera recording, takes and confusion panels.
- **Voice**: spoken answers ("Say your answer", hold to talk, language picker), Bones's spoken voice, the Voice button, the voice client and relay protocol code.
- **Server**: the `server/` folder with its tests and Docker files.
- **Dead_Skeleton_Code**: stroke guide and ordered steps, dot pad and key-chord reader, indicator readout, beat-timed recap chant, sign citation rule, the empty `power/` folder and `scripts/run-ts.mjs`.
- **Cutter**: the cut-out code now at `skeleton/cutout` (cut-out logic, mask clean-up, fallback rules, sticker, dev check page).
- **Segmenter_Loader**: the small MediaPipe loader that stays in the Skeleton so that the Interactive Segmenter can be created.
- **Removed_Module**: any file or folder deleted by this spec.
- **Tools_Tray**: the collapsible tray of secondary tools defined in `theme.md`.
- **Driver**: the person or process that runs git, takes screenshots and supplies the before and after numbers.

## Requirements

### Requirement 1: Remove Hand_Tracking everywhere

**User Story:** As a child learning at home, I want Ghost Tuition to work with touch and keyboard only, so that I never have to give it my camera.

#### Acceptance Criteria

1. THE Abacus app SHALL contain no Air_Mode, no Air-mode toggle and no Air-mode copy, and its `lesson.json` SHALL declare no `air` input, no `hands` landmarker and no `airOptIn`.
2. THE Skeleton SHALL contain no camera tracker, no hand or pose landmarker, no hand overlay, no zones, no `convention.ts`, no camera preview, no calibration and no camera permission flow.
3. THE Skeleton SHALL contain no call to `getUserMedia` or `navigator.mediaDevices`.
4. THE Skeleton SHALL remove Author_Mode, including its route, camera recording, takes and confusion panels, so that `#/author` is no longer a route.
5. THE Skeleton SHALL keep the Segmenter_Loader and only the part of the MediaPipe loader that the Interactive Segmenter needs.
6. WHEN a user opens a hash route that no longer exists, THE Skeleton SHALL show the Home screen, as it does for any unknown route.
7. THE Skeleton SHALL remove the manifest fields, parser branches and validation rules that exist only for Hand_Tracking, and the manifests of both apps SHALL still parse.
8. THE Skeleton SHALL remove the Tools_Tray entries, settings, constants and CSS that served only Hand_Tracking.
9. THE Skeleton SHALL keep the left and right behaviour of the abacus unchanged: rod 0 ("ones") is still the learner's right on the touch board.

### Requirement 2: Remove Dead_Skeleton_Code

**User Story:** As a maintainer, I want no code in the Skeleton that neither app uses, so that the template stays small and honest.

#### Acceptance Criteria

1. THE Skeleton SHALL remove the stroke guide (`skeleton/strokes/guide.ts`, `guideDraw.ts`, `guideView.ts`) and ordered steps (`session/steps.ts`, `manifest/steps.ts` and the ordered-steps code in the session controller and slot router), together with the `guide` and `steps` manifest fields.
2. THE Skeleton SHALL remove the dot pad (`skeleton/pad/`), the key-chord reader and the `keys` and `pad` manifest fields (`manifest/keysPad.ts`), and SHALL keep `skeleton/session/keys.ts`.
3. THE Skeleton SHALL remove `skeleton/readout/` and the manifest `readout` field, and SHALL keep `skeleton/ui/components/valueReadout.ts`.
4. THE Skeleton SHALL remove the beat-timed recap chant (`recap/beat.ts`, `beatPlayer.ts`, `webBeatAudio.ts`, `chant.ts`, `chantView.ts`) and the `beatBpm` recap field.
5. THE Skeleton SHALL remove the sign citation rule: `citation` and `requiresCitation` in `manifest/parse.ts`, `print.ts`, `validate.ts`, `types/lesson.ts` and `shell/notes.ts`, and SHALL keep the abacus `sources` field.
6. THE repository SHALL contain no `power/` folder and no `scripts/run-ts.mjs`.
7. WHERE a module is removed, THE change SHALL remove its tests in the same task.
8. WHEN a Removed_Module is also named in `index.ts`, THE Skeleton SHALL remove that export and the Public_API test SHALL be updated to match.
9. THE Skeleton SHALL keep the generic `hidden` manifest flag, the `ghost` coach skin and the icon ids in `skeleton/ui/icons.ts`, as `candidates.md` recommends.

### Requirement 3: Move the Cutter into Photo Run

**User Story:** As an app author, I want the photo cut-out to live with the game that uses it, so that the Skeleton holds only generic parts.

#### Acceptance Criteria

1. THE repository SHALL move `skeleton/cutout` into `apps/run`, with its cut-out logic, mask clean-up, fallback rules, sticker, dev check page and tests.
2. THE Skeleton SHALL expose on the Segmenter_Loader one small call that returns an Interactive Segmenter, named in generic terms with no App name.
3. THE Photo Run app SHALL reach MediaPipe only through that call on the Skeleton public API (`skeleton/index.ts`).
4. THE Photo Run app SHALL contain no import of `@mediapipe/*` and no deep import into `skeleton/<internal>` paths.
5. THE `.kiro/steering/skeleton-boundary.md` file SHALL change in exactly one sentence, to say that apps reach MediaPipe only through the Skeleton's loader.
6. THE moved Cutter SHALL behave as before: the same inputs SHALL give the same cut-out, the same fallback decisions and the same sticker.
7. IF a Cutter file turns out to be needed by a part that stays in the Skeleton, THEN THE task SHALL stop that item, record the tangle in `tasks.md` and in the Tangled section of the final report, and carry on with the rest.
8. THE Skeleton SHALL contain no import from `apps/*`.

### Requirement 4: Remove Voice and the Server

**User Story:** As a family with no spare internet or accounts, I want Ghost Tuition to run as plain static files, so that it needs no server, no microphone and no cloud account.

#### Acceptance Criteria

1. THE Abacus app SHALL contain no "Say your answer", no hold-to-talk control and no language picker, and its `lesson.json` SHALL declare no `voice` input and no `speechLanguages`.
2. THE Skeleton SHALL contain no Bones spoken voice, no Voice button, no voice client, no relay protocol code and no Push_To_Talk.
3. THE Skeleton SHALL contain no `AudioContext` use for speech or microphone capture. Sound effects SHALL stay.
4. THE `server/` folder, its tests, its Docker files and any deployment file used only by it SHALL be absent from the repository.
5. WHILE the app runs, THE Skeleton SHALL make no network request except loading its own static files, the fonts stylesheet and the MediaPipe model and runtime files that the Cutter needs.
6. THE Skeleton SHALL keep captions, and Bones SHALL speak only through his speech bubble, with the same deterministic text as before.
7. THE Abacus typed answer path SHALL stay if the abacus uses it, and the typed Transcript type SHALL be kept only if the typed answer path needs it.
8. THE `VITE_VOICE_RELAY_URL` setting and any other relay environment setting SHALL be removed from code, config and docs.
9. WHEN the app is built, THE build SHALL contain no secret, credential or AWS endpoint.

### Requirement 5: Remove what only served the removed parts

**User Story:** As a maintainer, I want specs, steering, hooks, tests, styles, constants, README sections, scripts and dependencies to match the code, so that nothing describes or builds what is gone.

#### Acceptance Criteria

1. THE repository SHALL remove the spec `.kiro/specs/camera-mirror-fix` and the voice, relay, Transcribe and Bedrock-recap parts of the other specs that only served Removed_Modules.
2. WHERE a kept spec mentions a removed part, THE spec SHALL carry, on the line after its title, the note: `> Note: hand tracking, Author Mode, voice and the server were removed on 3 Dec 2026 (lean-skeleton). Mentions of them below are historical.`
3. WHERE a spec already carries the 2 Dec 2026 note, THE spec SHALL keep it and add the new note after it.
4. THE steering files SHALL drop the lines that only served the removed parts, except the single sentence of Requirement 3.5 and the rewrites of Requirement 7.
5. THE `.kiro/hooks` folder SHALL drop each hook whose only purpose is a removed part.
6. THE repository SHALL remove tests, styles, constants and tokens that only served the removed parts, including the constant tests that name them.
7. THE `package.json` file SHALL drop each dependency that no file imports any more, and each script that only served the removed parts, including the server typecheck build step.
8. THE lockfile SHALL match `package.json` after the dependency removal, without network access beyond what the package manager needs.
9. THE `scripts/check-boundaries.mjs` check SHALL keep passing and SHALL no longer name removed paths.
10. WHEN a spec is removed, THE repository SHALL contain no steering, hook or README link to it.

### Requirement 6: Tools trays hold only what still exists

**User Story:** As a learner, I want the Tools tray to show only tools that work, so that I never meet a dead button.

#### Acceptance Criteria

1. THE abacus Tools_Tray SHALL hold only the tools that still exist: the typed answer (if kept), the speed setting and the keyboard help.
2. IF a tray has no tool to show, THEN THE Skeleton SHALL not render the Tools toggle button.
3. WHERE a tray is shown, THE toggle SHALL keep `aria-expanded` and `aria-controls`, Esc SHALL close it and return focus, and it SHALL be collapsed by default.
4. THE Photo Run screen SHALL keep its current controls and SHALL show no empty tray button.
5. THE abacus keyboard shortcuts SHALL work with the tray closed, as before.

### Requirement 7: Update README and steering to the static product

**User Story:** As a reader of the repository, I want the docs to say plainly what Ghost Tuition does and does not touch, so that a parent can trust it.

#### Acceptance Criteria

1. THE `README.md`, `.kiro/steering/product.md`, `structure.md` and `tech.md` SHALL say that the product is touch and keyboard only, with no camera, no microphone and no server.
2. THE `README.md` and `product.md` SHALL say plainly that photos never leave the device.
3. THE `structure.md` file SHALL drop `server/`, `power/` and the camera and voice modules from the tree, and SHALL show `skeleton/` without them.
4. THE `tech.md` file SHALL drop the MediaPipe pose, hand and face landmarkers, the 20 fps camera target, the Nova Sonic relay, App Runner, the voice fallback line and the coordinate convention, and SHALL keep Vite, TypeScript strict, Vitest, fast-check, S3 + CloudFront or Amplify static hosting, MIT, and MediaPipe only for the Interactive Segmenter.
5. THE `product.md` file SHALL drop the "How it works" camera and Nova Sonic text, and SHALL keep the sentence "Bones shows it, you try it, code checks it, the help fades."
6. THE `README.md` SHALL drop the sections on the camera, Air mode, voice, the relay, deployment of the relay and Author Mode.
7. THE steering files that this requirement rewrites SHALL keep every rule that still applies to the three screens, in particular `correctness.md` (deterministic judging, three statuses), `accessibility.md` without its camera and voice lines, and `theme.md`.
8. WHERE `accessibility.md` and `correctness.md` mention camera, tracking loss or voice, THE change SHALL remove only those lines and SHALL keep the keyboard, caption, colour, motion and contrast rules.
9. THE steering files SHALL remain valid with the rest of the repository, and no steering file SHALL name a Removed_Module as present.

### Requirement 8: Final check

**User Story:** As Felina, I want proof that the repository is lean and still works, so that I can approve it.

#### Acceptance Criteria

1. THE final task SHALL run the whole test suite and the production build, and both SHALL pass.
2. THE final task SHALL run a search over the working tree, excluding `node_modules`, `dist` and `.kiro/specs`, for every Removed_Module path, export name and removed package name, and SHALL report that no import of them remains.
3. THE final report SHALL give the production bundle size (`dist/`, in bytes) before and after, with the before value 733029 bytes supplied by the Driver.
4. THE final report SHALL give the tracked file count before and after, with the before value 851 supplied by the Driver, and the after value supplied by the Driver.
5. THE final report SHALL include headless screenshots of Home, the Phantom Abacus screen and a Photo Run game in play, taken by the Driver, and SHALL mark each as "needs human" if it cannot be taken.
6. THE final report SHALL state what each of the three screens now shows at 1280x720: what fills the screen, sizes, colours, motion, and what no longer appears (no camera switch, no Air mode, no Voice button, no "Say your answer", no language picker, no empty Tools button).
7. THE final report SHALL include a Tangled section, empty if nothing was tangled.
8. THE three screens SHALL still meet the Look bar of `theme.md` at 1280x720: nothing scrolls, the work object fills at least 55% of the screen, and at rest at most 25 words show outside Bones's speech bubble.
9. THE final task SHALL confirm that no file outside the removals and the edits listed in this spec changed.

### Requirement 9: Task order and safety

**User Story:** As the Driver, I want each task to be a small, safe commit, so that I can review and revert one at a time.

#### Acceptance Criteria

1. THE tasks SHALL number 8 or fewer at top level.
2. THE tasks SHALL remove each UI entry point and its callers before the module they use.
3. THE tasks SHALL leave tests and build green after every task.
4. THE tasks SHALL NOT run git, deploy anything to AWS, create AWS resources, or put credentials or secrets in any file.
5. THE tasks SHALL delete only by working-tree deletion and SHALL NOT use destructive git commands.
6. IF a removal is tangled with something both apps need, THEN THE task SHALL stop that item, say what is tangled in `tasks.md`, and carry on with the rest.
7. THE tasks SHALL add no new feature and no new dependency.
8. THE Skeleton SHALL contain no App names, App ids or App-specific branches in any code added or changed by this spec.

## Decisions made without the user

1. **Tasks are written next.** This step writes only `requirements.md` and `.config.kiro`. `design.md` is skipped and `tasks.md` follows in the next step. The suggested task order is: (1) Air mode, camera UI and Author Mode entry points, then the tracker modules; (2) dead skeleton code; (3) Voice UI and spoken answers, then the voice client; (4) the `server/` folder and its build steps; (5) move the Cutter and add the loader call; (6) specs, steering, hooks, packages and trays; (7) README and steering rewrites; (8) final check. The brief orders the topics differently. This order puts callers before modules and keeps the Server removal after the Voice client that talks to it.
2. **The note on this spec's own first lines.** The brief asks for the one-line note on kept specs. This spec carries it too, plus a line explaining why, so every spec has the same shape.
3. **Typed answer.** The brief says "typed answer if kept". The simplest choice is to keep it if the abacus uses it today, because deleting a working non-voice input would change behaviour of the Abacus screen. The task confirms by reading the code.
4. **Speed setting and keyboard help.** Kept in the tray, as the brief lists them.
5. **Segmenter call name.** The exact name is left to the task, as long as it is generic (for example `createSegmenter`).
6. **`candidates.md` "Decide" items** (citation rule, takes and confusion panels, `power/`, `scripts/run-ts.mjs`) are all treated as "remove", because the brief lists them. `Claude outputs/` is not in the brief and stays untouched.
7. **Kept icons, ghost skin and `hidden` flag.** Kept, as `candidates.md` recommends keep, because they are small and generic.
8. **Spec removal.** Only `camera-mirror-fix` is removed whole. For other specs the voice and relay parts are removed only where a part is purely about them. Mixed specs get the historical note instead of a rewrite, to keep changes small.
9. **Hosting.** `tech.md` keeps "S3 + CloudFront, or Amplify Hosting" as the static hosting line. Nothing is deployed by this spec.
10. **Network use.** The fonts stylesheet and the MediaPipe segmenter files are the only external loads that stay. Photos never leave the device because the Cutter runs in the browser. If the segmenter model is fetched from a CDN, the task reports it, and the "photos never leave the device" sentence stays true because only the model downloads, not the photo.
11. **Redirect for old routes.** Unknown hash routes already fall back to Home, so no redirect for `#/author` is added.
12. **Lockfile.** Regenerated by the package manager from `package.json` and not edited by hand.
13. **Screenshots.** Taken by the Driver. They are marked "needs human" if they cannot be taken.
