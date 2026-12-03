// @vitest-environment jsdom
// S17: the "How <coach> knows this" line (task 9.3, 9.4). Generic fixture sources; no App is named. numRuns comes from the global setup (100).
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { DOMAIN_WORDS, readAppIds } from '../../scripts/check-boundaries.mjs';
import fc from 'fast-check';
import { afterEach, describe, expect, it } from 'vitest';
import type { SourceEntry } from '../types/lesson';
import { OPENS_IN_NEW_TAB, renderSourcesLine, sourcePiece, sourcesHeading, sourcesText } from './sources';

afterEach(() => document.body.replaceChildren());
const draw = (sources: readonly SourceEntry[] | undefined, coach = 'Bones') => {
  const p = renderSourcesLine(document, sources === undefined ? {} : { sources }, coach);
  if (p) document.body.append(p);
  return p;
};

const FOUR: SourceEntry[] = [
  { title: 'A book', author: 'An author', publisher: 'A press', year: '1954', url: 'https://archive.org/details/x' },
  { title: 'A second book', author: 'Two authors' },
  { title: 'An encyclopaedia entry', author: 'An encyclopaedia' },
  { title: 'An article topic (A journal)', author: 'Two researchers', year: '2017' },
];

describe('the sources line (S17, Req 7.6, 7.7)', () => {
  it('names each source in order, by author and title, with publisher and year only where given', () => {
    expect(sourcesText({ sources: FOUR }, 'Bones')).toBe(
      'How Bones knows this: An author, A book (A press, 1954); Two authors, A second book; An encyclopaedia, An encyclopaedia entry; Two researchers, An article topic (A journal) (2017).',
    );
    const p = draw(FOUR);
    expect(p?.textContent).toBe(`How Bones knows this: An author, A book${OPENS_IN_NEW_TAB} (A press, 1954); Two authors, A second book; An encyclopaedia, An encyclopaedia entry; Two researchers, An article topic (A journal) (2017).`);
    expect(p?.querySelector('strong')?.textContent).toBe('How Bones knows this:');
  });

  it('uses the coach name in the heading', () => {
    expect(sourcesHeading('Bones')).toBe('How Bones knows this');
    expect(sourcesHeading('Gus')).toBe('How Gus knows this');
  });

  it('has no line when the manifest has no sources, or an empty list', () => {
    expect(draw(undefined)).toBeNull();
    expect(draw([])).toBeNull();
    expect(sourcesText({}, 'Bones')).toBeNull();
  });

  it('makes a link only for a source with a url: new tab, no referrer, and it says so in words', () => {
    const p = draw(FOUR) as HTMLParagraphElement;
    const links = [...p.querySelectorAll('a')];
    expect(links).toHaveLength(1);
    const a = links[0] as HTMLAnchorElement;
    expect(a.getAttribute('href')).toBe('https://archive.org/details/x');
    expect(a.target).toBe('_blank');
    expect(a.rel).toBe('noopener noreferrer');
    expect(a.textContent).toBe(`A book${OPENS_IN_NEW_TAB}`);
    expect(a.querySelector('.bones-sr-only')?.textContent).toBe(OPENS_IN_NEW_TAB);
  });

  it('never links an address that is not https, even if one reaches it', () => {
    for (const url of ['http://x.org/', 'javascript:alert(1)', 'data:text/html,x', '/relative']) {
      expect(sourcePiece({ title: 't', url }).href).toBeNull();
      expect(draw([{ title: 't', url }])?.querySelector('a')).toBeNull();
    }
  });

  it('shows markup in a title, an author or an address as text, never as elements (text nodes only)', () => {
    const p = draw([{ title: '<img src=x onerror=alert(1)>', author: '<b>bold</b>', note: '<script>x</script>' }]) as HTMLParagraphElement;
    expect(p.querySelector('img, b, script')).toBeNull();
    expect(p.textContent).toContain('<img src=x onerror=alert(1)>');
    expect(p.textContent).toContain('<b>bold</b>');
  });

  it('for any list of sources, names every title once in order, and links exactly the https ones (property)', () => {
    const text = fc.string({ minLength: 1, maxLength: 30 }).filter((s) => s.trim() !== '' && !s.includes(';'));
    const entry = fc.record({ title: text, author: text, publisher: text, year: text, url: fc.constantFrom('https://a.org/x', 'https://b.net/') }, { requiredKeys: ['title'] });
    fc.assert(
      fc.property(fc.array(entry, { minLength: 1, maxLength: 8 }), (sources) => {
        document.body.replaceChildren();
        const p = draw(sources) as HTMLParagraphElement;
        expect(p.querySelectorAll('a')).toHaveLength(sources.filter((s) => s.url !== undefined).length);
        let at = 0;
        const shown = p.textContent ?? '';
        for (const s of sources) {
          const i = shown.indexOf(s.title, at);
          expect(i, s.title).toBeGreaterThanOrEqual(at);
          at = i + s.title.length;
        }
      }),
    );
  });

  it('says nothing about a review the manifest does not state', () => {
    expect(sourcesText({ sources: FOUR }, 'Bones')).not.toMatch(/review|verified|approved|checked by/i);
  });
});

describe('the sources line is generic (S17, Req 7.5, 9.3)', () => {
  it('names no App in the skeleton files this field touches', () => {
    // The domain words and App ids come from the boundary script and the real apps, so this file names none of them; the rest are the removed Apps and a source author.
    const banned = new RegExp([...DOMAIN_WORDS, ...readAppIds(join(import.meta.dirname, '../..')).filter((id) => id.length > 3), 'braille', 'ghostwriter', 'ghost writer', 'bones sign', 'kojima'].map((w) => `\\b${w}(?:e?s)?\\b`).join('|'), 'i');
    const files = ['types/lesson.ts', 'manifest/validate.ts', 'manifest/parse.ts', 'manifest/print.ts', 'shell/sources.ts', 'shell/lessonScreen.ts', 'constants.ts'];
    for (const f of files) {
      const src = readFileSync(join(import.meta.dirname, '..', f), 'utf8');
      expect(src, f).not.toMatch(banned);
    }
  });
});
