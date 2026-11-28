// The stroke Checker (design.md "Stroke Checker", Req 4, 5, 9). Judges one Cell (one written Glyph) against its Template and names the
// mistake. Pure and deterministic: the result depends only on the strokes and the target. It never throws; anything it cannot read is
// `uncertain` with a diagnostic naming the App (correctness.md: when in doubt, `uncertain`).
import { diagnostic } from '../../skeleton/index';
import type { Checker, CheckResult, MistakeEvent, NormalisedStrokes } from '../../skeleton/index';
import { hintFor } from './hints';
import { readStrokeStep } from './target';
import { matchCell } from './templates';
import type { Item, MatchOutcome, StepContext, WriteTarget } from './types';

const APP_ID = 'ghostwriter';

const strokesText = (n: number): string => `${n} ${n === 1 ? 'stroke' : 'strokes'}`;

/** The Mistake_Event for a `mistake` outcome. Every field is fixed text built from the table below and the Template's own captions. */
function mistakeEvent(outcome: Extract<MatchOutcome, { status: 'mistake' }>, strokes: NormalisedStrokes, target: WriteTarget): MistakeEvent {
  const glyph = target.glyph;
  const drawnCount = strokes.strokes.filter((s) => s.points.length > 0).length;
  const primaryCount = target.templates[0]?.length ?? 0;
  const says = (i: number): string => target.says[i] ?? '';
  const hint = (said: string): string => hintFor(outcome.code, outcome.detail, glyph, said, target.firstMistake);
  if (outcome.code === 'stroke-order' && outcome.detail === 'reversed') {
    const i = outcome.stroke ?? 0;
    const caption = says(i).trim();
    return {
      code: outcome.code,
      bodyPart: glyph,
      expected: caption.length > 0 ? `stroke ${i + 1}: ${caption}` : `stroke ${i + 1} in the direction shown`,
      actual: `stroke ${i + 1} went the other way`,
      hint: hint(says(i)),
    };
  }
  if (outcome.code === 'stroke-order') {
    return { code: outcome.code, bodyPart: glyph, expected: 'the strokes in the order shown', actual: 'the strokes in a different order', hint: hint(says(0)) };
  }
  if (outcome.code === 'stroke-count') {
    return { code: outcome.code, bodyPart: glyph, expected: strokesText(primaryCount), actual: strokesText(drawnCount), hint: hint('') };
  }
  return { code: outcome.code, bodyPart: glyph, expected: `the shape of ${glyph}`, actual: 'a different shape', hint: hint('') };
}

/** A normalised Template as `targetFor` builds it: strokes with at least one point each, every point a pair of finite numbers. */
function validTemplate(t: unknown): boolean {
  return (
    Array.isArray(t) &&
    t.length > 0 &&
    t.every(
      (s) =>
        typeof s === 'object' &&
        s !== null &&
        Array.isArray((s as { points?: unknown }).points) &&
        ((s as { points: unknown[] }).points.length > 0) &&
        (s as { points: unknown[] }).points.every((p) => Array.isArray(p) && p.length === 2 && Number.isFinite(p[0]) && Number.isFinite(p[1])),
    )
  );
}

function validTarget(target: unknown): target is WriteTarget {
  if (typeof target !== 'object' || target === null) return false;
  const t = target as Partial<WriteTarget>;
  return (
    typeof t.glyph === 'string' &&
    t.glyph.length > 0 &&
    Array.isArray(t.templates) &&
    t.templates.length > 0 &&
    t.templates.every(validTemplate) &&
    Array.isArray(t.says) &&
    typeof t.firstMistake === 'boolean'
  );
}

/** `target` is `null` when `targetFor` could not read the step. */
export const strokeChecker: Checker<WriteTarget | null, 'stroke'> = {
  check(strokes: NormalisedStrokes, target: WriteTarget | null): CheckResult {
    try {
      if (!validTarget(target)) {
        diagnostic('checker', APP_ID, 'the stroke step has no valid Template; the attempt is not judged');
        return { status: 'uncertain' };
      }
      const outcome = matchCell(strokes, target.templates);
      if (outcome.status === 'correct') return { status: 'correct' };
      if (outcome.status === 'uncertain') return { status: 'uncertain' };
      return { status: 'mistake', mistake: mistakeEvent(outcome, strokes, target) };
    } catch (error) {
      diagnostic('checker', APP_ID, `threw an error: ${error instanceof Error ? error.message : String(error)}`);
      return { status: 'uncertain' };
    }
  },
};

/**
 * What the Skeleton asks for before each Check (G1: `targetFor(item, ctx)`). The Template is the one of step `ctx.step`.
 * `firstMistake` is true when the Lesson_State has no mistake yet in this session. Null for a step that is missing, is not a stroke step
 * or is invalid; the Checker then returns `uncertain`.
 */
export function targetFor(item: Item, ctx?: StepContext): WriteTarget | null {
  try {
    if (ctx === undefined || ctx.slot !== 'stroke') return null;
    if (!Number.isInteger(ctx.sessionMistakes) || ctx.sessionMistakes < 0) return null;
    const step = readStrokeStep(item, ctx.step);
    if (step === null) return null;
    const primary = step.templates[0];
    if (primary === undefined) return null;
    return {
      glyph: step.label,
      templates: step.templates,
      says: primary.map((s) => s.says ?? ''),
      firstMistake: ctx.sessionMistakes === 0,
    };
  } catch {
    return null;
  }
}
