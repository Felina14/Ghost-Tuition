import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { collectStats } from '../../../scripts/stats.mjs';

// The READMEs tell the truth (app-braille task 12.1, 12.2; Req 4.1, 9.5, 16.1, 16.2, 17.10, 18.1 to 18.5). Claims that need a person stay marked (needs human).

const root = new URL('../../../', import.meta.url).pathname;
const read = (p: string): string => readFileSync(`${root}${p}`, 'utf8');
const readme = read('apps/braille/README.md');
const rootReadme = read('README.md');

describe('apps/braille/README.md (Req 18.1 to 18.5)', () => {
  it('says it is a practice companion and not a replacement for a teacher, and that it teaches the code and writing, not reading by touch', () => {
    expect(readme).toContain('Air Braille is a practice companion, not a replacement for a teacher.');
    expect(readme).toMatch(/not reading by touch/);
  });

  it('says what it teaches: the six-dot code and the 26 uncontracted English letters in three Levels', () => {
    expect(readme).toMatch(/26 letters of \*\*uncontracted English Braille\*\*/);
    for (const level of ['a to j', 'k to t', 'u to z']) expect(readme).toContain(level);
  });

  it('says what it does not teach, and does not claim to certify or to read paper Braille', () => {
    for (const t of ['reading Braille by touch', 'numbers, capital signs, punctuation, contractions or grade 2', 'does not certify Braille skill', 'does not recognise Braille written on paper']) expect(readme, t).toContain(t);
  });

  it('lists the honest limits of Requirement 18.2', () => {
    for (const t of ['six-dot code and the 26 uncontracted English letters', 'Perkins finger pattern', 'lighting, camera angle and hand size', 'unreliable', 'not been reviewed by a Braille teacher']) expect(readme, t).toContain(t);
  });

  it('gives the Perkins finger map and the key map, dot by dot', () => {
    const rows = [
      ['1', 'left index finger', 'F'], ['2', 'left middle finger', 'D'], ['3', 'left ring finger', 'S'],
      ['4', 'right index finger', 'J'], ['5', 'right middle finger', 'K'], ['6', 'right ring finger', 'L'],
    ];
    for (const [dot, finger, key] of rows) expect(readme).toContain(`| ${dot} | ${finger} | \`${key}\` |`);
  });

  it('lists the keys of Requirement 9.5, and says honestly what Esc does', () => {
    for (const k of ['`R`', '`H`', '`Space` or `Enter`', '`Esc`', '`F` `D` `S` `J` `K` `L`']) expect(readme, k).toContain(k);
    expect(readme).toMatch(/`Esc` resumes a pause card but does not start a pause/);
  });

  it('describes the dot pad, the read quiz, the privacy of the camera and that the App holds no secret', () => {
    expect(readme).toMatch(/six large on-screen buttons/i);
    expect(readme).toMatch(/## The read quiz/);
    expect(readme).toMatch(/never\*\* a mistake/);
    expect(readme).toMatch(/camera picture and the hand landmarks stay in the browser/);
    expect(readme).toMatch(/holds none/);
    expect(readme).toMatch(/creates no AWS resource, and nothing has been deployed/);
  });

  it('explains how to run a practice-test session with ?test=1 and how to record the input in the file name', () => {
    expect(readme).toContain('?test=1');
    for (const input of ['In the air', 'On the keys', 'On the dots', 'Read mode']) expect(readme, input).toContain(input);
    expect(readme).toContain('Download CSV');
    expect(readme).toContain('Download JSON');
    for (const name of ['-air.csv', '-keys.csv', '-dots.csv', '-voice.csv', '-typed.csv']) expect(readme, name).toContain(name);
    expect(readme).toMatch(/two rows with the same item id/);
  });

  it('claims no measured accuracy: every results cell is "(needs human)", and no percentage is claimed', () => {
    const rows = readme.split('\n').filter((l) => /^\| (air|keys|dots|read, voice|read, typed) \|/.test(l));
    expect(rows).toHaveLength(6);
    for (const r of rows) expect(r.split('|').slice(3, -1).every((c) => c.trim() === '(needs human)'), r).toBe(true);
    expect(readme).toContain('None have been measured yet.');
    expect(readme).not.toMatch(/\d+(\.\d+)?\s*%\s*(accurate|accuracy)/i);
  });

  it('marks every human check (needs human) and names its task', () => {
    expect(readme).toContain('## Open for a human (needs human)');
    for (const t of ['13.4', '13.5', '13.6', '13.7', '13.8', '13.9', '8.5', '9.6', '13.10']) expect(readme, t).toContain(`task ${t}`);
  });

  it('names the Skeleton additions G1 to G7', () => {
    for (const g of ['G1', 'G2', 'G3', 'G4', 'G5', 'G6', 'G7']) expect(readme, g).toContain(`| ${g} |`);
  });

  it('lists the gaps against the requirements instead of hiding them', () => {
    expect(readme).toContain('## Known gaps against the requirements');
    expect(readme).toMatch(/no separate help control in the top bar/);
    expect(readme).toMatch(/does not start by itself from a key/);
  });

  it('holds no secret or credential', () => {
    const secret = new RegExp(['AK' + 'IA[0-9A-Z]{16}', 'aws_' + 'secret_access_key', '-----BEGIN [A-Z ]*' + 'PRIVATE KEY-----'].join('|'), 'i');
    expect(readme).not.toMatch(secret);
    expect(rootReadme).not.toMatch(secret);
  });

  it('agrees with the manifest: the card text says practice companion and not reading by touch', () => {
    const manifest = read('apps/braille/lesson.json');
    expect(manifest).toContain('A practice companion, not a replacement for teachers.'); // the first lesson note, shown once on the card
    expect(manifest).toContain('not reading by touch');
  });
});

describe('the root README and the stats (Req 1.1)', () => {
  it('counts the App in its table with the same number as the stats script, and links the App README', () => {
    const rows = collectStats(root) as { name: string; lines: number }[];
    const braille = rows.find((r) => r.name === 'apps/braille');
    const skeleton = rows.find((r) => r.name === 'skeleton');
    expect(braille?.lines).toBeGreaterThan(0);
    expect(rootReadme).toContain(`| \`apps/braille\` | ${braille?.lines} |`);
    expect(rootReadme).toContain(`| \`skeleton\` | ${skeleton?.lines} |`);
    expect(rootReadme).toContain('(apps/braille/README.md)');
  });

  it('keeps the App small against the template: well under the size of /skeleton, and in the same range as the other deep Apps', () => {
    const rows = collectStats(root) as { name: string; lines: number }[];
    const lines = (n: string): number => rows.find((r) => r.name === n)?.lines ?? 0;
    expect(lines('apps/braille')).toBeLessThan(lines('skeleton') / 5);
    for (const other of ['apps/abacus', 'apps/ghostwriter', 'apps/sign']) expect(lines('apps/braille')).toBeLessThan(2 * lines(other));
  });

  it('describes Air Braille without claiming a measured accuracy, a teacher review or reading by touch', () => {
    const para = rootReadme.split('\n').find((l) => l.includes('**Air Braille**')) ?? '';
    expect(para).toContain('practice companion, not a replacement for a teacher');
    expect(para).toContain('no accuracy has been measured yet');
    expect(para).toContain('does not teach reading by touch');
    expect(para).not.toMatch(/\d\s*%/);
  });

  it('lists the Air Braille checks that still need a person', () => {
    expect(rootReadme).toContain('**Not yet checked by a person: Air Braille**');
    for (const t of ['13.4', '13.5', '13.6', '13.7', '8.5', '9.6', '13.10']) expect(rootReadme, t).toContain(`task ${t}`);
  });
});
