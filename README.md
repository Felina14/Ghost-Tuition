# Ghost Tuition

**Free after-school lessons from a skeleton who never goes home.** Abacus and Photo Run, taught by Bones, for anyone your hands can learn.

> To change the GitHub repository link, edit the single `repository` field in `package.json`. No other file hard-codes it.

Ghost Tuition is taught by Bones, a friendly skeleton tutor. Your webcam sees you as a skeleton (body, hands and face, tracked in the browser). Bones shows a movement by replaying a recorded skeleton, watches you copy it, names the exact mistake ("your left hand should be at your chin, not your cheek"), lets you retry, and adapts the next exercise. Bones can talk to you through Amazon Nova Sonic, and every spoken prompt is also captioned.

Built for the Kiroween 2026 hackathon, Skeleton Crew category: one lean template that powers several apps.

> **Ghost Tuition is a practice companion, not a replacement for human teachers.** It gives quick, specific feedback while you practise. It does not replace a teacher who can see the whole picture.

Friendly-spooky, never scary: the look is a dark page with bone-white skeletons and soft glows, with rounded shapes and a warm voice. Children are among the users.

## How it is organised

```
skeleton/   the template: tracker, recorder and player, checkers, lesson engine, avatar, voice client, shell
apps/       each app is a lesson.json, a checker or interpreter, and a theme (Phantom Abacus and Photo Run on the hub; Bones Sign, Ghost Writer and Air Braille hidden)
server/     the Node WebSocket relay to Amazon Nova Sonic (see server/README.md)
src/        the host entry that starts the shell
scripts/    the boundary check and the code-size report
```

The template does the watching, judging, teaching and talking. An app only says what to teach. Apps use `skeleton/index.ts` and nothing else; `npm run build` runs a boundary check that fails if an app reaches around it, if `/skeleton` names an app, or if AWS strings appear in `/skeleton`.

### Correctness

Every judgement (is this right, which bead moved, what is the answer) is deterministic, unit-tested code. The voice model only phrases feedback from a structured mistake event. It never decides whether something is correct, and nothing it says feeds back into a judgement. Losing the camera, or a low-confidence frame, pauses the lesson: it is never counted as a mistake and never as correct.

## More ways to answer, two coaches, and a recap

An app declares what it needs in `lesson.json`; the template does the rest. None of this lets an app touch the camera, microphone, canvas or network.

### Input slots

`inputs` lists how the learner answers. An app that uses only `touch` or `voice` needs no camera and starts without one.

- **`touch`**: draw a letter or shape on a canvas with a finger, a stylus or a mouse. Keyboard alternatives to the canvas are provided, and there are Clear, Undo-last-stroke and Done controls.
- **`air`**: write in the air with a fingertip tracked by the camera (`penHand` is `left` or `right`; the other hand controls the pen). It needs `hands` in the app's landmarkers. A stroke is only taken while the hand is clearly visible.
- **`voice`**: answer by speaking, with push-to-talk (at most 8 seconds). Every spoken answer can also be typed.

A stroke or a transcript is only an input. The app's own checker or interpreter, which is deterministic code, decides whether it is right. Tracking loss and a paused lesson never count as a mistake.

### Keys, a pad and a readout

An app that needs several keys held together, or an on-screen pad, declares them in `lesson.json`. All of it is generic: the template names no app and no key set.

- **`keys`**: single characters the app's Interpreter hears, as key down (with a repeat mark), key up, and a key up for every held key when the window loses focus. Keys typed into a text field, and keys with Ctrl, Meta or Alt, are never delivered.
- **`pad`**: large on-screen buttons (at least 64 px) in a grid, each acting as one declared key. Several can be held at once with several fingers; Space, Enter or a screen reader toggles one down or up. Shown below 900 px, and on wider screens after a "Show" control. A pad button is down when it shows a filled shape, a check mark and the word "down".
- **`readout`**: named on or off indicators in the "You" panel, fed by the Interpreter's `indicators`, each with a shape, a label and the word "down" or "up", and a polite line for what changed.
- **`items[].illustration`**: a small picture of labelled dots for an Item. A part that a mistake names (by its `bodyPart`) gets an outline and a text label.
- **Steps** may wait for an App event (`slot: "event"`), take more than one kind of answer (`accepts`), and commit their own result (`commit`), so an Item can be written and then read, each with its own result.
- **`promptFor` and `noticeFor`**: an app may word its own step lines and event notices. They are said and captioned, and never decide anything: a hook that returns nothing usable falls back to the lesson's text.
- **What the camera lost:** the pause card names a lost hand ("I lost your left hand. Hold it up in front of the camera."), and an app in hand mode that needs both hands hears a hint when they are too close together.

