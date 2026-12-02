// S18: the content of the sources, SOURCES.md and the README (abacus-solver task 10.4, Req 7.8, 7.9, 8.1 to 8.6, 10.12). Plain file reads, plus the manifest parser
// the Skeleton uses, and the solver for the README's worked examples. No camera, network or AWS.
import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { parseManifest, printManifest } from '../../../skeleton/index';
import { solve } from '../solver';
import type { Operator } from '../types';

const read = (f: string): string => readFileSync(new URL(`../${f}`, import.meta.url), 'utf8');
const lessonText = read('lesson.json');
const lesson = JSON.parse(lessonText) as { sources?: unknown };
const sourcesMd = read('SOURCES.md');
const readme = read('README.md');

/** The one web address the brief gives, for Kojima's book. No other address may appear for these sources. */
const KOJIMA_URL = 'https://archive.org/details/japaneseabacus00taka';
/** Exactly the four sources of the brief, as design.md "Source data" writes them. */
const EXPECTED = [
  { title: 'The Japanese Abacus: Its Use and Theory', author: 'Takashi Kojima', publisher: 'Charles E. Tuttle', year: '1954', url: KOJIMA_URL },
  { title: 'Abacus: Mystery of the Bead', author: 'Heffelfinger and Flom' },
  { title: 'Soroban', author: 'Wikipedia' },
  { title: 'Complementary numbers (Cognitive Development)', author: 'Donlan and Wu', year: '2017' },
];
const urlsIn = (text: string): string[] => [...text.matchAll(/\bhttps?:\/\/[^\s)>\]"'`]+/g)].map((m) => m[0]);

describe('lesson.json sources (Req 7.8, 7.9)', () => {
  it('lists exactly the four sources of the brief, in order, with no other field', () => {
    expect(lesson.sources).toEqual(EXPECTED);
  });

  it('passes the Skeleton manifest parser, which keeps the sources unchanged and round trips them', () => {
    const r = parseManifest(lessonText, { recordingPaths: new Set<string>() });
    if (!r.ok) throw new Error(JSON.stringify(r.errors));
    expect(r.manifest.sources).toEqual(EXPECTED);
    const again = parseManifest(printManifest(r.manifest), { recordingPaths: new Set<string>() });
    expect(again.ok && again.manifest.sources).toEqual(EXPECTED);
  });
});

describe('every address for these sources is the one the brief gives (Req 7.9)', () => {
  for (const [name, text] of [['lesson.json', lessonText], ['SOURCES.md', sourcesMd], ['README.md', readme]] as const) {
    it(`${name} has no other web address`, () => {
      for (const u of urlsIn(text)) expect(u, name).toBe(KOJIMA_URL);
    });
  }

  it('adds no ISBN, DOI or page number', () => {
    for (const text of [lessonText, sourcesMd]) {
      expect(text).not.toMatch(/ISBN[\s:]*[\d-]{6,}/i);
      expect(text).not.toMatch(/\b10\.\d{4,}\//); // a DOI
      expect(text).not.toMatch(/\bpp?\.\s*\d/); // "p. 12", "pp. 3-4"
    }
  });
});

describe('SOURCES.md (Req 8.1 to 8.3)', () => {
  it('lists the four sources with the details the brief gives', () => {
    for (const s of ['Takashi Kojima', 'The Japanese Abacus: Its Use and Theory', 'Charles E. Tuttle', '1954', 'Heffelfinger and Flom', 'Abacus: Mystery of the Bead', 'Wikipedia', '"Soroban"', 'Donlan and Wu', '2017', 'Cognitive Development', 'complementary numbers']) {
      expect(sourcesMd, s).toContain(s);
    }
  });

  it('marks what is unknown as "to confirm with teacher", including which source supports which rule', () => {
    expect(sourcesMd).toContain('to confirm with teacher');
    expect(sourcesMd).toMatch(/Which source supports which method rule[^\n]*to confirm with teacher/);
    expect(sourcesMd).toMatch(/article title[^\n]*to confirm with teacher/i);
  });

  it('says it is a practice companion, gives the scope, and claims no review', () => {
    expect(sourcesMd).toMatch(/practice companion, not a replacement for a soroban teacher/);
    expect(sourcesMd).toMatch(/0 to 999, on 3 active rods/);
    expect(sourcesMd).toContain('Reviewed by a soroban teacher: pending');
    expect(sourcesMd).not.toMatch(/reviewed by a soroban teacher: (yes|done|reviewed)/i);
  });
});

describe('README.md (Req 1.7, 8.4 to 8.6)', () => {
  it('has the review line, the scope line, the link to SOURCES.md and the practice-companion statement', () => {
    expect(readme).toContain('Reviewed by a soroban teacher: pending');
    expect(readme).toMatch(/0 to 999, on 3 active rods/);
    expect(readme).toContain('](SOURCES.md)');
    expect(readme).toMatch(/practice companion, not a replacement for a teacher/);
  });

  it('says the learner is judged by the final value, and lists the honest limits', () => {
    expect(readme).toMatch(/judged by the final value/i);
    expect(readme).toMatch(/order of moves within a rod/i);
    expect(readme).toMatch(/digit arithmetic, not checked by a teacher/i);
    expect(readme).toMatch(/No negative numbers and no sums above 999/);
  });

  it('gives one worked example per method and operator, and each is the method the solver uses', () => {
    const rows = [...readme.matchAll(/^\| (direct|five-complement|ten-complement|combined) \|[^|]*\| (\d+) \+ (\d+) \| (\d+) - (\d+) \|$/gm)];
    expect(rows.map((r) => r[1])).toEqual(['direct', 'five-complement', 'ten-complement', 'combined']);
    for (const r of rows) {
      const method = r[1];
      for (const [a, op, b] of [[r[2], '+', r[3]], [r[4], '-', r[5]]] as [string, Operator, string][]) {
        const res = solve({ start: Number(a), operator: op, operand: Number(b) });
        expect(res.ok, `${a} ${op} ${b}`).toBe(true);
        if (res.ok) expect(res.methods, `${a} ${op} ${b}`).toEqual([method]);
      }
    }
  });

  it('says how to ask a sum: typed, spoken and with the keyboard', () => {
    expect(readme).toMatch(/\*\*Typed:\*\*/);
    expect(readme).toMatch(/\*\*Spoken:\*\*/);
    expect(readme).toMatch(/\*\*Keyboard only:\*\*/);
  });
});
