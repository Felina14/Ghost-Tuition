# lean-skeleton: final report

> Note (4 Dec 2026): Bones Sign, Ghost Writer and Air Braille (repo-cleanup), and hand tracking, Author Mode, voice and the server (lean-skeleton), described here were removed; the git history keeps them. Ghost Tuition is now touch and keyboard only, with two apps and Bones as the only teacher.

The spec is implemented in tasks 1 to 8. `npm test` (306 files, 2,820 tests, 2 todo) and `npm run build` pass. Every property test runs at least 100 cases (the global fast-check setting is 100 and no test lowers it).

## What was removed

- **Hand tracking and Air mode:** `skeleton/tracker/` (including the coordinate convention), `skeleton/zones/`, `skeleton/recorder/`, the camera preview, calibration checklist, permission flow, hand overlay, tracking-loss banner, Air switch, corner camera slot, the air pen and pen control, `apps/abacus/airGesture.ts`, the `air` input and the `landmarkers`, `normalisation`, `requiredHands`, `penHand`, `zones`, `airOptIn` and `cameraFreePath` manifest fields, and the tracker, zone, mirror and pen constants. The gate is now `Active` or manual `Paused` only.
- **Author Mode:** `skeleton/author/`, the `#/author` route, takes and confusion panels, `checker/takes.ts`, the take picker, the author card, the `recording` and `recordings` fields.
- **Voice:** `skeleton/voice/` (client, relay messages, builders, validators, microphone, speech audio, cooldown, mode), push-to-talk and the talk control, the Voice button and tray row, the spoken answer and language picker, the `voice` input and `speechLanguages`, `VITE_VOICE_RELAY_URL`, the relay's creative recap, the question box and the camera-only Start button. Captions now live in `skeleton/captions/`, built from structured events.
- **The server:** `server/` (relay source, tests, IAM policies, Dockerfile, build script), the root `.dockerignore` it used, `postinstall`, `test:server` and the server typecheck in `build`, and the boundary rules for it.
- **Dead skeleton code (task 2):** the stroke guide and ordered steps, the dot pad and key-chord reader, the indicator readout, the beat-timed recap chant, the sign citation rule, `power/` and `scripts/run-ts.mjs`.
- **Specs, styles, tests:** `.kiro/specs/camera-mirror-fix`; CSS, constants and tests that only served the removed parts. Kept specs that mention a removed part carry the historical note.
- **Moved:** the photo cutter from `skeleton/cutout/` to `apps/run/cutout/`; the skeleton keeps only the Interactive Segmenter loader (`skeleton/mediapipe/`).

## Bundle size (`dist/`)

| | Bytes |
|---|---:|
| Before (supplied by the driver) | 733,029 |
| After | 564,407 |
| Difference | -168,622 (-23.0%) |

After: 4 files (`index.html`, one CSS file, the app script and the MediaPipe vision bundle). `npm run build` now ends with `scripts/check-dist.mjs`, which confirms the output holds no `ws://`, `wss://`, `amazonaws.com`, `VITE_VOICE_RELAY_URL`, credential pattern or server file.

## Tracked file count

| | Files |
|---|---:|
| Before (supplied by the driver) | 851 |
| After | supplied by the driver |

The agent does not run git.

## Search result

`tests/leanSkeletonRemoved.test.ts` (P63) searches the working tree, excluding `node_modules`, `dist`, `.git` and `.kiro/specs`, for every removed import path, removed export name and removed package name (`@aws-sdk/*`, `@smithy/*`, `ws`, `esbuild`). Result: **no import of a removed module remains**, no code outside a test names a removed export, and `package.json` depends on no removed package. Tests that prove an absence (P63, P64, P77, P78, the boundary-check fixtures) name removed things as text only. P62 (boundary check) and P64 (no camera or microphone code) pass over the final tree.

## Screenshots (1280x720)

The driver takes the official screenshots (task 8.6, needs human). The agent took headless ones of Home and Phantom Abacus to check the state:

- **Home:** the moonlit night scene, the "Ghost Tuition" title and one line, waving Bones on the left, two lantern-lit doors (Phantom Abacus, Photo Run) filling the middle, pumpkins and a small graveyard, Motion and sound icons top right, About bottom right. No camera or voice text.
- **Phantom Abacus:** the wooden soroban board fills the left, about 60% of the width, with the value above it and the column labels under it. Bones and his speech bubble are on the right. Check, "Ask Bones a sum" and Tools sit in the bottom row. The top bar holds Sound, Captions, Info and Back only. No camera switch, no Air mode, no Voice button, no "Say your answer", no language picker. The Tools button shows because the tray holds tools.
- **Photo Run game in play:** **needs human.** A run in play needs taps through the picker, which the headless capture cannot do. The picker screen was checked in task 6: three scene cards and "Use your own photo", Bones and his bubble on the right, Captions, Pause, Motion and Back in the top bar, Tools at the bottom.

Look bar (nothing scrolls, work at least 55%, at most 25 words outside the bubble) is checked by the layout tests; a person still confirms it by eye.

## Tangled

None.

## Decisions made without the user

- The loader and cutter move went first (task 1), as `tasks.md` records.
- The gate keeps only `Active` and manual `Paused`; the Shell always passes an Active gate.
- Camera-free frame-checker helpers, `player/` and the Look bar bone hand are kept: they still have importers.
- The relay's protocol types moved into `server/` for task 4, then went with it in task 5.
- The relay's creative recap was relay protocol code (Req 4.2) and was removed; neither app used it.
- Captions keep their exact text ("Bones (text only): "); the voice cooldown no longer throttles them. The question caption and the no-demonstration placeholder lost their voice and Author Mode clauses.
- The Tools toggle is hidden (not detached) while its tray is empty. The abacus tray keeps Pause, Motion, the captions log, Start over and End lesson, because theme.md requires them; Start and the question box were dead and went.
- No package was removed: every dependency is imported or runs as a tool.
- Only `camera-mirror-fix` was deleted; mixed specs got the note (`first-run-fixes` in `bugfix.md`; `home-alive` names no removed part).
- `skeleton-boundary.md` changed in exactly one sentence (task 1); its remaining `/server` and voice words are prohibitions.
- The README says Ghost Tuition never turns a camera on, and that Photo Run's "Take a photo" hands over to the device's camera app through the file picker.
- The source-link check decides Punycode host labels itself (`skeleton/manifest/punycode.ts`), because node 24 and 25 disagreed; the same manifest now gets the same verdict on every runtime.
- The build-output check is a script run by `npm run build` (`scripts/check-dist.mjs`), with its own tests.

## Files changed outside the plan (Req 8.9)

Everything else changed is a removal or edit the plan and `design.md` list. These are the extra ones, each needed to keep the suite green or the docs true:

- `vitest.config.ts`: `testTimeout: 20000` (task 1 fix-up: a heavy jsdom property test timed out at 5 s).
- `skeleton/manifest/punycode.ts` and its test, used by `manifest/validate.ts` (the node 24/25 URL difference).
- `scripts/check-dist.mjs`, `scripts/check-dist.d.mts`, `scripts/check-dist.test.ts`, and the last step of the `build` script (P75, build part).
- `.dockerignore` deleted: it served only the server's Docker build.
- `apps/abacus/README.md`: the Air mode, finger detection, zone guide and spoken-answer text removed.
- `skeleton/demo/model.ts`: the placeholder no longer says "record it in Author Mode".
- New test files: `tests/leanSkeletonCamera.test.ts`, `leanSkeletonSound.test.ts`, `leanSkeletonTray.test.ts`, `leanSkeletonRepo.test.ts`, `leanSkeletonDocs.test.ts`, `leanSkeletonRemoved.test.ts`, `skeleton/session/manualPause.test.ts`, `skeleton/captions/captions.test.ts`, `skeleton/ui/pauseCss.test.ts`.
- Older tests whose assertions contradicted this spec were updated to check the absence instead (for example the README frame-rate and tracking-banner checks); retired properties from older specs (app-abacus A4 and A17, skeleton-extensions P48 and P54 to P56) are listed in their checkpoint tests.

No temporary file or script remains in the repository or in `/tmp` from this work.