### Speech languages

Spoken answers are transcribed by Amazon Transcribe streaming in the language the learner chose, with no automatic language detection. The four languages are `en-IN`, `en-US`, `ta-IN` and `hi-IN`, listed per app in `speechLanguages`.

**Tamil needs the right Region.** Transcribe streaming does not offer `ta-IN` in `af-south-1`, `ap-northeast-1`, `ap-southeast-5`, `ap-southeast-7` and `cn-northwest-1`. In one of those Regions the relay answers a Tamil request with "unavailable" and the typed answer stays available. Set `TRANSCRIBE_REGION` (see `server/README.md`) to a Region outside that list, such as `us-east-1`. The list comes from the AWS documentation and is only an early exit; the service error is the final guard.

### Coach skins

`coach` in `lesson.json` is `bones` (default) or `ghost`. Both are drawn from the same landmarks, in the same bone-white, with the same pause, mistake and success signals. A skin changes the drawing, the name shown in captions and the persona line the relay uses, and nothing else: lesson state is identical with either skin.

### Session recap

At the end of a lesson Bones shows a short recap. The plain recap is built on the device from the lesson's own results and is always shown first. If the relay and a Bedrock model are available, a short creative version (a rhyme or a tiny story, in the learner's language) replaces it only if it arrives within 8 seconds; a late reply is dropped so the text does not change while a child is reading. If the relay is stopped, not configured, or refuses, the plain recap stays. The recap is display text only: it is never parsed, never stored in the lesson state and never used to judge anything. It is shown and announced to screen readers, not spoken.

## Commands

| Command | What it does |
|---|---|
| `npm install` | Installs the app and, through `postinstall`, the relay in `server/`. |
| `npm run dev` | Starts the Vite dev server. |
| `npm test` | Runs every test: the property tests (at least 100 cases each), unit tests, the jsdom screens and the relay tests. No test needs a camera, microphone or network. |
| `npm run build` | Typechecks the app and the relay, runs the boundary check, then builds. |
| `npm run sign:release-check` | Bones Sign release check. Exits 1 while any sign lacks a citation, takes or a signer's review. |
| `npm run sign:confusion` | Compares Bones Sign's recorded signs and warns about pairs that could be mixed up. |
| `npm run stats` | Prints lines of code in `/skeleton` and in each `/apps/*` as a markdown table. `npm run stats -- --write` also refreshes the table below. |

### Line counts

<!-- stats:start -->
| Folder | Lines |
|---|---:|
| `skeleton` | 75123 |
| `apps/abacus` | 7523 |
| `apps/braille` | 5425 |
| `apps/ghostwriter` | 5279 |
| `apps/run` | 8080 |
| `apps/sign` | 5529 |
<!-- stats:end -->

### Settings

The browser app reads one optional setting, in a Vite env file that is not committed:

- `VITE_VOICE_RELAY_URL`: the `ws://` or `wss://` address of the relay. Without it, Bones runs with local captions only (text-only mode).
- `VITE_MP_WASM_BASE_URL`, `VITE_MP_POSE_MODEL_URL`, `VITE_MP_HAND_MODEL_URL`, `VITE_MP_FACE_MODEL_URL`, `VITE_MP_SEGMENTER_MODEL_URL`: optional addresses for self-hosting the MediaPipe files. Otherwise they download from the pinned public locations. Video never leaves the browser.

There are no AWS credentials anywhere in the browser code. The relay holds the only AWS access, through an IAM role in the cloud or your own profile on your machine; see `server/README.md`.

