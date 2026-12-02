import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';

const read = (rel: string): string => readFileSync(new URL(rel, import.meta.url), 'utf8');

describe('dev-only route #/dev/run-setup', () => {
  const main = read('../../../src/main.ts');

  it('is loaded only behind the same import.meta.env.DEV guard as the cut-out check page', () => {
    const at = main.indexOf('apps/run/setup/devPage');
    expect(at).toBeGreaterThan(0);
    expect(main.match(/apps\/run\/setup\/devPage/g)).toHaveLength(1);
    expect(main.slice(Math.max(0, at - 300), at)).toMatch(/import\.meta\.env\.DEV && window\.location\.hash === '#\/dev\/run-setup'/);
  });

  it('also loads the play page behind the same guard, and nowhere else', () => {
    const at = main.indexOf('apps/run/play/devPage');
    expect(at).toBeGreaterThan(0);
    expect(main.match(/apps\/run\/play\/devPage/g)).toHaveLength(1);
    expect(main.slice(Math.max(0, at - 300), at)).toMatch(/import\.meta\.env\.DEV && window\.location\.hash === '#\/dev\/run-play'/);
  });

  it('is not linked from the hub, the registry, the router, discovery or the skeleton entry', () => {
    for (const f of ['skeleton/shell/home.ts', 'skeleton/shell/registry.ts', 'skeleton/shell/router.ts', 'skeleton/shell/discovery.ts', 'skeleton/index.ts'])
      expect(read(`../../../${f}`), f).not.toMatch(/run-setup|run-play|devPage/);
  });
});
