# Candidates for a later cleanup

Nothing in this file has been deleted, changed or moved. Felina decides later. Written on the cleanup of 2 Dec 2026, after the three hidden apps (Bones Sign, Ghost Writer, Air Braille) were removed.

## How "used by Phantom Abacus or Photo Run" was checked

1. **Imports.** Both apps import only `skeleton/index` (42 import lines across `apps/abacus` and `apps/run`, none deeper, enforced by `scripts/check-boundaries.mjs`). I mapped every name they import from that entry to the module that exports it. They use: `board`, `cutout`, `demo` (one type), `shell` (`registerApp`), `sound`, `stage`, `stillImage`, `tracker` (zone helpers), `transcript` (`normaliseTranscript`), and a few constants and shared types. They import nothing from `strokes`, `pad`, `readout`, `recap`, `session`, `author`, `checker`, `coach`, `ui` or `manifest`.
2. **Manifest switches.** The shell turns code on from keys in `lesson.json`. I read both manifests. Abacus declares `inputs: touch, air, voice`, `landmarkers: hands`, `practiceTest`, `airOptIn`, `speechLanguages: en-US`, `coach: bones`. Photo Run declares `inputs: touch`, `guideModes`, `minimalChrome`, `coach: bones`, and mounts its own work area through `stageArt.mountWork`. Neither declares `steps`, `keys`, `pad`, `readout`, `takes`, `recording(s)`, `citation`, `requiresCitation` or a `ghost` coach.
3. **Limits of the check.** It is static and by name. It does not run the app. "Used by the shell for these apps" means the shell reaches the code through a switch these apps turn on. Everything in `skeleton/` is reachable from the host entry (`src/main.ts`) through the shell, so reachability alone does not tell dead from alive. The "Used?" column is therefore about these two apps' own imports and manifest keys.

## Top-level folders

| Candidate | What it is | Used by Abacus or Photo Run? | Recommendation |
|---|---|---|---|
| `server/` | Node WebSocket relay to Amazon Nova Sonic, Transcribe and Bedrock (`sonic`, `transcribe`, `recap`, `readAloud`, limits, IAM, Dockerfile). | Not imported by either app (forbidden by the boundary check). Reached at run time through `skeleton/voice` and `skeleton/transcript` when `VITE_VOICE_RELAY_URL` is set. Abacus declares `voice`, so it is the one that needs it. `tech.md` requires it. | **Keep.** Later, check `readAloud` (recap read aloud) and `recap` (creative recap): no current manifest asks for either. |
| `power/` | Kiro Power packaging. In the working tree it holds only an empty `.gitkeep`. `structure.md` says it holds `plugin.json` and the `create-bones-app` skill, but neither file exists. | No. | **Decide.** Either build it or drop the folder and the line in `structure.md`. Not touched here. |
| `scripts/run-ts.mjs` | A helper that runs a TypeScript script without a build step. Only the removed `sign:*` scripts called it. | No. Nothing in `package.json`, the hooks or the tests calls it now. | **Decide.** Remove if no new script needs it. |
| `Claude outputs/` | Two tracked images (`home-new.jpg`, `photo-run-0110.jpg`), screenshots not used by any code. | No. | **Decide.** Looks like leftover review screenshots. Move out of the repo or delete. |

## Skeleton modules only the removed apps needed

