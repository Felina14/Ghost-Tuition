import { RECAP_MAX_CODES_PER_ITEM } from '../constants';
import { DEFAULT_COACH } from '../manifest/validate';
import type { LessonManifest, LessonState } from '../types/lesson';
import type { PractiseDetail, SessionRecap } from '../types/recap';

/**
 * Builds the Session_Recap from a Lesson_State snapshot (Req 11.2, 11.3, 14.1). Pure and read-only: it only
 * reads `state` and `manifest` and returns a new, frozen object. Items are walked in manifest order.
 *
 * - `learned`: labels of items marked passed.
 * - `practise`: labels of items attempted at least once and not passed (an abandoned item counts).
 *   Items never attempted are in neither list, so a learner who stopped early is not told about things they never saw.
 * - `totals`: attempts and mistakes summed over all items.
 *
 * `practiseDetail` lists the first RECAP_MAX_CODES_PER_ITEM mistake codes of each item to practise (fixed codes, no learner text).
 * The recap holds labels and counts only: no audio, Transcript text, Stroke_Points, video or landmarks (Req 11.3).
 */
export function buildRecap(state: LessonState, manifest: LessonManifest): SessionRecap {
  const learned: string[] = [];
  const practise: string[] = [];
  const detail: PractiseDetail[] = [];
  let attempts = 0;
  let mistakes = 0;
  for (const item of manifest.items) {
    const p = state.items[item.id];
    if (p === undefined) continue;
    attempts += p.attempts;
    mistakes += p.mistakes;
    if (p.passed) learned.push(item.label);
    else if (p.attempts > 0) {
      practise.push(item.label);
      detail.push(Object.freeze({ label: item.label, codes: Object.freeze(p.mistakeCodes.slice(0, RECAP_MAX_CODES_PER_ITEM)) }));
    }
  }
  return Object.freeze({
    lessonId: manifest.id,
    coach: manifest.coach ?? DEFAULT_COACH,
    learned: Object.freeze(learned),
    practise: Object.freeze(practise),
    totals: Object.freeze({ attempts, mistakes }),
    ...(detail.length > 0 ? { practiseDetail: Object.freeze(detail) } : {}),
  });
}
