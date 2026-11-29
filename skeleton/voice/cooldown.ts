import { VOICE_EVENT_COOLDOWN_MS } from '../constants';
import type { VoiceEvent } from './events';

/** Time each (item, type) key last got through. Immutable. */
export type CooldownState = ReadonlyMap<string, number>;

export const EMPTY_COOLDOWN: CooldownState = new Map();

export type CooldownDecision =
  | { readonly send: true; readonly state: CooldownState }
  | { readonly send: false; readonly reason: 'cooldown' | 'paused'; readonly state: CooldownState };

/** The cooldown key: one slot per item and event type (Req 20.7). */
export const cooldownKey = (event: VoiceEvent, slot = ''): string => JSON.stringify(slot === '' ? [event.item, event.type] : [event.item, event.type, slot]);

/**
 * Cooldown filter (Req 20.6, 20.7). An event is dropped, never queued, when the same (item, type)
 * went through less than VOICE_EVENT_COOLDOWN_MS ago, and a mistake is dropped while Paused.
 * A dropped event does not extend the window. Exactly the cooldown later is allowed. A `slot` gives a line its own window, so a spoken notice does not use up
 * the window of the prompt of the same item, or the other way round.
 */
export function cooldownStep(state: CooldownState, event: VoiceEvent, nowMs: number, paused: boolean, slot = ''): CooldownDecision {
  if (paused && event.type === 'mistake') return { send: false, reason: 'paused', state };
  const key = cooldownKey(event, slot);
  const last = state.get(key);
  if (last !== undefined && nowMs - last < VOICE_EVENT_COOLDOWN_MS) return { send: false, reason: 'cooldown', state };
  const next = new Map(state);
  next.set(key, nowMs);
  return { send: true, state: next };
}
