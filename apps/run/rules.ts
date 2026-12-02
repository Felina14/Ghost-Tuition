// From App_Events to Check_Results (Req 5.4). Pure and deterministic: the same event gives the same result and the same words. The text comes from the
// structured event, never from a model.
import type { AppEvent, CheckResult, Item, JsonObject, JsonValue } from '../../skeleton/index';
import { CLEAN_MAX_HITS } from './game/constants';
import { attemptOfPayload, starsForRun, starsText } from './game/stars';

const UNCERTAIN: CheckResult = { status: 'uncertain' };
const num = (v: JsonValue | undefined): number | null => (typeof v === 'number' && Number.isFinite(v) ? v : null);

const plural = (n: number, one: string, many: string): string => `${n} ${n === 1 ? one : many}`;

/** A clean run is correct. A failed run is a mistake that names the lane and gives a hint. An event that cannot be read is `uncertain`, never a mistake. */
export function onAppEvent(event: AppEvent, _item: Item | null): CheckResult {
  const p: JsonObject = event.payload;
  const hits = num(p['hits']);
  if (hits === null) return UNCERTAIN;
  if (event.type === 'run_clean') return { status: 'correct' };
  if (event.type !== 'run_failed') return UNCERTAIN;
  const reason = p['reason'];
  if (reason === 'lives') {
    return { status: 'mistake', mistake: { code: 'run-no-lives', bodyPart: 'lane', expected: 'a safe lane in every row', actual: `${plural(hits, 'hit', 'hits')}, no lives left`, hint: 'You ran out of lives. Look for the safe lane in each row, then try again.' } };
  }
  if (reason === 'hits') {
    return { status: 'mistake', mistake: { code: 'run-too-many-hits', bodyPart: 'lane', expected: `at most ${plural(CLEAN_MAX_HITS, 'hit', 'hits')}`, actual: plural(hits, 'hit', 'hits'), hint: 'You made it to the end, but a few monsters got you. Try again and dodge them.' } };
  }
  return UNCERTAIN;
}

/** The extra line the coach says for a finished run: how it went, in plain numbers, and the stars it earned (Req 5.6). Output only. */
export function noticeFor(event: AppEvent, _item: Item | null): string | null {
  const hits = num(event.payload['hits']);
  const score = num(event.payload['score']);
  if (hits === null || score === null) return null;
  const attempt = attemptOfPayload(event.payload);
  const stars = attempt === null ? '' : ` ${starsText(starsForRun(attempt))}.`;
  if (event.type === 'run_clean') return `Clean run! ${plural(hits, 'hit', 'hits')} and a score of ${score}.${stars}`;
  if (event.type === 'run_failed') return `Your score was ${score}.${stars}`;
  return null;
}
