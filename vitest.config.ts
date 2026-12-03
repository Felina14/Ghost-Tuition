import { defineConfig } from 'vitest/config';

export default defineConfig({
  test: {
    environment: 'node',
    // The default 5 s is too tight for the heavy jsdom property tests (for example the hash-routing property builds the Hub 100 times, about 3 s alone) when the whole suite runs in parallel. 20 s keeps a real hang visible without failing a slow machine.
    testTimeout: 20000,
    // The styleguide reads tokens.css as text (`?raw`); Vitest only returns CSS text for files it is told to process.
    css: { include: [/tokens\.css/] },
    setupFiles: ['tests/setup.ts'],
    include: ['{skeleton,apps,examples,src,tests,scripts}/**/*.test.ts'],
  },
});
