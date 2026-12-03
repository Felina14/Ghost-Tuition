# Correctness

- All judgements are deterministic, unit-tested code: is this sign right, which bead moved, which dots are pressed, what is the answer. The same input always gives the same verdict.
- Checker results use three statuses: `correct`, `mistake`, `uncertain`. When in doubt, return `uncertain`, not `mistake`.
- Property-based tests (fast-check) cover the invariants listed in each spec. Tests that only round-trip are not enough where an independent reference table is possible (for example the 64 Braille patterns).
- Thresholds and tolerances live in named constants with a comment on how they were chosen.