## Reference laptop

Frame-rate and rendering targets are checked on this machine:

- Apple MacBook Air with M1 (2020), 8 GB RAM, or an equivalent Windows laptop (for example Intel Core i5-1135G7 with Iris Xe graphics, 8 GB RAM). Minimum: 4 CPU cores, 8 GB RAM, an integrated GPU with WebGL 2.
- The latest stable Chrome on desktop with hardware acceleration on, and one active Bones tab.
- The built-in 720p webcam, requested at 640×480 and 30 fps.
- Plugged in, not in a low-power mode, normal room light, the learner 0.5 to 2 m from the camera.
- A viewport of about 1280×720.

## Measured frame rate

**Not yet measured.** The target is at least 20 frames per second, taken as the lowest rate over every sliding 5-second window of a 60-second run, with `pose`, `hands` and `face` all declared and the required parts in view. The code for the benchmark is in place: open the app with `?bench=1`, stand in view for 60 seconds, and the page prints the result. It has to be run on the reference laptop by a person; it cannot be measured in Node.

| Date | Machine and browser | Declared landmarkers | Lowest 5-second rate | Result |
|---|---|---|---|---|
| Pending | Pending | pose, hands, face | Pending | Pending |

If the rate falls below 22 fps for two seconds, the tracker steps down once per session: first the camera drops to 480×360, then (when `face` is declared) the face model runs on every second frame. It never steps back up, and the screen shows a "performance mode" note.

## Limits

What is known, and what the hands-on checks still have to confirm. Nothing below has been checked on real hardware yet.

**Not yet checked by a person**

- **Real camera, permission flows:** the camera explanation, denial and no-camera screens are tested with fakes only (task 15.13).
- **Hand label:** which hand MediaPipe calls "left" and "right" for an un-mirrored camera frame has to be confirmed on a real camera. The code swaps the label as the design says, but the current MediaPipe documentation reads as if no swap is needed. Raise your right hand and check it is labelled right, with the preview mirrored and not mirrored (task 15.11).
- **Frame rate:** see above (task 15.12).
- **Visuals:** how Bones, the glow, the outline and the pause banner look, and whether anything could scare a child (task 16.6).
- **Keyboard and screen reader:** a keyboard-only walk through the home screen, a lesson and Author Mode, and the screen reader announcements for pause, mistake and success (tasks 19.5 and 23.4).
- **Recording on camera:** recording, previewing and saving a real recording, then reading the file back (task 20.7).
- **Relay against Nova Sonic:** voice, captions and push-to-talk against the real service, the IAM review, and falling back to text-only when the relay stops (tasks 21.6, 21.7 and 22.10). Nothing has been deployed (task 22.11).

**Not yet checked by a person: input slots, skins and recap** (spec `skeleton-extensions`)

- **Touch and air pen on real devices:** drawing with a finger on a phone and a tablet, and writing in the air with the camera (tasks 10.5 and 11.4).
- **Skins:** how the ghost and Bones look, that neither can scare a child, and the frame rate of each skin (task 12.6).
- **Recap panel:** reading it on a phone and with a screen reader (task 13.4).
- **Push-to-talk on a real microphone** (task 14.6).
- **Transcribe in all four languages:** real streaming for `en-IN`, `en-US`, `ta-IN` and `hi-IN`, access removed, and the Tamil early exit in an unsupported Region (task 17.7). Tamil and Hindi recognition quality is not known.
- **Bedrock recap:** the output in English, Tamil and Hindi, and whether it stays child-safe and friendly. The suggested model (Nova 2 Lite) has not been checked for Tamil or Hindi, and the IAM policy's list of Regions for its inference profile has to be confirmed (task 18.8).
- **Deployment:** nothing from this spec has been deployed (task 18.9).
- **Full accessibility pass:** keyboard-only and screen reader use of the new controls, and reduced motion (task 19.4).

**Not yet checked by a person: Air Braille** (spec `app-braille`)

