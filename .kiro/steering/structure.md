# Repository structure

Ghost Tuition is touch and keyboard only: no camera, no microphone and no server. The repository is a static web app.

```
/
├── skeleton/            # The template: lesson engine, checker interface, Interpreter host, step player,
│                        # Bones and his speech bubble, captions, sound cues,
│                        # app registry + shell (Hub, lesson screen, Tools tray, recap, the mountWork hook)
├── apps/
│   ├── abacus/          # Phantom Abacus (hub, learn, hero), with its own board screen: work/ (mountWork, layout, board.css),
│   │                    # board/, demo/ (bone hand), strokes/ (touch surface), prompt/, fx/,
│   │                    # and its extras: freeInput/ (Ask Bones), typedAnswer/, practice/ (?test=1 panel)
│   └── run/             # Photo Run (hub, play), with its own photo cutter in run/cutout/, model loader in run/mediapipe/, picker in run/stillImage/ and playfield in run/play/
├── examples/            # Examples that are not apps: same files as an app, shown on the Hub only with ?examples=1 (off by default)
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

Sizes after the true-skeleton move (measured in its task 9): code lines (non-blank, non-comment lines of the `.ts`, `.tsx` and `.css` files, tests left out, counted by `node scripts/stats.mjs --code`) are 11,888 in `/skeleton` (16,638 before), 3,401 in `apps/abacus` (1,150 before) and 3,903 in `apps/run` (3,571 before); the production bundle (the sum of the `dist/` file sizes after `npm run build`) is 521,395 bytes (564,407 before); tracked files were 679 before, and the count after is taken by the driver, because this workspace does not run git.

## Skeleton (`/skeleton/`)

Modules (specs may refine): `lesson/` (engine), `checker/` and `interpreter/` (judging interfaces and helpers), `session/` and `slots/` (the lesson controller and input routing), `demo/` (the step player and its captions), `avatar/`, `coach/` and `ui/characters/` (Bones), `captions/` (Bones's words from structured events), `sound/` (sound cues), `stage/` (layouts), `ambient/`, `home/` and `shell/` (Hub, lesson screen, app registry, the `extras` hook an app uses to add its own tray rows, input and observers), `recap/`, `ui/` (tokens and shared components), and a single public entry `index.ts` that is the only import surface for apps.

## Dependency direction

`apps/*` and `examples/*` → `skeleton` public API. `skeleton` never imports from `apps/*` or `examples/*` (the build-time discovery file and the host entry load them by glob only). An app or example never imports another. Nothing imports from `_planning/`.
