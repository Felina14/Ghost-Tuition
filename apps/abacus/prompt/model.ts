// The Banish model (task 16.3). Pure: a token is pending, banishing or gone, and only a correct result for its Item makes it banish as solved.

export type TokenPhase = 'pending' | 'banishing' | 'gone';
/** Why a token is leaving: its Problem was solved (the success effect), or it was skipped (a plain fade). */
export type TokenEnd = 'solved' | 'skipped';

export interface TokenState {
  readonly phase: TokenPhase;
  /** Set once the token starts to leave. */
  readonly end: TokenEnd | null;
}

export type ResultStatus = 'correct' | 'mistake' | 'uncertain';

export type TokenEvent =
  /** A Check_Result for the token's Item. */
  | { readonly kind: 'result'; readonly status: ResultStatus }
  /** The learner skipped (abandoned) the Item. */
  | { readonly kind: 'skip' }
  /** The fade has finished. */
  | { readonly kind: 'done' };

export const INITIAL_TOKEN: TokenState = { phase: 'pending', end: null };

/**
 * One step of the token. A `correct` result moves a pending token to banishing as solved. A mistake or an uncertain result changes nothing:
 * the ghost stays until the Problem is solved. A skip moves a pending token to banishing as skipped, with no success effect. `done` moves a
 * banishing token to gone. Everything else, including a result for a token that is already leaving or gone, changes nothing.
 */
export function tokenStep(s: TokenState, e: TokenEvent): TokenState {
  switch (e.kind) {
    case 'result':
      return s.phase === 'pending' && e.status === 'correct' ? { phase: 'banishing', end: 'solved' } : s;
    case 'skip':
      return s.phase === 'pending' ? { phase: 'banishing', end: 'skipped' } : s;
    case 'done':
      return s.phase === 'banishing' ? { phase: 'gone', end: s.end } : s;
  }
}

/** True when the success effect (the glow, the check and the words "Banished!") shows. Never for a skip. */
export function showsSuccess(s: TokenState): boolean {
  return s.end === 'solved' && s.phase !== 'pending';
}
