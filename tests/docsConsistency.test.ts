import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';

// first-run-fixes task 8.6: the written rules and READMEs agree with what the first-run fixes built.

const root = join(import.meta.dirname, '..');
const read = (p: string): string => readFileSync(join(root, p), 'utf8');
const theme = read('.kiro/steering/theme.md');
const paused = theme.slice(theme.indexOf('## Paused state'), theme.indexOf('## Buttons and focus'));

// camera-mirror-fix 5.3: the pause message sits in the status dock below the work area; the manual pause card is a labelled region, not a modal dialog.
// lean-skeleton 7.3 removed the tracking-loss banner with the camera, so the section describes the manual pause only.
describe('theme.md "Paused state" matches the dock and the pause card', () => {
  it('describes the compact region card for a manual pause in the dock below the work area, never as a mistake', () => {
    expect(paused).toMatch(/status dock[\s\S]*below the work area/i);
    expect(paused).toMatch(/manual pause[\s\S]*role="region"[\s\S]*not a modal dialog/i);
    expect(paused).toMatch(/no `--danger` colour/);
  });

  it('no longer describes a tracking-loss banner or calibration, and the other sections still hold', () => {
    expect(theme).toMatch(/## Buttons and focus/);
    expect(theme).toMatch(/## Home/);
    expect(theme).not.toMatch(/non-modal banner|tracking loss|## Calibration/i);
  });
});

describe('the READMEs', () => {
  it('the abacus README says the skeleton supports `demo` (S5 built) and no longer says the home page lists abacus as failed', () => {
    const readme = read('apps/abacus/README.md');
    const row = readme.split('\n').find((l) => l.startsWith('| S5 |')) ?? '';
    expect(row).toMatch(/built/);
    expect(row).not.toMatch(/\*\*missing\*\*/);
    expect(readme).not.toMatch(/lists Phantom Abacus under "Apps that could not be loaded"/);
  });

  it('say "practice companion" in the places they always did', () => {
    for (const p of ['README.md', 'apps/abacus/README.md']) expect(read(p), p).toMatch(/practice companion/i);
  });

  it('do not quote the old home-card descriptions, which said the disclaimer inside the description', () => {
    const all = ['README.md', 'apps/abacus/README.md'].map(read).join('\n');
    for (const old of ['calculate in your head. A practice companion']) expect(all).not.toContain(old);
  });
});
