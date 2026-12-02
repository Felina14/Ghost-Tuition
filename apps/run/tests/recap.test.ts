import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import { MAX_RECAP_CHARS } from '../../../skeleton/index';
import type { SessionRecap } from '../../../skeleton/index';
import { recapGenerator, recapText } from '../recap';

const recap = (over: Partial<SessionRecap> = {}): SessionRecap => ({ lessonId: 'run', coach: 'bones', learned: [], practise: [], totals: { attempts: 0, mistakes: 0 }, ...over });

describe('Photo Run recap (task 8.2, Req 5.6)', () => {
  it('names the runs finished and the runs to try again, with why, from the fixed codes', () => {
    const r = recap({
      learned: ['Run 1', 'Run 2'],
      practise: ['Run 3', 'Run 4'],
      practiseDetail: [{ label: 'Run 3', codes: ['run-no-lives'] }, { label: 'Run 4', codes: ['run-too-many-hits', 'run-no-lives'] }],
      totals: { attempts: 6, mistakes: 3 },
    });
    expect(recapText(r)).toBe('You finished Run 1 and Run 2. Bones says well done! Runs to try again: Run 3 (you ran out of lives) and Run 4 (a few monsters got you). You made 6 runs.');
  });

  it('has a kind line when nothing was finished, and no "try again" part when nothing needs it', () => {
    expect(recapText(recap())).toBe('You gave Photo Run a good try today. You made no runs.');
    expect(recapText(recap({ learned: ['Run 1'], totals: { attempts: 1, mistakes: 0 } }))).toBe('You finished Run 1. Bones says well done! You made 1 run.');
  });

  it('names a run to try again with no reason when its code is unknown', () => {
    expect(recapText(recap({ practise: ['Run 2'], practiseDetail: [{ label: 'Run 2', codes: ['other'] }], totals: { attempts: 1, mistakes: 1 } }))).toContain('Runs to try again: Run 2.');
  });

  it('asks only for plain text (no creative text leaves the browser), never longer than the limit, and is deterministic', () => {
    const label = fc.string({ minLength: 1, maxLength: 60 });
    fc.assert(
      fc.property(fc.array(label, { maxLength: 30 }), fc.array(label, { maxLength: 30 }), fc.nat(), fc.nat(), (learned, practise, attempts, mistakes) => {
        const r = recap({ learned, practise, totals: { attempts, mistakes } });
        const out = recapGenerator(r);
        expect(Object.keys(out)).toEqual(['plainText']);
        expect(Array.from(out.plainText).length).toBeLessThanOrEqual(MAX_RECAP_CHARS);
        expect(out.plainText.length).toBeGreaterThan(0);
        expect(recapGenerator(r)).toEqual(out);
      }),
    );
  });

  it('is registered as the app\'s recap generator, and reads no clock, random, picture or network', () => {
    const index = readFileSync(join(process.cwd(), 'apps/run/index.ts'), 'utf8');
    expect(index).toMatch(/recap:\s*recapGenerator/);
    const code = readFileSync(join(process.cwd(), 'apps/run/recap.ts'), 'utf8').replace(/\/\/.*$/gm, '');
    expect(code).not.toMatch(/\bDate\b|Math\.random|fetch\(|ImageBitmap|document|window/);
  });
});
