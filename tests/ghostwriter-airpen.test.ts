// P12: tracking loss in the air pen (app-ghostwriter Req 6.1 to 6.5, 18.11; design P12). The Skeleton's air-pen core and session controller with
// this App's registration and the authored Templates. A stroke interrupted by Tracking_Loss is not part of any attempt; the loss itself never
// makes a `mistake` or a `correct`.
import fc from 'fast-check';
import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import '../apps/ghostwriter/index';
import { HAND_INDEX_TIP } from '../skeleton/constants';
import type { GateState } from '../skeleton/gate/gate';
import { parseManifest } from '../skeleton/manifest/parse';
import { createSessionController } from '../skeleton/session/controller';
import { getAppRegistration } from '../skeleton/shell/appRegistry';
import { INITIAL_AIR_PEN_STATE, stepAirPen, type AirPenInput } from '../skeleton/strokes/airPen';
import type { LandmarkFrame, RequiredPartName } from '../skeleton/types/frame';
import type { Item, ItemStep, LessonManifest } from '../skeleton/types/lesson';
import type { Stroke } from '../skeleton/types/stroke';

const ACTIVE: GateState = { phase: 'Active', required: [], nonCameraPath: true, lowSince: null, holdSince: null };
const REAL: LessonManifest = (() => {
  const r = parseManifest(readFileSync(new URL('../apps/ghostwriter/lesson.json', import.meta.url), 'utf8'), { recordingPaths: new Set() });
  if (!r.ok) throw new Error(JSON.stringify(r.errors));
  return r.manifest;
})();
const reg = getAppRegistration('ghostwriter');
const parts = Object.fromEntries((['leftShoulder', 'rightShoulder', 'head', 'leftHand', 'rightHand'] as RequiredPartName[]).map((k) => [k, { detected: true, confidence: 1 }])) as LandmarkFrame['parts'];
/** A raw frame with the right index tip where the pen should draw (x is mirrored by the air pen, so it is sent as 1 - x). */
const frame = (x: number, y: number, t: number): LandmarkFrame => ({
  t, aspect: 1, confidence: 1, lowConfidence: false, parts,
  hands: { right: Array.from({ length: 21 }, (_, i) => (i === HAND_INDEX_TIP ? { x: 1 - x, y, z: 0, visibility: 1 } : { x: 0.5, y: 0.5, z: 0, visibility: 1 })) },
});
const flagged = (t: number): LandmarkFrame => ({ t, aspect: 1, confidence: 1, lowConfidence: false, parts });

/** The word `amma` has several writing steps; the letter `A` (item `a`) has the most strokes, so it makes a good subject. */
const item = REAL.items.find((i) => i.id === 'a') as Item;
const step = (item.steps as ItemStep[])[0] as ItemStep;
const templateStrokes = step.guide?.strokes ?? [];

interface Plan { readonly lost: readonly boolean[]; readonly flags: boolean }

/** The inputs for the whole writing: per stroke pen-down, frames (with Hand_Flag frames if asked), pen-up; a lost stroke has the gate leave Active in the middle. */
function inputs(plan: Plan, withLoss: boolean): AirPenInput[] {
  const out: AirPenInput[] = [];
  let t = 0;
  templateStrokes.forEach((s, k) => {
    const lost = plan.lost[k] === true;
    if (lost && !withLoss) return; // the reference run: the stroke was never written
    out.push({ kind: 'pen', down: true });
    s.points.forEach(([x, y], i) => {
      if (lost && i === Math.floor(s.points.length / 2)) {
        out.push({ kind: 'gate', active: false });
      }
      // While the gate is not Active a frame adds nothing, so these are sent for the lost stroke and ignored.
      if (plan.flags && i % 2 === 1) out.push({ kind: 'frame', raw: flagged(t++), normalisable: false });
      out.push({ kind: 'frame', raw: frame(0.15 + x * 0.4, 0.1 + y * 0.4, t++), normalisable: true });
    });
    if (lost) {
      out.push({ kind: 'pen', down: false });
      out.push({ kind: 'gate', active: true });
    } else out.push({ kind: 'pen', down: false });
  });
  return out;
}

