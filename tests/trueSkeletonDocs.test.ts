// true-skeleton P101 (task 8.2.1, Req 7.1 to 7.5): the four docs state the rule, name `mountWork`, list no moved module as in /skeleton, and give the sizes
// task 9 measured, each with how it was measured.
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';

const root = join(import.meta.dirname, '..');
const DOCS = ['README.md', '.kiro/steering/structure.md', '.kiro/steering/skeleton-boundary.md', '.kiro/steering/product.md'];
const read = (p: string): string => readFileSync(join(root, p), 'utf8');
const RULE = '`/skeleton` holds only what both apps use, and nothing in it knows a rod, a bead, a sum, a lane, a photo or a sticker.';
/** Modules that left the Skeleton in tasks 1, 2 and 4, as a path under skeleton/. */
const MOVED = [
  'skeleton/board', 'skeleton/prompt', 'skeleton/fx', 'skeleton/stillImage', 'skeleton/mediapipe', 'skeleton/stage/lookLayout', 'skeleton/stage/playfield',
  'skeleton/strokes/touchCanvas', 'skeleton/strokes/strokeControls', 'skeleton/ui/components/valueReadout', 'skeleton/ui/components/popBanner', 'skeleton/demo/handOverlay',
  'skeleton/shell/styleguide',
];

describe('P101: the docs state the rule and the new layout', () => {
  for (const doc of DOCS) {
    it(`${doc} has the rule sentence and mountWork, and lists no moved module as in /skeleton`, () => {
      const text = read(doc);
      expect(text).toContain(RULE);
      expect(text).toContain('mountWork');
      for (const m of MOVED) expect(text, m).not.toContain(m);
    });

    it(`${doc} gives the 4 Dec 2026 numbers, each with how it was measured, and no placeholder is left`, () => {
      const text = read(doc);
      expect(text).not.toContain('to be measured in task 9');
      expect(text).not.toContain('Sizes after the true-skeleton move');
      if (doc === 'README.md') {
        for (const part of ['non-blank, non-comment code lines, tests excluded, measured with npm run stats -- --code, 4 Dec 2026', '11,062', '4,340', '3,910', '655', '2,758 tests', '539,133 bytes across 7 files']) expect(text, part).toContain(part);
        return;
      }
      const lines = text.split('\n').filter((l) => l.includes('Sizes (measured 4 Dec 2026)'));
      expect(lines).toHaveLength(1);
      const line = lines[0] as string;
      for (const part of ['node scripts/stats.mjs --code', 'non-blank, non-comment', '11,062', '4,340', '3,910', '655', '2,758 tests', 'sum of the `dist/` file sizes', '539,133 bytes across 7 files']) {
        expect(line, part).toContain(part);
      }
    });
  }

  it('the module list of structure.md names no moved folder in /skeleton', () => {
    const line = read('.kiro/steering/structure.md').split('\n').find((l) => l.startsWith('Modules (specs may refine)')) ?? '';
    expect(line).not.toBe('');
    for (const folder of ['`board/`', '`prompt/`', '`fx/`', '`mediapipe/`', '`stillImage/`', 'styleguide']) expect(line, folder).not.toContain(folder);
  });

  it('README and structure.md list the folders the abacus and Photo Run now own', () => {
    for (const doc of ['README.md', '.kiro/steering/structure.md']) {
      const text = read(doc);
      for (const part of ['work/', 'board/', 'strokes/', 'prompt/', 'fx/', 'cutout/', 'mediapipe/', 'stillImage/', 'play/']) expect(text, `${doc}: ${part}`).toContain(part);
    }
  });

  it('theme.md has no styleguide section, since the route is gone', () => {
    expect(read('.kiro/steering/theme.md')).not.toMatch(/styleguide/i);
  });
});
