import fc from 'fast-check';

// 100 cases per property: enough to cover boundaries without slowing the suite (tasks.md conventions).
fc.configureGlobal({ numRuns: 100 });