function deliveredBy(list: readonly AirPenInput[]): Stroke[] {
  let state = INITIAL_AIR_PEN_STATE;
  const got: Stroke[] = [];
  for (const i of list) {
    const r = stepAirPen(state, i, 'right');
    state = r.state;
    if (r.delivered) got.push(r.delivered);
  }
  return got;
}

function judge(strokes: Stroke[]) {
  const shown: string[] = [];
  let calls = 0;
  const wrap = <T extends { check: (...a: never[]) => unknown }>(c: T): T => ({ ...c, check: (...a: never[]) => (calls++, c.check(...a)) });
  const stroke = reg?.strokeChecker;
  const controller = createSessionController({
    manifest: { ...REAL, items: [item], levels: [{ id: 'L', items: ['a'] }] },
    gateState: () => ACTIVE,
    now: () => 1,
    coach: { startLesson: () => undefined, handleEffect: () => undefined, ask: () => undefined, sayPrompt: () => undefined },
    avatar: { showResult: (r) => void shown.push(r.status), clearResult: () => undefined, onGateEffect: () => undefined },
    strokeChecker: { checker: wrap(stroke?.checker as never), targetFor: stroke?.targetFor as never },
    transcriptChecker: { checker: reg?.transcriptChecker?.checker as never, targetFor: reg?.transcriptChecker?.targetFor as never },
  });
  controller.begin();
  const r = controller.onDone(strokes);
  return { shown, calls, notice: (r as { notice?: string }).notice ?? null };
}

const arbPlan: fc.Arbitrary<Plan> = fc.record({ lost: fc.array(fc.boolean(), { minLength: templateStrokes.length, maxLength: templateStrokes.length }), flags: fc.boolean() });

describe('P12: Tracking_Loss in the air pen (Req 6.1 to 6.5, 18.11)', () => {
  it('uses a Template with at least two strokes, so a mixed attempt is possible', () => {
    expect(templateStrokes.length).toBeGreaterThanOrEqual(2);
  });

  it('drops a stroke the gate left Active inside, keeps the complete ones, and ignores Hand_Flag frames', () => {
    fc.assert(
      fc.property(arbPlan, (plan) => {
        const withLoss = deliveredBy(inputs(plan, true));
        const reference = deliveredBy(inputs({ ...plan, flags: false }, false));
        expect(withLoss.map((s) => s.points.map(({ x, y }) => [x, y]))).toEqual(reference.map((s) => s.points.map(({ x, y }) => [x, y])));
        expect(withLoss).toHaveLength(plan.lost.filter((l) => !l).length);
      }),
    );
  });

  it('an attempt of only dropped strokes calls no Checker and gives no result; the loss is never a mistake or a correct', () => {
    const plan: Plan = { lost: templateStrokes.map(() => true), flags: false };
    const strokes = deliveredBy(inputs(plan, true));
    expect(strokes).toEqual([]);
    const j = judge(strokes);
    expect(j.notice).toBe('write-bigger');
    expect(j.calls).toBe(0);
    expect(j.shown).toEqual([]);
  });

  it('a mixed attempt is judged on the remaining complete strokes only, exactly as if the lost strokes were never written', () => {
    fc.assert(
      fc.property(arbPlan, (plan) => {
        const a = judge(deliveredBy(inputs(plan, true)));
        const b = judge(deliveredBy(inputs({ ...plan, flags: false }, false)));
        expect(a).toEqual(b);
        // Whatever the loss was, a result shown is the Checker's, never one made by the loss: with nothing delivered nothing is shown.
        if (plan.lost.every(Boolean)) expect(a.shown).toEqual([]);
      }),
    );
  });

  it('a stroke written without any loss is judged correct (so the tests above are not vacuous)', () => {
    const j = judge(deliveredBy(inputs({ lost: templateStrokes.map(() => false), flags: true }, true)));
    expect(j.calls).toBe(1);
    expect(j.shown).toEqual(['correct']);
  });
});