| Candidate | What it is | Used by Abacus or Photo Run? | Recommendation |
|---|---|---|---|
| `skeleton/strokes/guide.ts`, `guideDraw.ts`, `guideView.ts` (about 580 lines) | The stroke guide: a ghost hand that traces a letter on the writing canvas (Ghost Writer). | No. Neither manifest has an item `steps[].guide`. Photo Run has `guideModes`, but it only reads them as the help level name (`L1` to `L4`), not as stroke guides. Confirm before removal. | **Remove** together with the `guideModes` and `guide` manifest fields and the guide code in `shell/lessonScreen.ts`. |
| `skeleton/session/steps.ts`, `skeleton/manifest/steps.ts`, ordered-steps code in the session controller and slot router | Ordered steps inside one item (letter by letter, "Letter 2 of 4"). | No. No `steps` in either manifest. | **Remove** with the guide, as one change. |
| `skeleton/pad/` (`model.ts`, `pad.ts`), `skeleton/manifest/keysPad.ts` (the `keys` and `pad` manifest fields) | The on-screen dot pad and the key-chord reader for Air Braille (F D S J K L). | No. No `keys` or `pad` in either manifest. Photo Run reads arrow keys in its own Interpreter. | **Remove.** Keep `skeleton/session/keys.ts`: it is generic key delivery and the keyboard paths of both apps can go through it. |
| `skeleton/readout/readout.ts`, `skeleton/ui/components/valueReadout.ts` (the manifest `readout`) | The live indicator rows fed by an Interpreter's `indicators` (Braille dots). | `readout/readout.ts`: no, neither manifest has `readout`. `valueReadout.ts` is a different, small component that shows the abacus value on the board. Keep that one. | **Remove** `readout/` only. |
| `skeleton/recap/beat.ts`, `beatPlayer.ts`, `webBeatAudio.ts`, `chant.ts`, `chantView.ts`, the `beatBpm` recap field, and `server/src/readAloud.ts` | The recap chant: a spoken, beat-timed recap (Ghost Writer). | No. Neither app sets `creativeStyle` or `beatBpm`. | **Remove** as one change, with the matching relay message `recap_speak`. |
| `skeleton/checker/takes.ts`, `skeleton/author/takeBook.ts`, `takesPanel.ts`, `confusionPanel.ts`, `confusionView.ts`, `skeleton/manifest` take fields, `recordings` | Several reference recordings per sign ("takes"), and the confusable-pair panel (Bones Sign). | No. Neither manifest has `recording(s)` or `takes`. They sit in Author Mode (`#/author`), which is still a route. | **Decide.** Remove if Author Mode only has to record single takes. |
| `skeleton/manifest/parse.ts`, `print.ts`, `validate.ts`, `types/lesson.ts` and `shell/notes.ts`: `citation`, `requiresCitation`, the sources check | The "no sign ships without a citation" rule (sign-accuracy.md, now removed). | No. Neither manifest sets them. Abacus uses a different `sources` field. | **Decide.** Small. Removing the rule loses a check that a future sign app would want. |
| `skeleton/ui/icons.ts`: ids `hands`, `pencil`, `dots`, `body`, `mic` | Home-card icons for the three removed apps. | No. Abacus uses `beads`, Photo Run uses `star`. | **Keep** (a few lines, generic shape names). |
| `skeleton/coach/ghost.ts`, `skins.ts`, `ui/characters/ghost.ts` | The ghost coach skin. | The `ghost` skin: no (`coach: bones` in both). The ghost character is also the ambient ghosts and the paused card, which are used. | **Keep.** |
| The `hidden` manifest flag (`manifest/validate.ts`, `shell/home.ts`, `registry.ts`) | Hides an app from the Hub. | No app sets it now. | **Keep.** Generic and tiny. |

## Modules to keep (the check shows use, or they are generic)

| Module | What it is | Used by Abacus or Photo Run? | Recommendation |
|---|---|---|---|
| `skeleton/strokes/` (touch canvas, `builder`, `normalise`, `attempt`, `airPen*`, `penControl`, `typedAnswer`) | Touch and air-pen strokes delivered as one Stroke type. | Yes, through the shell: Abacus declares `touch` and `air`, and imports the constant `MIN_STROKE_EXTENT`. Photo Run mounts its own work area, so the shell's touch canvas stays off for it. | **Keep.** |
| `skeleton/transcript/`, `skeleton/voice/` | Push-to-talk, typed answers, the Nova Sonic client, captions-only fallback. | Yes: Abacus declares `voice` and imports `normaliseTranscript`. | **Keep.** The Tamil and Hindi languages (`ta-IN`, `hi-IN`) are used by no manifest. They are constants only, so leave them. |
| `skeleton/checker/` (`pose`, `features`, `sequence`, `landmarks`, `collector`) | Static-pose and movement helpers, the occlusion-aware feature helpers. | Not imported by either app (Abacus uses its own Interpreter). Used by Author Mode grading and by the hand-overlap work. | **Decide** with Author Mode. Keep for now. |
| `skeleton/practice/`, `skeleton/freePractice/` | Practice-test log and "Ask Bones any sum". | Yes: Abacus sets `practiceTest` and imports `FreeInputRequest` and `FreeInputResult`. | **Keep.** |
| `skeleton/cutout/`, `skeleton/stillImage/`, `skeleton/stage/`, `skeleton/sound/` | Photo Run's cut-out, still images, play field and sounds. | Yes. | **Keep.** |
| `skeleton/author/` (the rest), `skeleton/recorder/`, `skeleton/player/`, `skeleton/demo/` | Author Mode, recordings and the demo player. | Partly. Abacus imports `DemoStep`. Author Mode is a route, not a door. | **Keep.** |

## Comments that point at deleted specs

These are comment lines only. They name `.kiro/specs/immersive-ui` or `.kiro/specs/hand-overlap-tracking` (and `app-sign`, `app-ghostwriter`, `app-braille` task numbers in test headers, for example `skeleton/recap/*.test.ts`, `skeleton/strokes/guide*.test.ts`, `skeleton/shell/stepsMount.test.ts`). The code is kept, so the comments were left alone. Examples: `skeleton/constants.ts` line 351, `skeleton/tracker/landmarkers.ts` line 135, `skeleton/tracker/convert.test.ts` line 118. Also, `.kiro/steering/theme.md` (lines 62, 66, 85, 107) and `.kiro/steering/accessibility.md` (line 5) still mention Ghost Writer, `immersive-ui` and Air Braille; the brief did not ask for those files to change.
