import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';

// first-run-fixes task 8.6: the written rules and READMEs agree with what the first-run fixes built.

const root = join(import.meta.dirname, '..');
const read = (p: string): string => readFileSync(join(root, p), 'utf8');
const theme = read('.kiro/steering/theme.md');
const paused = theme.slice(theme.indexOf('## Paused state'), theme.indexOf('## Buttons and focus'));

// camera-mirror-fix 5.3: both messages moved into the status dock below the work area; the manual pause card is a labelled region, not a modal dialog.
describe('theme.md "Paused state" matches the dock, the pause card and the banner', () => {
  it('describes the compact region card for a manual pause only, and the banner for a tracking loss, both in the dock below the work area', () => {
    expect(paused).toMatch(/status dock[\s\S]*below the work area/i);
    expect(paused).toMatch(/manual pause[\s\S]*role="region"[\s\S]*not a modal dialog/i);
    expect(paused).toMatch(/tracking loss[\s\S]*compact, non-modal banner in the dock/i);
    expect(paused).toMatch(/role="status"[\s\S]*aria-live="polite"[\s\S]*takes no focus/);
    expect(paused).toMatch(/no `--danger` colour/);
  });

  it('is the only steering text that talks about the banner, and the other sections still hold', () => {
    expect(theme).toMatch(/## Buttons and focus/);
    expect(theme).toMatch(/## Home/);
    expect(theme.match(/non-modal banner/g)).toHaveLength(1);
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

  it('say "practice companion" in the places they always did, and Bones Sign still says Deaf teachers and that it checks single signs', () => {
    for (const p of ['README.md', 'apps/abacus/README.md', 'apps/braille/README.md', 'apps/ghostwriter/README.md', 'apps/sign/README.md']) expect(read(p), p).toMatch(/practice companion/i);
    const sign = read('apps/sign/README.md');
    expect(sign).toMatch(/practice companion, not a replacement for Deaf teachers/);
    expect(sign).toMatch(/checks single signs/i);
    expect(read('README.md')).toMatch(/practice companion, not a replacement for Deaf teachers/);
  });

  it('do not quote the old home-card descriptions, which said the disclaimer inside the description', () => {
    const all = ['README.md', 'apps/abacus/README.md', 'apps/braille/README.md', 'apps/ghostwriter/README.md', 'apps/sign/README.md'].map(read).join('\n');
    for (const old of ['calculate in your head. A practice companion', 'It checks single signs only.', 'say them back to a friendly ghost. A practice companion', 'not reading by touch. A practice companion']) expect(all).not.toContain(old);
  });
});
