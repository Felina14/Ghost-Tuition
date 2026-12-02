import { createPlayfield, isMotionReduced } from '../../../skeleton/index';
import type { Playfield, SoundOutput } from '../../../skeleton/index';
import { createCaption, cueFor, mainEvent } from '../draw/caption';
import { hitEffect, NO_EFFECT } from '../draw/effects';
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
  /** Plays a cue for each game event. Off until the sound setting turns it on. Every cue also shows a caption, with or without sound. */
  readonly sound?: SoundOutput;
  /** True when motion should be left out. Defaults to the page's setting (reduced motion or Motion off). */
  readonly reducedMotion?: () => boolean;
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
  const caption = createCaption(doc);
  const reduced = deps.reducedMotion ?? (() => isMotionReduced(doc));
  /** When the last hit happened, in frame time, or null. */
  let hitAt: number | null = null;
  let frameNow = 0;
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
  wrap.prepend(caption.element);
  wrap.prepend(header.element);
  wrap.append(live.element);

  const palette = () => ({ bg: field.token('bg'), road: field.token('bg-2'), line: field.token('bone'), flash: field.token('danger') });
  const draw = (): void => {
    const effect = hitAt === null ? NO_EFFECT : hitEffect(frameNow - hitAt, reduced());
    field.paint((s, w, h) => paintRun(s, w, h, state, deps.assets, palette(), effect));
    header.update(state);
  };

  field.start((dt, now) => {
    if (ended) return;
    frameNow = now;
    const before = state;
    const r = step(state, { lane: pending ?? 0 }, dt);
    pending = null;
    state = r.state;
    live.offer(messagesFor(before, r.events, state));
    live.tick(now);
    // Every event has a cue, and every cue a caption (Req 4.9), whether or not sound is on.
    for (const e of r.events) {
      deps.sound?.play(cueFor(e));
      if (e.kind === 'hit') hitAt = now;
    }
    const main = mainEvent(r.events);
    if (main) caption.show(cueFor(main), now);
    caption.tick(now);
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
