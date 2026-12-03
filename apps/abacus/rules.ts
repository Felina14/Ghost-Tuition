// From App_Events to Check_Results (design.md "Technique and rules", Req 7.5, 8, 9). Pure and deterministic:
// the same event and Item always give the same result. When in doubt the result is `uncertain`, never `mistake` (correctness.md).
import type { AppEvent, CheckResult, Item, JsonObject, JsonValue, MistakeEvent } from '../../skeleton/index';
import { ASK_TAG } from './constants';
import { HINTS, rodLabel, wrongRodHint } from './hints';
import { verdictText, judgeSum } from './sumJudge';
import { wrongAnswerHint } from './messages';
import { techniqueOf } from './technique';
import { readTarget } from './target';
import type { ItemTarget, Sum, SumVerdict } from './types';

/** The board is drawn as the learner sees it: rod 0 (ones) on the learner's right. So the wrong-rod hint names the side ("on your right"). */
const BOARD_SHOWS_LEARNER_SIDES = true;
import type { Bead, BeadMove, Direction, Finger, RodIndex } from './types';

const UNCERTAIN: CheckResult = { status: 'uncertain' };

/** Where an unusable event or Item is reported. The default writes one line naming the App and the Item id, never learner data. */
export type Report = (message: string) => void;
const defaultReport: Report = (message) => {
  console.warn(`[bones] rules "abacus": ${message}`);
};

const mistake = (m: MistakeEvent): CheckResult => ({ status: 'mistake', mistake: m });

const isObject = (v: JsonValue | undefined): v is JsonObject => typeof v === 'object' && v !== null && !Array.isArray(v);
const isInt = (v: JsonValue | undefined): v is number => typeof v === 'number' && Number.isInteger(v);

/** Reads the `move` of a bead-moved or move-rejected payload. Any malformed field gives null. */
function moveOf(payload: JsonObject): BeadMove | null {
  const m = payload['move'];
  if (!isObject(m)) return null;
  const { rod, bead, direction, count, finger } = m;
  if (rod !== 0 && rod !== 1 && rod !== 2) return null;
  if (bead !== 'upper' && bead !== 'lower') return null;
  if (direction !== 'set' && direction !== 'remove') return null;
  if (!isInt(count) || count < 1) return null;
  if (finger !== undefined && finger !== 'thumb' && finger !== 'index' && finger !== 'other') return null;
  return { rod: rod as RodIndex, bead: bead as Bead, direction: direction as Direction, count, ...(finger !== undefined ? { finger: finger as Finger } : {}) };
}

/** The sum of an asked-sum item (abacus-solver): an add or subtract target tagged `ask` with exactly one operand. `null` for every other item. */
function askSumOf(target: ItemTarget): Sum | null {
  if (!target.tags.includes(ASK_TAG) || (target.kind !== 'add' && target.kind !== 'subtract') || target.operands.length !== 1) return null;
  return { start: target.start, operator: target.kind === 'add' ? '+' : '-', operand: target.operands[0] as number };
}

/**
 * The verdict of an `attempt-end-input` event for an asked sum, or `null` when the item is not one. Tracking loss, a pause or a half-finished gesture never reach
 * here as an event (the Skeleton delivers no attempt end then), so the flags are false; a board that cannot be read is still `uncertain`.
 */
function askVerdict(event: AppEvent, item: Item | null): SumVerdict | null {
  const target = readTarget(item);
  const sum = target === null ? null : askSumOf(target);
  if (sum === null || event.type !== 'attempt-end-input') return null;
  return judgeSum({ sum, beads: event.payload['state'], trail: event.payload['trail'], tracking: { lost: false, paused: false, midGesture: false } });
}

/** Maps a verdict to the Skeleton's Check_Result. The structured fields are kept in the mistake event; the text is the template's. */
function resultOf(v: SumVerdict): CheckResult {
  if (v.status === 'correct') return { status: 'correct' };
  if (v.status === 'uncertain') return UNCERTAIN;
  const e = v.event;
  return mistake({ code: e.code, bodyPart: rodLabel(e.rod), expected: String(e.expected), actual: String(e.actual), hint: e.hint });
}

/**
 * Optional coach text for an event (the Skeleton's `noticeFor` hook). Pure and output only: it never decides a result. For an asked sum whose value is right by a
 * different legal path it gives the method note, "Correct - we are practising the <method> method". Every other event says nothing.
 */
export function noticeFor(event: AppEvent, item: Item | null): string | null {
  const v = askVerdict(event, item);
  return v !== null && v.status === 'correct' && v.event.code === 'different-legal-method' ? verdictText(v) : null;
}

/**
 * Judges one event of the Interpreter against the current Item. Returns a Check_Result, or `null` when the event does not end an attempt.
 * An Item that is missing, or whose `target` is not valid, gives `uncertain` for every declared event and one report, so an unknown shape
 * never becomes a verdict (Req 9.3). Events of an undeclared type are not the App's and give `null`.
 */
export function onAppEvent(event: AppEvent, item: Item | null, report: Report = defaultReport): CheckResult | null {
  if (event.type !== 'bead-moved' && event.type !== 'move-rejected' && event.type !== 'attempt-end-input' && event.type !== 'rods-reset') return null;
  const target = readTarget(item);
  if (target === null) {
    report(item === null ? `event "${event.type}" arrived with no Item` : `Item "${item.id}" has no valid target for event "${event.type}"`);
    return UNCERTAIN;
  }
  const payload = event.payload;
  switch (event.type) {
    case 'rods-reset':
      return null;
    case 'bead-moved': {
      const move = moveOf(payload);
      if (move === null) return UNCERTAIN;
      const t = techniqueOf(move);
      return t.ok ? null : mistake({ code: t.code, bodyPart: t.bodyPart, expected: t.expected, actual: t.actual, hint: t.hint });
    }
    case 'move-rejected': {
      const reason = payload['reason'];
      if (reason === 'wrong-rod') {
        const used = payload['rod'];
        if (used !== 0 && used !== 1 && used !== 2) return UNCERTAIN;
        // The rod to use is the nearest one the Item uses: the highest rod in use, since a wrong rod is always above it.
        const expected = (target.rods - 1) as RodIndex;
        if (used <= expected) return UNCERTAIN;
        return mistake({ code: 'wrong-rod', bodyPart: 'rods', expected: rodLabel(expected), actual: rodLabel(used), hint: wrongRodHint(expected, used, BOARD_SHOWS_LEARNER_SIDES) ?? 'Move your hand over the right rod.' });
      }
      // 'out-of-range' ("That bead is already there"), 'ambiguous' ("I could not tell which finger moved") and anything unknown.
      return UNCERTAIN;
    }
    case 'attempt-end-input': {
      // An asked sum is judged by value through the sum judge (abacus-solver); every other item keeps the rule below, unchanged.
      const asked = askVerdict(event, item);
      if (asked !== null) return resultOf(asked);
      const value = payload['value'];
      if (!isInt(value)) return UNCERTAIN;
      if (value === target.answer) return { status: 'correct' };
      // One sentence with the values (Felina's review after task 7): "I expected 1 and saw 2. Try again."
      return mistake({ code: 'wrong-value', bodyPart: 'rods', expected: String(target.answer), actual: String(value), hint: wrongAnswerHint(target.answer, value) });
    }
  }
}
