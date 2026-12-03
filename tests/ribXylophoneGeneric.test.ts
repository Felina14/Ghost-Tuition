// @vitest-environment jsdom
// P121, unchanged-screen part (rib-xylophone task 3): the two apps ask for none of the new options, so their screens keep the tilt pose, the Check action
// and the bubble's replay button. The new options themselves are tested on a generic fixture in skeleton/shell/lessonReplay.test.ts.
import { readFileSync, readdirSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { mountLookScreen } from './fixtures/lookScreen';

const root = join(import.meta.dirname, '..');
const sources = (dir: string): string[] =>
  readdirSync(join(root, dir)).flatMap((n) => {
    const rel = `${dir}/${n}`;
    return statSync(join(root, rel)).isDirectory() ? (n === 'tests' || n === 'node_modules' ? [] : sources(rel)) : /\.(ts|tsx)$/.test(n) && !/\.test\./.test(n) ? [rel] : [];
  });

afterEach(() => {
  document.body.innerHTML = '';
  vi.restoreAllMocks();
});

describe('P121: the two apps are unchanged', () => {
  it('neither app asks for the replay action, the rattle pose or a tone', () => {
    for (const file of [...sources('apps/abacus'), ...sources('apps/run')]) {
      const text = readFileSync(join(root, file), 'utf8');
      expect(text, file).not.toMatch(/replay-demo|mistakePose|\.tone\(/);
    }
  });

  it('the abacus screen keeps the Check action, the replay button on the bubble and the tilt pose after a mistake', () => {
    vi.useFakeTimers();
    try {
      const s = mountLookScreen();
      s.frames(40);
      expect(s.check().dataset['action']).toBe('check');
      expect(s.q('.bones-replay')).not.toBeNull();
      s.key('Enter'); // the board shows 0, the item asks for 2: a mistake
      s.frames(2);
      expect(s.teacher().classList.contains('bones-pose--tilt')).toBe(true);
      expect(s.teacher().classList.contains('bones-pose--rattle')).toBe(false);
      s.mounted.unmount();
    } finally {
      vi.useRealTimers();
    }
  });
});
