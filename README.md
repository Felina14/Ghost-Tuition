# Bones

Bones is a friendly skeleton that teaches anything the body can do. Your webcam sees you as a skeleton (body, hands and face, tracked in the browser). Bones shows a movement by replaying a recorded skeleton, watches you copy it, names the exact mistake ("your left hand should be at your chin, not your cheek"), lets you retry, and adapts the next exercise. Bones can talk to you through Amazon Nova Sonic, and every spoken prompt is also captioned.

Built for the Kiroween 2026 hackathon, Skeleton Crew category: one lean template that powers several apps.

> **Bones is a practice companion, not a replacement for human teachers.** It gives quick, specific feedback while you practise. It does not replace a teacher who can see the whole picture.

Friendly-spooky, never scary: the look is a dark page with bone-white skeletons and soft glows, with rounded shapes and a warm voice. Children are among the users.

## How it is organised

```
skeleton/   the template: tracker, recorder and player, checkers, lesson engine, avatar, voice client, shell
apps/       each app is a lesson.json, a checker or interpreter, and a theme (none ship in this repository yet)
server/     the Node WebSocket relay to Amazon Nova Sonic (see server/README.md)
src/        the host entry that starts the shell
scripts/    the boundary check and the code-size report
```

The template does the watching, judging, teaching and talking. An app only says what to teach. Apps use `skeleton/index.ts` and nothing else; `npm run build` runs a boundary check that fails if an app reaches around it, if `/skeleton` names an app, or if AWS strings appear in `/skeleton`.

### Correctness

Every judgement (is this right, which bead moved, what is the answer) is deterministic, unit-tested code. The voice model only phrases feedback from a structured mistake event. It never decides whether something is correct, and nothing it says feeds back into a judgement. Losing the camera, or a low-confidence frame, pauses the lesson: it is never counted as a mistake and never as correct.

## Commands

| Command | What it does |
|---|---|
| `npm install` | Installs the app and, through `postinstall`, the relay in `server/`. |
| `npm run dev` | Starts the Vite dev server. |
| `npm test` | Runs every test: the property tests (at least 100 cases each), unit tests, the jsdom screens and the relay tests. No test needs a camera, microphone or network. |
| `npm run build` | Typechecks the app and the relay, runs the boundary check, then builds. |
| `npm run stats` | Prints lines of code in `/skeleton` and in each `/apps/*`. |

### Settings

The browser app reads one optional setting, in a Vite env file that is not committed:

- `VITE_VOICE_RELAY_URL`: the `ws://` or `wss://` address of the relay. Without it, Bones runs with local captions only (text-only mode).
- `VITE_MP_WASM_BASE_URL`, `VITE_MP_POSE_MODEL_URL`, `VITE_MP_HAND_MODEL_URL`, `VITE_MP_FACE_MODEL_URL`: optional addresses for self-hosting the MediaPipe files. Otherwise they download from the pinned public locations. Video never leaves the browser.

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

**Known limits of the design**

- One learner in view, assumed upright. There is no rotation correction.
- Judging works on a held pose or a movement of a few seconds, from landmarks. It cannot see what the camera cannot see (a hand behind the body, a very dark room).
- Text-only mode shows local captions from the same fields the voice would phrase. It is plainer than the spoken version.
- Voice questions use push-to-talk. If the microphone is not allowed, type the question instead.
- The relay protects the AWS bill with an origin allow-list, size and rate limits, a connection cap and a session limit. It has no user accounts.

## Apps

No app ships in this repository yet. The four planned apps are Phantom Abacus, Bones Sign, Ghost Writer and Air Braille. When they arrive:

- **Bones Sign** will check single, isolated signs (handshape, location, movement and facial cue), never sentences or grammar. Every sign will come from a recording made against an authoritative ASL dictionary, with the dictionary and entry cited in `lesson.json` and the variant named. **Bones Sign is a practice companion, not a replacement for Deaf teachers**, and it will be reviewed by someone who signs before it is submitted. Its limits will be listed here.
- **Air Braille** will teach the Braille code and writing, not tactile reading.

## Accessibility

Every control is a native element in reading order with a visible focus outline. Every spoken prompt has a caption. Colour is never the only signal: states use an icon, a label or an outline as well. `prefers-reduced-motion` replaces glows and flashes with a static icon and text, and stops demonstrations from playing by themselves. Text colours meet WCAG AA against the dark background (a test computes the contrast). Pause, resume, mistake and success are announced through a polite live region. Every feature has a non-camera or non-voice path where one is feasible.

## Licence

MIT. See `LICENSE`.
