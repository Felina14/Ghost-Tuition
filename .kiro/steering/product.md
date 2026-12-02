# Product: Ghost Tuition

Ghost Tuition is free after-school lessons from a skeleton who never goes home. Pitch: **a skeleton that teaches from a trusted source**. Its main teacher is Bones, the skeleton tutor, and the apps below carry the lessons. It is built for the Kiroween 2026 hackathon, Skeleton Crew category: a lean template that powers several distinct apps.

**Current scope: one skeleton, two apps on the hub.** Phantom Abacus (learn, hero) and Photo Run (play). The idea they share: **Bones shows it, you try it, code checks it, the help fades.** Bones Sign, Ghost Writer and Air Braille were removed from the repository on 2 Dec 2026 (spec `repo-cleanup`); the git history keeps them.

## Why Ghost Tuition exists

Ghost Tuition is for children without access to tuition.

Felina volunteers at children's homes and elderly homes, where she meets children who can't afford tuition. Her mother was an abacus teacher, and the family's abacus sits unused.

Ghost Tuition is a free, at-home tutor on one skeleton, with two apps today:

- Abacus (mental maths), to learn.
- Photo Run, to play, on a photo of your own.

It is a practice companion, never a replacement for teachers.

## How it works

Where an app uses the camera (Air mode), a webcam sees the learner as a skeleton (MediaPipe Holistic in the browser: body pose, both hands, face). A friendly skeleton character, Bones, demonstrates a movement by replaying a recorded skeleton, watches the learner copy it, names the exact mistake ("your hand should be at your chin, not your cheek"), lets them retry, and adapts the next exercise. Bones talks with the learner by voice (Amazon Nova Sonic).

## Template and apps

- The template (`/skeleton`) does the showing, watching, judging, teaching and talking, and fades the help.
- Each app (`/apps/*`) only says what to teach: a lesson file (`lesson.json`), a checker rule, and its styling.

## Apps

| App | Status | Summary |
|---|---|---|
| Phantom Abacus (`/apps/abacus`) | hub, learn (hero) | Move soroban beads with real soroban technique (thumb sets/raises lower beads, index removes lower beads and moves the upper bead), by touch, keyboard or optional Air mode. Each level the abacus fades until the learner calculates on an imagined "phantom abacus" (anzan) and gives an explicit answer. "Ask Bones any sum" turns a typed or spoken sum into a one-off practice item. Sources in `apps/abacus/SOURCES.md`. |
| Photo Run (`/apps/run`) | hub, play | Tap a hero, a monster and a treasure in your own photo or one of three original Halloween SVG scenes, then run a 3-lane endless runner on it. Touch or keyboard, no camera. The help fades by level. The photo stays on the device. |

## Principles

1. Correctness decisions are deterministic code. The language model only phrases what Bones says.
2. Tracking loss is never counted as a learner mistake.
3. The Halloween theme is native: the tracker literally sees you as bones.
4. Friendly-spooky, never scary. Users include children.

## Audience and positioning

Learners of all ages who want to practise a physical skill with immediate, specific feedback. Ghost Tuition is a practice companion, not a replacement for human teachers.
