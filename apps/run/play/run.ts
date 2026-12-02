import type { SoundOutput } from '../../../skeleton/index';
import type { RunAssets } from '../draw/render';
import { moveFromTap } from '../game/input';
import type { Move } from '../game/input';
import { newRun, step } from '../game/step';
import type { RunLevel, RunState } from '../game/types';
import { moveFromKey, isGameKey } from '../game/input';
import { createRunStage, RUN_HINT } from './stage';
import type { RunStage } from './stage';

export { RUN_HINT };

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
  readonly stage: RunStage;
  /** The playing surface, for tests. */
  readonly field: RunStage['field'];
  /** The current state, for tests and the end screen. */
  state(): RunState;
  /** Applies a lane request as if a key or tap had asked for it. */
  move(m: Move): void;
  destroy(): void;
}

/**
 * Plays one run on its own, with its own game state (the dev page uses this; the lesson uses the same stage, drawn from its Interpreter). Each frame it takes
 * at most one pending lane request, runs the pure `step`, and hands the result to the stage.
 */
export function mountRun(doc: Document, root: HTMLElement, deps: RunDeps): RunScreen {
  let state = newRun(deps.seed, deps.level);
  let pending: Move | null = null;
  let ended = false;

  const stage = createRunStage(doc, root, {
    assets: () => deps.assets,
    sound: deps.sound,
    reducedMotion: deps.reducedMotion,
    raf: deps.raf,
    caf: deps.caf,
    onTap: ({ x }) => {
      const m = moveFromTap(x);
      if (m !== null) pending = m;
    },
  });
  // Keys go to the stage's own element here (the lesson delivers its declared keys instead).
  const stageEl = stage.element.querySelector('.playfield') as HTMLElement;
  stageEl.addEventListener('keydown', (e) => {
    const m = moveFromKey(e.key, e.repeat);
    if (m !== null) pending = m;
    if (isGameKey(e.key)) e.preventDefault();
  });

  stage.field.start((dt, now) => {
    if (ended) return;
    const before = state;
    const r = step(state, { lane: pending ?? 0 }, dt);
    pending = null;
    state = r.state;
    stage.show(before, r.events, state, now);
    if (state.status === 'ended') {
      ended = true;
      stage.field.stop();
      deps.onEnd?.(state);
    }
  });
  stage.show(null, [], state, 0);
  stage.field.focus();

  return {
    stage,
    field: stage.field,
    state: () => state,
    move: (m) => {
      pending = m;
    },
    destroy: () => stage.destroy(),
  };
}