- **Tap thresholds on real hands and cameras**, and the effect of a hand tilted towards the camera (task 13.4).
- **Use with the screen covered**, by voice and keys, ideally with a blind or low-vision learner and their teacher (task 13.5).
- **Real accuracy numbers** from practice-test mode, on named devices (task 13.6). None have been measured.
- **Review of the letter table, the spoken-letter table and the wording** by a Braille teacher or a Braille user (task 13.7).
- **The on-screen dots on real phones** with a screen reader (task 8.5), **the voice by ear** (task 9.6), the look at 320, 900 and 1280 px (task 13.8) and the full accessibility pass (task 13.9).
- **Deployment:** nothing from this spec has been deployed (task 13.10).

**Not yet checked by a person: Photo Run** (spec `photo-run`)

- **The segmenter model:** the interactive segmenter's model address follows the pinned pattern of the other models but has not been downloaded yet. The dev-only check page (`npm run dev`, then open `#/dev/cutout`) cuts two or three test pictures at fixed taps and shows the mask, the sticker and whether the fallback was used; the coverage thresholds (1% and 85%) are starting values to be set there (tasks 1.9 and 9.5).
- **Cut-out quality with real photos** of a person, a pet and a toy, and whether the rounded crop reads as a deliberate sticker (task 9.5).
- **Phone camera and upload** on a real device (task 2.4), the default taps of the sample scenes (task 3.4), the road and the controls on a real phone (task 5.5), the sound of the beeps (task 6.4), the four levels fading the help (task 7.6), and the full accessibility pass (task 9.4). Two dev-only pages help with these: `#/dev/run-setup` and `#/dev/run-play`. None of the three dev pages is linked from the hub or included in a production build.
- **Photo Run polish** (spec `photo-run-polish`): the clean-up and fallback limits (40% box, raggedness 40) were tuned on synthetic masks only; whether a spider tapped on a busy night photo of a house falls back while a cloth ghost and a pumpkin pile still cut is for a person to judge on `#/dev/cutout` (task 6.7). Also open: the scene, motion and feedback by eye (tasks 3.7, 4.7), Level 1 for a first-time player (task 1.7), "Tap again" on a real photo (task 7.4), the whole flow on a laptop and a phone (task 8.5) and the final pass (task 9.8). At 1280x720 the road is 908 by 568 px (56% of the screen) with its button row under it. A browser smoke check, `npm run smoke:run` (needs Playwright, see `scripts/smoke-run.mjs`, not part of `npm test`), opens `#/run` against the dev server, plays a run to its end overlay and saves screenshots.
- **Known limits:** the cut-out is automatic and can be rough at the edges, or miss thin parts such as tails and fingers. Stars for each run are told at the end of the run; the end-of-lesson recap names the runs finished and the runs to try again, but not the stars. The skeleton has no info-sheet screen yet, so the info-sheet text in `lesson.json` is also shown as lesson notes.

**Known limits of the design**

- One learner in view, assumed upright. There is no rotation correction.
- Judging works on a held pose or a movement of a few seconds, from landmarks. It cannot see what the camera cannot see (a hand behind the body, a very dark room).
- Text-only mode shows local captions from the same fields the voice would phrase. It is plainer than the spoken version.
- Voice questions and spoken answers use push-to-talk. If the microphone is not allowed, type instead.
- Stroke inputs are not matched against a letter by the template. An app's checker decides, and a very short mark or a tremor is treated as "not enough to check", never as a mistake.
- Speech recognition can mishear, especially for young children's voices and for Tamil and Hindi. The typed answer is always available as a fallback.
- The relay protects the AWS bill with an origin allow-list, size and rate limits, a connection cap and a session limit. It has no user accounts.

## Apps

<!-- apps:start -->
| App | Folder | Depth |
|---|---|---|
<!-- apps:end -->

Ghost Tuition is **a skeleton that teaches from a trusted source**. Two apps are on the hub: **Phantom Abacus** (hero, learn) and **Photo Run** (play). Bones Sign is hidden from the hub too (`"hidden": true`) until its signs are recorded and reviewed; its direct route still works. Ghost Writer and Air Braille are in `apps/` but are experimental: hidden from the hub (`"hidden": true` in `lesson.json`) and not part of the current release.

