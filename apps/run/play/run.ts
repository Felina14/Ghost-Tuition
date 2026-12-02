import { createPlayfield } from '../../../skeleton/index';
import type { Playfield } from '../../../skeleton/index';
import { createHeader } from '../draw/header';
import { createAnnouncer, messagesFor } from '../draw/live';
import { paintRun } from '../draw/render';
import type { RunAssets } from '../draw/render';
import { isGameKey, moveFromKey, moveFromTap } from '../game/input';
import type { Move } from '../game/input';
import { newRun, step } from '../game/step';
import type { RunLevel, RunState } from '../game/types';

export interface RunDeps {
  readonly assets: RunAssets;
  readonly level: RunLevel;
  readonly seed: number;
  /** Called once when the run ends (lives reached 0). */
  readonly onEnd?: (state: RunState) => void;
  /** Frame scheduler, replaced in tests. */
  readonly raf?: (cb: (nowMs: number) => void) => number;
  readonly caf?: (handle: number) => void;
}

export interface RunScreen {
  readonly field: Playfield;
  /** The current state, for tests and the end screen. */
  state(): RunState;
  /** Applies a lane request as if a key or tap had asked for it. */
  move(m: Move): void;
  destroy(): void;
}

export const RUN_HINT = 'Move with the left and right arrow keys, or A and D. On a touch screen, tap the left or right half of the road.';

/**
 * Plays one run (Req 4.1 to 4.6, 4.10): header, stage and live region. Each frame it takes at most one pending lane request,
 * runs the pure `step`, announces what happened and paints. The painter reads the pictures; the rules never do.
 */
export function mountRun(doc: Document, root: HTMLElement, deps: RunDeps): RunScreen {
  const wrap = doc.createElement('div');
  root.append(wrap);
  const header = createHeader(doc);
  const live = createAnnouncer(doc);
  let state = newRun(deps.seed, deps.level);
  let pending: Move | null = null;
  let ended = false;

  const field = createPlayfield(doc, wrap, {
    label: 'Photo Run. Dodge the monsters and grab the treasure.',
    hint: RUN_HINT,
    raf: deps.raf,
    caf: deps.caf,
    hooks: {
      onKey: ({ key, repeat }) => {
        const m = moveFromKey(key, repeat);
        if (m !== null) pending = m;
        return isGameKey(key);
      },
      onTap: ({ x }) => {
        const m = moveFromTap(x);
        if (m !== null) pending = m;
      },
    },
  });
  wrap.prepend(header.element);
  wrap.append(live.element);

  const palette = () => ({ bg: field.token('bg'), road: field.token('bg-2'), line: field.token('bone') });
  const draw = (): void => {
    field.paint((s, w, h) => paintRun(s, w, h, state, deps.assets, palette()));
    header.update(state);
  };

  field.start((dt, now) => {
    if (ended) return;
    const before = state;
    const r = step(state, { lane: pending ?? 0 }, dt);
    pending = null;
    state = r.state;
    live.offer(messagesFor(before, r.events, state));
    live.tick(now);
    draw();
    if (state.status === 'ended') {
      ended = true;
      field.stop();
      live.flush();
      deps.onEnd?.(state);
    }
  });
  draw();
  live.offer(messagesFor(state, [], state));
  field.focus();

  return {
    field,
    state: () => state,
    move: (m) => {
      pending = m;
    },
    destroy: () => {
      field.destroy();
      wrap.remove();
    },
  };
}
