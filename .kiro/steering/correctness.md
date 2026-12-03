# Correctness

- All judgements are deterministic, unit-tested code: which bead moved, is the answer right, did the runner hit the monster. The same input always gives the same verdict.
- Checker results use three statuses: `correct`, `mistake`, `uncertain`. When in doubt, return `uncertain`, not `mistake`.
- Property-based tests (fast-check) cover the invariants listed in each spec. Tests that only round-trip are not enough where an independent reference table is possible (for example the abacus solver checked against a plain arithmetic reference).
- Thresholds and tolerances live in named constants with a comment on how they were chosen.
