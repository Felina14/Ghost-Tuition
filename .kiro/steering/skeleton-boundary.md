# Skeleton boundary

- Apps in `/apps/*` must never access the camera, audio or the voice service directly, and they reach MediaPipe only through the loader in the skeleton public API. They only use the `/skeleton` public API (`skeleton/index.ts`).
- An app is: a `lesson.json` manifest, a checker module, and a theme. Nothing more is required to add an app.
- If an app needs something the skeleton lacks, add it to the skeleton generically, never app-specifically. No app names, app ids or app-specific branches inside `/skeleton`.
- Forbidden imports in `/apps/**`: `@mediapipe/*`, `getUserMedia` / `navigator.mediaDevices`, `AudioContext` / Web Audio, `WebSocket` to the voice relay, anything under `/server`, and deep imports into `skeleton/<internal>` paths.
- `/skeleton` must not import from `/apps/*`.
