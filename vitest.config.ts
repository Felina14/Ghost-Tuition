import { defineConfig } from 'vitest/config';

export default defineConfig({
  test: {
    environment: 'node',
    setupFiles: ['tests/setup.ts'],
    include: ['{skeleton,apps,server,src,tests,scripts}/**/*.test.ts'],
  },
});
