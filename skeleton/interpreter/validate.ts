import type { AppEvent, JsonObject, JsonValue } from '../types/judging';

export type ValidateEventOutcome =
  | { readonly ok: true; readonly event: AppEvent }
  | { readonly ok: false; readonly reason: string };

/**
 * Copies a value that is plain JSON: null, booleans, strings, finite numbers, arrays and plain
 * objects. Returns undefined for anything else (functions, symbols, bigint, undefined, NaN,
 * Infinity, class instances, Map, Date, cycles). Shared references that are not cycles are allowed.
 */
function plainCopy(value: unknown, ancestors: object[]): JsonValue | undefined {
  if (value === null || typeof value === 'string' || typeof value === 'boolean') return value;
  if (typeof value === 'number') return Number.isFinite(value) ? value : undefined;
  if (typeof value !== 'object') return undefined;
  if (ancestors.includes(value)) return undefined;
  ancestors.push(value);
  try {
    if (Array.isArray(value)) {
      const out: JsonValue[] = [];
      for (let i = 0; i < value.length; i++) {
        const c = plainCopy(value[i], ancestors);
        if (c === undefined) return undefined;
        out.push(c);
      }
      return out;
    }
    const proto: unknown = Object.getPrototypeOf(value);
    if (proto !== Object.prototype && proto !== null) return undefined;
    const out: Record<string, JsonValue> = {};
    for (const key of Object.keys(value)) {
      const c = plainCopy((value as Record<string, unknown>)[key], ancestors);
      if (c === undefined) return undefined;
      Object.defineProperty(out, key, { value: c, enumerable: true, writable: true, configurable: true });
    }
    return out;
  } finally {
    ancestors.pop();
  }
}

/** A detached copy of `value` when it is plain JSON (see `plainCopy`), else undefined. Pure; it never throws. */
export function jsonCopy(value: unknown): JsonValue | undefined {
  return plainCopy(value, []);
}

/**
 * Checks one App_Event from an Interpreter (Req 12.10, 12.14): `type` must be declared and
 * `payload` must be a plain serialisable object. Returns a detached copy.
 */
export function validateAppEvent(event: unknown, declaredTypes: readonly string[]): ValidateEventOutcome {
  if (typeof event !== 'object' || event === null || Array.isArray(event)) return { ok: false, reason: 'event is not an object' };
  const { type, payload } = event as { type?: unknown; payload?: unknown };
  if (typeof type !== 'string' || !declaredTypes.includes(type)) {
    return { ok: false, reason: `event type ${typeof type === 'string' ? JSON.stringify(type) : String(type)} is not declared` };
  }
  if (typeof payload !== 'object' || payload === null || Array.isArray(payload)) return { ok: false, reason: 'payload must be a plain object' };
  const copy = plainCopy(payload, []);
  if (copy === undefined) return { ok: false, reason: 'payload is not plain serialisable data' };
  return { ok: true, event: { type, payload: copy as JsonObject } };
}