- **Phantom Abacus** (`apps/abacus`, see its [README](apps/abacus/README.md)) opens on a big board you can tap or drive from the keyboard, with the key hints on screen. Touch and the keyboard are the main way to play and need no camera.
- **Air mode (beta)** is an optional switch on that page, off by default: turning it on asks for the camera so Bones can follow your hand in the air. Everywhere, the preview is mirrored, your right hand is on the right, and the ones rod is your right (one convention, in `.kiro/steering/tech.md`).
- **Photo Run** (`apps/run`, spec `.kiro/specs/photo-run`) turns a photo into a three-lane running game. Pick one of three Halloween scenes drawn for this project (Haunted House Hill, Graveyard Gate, Moonlit Pumpkin Patch), or take or upload your own photo, then tap a hero, a monster to dodge and a treasure to grab. Each tap becomes a white-outlined sticker and the photo becomes the backdrop of the road. **Your photo stays on your device and is never uploaded**: it is read with a plain file input, cut out in the browser with the MediaPipe interactive segmenter, and kept in memory only. Before a sticker is made, the cut-out is cleaned: only the region under your tap (or nearest to it) is kept, loose bits are dropped, small holes are filled and the edge is smoothed. If the cut fails, or the cleaned mask is tiny, nearly the whole photo, a bounding box over 40% of the photo, or too ragged at the edge, Photo Run uses a rounded crop around your tap instead, with the same white outline, and says why in words under the sticker. Each sticker has a **Tap again** button that redoes just that one (Escape keeps the old one). After the three stickers, one **Play** button starts Bones's opening stretch on the road, then a "Run, monster, run!" screen waits for your first arrow key or tap. Every run starts with a 3-second "Ready... Go" with no monsters, the first row never puts a monster in the hero's starting lane, and a lane change up to half a second after a row arrives still counts. There are four support levels: L1 is slow (rows at least 2.5 s apart at the start; a first-time player who moves 700 ms after a row appears keeps all lives for 30 seconds, checked by a test) with a glowing "Safe lane" arrow, L2 is a little faster with a faint arrow, L3 has no arrow, and L4 is fastest with two monsters per row (every row always keeps a safe lane, and the speeds rise strictly from L1 to L4). A monster costs exactly one life, followed by half a second in which nothing can cost another. Move with the left and right arrow keys or `A` and `D`, or tap the left or right half of the road; no camera is needed. Hits are judged by deterministic code from the lane and the row, never from the picture. Hearts, the score and a speed bar are drawn on the road; the same status is in a hidden header and a live region for screen readers. Short beeps (off until you turn sound on) each have a caption, and reduced motion turns off the bob, sway, lean, sparks, shake and sliding bands (pop texts fade in place). The lesson's generic Start, Retry, Undo, Redo and Ask controls and its placeholder panels are not drawn on this screen (the generic manifest setting `minimalChrome`); the end screen stays until a key, a tap or **Play again**, and a monster is never drawn taller than the hero near him. Photo Run is a game and a practice companion, not a replacement for teachers.
- **Bones Sign** (`apps/sign`, see its README) checks single, isolated signs (handshape, location, movement and facial cue), never sentences or grammar. Every sign must come from a recording made against an authoritative ASL dictionary, with the dictionary and entry cited in `lesson.json` and the variant named. **Bones Sign is a practice companion, not a replacement for Deaf teachers.** Today no sign is recorded or reviewed, so `npm run sign:release-check` fails, and a signer must review it before release.
- **Ghost Writer** (`apps/ghostwriter`, see its [README](apps/ghostwriter/README.md)) helps children aged 4 to 8 practise writing single letters and short words in English and Tamil, and saying them. It checks one letter at a time against a small set of authored Templates, never free handwriting or spelling. It is a practice companion, not a replacement for a teacher. The Templates are unreviewed drafts and no accuracy has been measured yet.
- **Air Braille** (`apps/braille`, see its [README](apps/braille/README.md)) teaches the Braille code and Braille writing: the 26 uncontracted English letters, chorded with six fingers in the air, on the keys `F D S J K L` or on six on-screen dots, and read back by voice or typing. It does not teach reading by touch, numbers, capitals, punctuation or contractions. It is a practice companion, not a replacement for a teacher. The letter table and the wording have not been reviewed by a Braille teacher, the tap thresholds are first guesses, and no accuracy has been measured yet.

