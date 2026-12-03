# Skeleton boundary

- Apps in `/apps/*` must never access the camera, audio or the voice service directly. The skeleton has no MediaPipe: an app that needs a model loads it itself. They only use the `/skeleton` public API (`skeleton/index.ts`).
- An app is: a `lesson.json` manifest, a checker module, and a theme. Nothing more is required to add an app.
- If an app needs something the skeleton lacks, add it to the skeleton generically, never app-specifically. No app names, app ids or app-specific branches inside `/skeleton`.
- Forbidden imports in `/apps/**`: `getUserMedia` / `navigator.mediaDevices`, `AudioContext` / Web Audio, `WebSocket` to the voice relay, anything under `/server`, and deep imports into `skeleton/<internal>` paths.
- `/skeleton` must not import from `/apps/*`, and holds no `@mediapipe/*` import.
