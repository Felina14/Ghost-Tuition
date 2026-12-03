# Repository structure

Ghost Tuition is touch and keyboard only: no camera, no microphone and no server. The repository is a static web app.

```
/
├── skeleton/            # The template: lesson engine, checker interface, Interpreter host,
│                        # Bones and his speech bubble, captions, sound cues, segmenter loader,
│                        # app registry + shell (Hub, lesson screen, Tools tray, recap)
├── apps/
│   ├── abacus/          # Phantom Abacus (hub, learn, hero)
│   └── run/             # Photo Run (hub, play), with its own photo cutter in run/cutout/, model loader in run/mediapipe/, picker in run/stillImage/ and playfield in run/play/
├── src/                 # Host entry that starts the shell
├── scripts/             # boundary check, stats, hook helpers, smoke check
├── _planning/           # Local planning notes, git-ignored
├── .kiro/               # steering, specs, hooks (committed)
└── README.md
```

## Each app (`/apps/<name>/`)

```
lesson.json    # manifest: items, levels, pass criteria, support levels (+ source citations)
checker.ts     # checker module implementing the skeleton Checker interface
theme.ts|css   # styling
index.ts       # registration with the skeleton
tests/         # Vitest + fast-check
```

An app is only these things. It uses the `/skeleton` public API and nothing else (see skeleton-boundary.md).

## Skeleton (`/skeleton/`)

Modules (specs may refine): `lesson/` (engine), `checker/` and `interpreter/` (judging interfaces and helpers), `session/` and `slots/` (the lesson controller and input routing), `board/`, `prompt/` and `demo/` (what is drawn on the work), `avatar/`, `coach/` and `ui/characters/` (Bones), `captions/` (Bones's words from structured events), `sound/` (sound cues), `stage/` (layouts), `ambient/`, `home/` and `shell/` (Hub, lesson screen, app registry, styleguide), `recap/`, `ui/` (tokens and shared components), and a single public entry `index.ts` that is the only import surface for apps.

## Dependency direction

`apps/*` → `skeleton` public API. `skeleton` never imports from `apps/*`. Nothing imports from `_planning/`.
