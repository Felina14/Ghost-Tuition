// The recap generator (design.md "Recap", Req 10). Pure: it reads only the Session_Recap (labels and counts), never a Transcript, stroke,
// landmark, clock, random source or network. It builds the deterministic Chant, the offline fallback, and asks the Skeleton for a rhyme
// from the same labels (`creativeStyle: 'rhyme'`) and for a beat (`beatBpm`). The Chant uses only the session's labels and the fixed words of
// CHANT_VOCABULARY (Req 10.3). The fixed lines have no apostrophes or hyphens, so every word in them is one token for the tokenizer below.
import { MAX_RECAP_CHARS } from '../../skeleton/index';
import type { RecapGenerator, RecapRequest, SessionRecap } from '../../skeleton/index';
import { BEAT_BPM, CHANT_LABEL_MAX_CHARS, MAX_CHANT_LABELS } from './constants';

/** What the generator returns. `beatBpm` is added to the Skeleton's RecapRequest by task 8.1 (G3). */
export type GhostRecapRequest = RecapRequest & { readonly beatBpm: number };

/** The fixed lines. `{w}` is where a label goes. */
export const CHANT_LINES = {
  opening: 'Ghost, ghost, boo boo boo, we wrote some words, me and you!',
  openingTry: 'Ghost, ghost, boo boo boo, we tried some words, me and you!',
  /** One per learned label, in order, round and round. */
  word: ['I wrote {w} and it was true!', 'Look at {w}, I wrote it too!', 'Hip hip hooray for {w}!', '{w}, {w}, just for you!'],
  /** One per label still to practise, in order, round and round. */
  tryAgain: ['We tried {w}, let us try again!', 'Come back and write {w} with me!'],
  closing: 'Hooray, hooray, we are through!',
  /** Said when there is no label at all. */
  greeting: 'Hello from your friendly ghost! Come back and write with me soon!',
} as const;

/** Words as the Chant counts them: runs of letters, combining marks and numbers, lower case. */
export function chantTokens(text: string): string[] {
  return text.normalize('NFC').toLowerCase().match(/[\p{L}\p{M}\p{N}]+/gu) ?? [];
}

/** The words of the fixed lines, sorted. A test checks that this is CHANT_VOCABULARY. */
export function fixedVocabulary(): string[] {
  const lines = [CHANT_LINES.opening, CHANT_LINES.openingTry, ...CHANT_LINES.word, ...CHANT_LINES.tryAgain, CHANT_LINES.closing, CHANT_LINES.greeting];
  const words = new Set(lines.flatMap((l) => chantTokens(l.split('{w}').join(' '))));
  return [...words].sort();
}

/**
 * A label as the Chant names it: white space collapsed and trimmed. A label longer than CHANT_LABEL_MAX_CHARS keeps its leading whole
 * words that fit; if the first word alone does not fit, the label is left out (empty text). It is never cut inside a word.
 */
export function shownLabel(label: string): string {
  const words = String(label).split(/\s+/u).filter((w) => w.length > 0);
  const kept: string[] = [];
  for (const w of words) {
    const next = [...kept, w].join(' ');
    if (Array.from(next).length > CHANT_LABEL_MAX_CHARS) break;
    kept.push(w);
  }
  return kept.join(' ');
}

/** The labels the Chant may name: learned ones first (at most MAX_CHANT_LABELS), then, with the room left, ones to practise. */
export function chantLabels(recap: SessionRecap): { readonly learned: readonly string[]; readonly practise: readonly string[] } {
  const clean = (labels: readonly string[]): string[] => labels.map(shownLabel).filter((l) => l.length > 0);
  const learned = clean(recap.learned).slice(0, MAX_CHANT_LABELS);
  const practise = clean(recap.practise).slice(0, MAX_CHANT_LABELS - learned.length);
  return { learned, practise };
}

const fill = (line: string, label: string): string => line.split('{w}').join(label);

/**
 * The Chant: an opening line, one rhyme line per learned label, one "let us try again" line per label to practise, and a closing line.
 * With nothing learned it is a kind "we tried" Chant from the practise labels. With no label it is a fixed greeting. Lines are added while
 * the text stays within MAX_RECAP_CHARS; the closing line is always kept.
 */
export function chant(recap: SessionRecap): string {
  const { learned, practise } = chantLabels(recap);
  if (learned.length === 0 && practise.length === 0) return CHANT_LINES.greeting;
  const lines: string[] = [learned.length > 0 ? CHANT_LINES.opening : CHANT_LINES.openingTry];
  const body = [
    ...learned.map((l, i) => fill(CHANT_LINES.word[i % CHANT_LINES.word.length] as string, l)),
    ...practise.map((l, i) => fill(CHANT_LINES.tryAgain[i % CHANT_LINES.tryAgain.length] as string, l)),
  ];
  for (const line of body) {
    if ([...lines, line, CHANT_LINES.closing].join(' ').length > MAX_RECAP_CHARS) break;
    lines.push(line);
  }
  lines.push(CHANT_LINES.closing);
  return lines.join(' ');
}

export const recapGenerator: (recap: SessionRecap) => GhostRecapRequest = (recap) => ({
  plainText: chant(recap),
  creativeStyle: 'rhyme',
  beatBpm: BEAT_BPM,
});

// The generator is a RecapGenerator: its return type only adds a field.
const _check: RecapGenerator = recapGenerator;
void _check;
