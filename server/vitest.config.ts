import { defineConfig } from 'vitest/config';

// The relay has its own test run. Property tests use fast-check's default of 100 cases.
export default defineConfig({ test: { environment: 'node', include: ['src/**/*.test.ts'] } });
