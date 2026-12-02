# Repository structure

```
/
├── skeleton/            # The template: tracker, recorder/player, checker interface,
│                        # lesson engine, Bones avatar, voice coach client, app registry + shell
├── apps/
│   ├── abacus/          # Phantom Abacus (hub, learn, hero)
│   ├── run/             # Photo Run (hub, play)
│   ├── sign/            # Bones Sign (experimental, hidden from the hub)
│   ├── ghostwriter/     # Ghost Writer (experimental, hidden from the hub)
│   └── braille/         # Air Braille (experimental, hidden from the hub)
├── server/              # Node WebSocket relay to Amazon Nova Sonic (App Runner)
├── power/               # Kiro Power packaging (plugin.json, create-bones-app skill)
├── scripts/             # stats, scaffolder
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

Suggested modules (specs may refine): `tracker/`, `recorder/` (record + player), `checker/` (interface, static-pose and DTW helpers), `lesson/` (engine), `avatar/`, `voice/` (client), `shell/` (home screen, app registry), and a single public entry `index.ts` that is the only import surface for apps.

## Server (`/server/`)

Nova Sonic relay only. It receives structured events from the client and streams speech and text back. No judging logic lives here.

## Power (`/power/`)

Kiro Power packaging: `plugin.json`, the `create-bones-app` skill, usage docs.

## Dependency direction

`apps/*` → `skeleton` public API. `skeleton` never imports from `apps/*`. `server` shares only event type definitions with `skeleton/voice`. Nothing imports from `_planning/`.
