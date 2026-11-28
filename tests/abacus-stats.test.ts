// `npm run stats` counts the App apart from the Skeleton (app-abacus Req 1.1, task 12.3).
import { describe, expect, it } from 'vitest';
import { collectStats, renderTable } from '../scripts/stats.mjs';

describe('npm run stats', () => {
  const rows = collectStats(new URL('..', import.meta.url).pathname);

  it('lists the skeleton first and apps/abacus as its own row', () => {
    expect(rows[0]?.name).toBe('skeleton');
    const app = rows.find((r) => r.name === 'apps/abacus');
    expect(app).toBeDefined();
    expect(app!.lines).toBeGreaterThan(0);
    expect(rows.filter((r) => r.name === 'apps/abacus')).toHaveLength(1);
  });

  it('does not count the App\'s lines in the skeleton row, nor the other way round', () => {
    const skeleton = rows[0]!.lines;
    const app = rows.find((r) => r.name === 'apps/abacus')!.lines;
    expect(skeleton).toBeGreaterThan(app);
    const table = renderTable(rows);
    expect(table).toContain('| `skeleton` |');
    expect(table).toContain('| `apps/abacus` |');
  });
});
