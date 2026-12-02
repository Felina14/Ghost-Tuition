// The "How <coach> knows this" line, from the manifest's `sources` (the sources manifest field). Generic: the words come from the manifest and the coach's name only.
// The pure part builds the pieces of the line; the DOM part draws them with text nodes and links, never innerHTML. It reports what the manifest says and nothing
// else: it never claims a review that the manifest does not state.
import type { LessonManifest, SourceEntry } from '../types/lesson';
import { h } from '../ui/dom';

/** The heading of the line, for a coach name: "How Bones knows this". */
export function sourcesHeading(coachName: string): string {
  return `How ${coachName} knows this`;
}

/** Said after a link, so a screen reader is told that it leaves the page in a new tab. */
export const OPENS_IN_NEW_TAB = ' (opens in a new tab)';

/** One source, in the order it is read: the author (if any) before the title, then publisher and year (only those given) in brackets. */
export interface SourcePiece {
  readonly before: string;
  readonly title: string;
  /** The address, only for an `https:` url. Anything else is never a link. */
  readonly href: string | null;
  readonly after: string;
}

/** "Author, Title (Publisher, Year)" in pieces, using only the fields given. */
export function sourcePiece(e: SourceEntry): SourcePiece {
  const before = e.author !== undefined ? `${e.author}, ` : '';
  const extra = [e.publisher, e.year].filter((x): x is string => x !== undefined);
  const after = extra.length > 0 ? ` (${extra.join(', ')})` : '';
  const href = e.url !== undefined && /^https:\/\//i.test(e.url) ? e.url : null;
  return { before, title: e.title, href, after };
}

/** The pieces of the line, or null when the manifest has no sources (then there is no line). */
export function sourcesLine(m: Pick<LessonManifest, 'sources'>): readonly SourcePiece[] | null {
  const list = m.sources ?? [];
  return list.length === 0 ? null : list.map(sourcePiece);
}

/** The whole line as plain text, as it reads: "How Bones knows this: A, B (C, D); E." */
export function sourcesText(m: Pick<LessonManifest, 'sources'>, coachName: string): string | null {
  const pieces = sourcesLine(m);
  if (pieces === null) return null;
  return `${sourcesHeading(coachName)}: ${pieces.map((p) => `${p.before}${p.title}${p.after}`).join('; ')}.`;
}

/** The line as a paragraph: the heading in bold, then each source, its title a link (new tab, no referrer) where it has an https address. Null without sources. */
export function renderSourcesLine(doc: Document, m: Pick<LessonManifest, 'sources'>, coachName: string): HTMLParagraphElement | null {
  const pieces = sourcesLine(m);
  if (pieces === null) return null;
  const p = h(doc, 'p', 'bones-sources bones-note');
  p.append(h(doc, 'strong', 'bones-sources-heading', `${sourcesHeading(coachName)}:`), doc.createTextNode(' '));
  pieces.forEach((piece, i) => {
    if (i > 0) p.append(doc.createTextNode('; '));
    if (piece.before !== '') p.append(doc.createTextNode(piece.before));
    if (piece.href !== null) {
      const a = h(doc, 'a', 'bones-sources-link', piece.title);
      a.href = piece.href;
      a.target = '_blank';
      a.rel = 'noopener noreferrer';
      a.append(h(doc, 'span', 'bones-sr-only', OPENS_IN_NEW_TAB));
      p.append(a);
    } else p.append(doc.createTextNode(piece.title));
    if (piece.after !== '') p.append(doc.createTextNode(piece.after));
  });
  p.append(doc.createTextNode('.'));
  return p;
}
