# Repository structure

Ghost Tuition is touch and keyboard only: no camera, no microphone and no server. The repository is a static web app.

```
/
├── skeleton/            # The template: lesson engine, checker interface, Interpreter host, step player,
│                        # Bones and his speech bubble, captions, sound cues,
│                        # app registry + shell (Hub, lesson screen, Tools tray, recap, the mountWork hook)
├── apps/
│   ├── abacus/          # Phantom Abacus (hub, learn, hero), with its own board screen: work/ (mountWork, layout, board.css),
│   │                    # board/, demo/ (bone hand), strokes/ (touch surface), prompt/, fx/
│   └── run/             # Photo Run (hub, play), with its own photo cutter in run/cutout/, model loader in run/mediapipe/, picker in run/stillImage/ and playfield in run/play/
├── src/                 # Host entry that starts the shell
├── scripts/             # boundary check, new-app template (scaffold-app.mjs), stats, hook helpers, smoke check
├── _planning/           # Local planning notes, git-ignored
├── .kiro/               # steering, specs, hooks (committed)
└── README.md
```

## Each app (`/apps/<name>/`)

```
lesson.json    # manifest: items, levels, pass criteria, support levels (+ source citations)
checker.ts     # checker module implementing the skeleton Checker interface
theme.ts|css   # styling
work/index.ts  # the app's own work area: mountWork(host), mounted by the lesson through stageArt.mountWork
index.ts       # registration with the skeleton, including stageArt: { mountWork }
tests/         # Vitest + fast-check
```

An app is only these things. It uses the `/skeleton` public API and nothing else (see skeleton-boundary.md). `node scripts/scaffold-app.mjs apps/<name>` writes this layout for a new app.

**The rule:** `/skeleton` holds only what both apps use, and nothing in it knows a rod, a bead, a sum, a lane, a photo or a sticker. The abacus board is the app's own (`apps/abacus/work/`), mounted through `mountWork`.

Line counts, bundle size and tracked file count after the true-skeleton move: to be measured in task 9.

## Skeleton (`/skeleton/`)

Modules (specs may refine): `lesson/` (engine), `checker/` and `interpreter/` (judging interfaces and helpers), `session/` and `slots/` (the lesson controller and input routing), `demo/` (the step player and its captions), `avatar/`, `coach/` and `ui/characters/` (Bones), `captions/` (Bones's words from structured events), `sound/` (sound cues), `stage/` (layouts), `ambient/`, `home/` and `shell/` (Hub, lesson screen, app registry), `recap/`, `ui/` (tokens and shared components), and a single public entry `index.ts` that is the only import surface for apps.

## Dependency direction

`apps/*` → `skeleton` public API. `skeleton` never imports from `apps/*`. Nothing imports from `_planning/`.
