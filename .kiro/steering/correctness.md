# Correctness

- All judgements are deterministic, unit-tested code: is this sign right, which bead moved, which dots are pressed, what is the answer. The same input always gives the same verdict.
- The LLM / Nova Sonic only phrases feedback from a structured mistake event (`{code, bodyPart, expected, actual, hint}`). It never decides whether something is correct, and its output never feeds back into a judgement.
- Tracking loss or low-confidence frames pause the lesson. They never count as a mistake, never count as correct, and never commit an answer, a bead move or a Braille letter.
- Mirroring the preview never changes left/right anatomy. Anatomical left is the learner's left hand, regardless of how the preview is drawn.
- Checker results use three statuses: `correct`, `mistake`, `uncertain`. When in doubt, return `uncertain`, not `mistake`.
- Property-based tests (fast-check) cover the invariants listed in each spec. Tests that only round-trip are not enough where an independent reference table is possible (for example the 64 Braille patterns).
- Thresholds and tolerances live in named constants with a comment on how they were chosen.