## The screens (Look bar)

Ghost Tuition is two apps on one skeleton: **Phantom Abacus** (learn) and **Photo Run** (play). Bones Sign, Ghost Writer and Air Braille are experimental: hidden from the hub, their code and tests kept, and their direct routes (`#/sign`, `#/ghostwriter`, `#/braille`) still open for development.

Every screen follows the **Look bar** in `.kiro/steering/theme.md` (spec `screens-look`): the thing you play with fills the screen, at most 25 words show at rest outside Bones's speech bubble, there is no grey panel around the work, every touch gets a visible and audible response at once, an inactive part is a dimmer shade of its colour (never grey), and nothing scrolls at 1280x720 or on a phone.

- **Home (`#/`)**: a night place you can poke (spec `home-alive`). Five layers of original SVG (stars, moon with bats, far hills, a crooked schoolhouse with a bell and a bare tree, and the near ground with a leaning fence, two gravestones, glowing pumpkins and drifting fog) shift a little with the pointer (at most 24 px). Bones follows the pointer with his eyes and head, waves when it comes near, and on a click or Enter does one of four tricks (a head spin, falling apart and rebuilding, juggling his skull, tipping a hat) with a line in his speech bubble. Ghosts slip away from the pointer and pop with a puff and "boo" when clicked. Pumpkins glow brighter on hover and the bell rings. The title and one line sit above two wooden doors with iron hinges and a lantern each: on hover or focus a door swings open about 30 degrees, warm light spills out, and a small live preview runs in the gap (flick the abacus beads, or steer the Photo Run sticker with Left and Right or a tap). A click or Enter on a door zooms into the doorway and opens the app. The first load of a visit plays a 1.5 second arrival (the title letters drop in, Bones climbs out of the ground, the lanterns light). A small **About** link in the corner opens the info sheet.
- **Home keyboard, motion and sound.** Tab reaches Bones, both doors, the bell, the Motion toggle, the sound toggle and About, each with a visible focus ring. With Reduced motion or Motion off there is no parallax, drift, trick animation, zoom or arrival, hover states change at once, and everything still works. Sound is off by default and starts only after the first click or key and with the sound toggle on: soft night ambience, a creak, a pop, a rattle and a bell, all synthesised with Web Audio (there are no audio files), each with something to see as well. A hidden tab pauses all animation and sound. **Honest limits:** 60 fps on a laptop has not been measured on real hardware (the tests check one animation loop, small budgets and that only `transform` and `opacity` animate), the sounds have not been reviewed by ear, and the art and motion need a person's look in a real browser.
- **Phantom Abacus (`#/abacus`)**: one wooden soroban in the middle with its value above it and the rod labels under it, Bones and one speech bubble beside it, and one amber **Check** button with the "Ask Bones a sum" pill. Demonstrations play on the same board with a translucent bone hand. Everything else (voice, Air mode, typed answer, speed, keyboard help, pause, motion) is in one **Tools** tray.
- **Disclaimers, sources and key lists live in the info sheet**, opened by the info icon on a lesson screen and by About on the Home screen. They are not on the screens.

The layouts are pure functions (`skeleton/stage/lookLayout.ts`, `skeleton/stage/hubLayout.ts`) that the tests check at 1280x720 and 360x640 and over random sizes, with DOM tests for each screen's must-not-appear list and its word count. **Honest limits:** the repository has no browser test runner, so "nothing scrolls" is checked on the layout functions and the stylesheet, plus a person's look in a real browser. How the wood, the beads, the click and the ghosts look and sound still needs that look. `/styleguide` shows every new part. Photo Run's game canvas is covered by its own spec (`photo-run-polish`).

## Design

The look is set by `.kiro/steering/theme.md` and built in `skeleton/ui/` (spec `visual-design`). Apps never style the shell: they give a title, a one-line description, and optionally an `icon` id and an `audience` line in `lesson.json`.

