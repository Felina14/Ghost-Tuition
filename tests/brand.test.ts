import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { HOME_SUBLINE } from '../brand';
import { discoverRegistry } from '../skeleton/shell/discovery';

const root = join(import.meta.dirname, '..');

// lean-ui Req 1.10: the host's hero sentence names only the Apps that are on the Hub.
describe('brand.ts: the hero sentence', () => {
  it('is the two-App sentence', () => {
    expect(HOME_SUBLINE).toBe('Abacus and Photo Run, taught by Bones, for anyone your hands can learn.');
  });

  it('names the visible Apps and no hidden one, read from the real manifests', () => {
    const reg = discoverRegistry();
    const visible = reg.apps.filter((a) => a.manifest.hidden !== true);
    expect(visible.map((a) => a.id)).toEqual(['abacus', 'run']);
    expect(HOME_SUBLINE).toMatch(/\bAbacus\b/);
    expect(HOME_SUBLINE).toMatch(/\bPhoto Run\b/);
    for (const a of reg.apps.filter((x) => x.manifest.hidden === true)) {
      expect(HOME_SUBLINE.toLowerCase(), a.id).not.toContain(a.title.toLowerCase());
      expect(HOME_SUBLINE, a.id).not.toMatch(new RegExp(`\\b${a.id}\\b`, 'i'));
    }
    expect(HOME_SUBLINE).not.toMatch(/\b(sign|writing|braille)\b/i);
  });

  it('is the same story in the page description and the README opening line', () => {
    const html = readFileSync(join(root, 'index.html'), 'utf8');
    expect(html).toContain('Abacus and Photo Run, taught by Bones.');
    expect(html).not.toMatch(/Abacus, sign|sign, writing|Braille, taught/);
    const readme = readFileSync(join(root, 'README.md'), 'utf8');
    expect(readme.split('\n')[2]).toContain('Abacus and Photo Run, taught by Bones, for anyone your hands can learn.');
  });

  it('keeps the practice-companion statements: the README, and the Bones Sign README says it is experimental first', () => {
    expect(readFileSync(join(root, 'README.md'), 'utf8')).toMatch(/not a replacement for human teachers/i);
    const sign = readFileSync(join(root, 'apps/sign/README.md'), 'utf8');
    expect(sign.split('\n')[0]).toBe('Experimental: hidden from the hub and not part of the current release.');
    expect(sign).toMatch(/practice companion, not a replacement for Deaf teachers/);
    expect(readFileSync(join(root, 'apps/sign/lesson.json'), 'utf8')).toMatch(/"hidden":\s*true/);
  });
});
