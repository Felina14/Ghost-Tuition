# Ghost Tuition

**Free after-school lessons from a skeleton who never goes home.** Abacus and Photo Run, taught by Bones, for anyone your hands can learn.

Live: https://main.d16i27l8lk2k29.amplifyapp.com

Video: (link to come)

Ghost Tuition is a Kiroween 2026 entry in the Skeleton Crew category: **one skeleton, two apps.** Bones, a friendly skeleton tutor, teaches both. The idea they share is the same: **Bones shows it, you try it, code checks it, the help fades.**

> **Ghost Tuition is a practice companion, not a replacement for human teachers.** It gives quick, specific feedback while you practise. It does not replace a teacher who can see the whole picture.

**Touch and keyboard only.** There is no camera, no microphone and no server. Everything runs in the browser as plain static files, and your photos never leave the device. (Photo Run's "Take a photo" opens your device's own camera app through the browser's file picker; Ghost Tuition itself never turns a camera on.)

Friendly-spooky, never scary: a dark page with bone-white skeletons and soft glows, rounded shapes and a warm tone. Children are among the users.

## For judges

| | |
|---|---|
| **Try it in 60 seconds** | Open the Phantom Abacus door and ask Bones `47 + 38`. Open Photo Run, pick a scene, press Play. Add `?examples=1` to the address for the third app, Rib Xylophone. |
| **Where the skeleton rule is enforced** | `scripts/check-boundaries.mjs` (it runs in `npm run build`) and `.kiro/steering/skeleton-boundary.md`. |
| **The numbers** (non-blank, non-comment code lines, tests excluded, measured with npm run stats -- --code, 4 Dec 2026) | `/skeleton` 11,062. `apps/abacus` 4,340. `apps/run` 3,910. `examples/rib-xylophone` 655, built from its lesson file to a finished screen in 59 minutes with 8 Kiro runs (1 lesson file, 1 spec, 5 tasks, 1 fix round). 2,758 tests passing. Production bundle 539,133 bytes across 7 files: main JS 309,421, the MediaPipe cutter 154,074 (loaded by Photo Run), and the example's chunks, which load only with the flag. |

## The two apps

| App | Route | What you do |
|---|---|---|
| **Phantom Abacus** (learn) | `#/abacus` | Move the beads of a soroban, the Japanese abacus, by touch or with the keyboard. Bones demonstrates on the board, you copy, the code checks the beads and the answer, and the abacus fades level by level until you calculate on an imagined one. "Ask Bones any sum" turns a sum you type into a one-off practice item. The method and what is not yet confirmed with a teacher are in [apps/abacus/SOURCES.md](apps/abacus/SOURCES.md). See also the [app README](apps/abacus/README.md). |
| **Photo Run** (play) | `#/run` | Tap a hero, a monster and a treasure in your own photo, or in one of three original Halloween SVG scenes (Haunted House Hill, Graveyard Gate, Moonlit Pumpkin Patch). Each tap becomes a sticker, and the photo becomes the backdrop of a 3-lane endless runner: dodge the monster, grab the treasure. The help fades by level. The cut-out runs in the browser, so the photo never leaves the device. |

Examples: apps that live in `examples/` instead of `apps/` and are not part of the product show on the Hub only with `?examples=1` in the address (off by default); see [examples/README.md](examples/README.md).

## How the skeleton is shared

```
skeleton/   the template: lesson engine, checkers, the Interpreter host, the step player, Bones and his speech bubble,
            captions, sound cues, the shell (Hub, lesson screen, Tools tray, recap), the mountWork hook and the extras hook
apps/       each app is a lesson.json, a checker or interpreter, a theme, and its own work area mounted through mountWork
  abacus/   the board, the bone hand, the touch surface, the prompt token, the value readout and the banner (work/, board/, demo/,
            strokes/, prompt/, fx/), the solver and rules, and the parts it adds through extras: "Ask Bones any sum" (freeInput/),
            the typed answer (typedAnswer/) and the practice-test panel (practice/, shown with ?test=1)
  run/      the setup and the road (play/, setup/, draw/, game/), the photo cutter (cutout/), the model loader (mediapipe/)
            and the picture picker (stillImage/)
examples/   apps that are not part of the product (rib-xylophone), shown on the Hub only behind a flag
src/        the host entry that starts the shell
scripts/    the boundary check, the new-app template (scaffold-app.mjs) and the code-size report
```

**The rule:** `/skeleton` holds only what both apps use, and nothing in it knows a rod, a bead, a sum, a lane, a photo or a sticker. The abacus board is the app's own: Phantom Abacus draws it in `apps/abacus/work/` and the lesson screen mounts it through `stageArt.mountWork`, as it mounts Photo Run's road.

The sizes are in [For judges](#for-judges). The line counts below show how little each app adds to the skeleton.

The skeleton does the showing, judging, teaching and talking (in the speech bubble), and fades the help. An app only says what to teach: a `lesson.json` manifest, a checker or interpreter, and a theme. An app that needs more on its lesson screen (a tray row, a small input beside the primary action, an observer of attempts) registers `extras`, which gets a small generic host and returns a dispose function. Apps import `skeleton/index.ts` and nothing else. `npm run build` runs a boundary check that fails if an app reaches around that entry or imports another app, if `/skeleton` names an app or contains a domain word (rod, bead, soroban, abacus, lane, sticker, photo, in code, styles, tests or comments), or if AWS strings appear in `/skeleton`. A new `apps/<name>/lesson.json` starts the scaffold hook, which runs `node scripts/scaffold-app.mjs apps/<name>`: it writes the checker, theme, `index.ts` (registering `stageArt: { mountWork }`) and a minimal `work/index.ts`.

**Correctness.** Every judgement (is this right, which bead moved, did the runner hit the monster, what is the answer) is deterministic, unit-tested code. Bones's words are built from a structured event (what was expected, what happened, a hint), so the same result always gives the same words. When in doubt the result is "uncertain", never a mistake.

**Help that fades.** An app lists support levels in `lesson.json`. The skeleton shows full help, then less, then none, and moves the learner on only from what the checker recorded.

**What leaves the device.** Nothing you do. The page loads its own files, one Google Fonts stylesheet, and, for Photo Run's cut-out, the MediaPipe Interactive Segmenter's runtime and model. Your photo is cut out in the browser and is never uploaded.

## Run and test

### Commands

| Command | What it does |
|---|---|
| `npm install` | Installs the app. |
| `npm run dev` | Starts the Vite dev server. |
| `npm test` | Runs every test: the property tests (at least 100 cases each), unit tests and the jsdom screens. No test needs a camera, microphone or network. |
| `npm run build` | Typechecks the app, runs the boundary check, then builds the static site into `dist/`. |
| `npm run stats` | Prints every line of the code, style, manifest and test files in `/skeleton` and in each `/apps/*` as a markdown table. `npm run stats -- --write` also refreshes the table below. `npm run stats -- --code` prints the code lines instead: non-blank, non-comment lines of the shipped `.ts`, `.tsx` and `.css` files, tests left out. |

### Line counts

<!-- stats:start -->
| Folder | Lines |
|---|---:|
| `skeleton` | 29048 |
| `apps/abacus` | 15092 |
| `apps/run` | 10855 |
<!-- stats:end -->

### Settings

The browser app reads two optional settings, in a Vite env file that is not committed:

- `VITE_MP_WASM_BASE_URL`, `VITE_MP_SEGMENTER_MODEL_URL`: optional addresses for self-hosting the MediaPipe runtime and the segmenter model that Photo Run's cut-out uses. Otherwise they download from the pinned public locations. They are public addresses, never secrets.

There are no AWS credentials anywhere in the code. The site is static, so it can be hosted on S3 and CloudFront or Amplify Hosting; nothing is deployed by this repository.

## Limits

What is known, and what a person still has to check by eye or on a real device.

**Not yet checked by a person**

- **Keyboard and screen reader:** a keyboard-only walk through the Hub and both apps, and the screen reader announcements for pause, mistake and success.
- **Touch on real devices:** using the board and the runner with a finger on a phone and a tablet.
- **Skins:** how the ghost and Bones look, and that neither can scare a child.
- **Recap panel:** reading it on a phone and with a screen reader.

**Not yet checked by a person: Photo Run** (spec `photo-run`)

- **The segmenter model:** the interactive segmenter's model address follows the pinned pattern but has not been downloaded yet. The dev-only check page (`npm run dev`, then open `#/dev/cutout`) cuts two or three test pictures at fixed taps and shows the mask, the sticker and whether the fallback was used; the coverage thresholds (1% and 85%) are starting values to be set there.
- **Cut-out quality with real photos** of a person, a pet and a toy, and whether the rounded crop reads as a deliberate sticker.
- **Taking a photo and uploading one** on a real phone, the default taps of the sample scenes, the road and the controls on a real phone, the sound of the beeps, the four levels fading the help, and the full accessibility pass. Two dev-only pages help with these: `#/dev/run-setup` and `#/dev/run-play`. None of the three dev pages is linked from the hub or included in a production build.
- **Photo Run polish** (spec `photo-run-polish`): the clean-up and fallback limits (40% box, raggedness 40) were tuned on synthetic masks only; whether a spider tapped on a busy night photo of a house falls back while a cloth ghost and a pumpkin pile still cut is for a person to judge on `#/dev/cutout`. Also open: the scene, motion and feedback by eye, Level 1 for a first-time player, "Tap again" on a real photo, the whole flow on a laptop and a phone, and the final pass. At 1280x720 the road is 908 by 568 px (56% of the screen) with its button row under it. A browser smoke check, `npm run smoke:run` (needs Playwright, see `scripts/smoke-run.mjs`, not part of `npm test`), opens `#/run` against the dev server, plays a run to its end overlay and saves screenshots.
- **Known limits:** the cut-out is automatic and can be rough at the edges, or miss thin parts such as tails and fingers. Stars for each run are told at the end of the run; the end-of-lesson recap names the runs finished and the runs to try again, but not the stars.

**Known limits of the design**

- Bones speaks only through his speech bubble and the captions log. There is no spoken voice.
- Typed number words are understood in English only.
- A touch that is too short or too unsteady to judge is treated as "not enough to check", never as a mistake.

## The screens (Look bar)

Every screen follows the **Look bar** in `.kiro/steering/theme.md` (spec `screens-look`): the thing you play with fills the screen, at most 25 words show at rest outside Bones's speech bubble, there is no grey panel around the work, every touch gets a visible and audible response at once, an inactive part is a dimmer shade of its colour, and nothing scrolls at 1280x720 or on a phone. The Home screen (`#/`) is a moonlit night with two doors, Phantom Abacus and Photo Run. Disclaimers, sources and key lists live in the info sheet (About on Home, the info icon in a lesson).

The layouts are pure functions (the abacus's `apps/abacus/work/lookLayout.ts`, the Hub's `skeleton/stage/hubLayout.ts`) that the tests check at 1280x720 and 360x640. **Honest limit:** the repository has no browser test runner, so "nothing scrolls" is checked on the layout functions and the stylesheet, plus a person's look.

## Design

The look is set by `.kiro/steering/theme.md` and built in `skeleton/ui/` (spec `visual-design`). Apps never style the shell: they give a title, a one-line description, and optionally an `icon` id and an `audience` line in `lesson.json`.

- **Tokens.** Every colour, radius, spacing step, shadow, glow and font stack is a CSS variable in `skeleton/ui/tokens.css`, named with a `--bones-` prefix (`--bones-bone`, `--bones-accent-warm`, `--bones-radius-lg`). Components read only these variables. An app theme may override `--bones-accent-warm` and the two decoration accents, nothing else. A test computes the WCAG contrast of every text, accent and border colour and checks the ratios printed in `theme.md`.
- **Fonts.** One Google Fonts request loads Baloo Thambi 2 (headings, buttons, card titles; it has Tamil glyphs in the same rounded style), Noto Sans and Noto Sans Tamil (body text), with `display=swap`. The URL is in `index.html`, and a test checks it against the font stacks in `skeleton/ui/tokens.css`.
- **Icons.** An app picks its home-card icon from a fixed set of shape names: `counters`, `hands`, `pencil`, `dots`, `body`, `mic`, `star`, `spark` (the default). To add one, add the id to `ICON_IDS` and its drawing to `PARTS` in `skeleton/ui/icons.ts`. Name the shape, never an app. The manifest parser rejects any other value.
- **Door preview (optional).** An app can put a small, playable preview in its Hub door by registering a `doorPreview` factory next to its other hooks: `registerApp('<id>', { ..., doorPreview })`, where `doorPreview: DoorPreviewFactory` is exported by `skeleton/index.ts`. The Skeleton calls it the first time the door opens with `{ element, motionAllowed }` and gets back `{ start, stop, dispose }`: `start` when the door opens, `stop` when it closes (release every timer and animation frame there), `dispose` when the Hub goes. Draw inside `element`, read `motionAllowed()` each time you animate, and take keys by listening for `keydown` on `element` (the door forwards keys typed on its link; Enter, Tab and Escape stay with the door). Taps use `click`. Limits: the preview gets no audio, MediaPipe or socket, an app may not add pointer listeners, it may import only from `skeleton/index` (the two preview types are all it needs) and its own app's files, and it never judges anything. Without a factory, or if it throws, the door shows the app's `doorArt` picture. See `apps/abacus/doorPreview.ts` and `apps/run/doorPreview.ts`.
- **Characters.** Bones and the Ghost are inline SVG with happy, thinking and cheering faces. The face comes from the coach event (correct cheers, a mistake thinks, anything else stays happy), never from model text.
- **Motion.** Every loop (the bob, blink and wave of the characters) runs only when `prefers-reduced-motion` allows it, and the page follows a change of the setting without a reload. Under reduced motion a success shows a steady glow with the check icon and the word "Correct" instead of a fading glow.

**Design limits**

- The fonts load from Google Fonts. Offline, or with the fonts blocked, the page falls back to the system fonts. It stays usable but looks plainer, and Tamil then depends on the device's own Tamil font.
- Tamil rendering at small sizes has not been checked on a low-end Android phone.
- Everything a person has to look at is still open: the overall look, a friendly-not-scary check with an adult and a child, and the 320px phone layout (spec `visual-design`, tasks marked "needs human").

## Accessibility

Every control is a native element in reading order with a visible focus outline, and everything works with the keyboard alone. Every prompt Bones gives is text in his speech bubble and in the captions log. Colour is never the only signal: states use an icon, a label or an outline as well. `prefers-reduced-motion` stops every loop and pulse and replaces the success fade with a steady glow plus a check icon and text, and stops demonstrations from playing by themselves. Text colours meet WCAG AA against the dark background (a test computes the contrast). Pause, resume, mistake and success are announced through a polite live region.

## Removed parts

Bones Sign, Ghost Writer and Air Braille were removed on 2 Dec 2026 (spec `.kiro/specs/repo-cleanup`). Hand tracking with the camera, Author Mode, voice and the relay server were removed on 3 Dec 2026 (spec `.kiro/specs/lean-skeleton`). The git history keeps them.

## Licence

MIT. See `LICENSE`.
