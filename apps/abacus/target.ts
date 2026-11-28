import type { Item, JsonObject, JsonValue } from '../../skeleton/index';
import { MAX_ANSWER } from './constants';
import type { ItemKind, ItemTarget } from './types';

const KINDS: readonly ItemKind[] = ['show', 'add', 'subtract', 'complement'];

const isValue = (v: JsonValue | undefined): v is number => typeof v === 'number' && Number.isInteger(v) && v >= 0 && v <= MAX_ANSWER;

function stringList(v: JsonValue | undefined): readonly string[] | null {
  if (v === undefined) return [];
  if (!Array.isArray(v)) return null;
  const out: string[] = [];
  for (const x of v) {
    if (typeof x !== 'string') return null;
    out.push(x);
  }
  return out;
}

/**
 * The one place that reads an Item's `target` (design.md "Data Models"). Returns a validated target, or `null` for any
 * invalid shape, so a malformed manifest becomes `uncertain` and never a verdict (Req 9.3).
 * `answer` is an integer 0 to 999, `rods` 1 to 3, `start` 0 to 999 (default 0), `kind` one of four values.
 */
export function readTarget(item: Item | null | undefined): ItemTarget | null {
  return readTargetObject(item?.target);
}

/** Same validation for a bare `target` object, as the lesson context input carries it. */
export function readTargetObject(t: JsonObject | undefined | null): ItemTarget | null {
  if (t === undefined || t === null || typeof t !== 'object' || Array.isArray(t)) return null;
  const kind = t['kind'];
  if (typeof kind !== 'string' || !(KINDS as readonly string[]).includes(kind)) return null;
  const answer = t['answer'];
  if (!isValue(answer)) return null;
  const startRaw = t['start'];
  if (startRaw !== undefined && !isValue(startRaw)) return null;
  const rods = t['rods'];
  if (rods !== 1 && rods !== 2 && rods !== 3) return null;
  const operandsRaw = t['operands'];
  const operands: number[] = [];
  if (operandsRaw !== undefined) {
    if (!Array.isArray(operandsRaw)) return null;
    for (const o of operandsRaw) {
      if (!isValue(o)) return null;
      operands.push(o);
    }
  }
  const tags = stringList(t['tags']);
  if (tags === null) return null;
  const method = t['method'] === undefined ? undefined : stringList(t['method']);
  if (method === null) return null;
  return {
    kind: kind as ItemKind,
    answer,
    start: startRaw ?? 0,
    rods,
    operands,
    tags,
    ...(method !== undefined ? { method } : {}),
  };
}
