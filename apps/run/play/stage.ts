import { createPlayfield, isMotionReduced } from '../../../skeleton/index';
import type { Playfield, PlayfieldTap, SoundOutput } from '../../../skeleton/index';
import { createCaption, cueFor, mainEvent } from '../draw/caption';
import { createHeader } from '../draw/header';
import { createAnnouncer, messagesFor } from '../draw/live';
import { hitEffect, NO_EFFECT } from '../draw/effects';
import { paintRun } from '../draw/render';
import type { Palette, RunAssets } from '../draw/render';
import { VISUAL_LANE_RATE } from '../draw/constants';
import { runToken } from '../theme';
import { guideOf } from '../game/levels';
import type { RunEvent, RunState } from '../game/types';

export const RUN_HINT = 'Move with the left and right arrow keys, or A and D. On a touch screen, tap the left or right half of the road.';

export interface RunStageDeps {
  /** The pictures to draw. Null until they exist (nothing is drawn then). */
  readonly assets: () => RunAssets | null;
  /** A tap or click on the road, as a share of its width and height. */
  readonly onTap?: (tap: PlayfieldTap) => void;
  readonly sound?: SoundOutput;
  readonly reducedMotion?: () => boolean;
  readonly raf?: (cb: (nowMs: number) => void) => number;
  readonly caf?: (handle: number) => void;
}

export interface RunStage {
  readonly field: Playfield;
  readonly element: HTMLElement;
  /**
   * Shows one state. `events` are what the step before it produced. In a demo (`demo: true`) there is no sound, no caption, no hit effect and no
   * announcement of lives or score, so Bones's stretch never reads as the player's run.
   */
  show(before: RunState | null, events: readonly RunEvent[], state: RunState, nowMs: number, opts?: { readonly demo?: boolean }): void;
  /** Shows a short visible label above the road (for example "Bones shows you"), or removes it. */
  setLabel(text: string | null): void;
  /** Says something in the live region at once. */
  say(text: string): void;
  destroy(): void;
}

const FONT_FALLBACK = 'sans-serif';

/** The header, caption, road and live region of a run, drawn from states handed to `show`. It holds no game state of its own. */
export function createRunStage(doc: Document, root: HTMLElement, deps: RunStageDeps): RunStage {
  const wrap = doc.createElement('div');
  root.append(wrap);
  const header = createHeader(doc);
  const live = createAnnouncer(doc);
  const caption = createCaption(doc);
  const label = doc.createElement('p');
  label.className = 'run-demo-label';
  label.style.cssText = 'margin:0 auto var(--bones-space-2);max-width:960px;font-weight:700;font-size:1.25rem';
  label.hidden = true;
  const reduced = deps.reducedMotion ?? (() => isMotionReduced(doc));
  let hitAt: number | null = null;
  let level: RunState['level'] = 'L1';
  // The lane as drawn, eased towards the real lane. View-only: the game state never sees it.
  let visualLane = 0;
  let lastMs: number | null = null;

  const field = createPlayfield(doc, wrap, {
    label: 'Photo Run. Dodge the monsters and grab the treasure.',
    hint: RUN_HINT,
    aspect: 16 / 10,
    maxWidth: 1120,
    raf: deps.raf,
    caf: deps.caf,
    hooks: { ...(deps.onTap ? { onTap: deps.onTap } : {}) },
  });
  wrap.prepend(label);
  wrap.prepend(caption.element);
  wrap.prepend(header.element);
  wrap.append(live.element);

  const palette = (): Palette => {
    const f = field.token('font-display');
    const style = doc.defaultView?.getComputedStyle(field.element);
    const read = (name: string): string => style?.getPropertyValue(name) ?? '';
    return {
      bg: field.token('bg'),
      line: field.token('bone'),
      flash: field.token('danger'),
      arrow: field.token('accent-warm'),
      edge: field.token('accent-warm'),
      font: f === 'currentColor' ? FONT_FALLBACK : f,
      groundFar: runToken(read, '--run-ground-far'),
      groundNear: runToken(read, '--run-ground-near'),
      roadFar: runToken(read, '--run-road-far'),
      roadNear: runToken(read, '--run-road-near'),
      shadow: runToken(read, '--run-shadow'),
    };
  };

  return {
    field,
    element: wrap,
    show(before, events, state, nowMs, opts = {}) {
      const demo = opts.demo === true;
      level = state.level;
      const guide = guideOf(level);
      if (!demo) {
        live.offer(messagesFor(before ?? state, events, state, guide !== 'none'));
        live.tick(nowMs);
        for (const e of events) {
          deps.sound?.play(cueFor(e));
          if (e.kind === 'hit') hitAt = nowMs;
        }
        const main = mainEvent(events);
        if (main) caption.show(cueFor(main), nowMs);
        caption.tick(nowMs);
        if (state.status === 'ended') live.flush();
      }
      const assets = deps.assets();
      if (assets) {
        const effect = demo || hitAt === null ? NO_EFFECT : hitEffect(nowMs - hitAt, reduced());
        const still = reduced();
        const dt = lastMs === null ? 0 : Math.max(0, (nowMs - lastMs) / 1000);
        // Ease towards the real lane (or snap when motion is reduced), never overshooting it.
        const gap = state.lane - visualLane;
        visualLane = still || Math.abs(gap) <= VISUAL_LANE_RATE * dt ? state.lane : visualLane + Math.sign(gap) * VISUAL_LANE_RATE * dt;
        field.paint((s, w, h) => paintRun(s, w, h, state, assets, palette(), { effect, guide, visualLane, timeS: nowMs / 1000, reducedMotion: still }));
      }
      lastMs = nowMs;
      header.update(state);
    },
    setLabel(text) {
      label.hidden = text === null;
      label.textContent = text ?? '';
    },
    say(text) {
      live.offer([text]);
      live.flush();
    },
    destroy() {
      field.destroy();
      wrap.remove();
    },
  };
}
