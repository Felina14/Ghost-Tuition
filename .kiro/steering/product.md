# Product: Ghost Tuition

Ghost Tuition is free after-school lessons from a skeleton who never goes home. Pitch: **a skeleton that teaches from a trusted source**. Its main teacher is Bones, the skeleton tutor, and the apps below carry the lessons. It is built for the Kiroween 2026 hackathon, Skeleton Crew category: a lean template that powers several distinct apps.

**Current scope: one skeleton, two apps on the hub.** Phantom Abacus (learn, hero) and Photo Run (play). The idea they share: **Bones shows it, you try it, code checks it, the help fades.** Bones Sign, Ghost Writer and Air Braille were removed from the repository on 2 Dec 2026 (spec `repo-cleanup`); hand tracking, Author Mode, voice and the server were removed on 3 Dec 2026 (spec `lean-skeleton`). The git history keeps them.

**Touch and keyboard only:** no camera, no microphone and no server. It is plain static files in the browser, and photos never leave the device.

## Why Ghost Tuition exists

Ghost Tuition is for children without access to tuition.

Felina volunteers at children's homes and elderly homes, where she meets children who can't afford tuition. Her mother was an abacus teacher, and the family's abacus sits unused.

Ghost Tuition is a free, at-home tutor on one skeleton, with two apps today:

- Abacus (mental maths), to learn.
- Photo Run, to play, on a photo of your own.

It is a practice companion, never a replacement for teachers.

## How it works

Bones demonstrates on the same board or surface the learner uses, the learner tries it by touch or keyboard, deterministic code checks the result and names the exact mistake ("your tens rod shows 7, I expected 8"), and the next exercise gets less help. Bones talks through his speech bubble, with text built from a structured event.

## Template and apps

- The template (`/skeleton`) does the showing, judging, teaching and talking (in the speech bubble), and fades the help.
- Each app (`/apps/*`) only says what to teach: a lesson file (`lesson.json`), a checker rule, its styling, and its own work area mounted through `mountWork`. The abacus board is the app's own, in `apps/abacus/work/`.
- **The rule:** `/skeleton` holds only what both apps use, and nothing in it knows a rod, a bead, a sum, a lane, a photo or a sticker.
- Sizes after the true-skeleton move (measured in its task 9): code lines (non-blank, non-comment lines of the `.ts`, `.tsx` and `.css` files, tests left out, counted by `node scripts/stats.mjs --code`) are 11,888 in `/skeleton` (16,638 before), 3,401 in `apps/abacus` (1,150 before) and 3,903 in `apps/run` (3,571 before); the production bundle (the sum of the `dist/` file sizes after `npm run build`) is 521,395 bytes (564,407 before); tracked files were 679 before, and the count after is taken by the driver, because this workspace does not run git.

## Apps

| App | Status | Summary |
|---|---|---|
| Phantom Abacus (`/apps/abacus`) | hub, learn (hero) | Move soroban beads by touch or keyboard, with demonstrations and hints that follow real soroban technique (thumb sets/raises lower beads, index removes lower beads and moves the upper bead). Each level the abacus fades until the learner calculates on an imagined "phantom abacus" (anzan) and gives an explicit answer. "Ask Bones any sum" turns a typed sum into a one-off practice item. Sources in `apps/abacus/SOURCES.md`. |
| Photo Run (`/apps/run`) | hub, play | Tap a hero, a monster and a treasure in your own photo or one of three original Halloween SVG scenes, then run a 3-lane endless runner on it. Touch or keyboard. The help fades by level. The photo is cut out in the browser and never leaves the device. |

## Principles

1. Correctness decisions are deterministic code. What Bones says is built from a structured event, never decided by a model.
2. When the code cannot tell, the result is uncertain, never a mistake.
3. The Halloween theme is native: the teacher is a friendly skeleton.
4. Friendly-spooky, never scary. Users include children.

## Audience and positioning

Learners of all ages who want to practise a skill with immediate, specific feedback. Ghost Tuition is a practice companion, not a replacement for human teachers.