- **Tokens.** Every colour, radius, spacing step, shadow, glow and font stack is a CSS variable in `skeleton/ui/tokens.css`, named with a `--bones-` prefix (`--bones-bone`, `--bones-accent-warm`, `--bones-radius-lg`). Components read only these variables. An app theme may override `--bones-accent-warm` and the two decoration accents, nothing else. A test computes the WCAG contrast of every text, accent and border colour and checks the ratios printed in `theme.md`.
- **Fonts.** One Google Fonts request loads Baloo Thambi 2 (headings, buttons, card titles; it has Tamil glyphs in the same rounded style), Noto Sans and Noto Sans Tamil (body text), with `display=swap`. The URL is in `index.html` and `skeleton/ui/fonts.ts`, and a test keeps them equal.
- **Icons.** An app picks its home-card icon from a fixed set of shape names: `beads`, `hands`, `pencil`, `dots`, `body`, `mic`, `star`, `spark` (the default). To add one, add the id to `ICON_IDS` and its drawing to `PARTS` in `skeleton/ui/icons.ts`. Name the shape, never an app. The manifest parser rejects any other value.
- **Door preview (optional).** An app can put a small, playable preview in its Hub door by registering a `doorPreview` factory next to its other hooks: `registerApp('<id>', { ..., doorPreview })`, where `doorPreview: DoorPreviewFactory` is exported by `skeleton/index.ts`. The Skeleton calls it the first time the door opens with `{ element, motionAllowed }` and gets back `{ start, stop, dispose }`: `start` when the door opens, `stop` when it closes (release every timer and animation frame there), `dispose` when the Hub goes. Draw inside `element`, read `motionAllowed()` each time you animate, and take keys by listening for `keydown` on `element` (the door forwards keys typed on its link; Enter, Tab and Escape stay with the door). Taps use `click`. Limits: the preview gets no camera, microphone, audio, MediaPipe, socket or server, an app may not add pointer listeners, it may import only from `skeleton/index` (the two preview types are all it needs) and its own app's files, and it never judges anything. Without a factory, or if it throws, the door shows the app's `doorArt` picture. See `apps/abacus/doorPreview.ts` and `apps/run/doorPreview.ts`.
- **Characters.** Bones and the Ghost are inline SVG with happy, thinking and cheering faces. The face comes from the coach event (correct cheers, a mistake thinks, anything else stays happy), never from model text.
- **Motion.** Every loop (the bob, blink and wave of the characters) runs only when `prefers-reduced-motion` allows it, and the page follows a change of the setting without a reload. Under reduced motion a success shows a steady glow with the check icon and the word "Correct" instead of a fading glow.
- **Styleguide.** `/styleguide` shows every token, with its value and contrast, and every shared component, built with the same code the screens use. It needs no camera, microphone or network. On static hosting use `#/styleguide`, which works with no server rule. The path form `/styleguide` works with `npm run dev`. On S3 and CloudFront it needs a custom error response that returns `index.html` for a 403 or 404; that rule is not set up here.

**Design limits**

- The fonts load from Google Fonts. Offline, or with the fonts blocked, the page falls back to the system fonts. It stays usable but looks plainer, and Tamil then depends on the device's own Tamil font.
- Tamil rendering at small sizes has not been checked on a low-end Android phone.
- Everything a person has to look at is still open: the overall look, a friendly-not-scary check with an adult and a child, the 320px phone layout, how the camera image lines up with the learner skeleton, and the frame rate with the glow (spec `visual-design`, tasks marked "needs human").

## Accessibility

Every control is a native element in reading order with a visible focus outline. Every spoken prompt has a caption. Colour is never the only signal: states use an icon, a label or an outline as well. `prefers-reduced-motion` stops every loop and pulse and replaces the success fade with a steady glow plus a check icon and text, and stops demonstrations from playing by themselves. Text colours meet WCAG AA against the dark background (a test computes the contrast). Pause, resume, mistake and success are announced through a polite live region. Every feature has a non-camera or non-voice path where one is feasible.

## Licence

MIT. See `LICENSE`.
