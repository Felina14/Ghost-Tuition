import { MAX_TRANSCRIPT_CHARS } from '../constants';

/**
 * The only change the Skeleton makes to a Transcript's text (Req 8.2, 8.3): Unicode NFC, trim, cut to
 * MAX_TRANSCRIPT_CHARS code points (so a character outside the Basic Multilingual Plane is never split),
 * then trim again because the cut can leave trailing whitespace. No case folding, no punctuation removal,
 * no spelling or script handling: those differ per language and belong in the App's Checker.
 * Pure, deterministic and idempotent.
 */
export function normaliseTranscript(text: string): string {
  const trimmed = text.normalize('NFC').trim();
  const cut = Array.from(trimmed).slice(0, MAX_TRANSCRIPT_CHARS).join('');
  return cut.trim();
}
