# Ghost Tuition

**Free after-school lessons from a skeleton who never goes home.** Abacus and Photo Run, taught by Bones, for anyone your hands can learn.

Live: https://main.d16i27l8lk2k29.amplifyapp.com

Video: https://youtu.be/y_to52j9V54

Ghost Tuition is a Kiroween 2026 entry in the Skeleton Crew category: **one skeleton, two apps.** Bones, a friendly skeleton tutor, teaches both the same way. He shows you, then you try, and code checks what you did.

> **Ghost Tuition is a practice companion, not a replacement for human teachers.**

It uses touch and keyboard only. There is no camera, no microphone and no server, and your photos never leave the device.

## For judges

| | |
|---|---|
| **Try it in 60 seconds** | Open the Phantom Abacus door and ask Bones `47 + 38`. Open Photo Run, pick a scene, press Play. Add `?examples=1` to the address for the third app, Rib Xylophone. |
| **Where the skeleton rule is enforced** | `scripts/check-boundaries.mjs`, which runs in `npm run build`, and `.kiro/steering/skeleton-boundary.md`. |
| **The numbers** (non-blank, non-comment code lines, tests excluded, measured with npm run stats -- --code, 4 Dec 2026) | `/skeleton` 11,062. `apps/abacus` 4,340. `apps/run` 3,910. `examples/rib-xylophone` 655, built in 59 minutes with 8 Kiro runs. 2,758 tests passing. Production bundle 539,133 bytes across 7 files. |

## The two apps

| App | Route | What you do |
|---|---|---|
| **Phantom Abacus** | `#/abacus` | Ask Bones a sum from 0 to 999. His hand moves the beads of a soroban, the Japanese abacus, and his speech bubble explains each move. Then you do the same sum. If a bead is wrong, Bones points to the rod and tells you what it should show. Sources and open questions are in [apps/abacus/SOURCES.md](apps/abacus/SOURCES.md). |
| **Photo Run** | `#/run` | Upload a photo, or pick one of three built-in Halloween scenes, and tap a hero, a monster and a treasure. A model in the browser cuts each one out as a sticker. Bones runs the three lanes first, then you run. |

A third app, an example, lives in `examples/` and shows on the home page only with `?examples=1`. See [examples/README.md](examples/README.md).

## The skeleton

```
skeleton/   Bones and his speech bubble, the demonstration player, the answer checking,
            the lesson loop, the screen frame, sound cues and the home page
apps/       abacus/ and run/: each brings what the learner plays with, its rules and its lessons
            abacus/ has work/ (the board screen), board/, strokes/, prompt/ and fx/
            run/ has cutout/, mediapipe/, stillImage/ and play/
examples/   rib-xylophone/: the third app, behind a flag
scripts/    the boundary check, the new-app scaffold and the code-size report
```

**The rule:** `/skeleton` holds only what both apps use, and nothing in it knows a rod, a bead, a sum, a lane, a photo or a sticker. Each app mounts its own work area through `mountWork`. The build fails if the skeleton contains an app word (rod, bead, soroban, abacus, lane, sticker, photo), if it names an app, or if one app imports another.

## How Kiro was used

Kiro wrote the project's code. Felina drove Kiro's command line with scripts, with Claude Code as the operator that ran each Kiro task, the tests and git. The hooks ran in the Kiro IDE.

- **Specs:** 15 specs in `.kiro/specs/`, each with requirements, a design and a task list. The skeleton came first (`skeleton-core`), then the abacus, then Photo Run. Each task is one commit.
- **Chat:** small fixes, such as a wording change or a size cap, went through Kiro's chat with no spec.
- **Steering:** 7 files in `.kiro/steering/` hold the rules Kiro follows on each task, such as the skeleton boundary, the friendly look and the rule that a result is "uncertain" when the code cannot tell.
- **Hooks:** 4 hooks in `.kiro/hooks/` run when a file is saved: the tests for the changed file, the boundary check, a refresh of the numbers below, and a scaffold for a new app.
- **Property tests:** each spec lists properties, tested with fast-check.
- **MCP:** Context7 is configured in `.kiro/settings/mcp.json` for current library documentation.

## Run and test

| Command | What it does |
|---|---|
| `npm install` | Installs the app. |
| `npm run dev` | Starts the dev server. |
| `npm test` | Runs the tests. No test needs a camera, microphone or network. |
| `npm run build` | Typechecks, runs the boundary check and builds the static site into `dist/`. |
| `npm run stats` | Prints the line counts. `-- --write` refreshes the table below, `-- --code` prints code lines only. |

<!-- stats:start -->
| Folder | Lines |
|---|---:|
| `skeleton` | 29048 |
| `apps/abacus` | 15092 |
| `apps/run` | 10855 |
<!-- stats:end -->

There are no AWS credentials in the code. The site is static files.

## Limits

- **The help does not fade yet in normal play.** Both apps have four help levels built, but a learner moves to the next item before the help drops a level, so the hints and the safe-lane arrow stay at full strength. The fix is one rule in the skeleton's lesson engine.
- **No abacus teacher has reviewed the lessons yet.**
- **The cut-out depends on the photo.** Thin or small objects fall back to a rounded crop.
- **Not yet checked by a person:** a screen reader pass, and touch on a real phone and tablet.
- Bones speaks through his speech bubble only. Typed number words are understood in English only.

## Licence

MIT. See [LICENSE](LICENSE).
