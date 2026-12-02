import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';

// P1 (screens-look): theme.md has a "Look bar" section with the seven rules, its numbers, and the lines it overrides.
const theme = readFileSync(new URL('../.kiro/steering/theme.md', import.meta.url), 'utf8');
const start = theme.indexOf('\n## Look bar');
const section = start === -1 ? '' : theme.slice(start, theme.indexOf('\n## ', start + 5));

describe('theme.md "Look bar" (screens-look P1)', () => {
  it('has the section', () => {
    expect(start).toBeGreaterThan(-1);
  });

  it.each([
    'fills at least 55% of the screen',
    'at most 25 words outside Bones\'s speech bubble',
    'No bordered grey panel around the work object',
    'visible and audible response within 100 ms',
    'dimmer shade of its colour, never grey',
    'Disclaimers, key lists and sources live in the info sheet',
    'Nothing scrolls at 1280x720 or on a phone',
  ])('states the rule: %s', (rule) => {
    expect(section).toContain(rule);
  });

  it('says it wins and names the overridden lines', () => {
    expect(section).toContain('wins over older lines');
    for (const name of ['four-door Hub', 'Make your own lesson', 'hero paragraph', 'one-footer-disclaimer', 'at most two large buttons', 'Bones shows you']) {
      expect(section).toContain(name);
    }
  });

  it('the older conflicting lines were edited, not left standing', () => {
    expect(theme).not.toContain('A fifth, visually distinct');
    expect(theme).not.toContain('four glowing doors');
    expect(theme).not.toContain('a single short footer line');
  });

  it('keeps the other steering files untouched in name', () => {
    expect(theme.startsWith('# Theme')).toBe(true);
  });
});
