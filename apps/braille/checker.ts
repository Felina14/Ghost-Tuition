// The chord Checker and the read quiz Checker (design.md "Chord Checker" and "Read quiz Checker"; Req 6, 7). Pure and deterministic: the same event and Item
// always give the same result. A Transcript is only an input here, and nothing in this file reads a clock, the network or a model.
import { diagnostic, normaliseTranscript } from '../../skeleton/index';
import type { AppEvent, Checker, CheckResult, Item, StepContext, Transcript } from '../../skeleton/index';
import { LETTER_PATTERNS, SPOKEN_FORMS, fromMask, isLetterId, partOf, toMask, type Dot, type LetterId } from './patterns';
import { mistakeHint, type MistakeCode } from './wording';

/** A valid Item target: the letter, and its Letter_Pattern as a mask. */
export interface ChordTarget {
  readonly letter: LetterId;
  readonly mask: number;
}

/**
 * Reads an Item's `target.dots`. Valid only when the Item is one of the 26 letters and `dots` is a list of distinct whole numbers from 1 to 6 that
 * equals that letter's Letter_Pattern. Anything else is null.
 */
export function readTarget(item: Item): ChordTarget | null {
  if (!isLetterId(item.id)) return null;
  const raw = item.target?.['dots'];
  if (!Array.isArray(raw) || raw.length === 0) return null;
  const mask = toMask(raw);
  if (mask === null || fromMask(mask).length !== raw.length) return null; // a repeated dot is not a valid cell
  return mask === LETTER_PATTERNS[item.id] ? { letter: item.id, mask } : null;
}

const text = (dots: readonly number[]): string => dots.join(',');

export interface JudgeOptions {
  /** Mistakes so far in this session, before this attempt. Read only: it only chooses the wording of the hint. */
  readonly sessionMistakes?: number;
}

/**
 * Compares a chord with a Letter_Pattern (Req 6.1 to 6.5). Equal sets are `correct`. A different set is a `mistake` with `dot-missing` (dots lacking, none extra),
 * `dot-extra` (dots added, none lacking) or `dot-wrong` (both), naming the lowest differing dot and its finger. An empty chord, or a target that is not a
 * cell, is `uncertain`: nothing was read, so nothing is a mistake (Req 6.7).
 */
export function judgeChord(target: number, chord: number, options: JudgeOptions = {}): CheckResult {
  if (!Number.isInteger(target) || target < 1 || target > 63 || !Number.isInteger(chord) || chord < 1 || chord > 63) return { status: 'uncertain' };
  if (target === chord) return { status: 'correct' };
  const missing = target & ~chord;
  const extra = chord & ~target;
  const code: MistakeCode = extra === 0 ? 'dot-missing' : missing === 0 ? 'dot-extra' : 'dot-wrong';
  const first = fromMask(missing | extra)[0] as Dot;
  const mistake = {
    code,
    bodyPart: partOf(first),
    expected: text(fromMask(target)),
    actual: text(fromMask(chord)),
    hint: mistakeHint({ code, target, chord, sessionMistakes: options.sessionMistakes ?? 1 }),
  };
  return { status: 'mistake', mistake };
}

/** What a `chord-complete` payload says, or null when it is not a valid chord (not a list of dots, empty, or `flagged` not a boolean). */
export function readChord(event: AppEvent): { readonly mask: number; readonly flagged: boolean } | null {
  const dots = event.payload['dots'];
  const flagged = event.payload['flagged'];
  if (!Array.isArray(dots) || typeof flagged !== 'boolean') return null;
  const mask = toMask(dots);
  return mask === null || mask === 0 ? null : { mask, flagged };
}

/**
 * The App's rule from an App_Event to a Check_Result (Req 6). Only `chord-complete` is judged. A flagged chord (a hand was not clearly seen), an empty one and an
 * invalid one are `uncertain`; the other events give no result. The same rule serves the write step and a chord answer to the read step (Req 7.8).
 */
export function onAppEvent(event: AppEvent, item: Item | null, ctx?: StepContext): CheckResult | null {
  if (event.type !== 'chord-complete' || item === null) return null;
  const chord = readChord(event);
  if (chord === null || chord.flagged) return { status: 'uncertain' };
  const target = readTarget(item);
  if (target === null) {
    diagnostic('checker', 'braille', `item "${item.id}" has no valid target dots`);
    return { status: 'uncertain' };
  }
  return judgeChord(target.mask, chord.mask, ctx === undefined ? {} : { sessionMistakes: ctx.sessionMistakes });
}

// ---- the read quiz ----------------------------------------------------------------------------------------------

/** What the transcript Checker compares with: the Item's letter, or null when the Item is not valid. */
export interface ReadTarget {
  readonly letter: LetterId | null;
}

const OWNER: ReadonlyMap<string, LetterId> = new Map((Object.keys(SPOKEN_FORMS) as LetterId[]).flatMap((l) => SPOKEN_FORMS[l].map((f) => [f, l] as const)));

/**
 * The text of an answer made ready to compare: Unicode NFC and trimmed by the Skeleton, lower case, every character that is not a letter, a digit or a space
 * turned into a space, spaces collapsed. English letters only (Speech_Language `en-US`).
 */
export function cleanAnswer(raw: string): string {
  return normaliseTranscript(raw).toLowerCase().replace(/[^a-z0-9\s]/g, ' ').replace(/\s+/g, ' ').trim();
}

/** The letter an answer names ("c", "see", "sea", "letter c"), or null. */
export function letterSpoken(raw: string): LetterId | null {
  const t = cleanAnswer(raw);
  const bare = t.startsWith('letter ') ? t.slice('letter '.length) : t;
  return OWNER.get(bare) ?? null;
}

/**
 * Judges a spoken or typed answer to a read prompt (Req 7.2 to 7.6). `correct` for a form of the Item's letter, `uncertain` for everything else, and never `mistake`
 * (letter names are hard to recognise). The result does not depend on `source`, `language` or `timestamp`.
 */
export const readChecker: Checker<ReadTarget, 'transcript'> = {
  check(transcript: Transcript, target: ReadTarget): CheckResult {
    if (target.letter === null) return { status: 'uncertain' };
    return letterSpoken(transcript.text) === target.letter ? { status: 'correct' } : { status: 'uncertain' };
  },
};

/** The target of the transcript Checker for an Item. */
export function targetFor(item: Item, _ctx?: StepContext): ReadTarget {
  return { letter: readTarget(item)?.letter ?? null };
}

/** The letter a wrong answer named, for the hint "I heard b" (Req 7.5): the answer's letter when it is not the Item's, otherwise null. */
export function otherLetterHeard(raw: string, target: ReadTarget): LetterId | null {
  const heard = letterSpoken(raw);
  return heard !== null && heard !== target.letter ? heard : null;
}
