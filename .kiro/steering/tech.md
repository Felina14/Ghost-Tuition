# Tech stack

## Frontend

- Vite + TypeScript (strict).
- MediaPipe Tasks Vision in the browser: pose, hand and face landmarkers (Holistic-style tracking). Target at least 20 fps.
- 2D canvas rendering for the learner skeleton, Bones and effects.
- No secrets in the client, ever.

## Testing

- Vitest for unit tests.
- fast-check for property-based tests. Correctness-critical logic (normalisation, mirroring, checkers, lesson engine, abacus state, Braille mapping) must have property-based tests where the specs list them.

## Backend and AWS

- Frontend hosting: S3 + CloudFront, or Amplify Hosting.
- `/server`: a small Node WebSocket relay to Amazon Nova Sonic, deployed on App Runner. The relay holds the AWS credentials (IAM role); the browser only talks to the relay.
- Least-privilege IAM for the relay (only the Bedrock actions Nova Sonic needs).
- Voice must degrade to text-only captions if the relay or Nova Sonic is unavailable.

## Docs and tooling

- Use the Context7 MCP (and AWS Documentation MCP if configured) for current MediaPipe, Nova Sonic and fast-check APIs instead of relying on memory.
- Scripts expected at the repo root: `dev`, `build`, `test`, `stats` (lines of code in `/skeleton` vs each `/apps/*`).

## Conventions

- ES modules, TypeScript strict mode, no `any` in `/skeleton` public API types.
- Pure functions for all judging logic so they are testable without a camera.
- Landmarks are normalised (translation and uniform-scale invariant, relative to shoulders) before any checker sees them.
- License: MIT.
