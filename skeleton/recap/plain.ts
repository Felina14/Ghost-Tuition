import { BEAT_MAX_BPM, BEAT_MIN_BPM, MAX_RECAP_CHARS } from '../constants';
import type { RecapGenerator, RecapRequest, SessionRecap } from '../types/recap';

/** Shown instead of the "learned" clause when nothing was passed (Req 11.5). */
export const NO_LEARNED_LINE = 'Nice try today! Every try helps.';

/**
 * The default Plain_Recap (Req 12.4): "Today you learned: a, b. Keep practising: c, d."
 * The first clause is replaced by NO_LEARNED_LINE when nothing was learned, and the second is left out when
 * nothing needs practice. Every label appears exactly once (Req 12.7). Pure and deterministic.
 */
export function defaultPlainText(recap: SessionRecap): string {
  const first = recap.learned.length > 0 ? `Today you learned: ${recap.learned.join(', ')}.` : NO_LEARNED_LINE;
  const second = recap.practise.length > 0 ? ` Keep practising: ${recap.practise.join(', ')}.` : '';
  return first + second;
}

const codePoints = (s: string): number => Array.from(s).length;

/** Returns the request as a clean copy, or the reason it is not acceptable (Req 12.3). */
type Validated = { readonly ok: true; readonly request: RecapRequest; /** Set when `beatBpm` was dropped: why. The rest of the request is used. */ readonly ignored?: string } | { readonly ok: false; readonly reason: string };

function validate(value: unknown): Validated {
  if (typeof value !== 'object' || value === null || Array.isArray(value)) return { ok: false, reason: 'did not return an object' };
  const o = value as Record<string, unknown>;
  for (const key of Object.keys(o)) {
    if (key !== 'plainText' && key !== 'creativeStyle' && key !== 'beatBpm') return { ok: false, reason: `returned an unknown field "${key}"` };
  }
  const text = o['plainText'];
  if (typeof text !== 'string' || text.trim().length === 0) return { ok: false, reason: 'plainText must be a non-empty string' };
  if (codePoints(text) > MAX_RECAP_CHARS) return { ok: false, reason: `plainText is longer than ${MAX_RECAP_CHARS} characters` };
  const style = o['creativeStyle'];
  if (style !== undefined && style !== 'rhyme' && style !== 'story') return { ok: false, reason: 'creativeStyle must be "rhyme" or "story"' };
  const bpm = o['beatBpm'];
  const bpmOk = typeof bpm === 'number' && Number.isFinite(bpm) && bpm >= BEAT_MIN_BPM && bpm <= BEAT_MAX_BPM;
  const request: RecapRequest = { plainText: text, ...(style === undefined ? {} : { creativeStyle: style }), ...(bpmOk ? { beatBpm: bpm } : {}) };
  if (bpm !== undefined && !bpmOk) return { ok: true, request, ignored: `beatBpm must be a number from ${BEAT_MIN_BPM} to ${BEAT_MAX_BPM}, so no beat is offered` };
  return { ok: true, request };
}

/**
 * The text and optional style the Skeleton uses for a recap (Req 12.1 to 12.3). With no generator it is the
 * default Plain_Recap. A generator runs inside try/catch with the frozen recap; a throw, a malformed result, an
 * empty or over-long `plainText`, an unknown style or an unknown field makes the Skeleton fall back to the default
 * text and call `diag` once with the reason. `diag` is bound to the App's id by the caller, so the diagnostic names it.
 */
export function resolveRequest(recap: SessionRecap, generator: RecapGenerator | undefined, diag: (message: string) => void): RecapRequest {
  const fallback: RecapRequest = { plainText: defaultPlainText(recap) };
  if (generator === undefined) return fallback;
  let raw: unknown;
  try {
    raw = generator(recap);
  } catch (error) {
    diag(`recap generator threw an error: ${error instanceof Error ? error.message : String(error)}; the default recap is used`);
    return fallback;
  }
  const checked = validate(raw);
  if (!checked.ok) {
    diag(`recap generator ${checked.reason}; the default recap is used`);
    return fallback;
  }
  if (checked.ignored !== undefined) diag(`recap generator: ${checked.ignored}`);
  return checked.request;
}
