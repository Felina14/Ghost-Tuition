# Product: Ghost Tuition

Ghost Tuition is free after-school lessons from a skeleton who never goes home. Pitch: **a skeleton that teaches from a trusted source**. Its main teacher is Bones, the skeleton tutor, and the apps below carry the lessons. It is built for the Kiroween 2026 hackathon, Skeleton Crew category: a lean template that powers several distinct apps.

**Current scope: two apps on the hub, Phantom Abacus (hero) and Bones Sign.** Bones Sign is aimed at Indian Sign Language; until recordings from a trusted ISL source exist, its lessons stay as cited in `lesson.json` (see sign-accuracy.md). Ghost Writer and Air Braille are experimental: their code and tests stay, they are marked `hidden` in `lesson.json`, they are not on the hub, and they are not part of the current release. Their direct routes still work for development.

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

- The template (`/skeleton`) does the watching, judging, teaching and talking.
- Each app (`/apps/*`) only says what to teach: a lesson file (`lesson.json`), a checker rule, and its styling.

## Apps

| App | Depth | Summary |
|---|---|---|
| Phantom Abacus (`/apps/abacus`) | deep | Move soroban beads in mid-air with real soroban technique (thumb sets/raises lower beads, index removes lower beads and moves the upper bead). Each level the abacus fades until the learner calculates on an imagined "phantom abacus" (anzan). In invisible mode the learner gives an explicit answer. |
| Bones Sign (`/apps/sign`) | deep | Learn ~20 everyday ASL signs by copying Bones's full-body skeleton (handshape, location, movement, face). |
| Ghost Writer (`/apps/ghostwriter`) | experimental, hidden from the hub | Children aged 4-8 write letters and short words in English and Tamil with a finger on touch or in the air, then say them. The coach skin is a friendly ghost. |
| Air Braille (`/apps/braille`) | experimental, hidden from the hub | Tap fingers down for Braille dots using the Perkins mapping (left index/middle/ring = dots 1/2/3, right = dots 4/5/6). Dots light up and Bones speaks the letter. Keyboard fallback F/D/S J/K/L. Teaches the Braille code and writing, not tactile reading. |

## Principles

1. Correctness decisions are deterministic code. The language model only phrases what Bones says.
2. Tracking loss is never counted as a learner mistake.
3. The Halloween theme is native: the tracker literally sees you as bones.
4. Friendly-spooky, never scary. Users include children.

## Audience and positioning

Learners of all ages who want to practise a physical skill with immediate, specific feedback. Ghost Tuition is a practice companion, not a replacement for human teachers.
