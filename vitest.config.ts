import { defineConfig } from 'vitest/config';

export default defineConfig({
  test: {
    environment: 'node',
    // The styleguide reads tokens.css as text (`?raw`); Vitest only returns CSS text for files it is told to process.
    css: { include: [/tokens\.css/] },
    setupFiles: ['tests/setup.ts'],
    include: ['{skeleton,apps,server,src,tests,scripts}/**/*.test.ts'],
  },
});
