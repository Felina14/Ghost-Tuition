# Skeleton boundary

- **The rule:** `/skeleton` holds only what both apps use, and nothing in it knows a rod, a bead, a sum, a lane, a photo or a sticker. The build enforces it: the boundary check fails on a domain word (rod, bead, soroban, abacus, abaci, lane, sticker, photo, any case, with plurals) anywhere under `/skeleton`, in code, CSS, JSON, HTML, tests, comments or file paths. Its allow-list (`DOMAIN_ALLOW_LIST` in `scripts/check-boundaries.mjs`) is empty; an entry needs a written reason.
- Apps in `/apps/*` must never access the camera, audio or the voice service directly. The skeleton has no MediaPipe: an app that needs a model loads it itself. They only use the `/skeleton` public API (`skeleton/index.ts`).
- An app is: a `lesson.json` manifest, a checker module, and a theme. Nothing more is required to add an app. An app that draws its own work adds a work area mounted through `stageArt.mountWork`; both apps do, and the abacus board is the app's own. `node scripts/scaffold-app.mjs apps/<name>` writes all of it for a new app.
- If an app needs something the skeleton lacks, add it to the skeleton generically, never app-specifically. No app names, app ids or app-specific branches inside `/skeleton`.
- Forbidden imports in `/apps/**`: `getUserMedia` / `navigator.mediaDevices`, `AudioContext` / Web Audio, `WebSocket` to the voice relay, anything under `/server`, and deep imports into `skeleton/<internal>` paths.
- `/skeleton` must not import from `/apps/*`, and holds no `@mediapipe/*` import.
- An app never imports another app, by a relative path or an alias.
- Line counts, bundle size and tracked file count after the true-skeleton move: to be measured in task 9.
