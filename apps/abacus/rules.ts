// From App_Events to Check_Results (design.md "Technique and rules", Req 7.5, 8, 9). Pure and deterministic:
// the same event and Item always give the same result. When in doubt the result is `uncertain`, never `mistake` (correctness.md).
import { displayIsMirrored } from '../../skeleton/index';
import type { AppEvent, CheckResult, Item, JsonObject, JsonValue, MistakeEvent } from '../../skeleton/index';
import { HINTS, rodLabel, wrongRodHint } from './hints';
import { techniqueOf } from './technique';
import { readTarget } from './target';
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
        return mistake({ code: 'wrong-rod', bodyPart: 'right hand', expected: rodLabel(expected), actual: rodLabel(used), hint: wrongRodHint(expected, used, displayIsMirrored()) ?? 'Move your hand over the right rod.' });
      }
      // 'out-of-range' ("That bead is already there"), 'ambiguous' ("I could not tell which finger moved") and anything unknown.
      return UNCERTAIN;
    }
    case 'attempt-end-input': {
      const value = payload['value'];
      if (!isInt(value)) return UNCERTAIN;
      if (value === target.answer) return { status: 'correct' };
      return mistake({ code: 'wrong-value', bodyPart: 'rods', expected: String(target.answer), actual: String(value), hint: HINTS['wrong-value'] });
    }
  }
}
