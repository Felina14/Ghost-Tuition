# Product: Ghost Tuition

Ghost Tuition is free after-school lessons from a skeleton who never goes home. Pitch: **a skeleton that teaches from a trusted source**. Its main teacher is Bones, the skeleton tutor, and the apps below carry the lessons. It is built for the Kiroween 2026 hackathon, Skeleton Crew category: a lean template that powers several distinct apps.

**Current scope: one skeleton, two apps on the hub.** Phantom Abacus (learn, hero) and Photo Run (play). The idea they share: **Bones shows it, you try it, code checks it, the help fades.** Bones Sign, Ghost Writer and Air Braille are hidden and experimental: their code and tests stay, they are marked `hidden` in `lesson.json`, they are not on the hub, and they are not part of the current release. Their direct routes still work for development. Bones Sign is aimed at Indian Sign Language; until recordings from a trusted ISL source exist, its lessons stay as cited in `lesson.json` (see sign-accuracy.md).

## Why Ghost Tuition exists

Ghost Tuition is for children without access to tuition, Deaf learners, and people who lost their sight. The founder's mother was an abacus teacher.

Felina volunteers at children's homes and elderly homes. She meets deaf children she can't talk to because she doesn't sign, residents who lost their sight late in life and never learned Braille, and children who can't afford tuition. Her mother was an abacus teacher, and the family's abacus sits unused.

Ghost Tuition is a free, at-home tutor that teaches anything the body can do with just a webcam or phone:

- Abacus (mental maths).
- Sign language, for volunteers, families and deaf learners without access to a sign school.
- Reading, writing and speaking any language for children (Ghost Writer).
- Braille (code and writing) for people who lost their sight.

It is a practice companion, never a replacement for teachers.

## How it works

A webcam sees the learner as a skeleton (MediaPipe Holistic in the browser: body pose, both hands, face). A friendly skeleton character, Bones, demonstrates a movement by replaying a recorded skeleton, watches the learner copy it, names the exact mistake ("your hand should be at your chin, not your cheek"), lets them retry, and adapts the next exercise. Bones talks with the learner by voice (Amazon Nova Sonic).

## Template and apps

- The template (`/skeleton`) does the showing, watching, judging, teaching and talking, and fades the help.
- Each app (`/apps/*`) only says what to teach: a lesson file (`lesson.json`), a checker rule, and its styling.

## Apps

| App | Status | Summary |
|---|---|---|
| Phantom Abacus (`/apps/abacus`) | hub, learn (hero) | Move soroban beads with real soroban technique (thumb sets/raises lower beads, index removes lower beads and moves the upper bead), by touch, keyboard or optional Air mode. Each level the abacus fades until the learner calculates on an imagined "phantom abacus" (anzan) and gives an explicit answer. "Ask Bones any sum" turns a typed or spoken sum into a one-off practice item. Sources in `apps/abacus/SOURCES.md`. |
| Photo Run (`/apps/run`) | hub, play | Tap a hero, a monster and a treasure in your own photo or one of three original Halloween SVG scenes, then run a 3-lane endless runner on it. Touch or keyboard, no camera. The help fades by level. The photo stays on the device. |
| Bones Sign (`/apps/sign`) | experimental, hidden | ASL signs copied from Bones's full-body skeleton. Single isolated signs only. |
| Ghost Writer (`/apps/ghostwriter`) | experimental, hidden | Children aged 4-8 write letters and short words in English and Tamil, then say them. The coach skin is a friendly ghost. |
| Air Braille (`/apps/braille`) | experimental, hidden | Perkins-mapped Braille dots by finger taps or keys F D S J K L. Teaches the code and writing, not tactile reading. |

## Principles

1. Correctness decisions are deterministic code. The language model only phrases what Bones says.
2. Tracking loss is never counted as a learner mistake.
3. The Halloween theme is native: the tracker literally sees you as bones.
4. Friendly-spooky, never scary. Users include children.

## Audience and positioning

Learners of all ages who want to practise a physical skill with immediate, specific feedback. Ghost Tuition is a practice companion, not a replacement for human teachers.
