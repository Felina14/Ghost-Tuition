# Tech stack

Ghost Tuition is a static web app: touch and keyboard only, with no camera, no microphone and no server. Photos never leave the device. Photo Run's "Take a photo" uses the device's camera app through the file picker; the app itself never opens a camera.

## Frontend

- Vite + TypeScript (strict).
- MediaPipe Tasks Vision in the browser, only for the Interactive Segmenter that Photo Run's cutter uses. It is loaded by the app itself, through its own loader (`apps/run/mediapipe/`). The skeleton has no MediaPipe.
- 2D canvas rendering for the board, Bones and effects.
- No secrets in the client, ever.

## Testing

- Vitest for unit tests.
- fast-check for property-based tests. Correctness-critical logic (checkers, lesson engine, abacus state and solver) must have property-based tests where the specs list them.

## Hosting

- Static hosting only: S3 + CloudFront, or Amplify Hosting. There is no backend and no AWS credential anywhere in the code.

## Docs and tooling

- Use the Context7 MCP (and AWS Documentation MCP if configured) for current MediaPipe and fast-check APIs instead of relying on memory.
- Scripts expected at the repo root: `dev`, `build`, `test`, `stats` (lines of code in `/skeleton` vs each `/apps/*`).

## Conventions

- ES modules, TypeScript strict mode, no `any` in `/skeleton` public API types.
- Pure functions for all judging logic so they are testable without a browser.
- On the abacus board, rod 0 ("ones") is the learner's right.
- License: MIT.
