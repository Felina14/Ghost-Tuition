# Skeleton boundary

- **The rule:** `/skeleton` holds only what both apps use, and nothing in it knows a rod, a bead, a sum, a lane, a photo or a sticker. The build enforces it: the boundary check fails on a domain word (rod, bead, soroban, abacus, abaci, lane, sticker, photo, any case, with plurals) anywhere under `/skeleton`, in code, CSS, JSON, HTML, tests, comments or file paths. Its allow-list (`DOMAIN_ALLOW_LIST` in `scripts/check-boundaries.mjs`) is empty; an entry needs a written reason.
- Apps in `/apps/*` must never open a camera, a microphone or audio directly. The skeleton has no MediaPipe: an app that needs a model loads it itself. They only use the `/skeleton` public API (`skeleton/index.ts`).
- An app is: a `lesson.json` manifest, a checker module, and a theme. Nothing more is required to add an app. An app that draws its own work adds a work area mounted through `stageArt.mountWork`; both apps do, and the abacus board is the app's own. `node scripts/scaffold-app.mjs apps/<name>` writes all of it for a new app.
- If an app needs something the skeleton lacks, add it to the skeleton generically, never app-specifically. No app names, app ids or app-specific branches inside `/skeleton`.
- Forbidden imports in `/apps/**`: `getUserMedia` / `navigator.mediaDevices`, `AudioContext` / Web Audio, any `WebSocket`, any `/server` folder (there is none), and deep imports into `skeleton/<internal>` paths.
- `/skeleton` must not import from `/apps/*`, and holds no `@mediapipe/*` import.
- An app never imports another app, by a relative path or an alias.
- Sizes (measured 4 Dec 2026): code lines (non-blank, non-comment lines of the `.ts`, `.tsx` and `.css` files, tests left out, counted by `node scripts/stats.mjs --code`) are 11,062 in `/skeleton`, 4,340 in `apps/abacus`, 3,910 in `apps/run` and 655 in `examples/rib-xylophone`; 2,758 tests pass; the production bundle (the sum of the `dist/` file sizes after `npm run build`) is 539,133 bytes across 7 files.
