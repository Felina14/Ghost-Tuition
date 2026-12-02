import { START_LIVES } from '../game/constants';
import { nextRowOfState, safeLane } from '../game/spawn';
import type { Lane, Row, RunEvent, RunState } from '../game/types';
import { LIVE_ANNOUNCE_MIN_MS, LIVE_MAX_JOINED } from './constants';

const LANE_NAMES = ['on the left', 'in the middle', 'on the right'] as const;

/** The row closest to the player that has not reached them yet, or null. */
export const nextRowOf = nextRowOfState;

/** What a row holds, in words: "Next row: monster on the left, treasure on the right." */
export function describeRow(row: Row, safe: Lane | null = null): string {
  const parts: string[] = [];
  row.cells.forEach((cell, i) => {
    if (cell !== 'empty') parts.push(`${cell} ${LANE_NAMES[i]}`);
  });
  const text = parts.length === 0 ? 'Next row: clear.' : `Next row: ${parts.join(', ')}.`;
  return safe === null ? text : `${text} Safe lane: ${LANE_NAMES[safe + 1]}.`;
}

/**
 * The messages for one step, in order (Req 4.10): a hit with the lives left, a grabbed treasure with the score, the end, and
 * the contents of a new next row. `before` and `after` are the states around the step.
 */
export function messagesFor(before: RunState, events: readonly RunEvent[], after: RunState, withSafeLane = false): readonly string[] {
  const out: string[] = [];
  for (const e of events) {
    if (e.kind === 'hit') out.push(after.lives === 0 ? 'Ouch! No lives left.' : `Ouch! A monster got you. ${after.lives} of ${START_LIVES} lives left.`);
    else if (e.kind === 'grab') out.push('Treasure grabbed!');
    else if (e.kind === 'ended') out.push(`The run is over. Your score is ${after.score}.`);
  }
  if (after.status === 'running') {
    const was = nextRowOf(before);
    const now = nextRowOf(after);
    if (now && (!was || was.id !== now.id)) out.push(describeRow(now, withSafeLane ? safeLane(now) : null));
  }
  return out;
}

export interface Announcer {
  readonly element: HTMLElement;
  /** Queues messages. */
  offer(messages: readonly string[]): void;
  /** Sends the queued messages if at least LIVE_ANNOUNCE_MIN_MS has passed since the last announcement. Call once per frame. */
  tick(nowMs: number): void;
  /** Sends whatever is queued now, whatever the time since the last announcement. Used at the end of a run, when no more frames come. */
  flush(): void;
}

/** A visually hidden `aria-live="polite"` region, rate limited. Queued messages are joined (the newest few) so none is silently lost. */
export function createAnnouncer(doc: Document, minMs: number = LIVE_ANNOUNCE_MIN_MS): Announcer {
  const el = doc.createElement('div');
  el.setAttribute('role', 'status');
  el.setAttribute('aria-live', 'polite');
  el.setAttribute('aria-atomic', 'true');
  el.style.cssText = 'position:absolute;width:1px;height:1px;overflow:hidden;clip:rect(0 0 0 0);white-space:nowrap';
  let pending: string[] = [];
  let lastAt: number | null = null;
  return {
    element: el,
    offer(messages) {
      pending = [...pending, ...messages].slice(-LIVE_MAX_JOINED);
    },
    tick(nowMs) {
      if (pending.length === 0) return;
      if (lastAt !== null && nowMs - lastAt < minMs) return;
      el.textContent = pending.join(' ');
      pending = [];
      lastAt = nowMs;
    },
    flush() {
      if (pending.length === 0) return;
      el.textContent = pending.join(' ');
      pending = [];
    },
  };
}
