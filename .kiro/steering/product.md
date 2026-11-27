# Product: Bones

Bones is a skeleton that teaches anything the body can do. It is built for the Kiroween 2026 hackathon, Skeleton Crew category: a lean template that powers several distinct apps.

## How it works

A webcam sees the learner as a skeleton (MediaPipe Holistic in the browser: body pose, both hands, face). A friendly skeleton character, Bones, demonstrates a movement by replaying a recorded skeleton, watches the learner copy it, names the exact mistake ("your hand should be at your chin, not your cheek"), lets them retry, and adapts the next exercise. Bones talks with the learner by voice (Amazon Nova Sonic).

## Template and apps

- The template (`/skeleton`) does the watching, judging, teaching and talking.
- Each app (`/apps/*`) only says what to teach: a lesson file (`lesson.json`), a checker rule, and its styling.

## Apps

| App | Depth | Summary |
|---|---|---|
| Bones Sign (`/apps/sign`) | deep | Learn ~20 everyday ASL signs by copying Bones's full-body skeleton (handshape, location, movement, face). |
| Phantom Abacus (`/apps/abacus`) | deep | Move soroban beads in mid-air with real soroban technique (thumb sets/raises lower beads, index removes lower beads and moves the upper bead). Each level the abacus fades until the learner calculates on an imagined "phantom abacus" (anzan). In invisible mode the learner gives an explicit answer. |
| Air Braille (`/apps/braille`) | light | Tap fingers down for Braille dots using the Perkins mapping (left index/middle/ring = dots 1/2/3, right = dots 4/5/6). Dots light up and Bones speaks the letter. Keyboard fallback F/D/S J/K/L. Teaches the Braille code and writing, not tactile reading. |
| Shadow Haunt (`/apps/shadow`) | light, fun | Make a hand shadow-puppet shape and it comes alive as a ghost creature. |

## Principles

1. Correctness decisions are deterministic code. The language model only phrases what Bones says.
2. Tracking loss is never counted as a learner mistake.
3. The Halloween theme is native: the tracker literally sees you as bones.
4. Friendly-spooky, never scary. Users include children.

## Audience and positioning

Learners of all ages who want to practise a physical skill with immediate, specific feedback. Bones is a practice companion, not a replacement for human teachers.
