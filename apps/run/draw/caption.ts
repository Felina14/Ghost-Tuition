import { cueCaption } from '../../../skeleton/index';
import type { SoundCueName } from '../../../skeleton/index';
import type { RunEvent } from '../game/types';
import { CAPTION_MS } from './constants';

const CUE_OF: Readonly<Record<RunEvent['kind'], SoundCueName>> = { lane: 'move', grab: 'grab', hit: 'hit', ended: 'end' };

/** The cue that goes with a game event. One cue for each kind of event. */
export function cueFor(event: RunEvent): SoundCueName {
  return CUE_OF[event.kind];
}

const PRIORITY: readonly RunEvent['kind'][] = ['ended', 'hit', 'grab', 'lane'];

/** The event whose caption is shown when several happen in one step: the end, then a hit, then a grab, then a lane move. Null when there are none. */
export function mainEvent(events: readonly RunEvent[]): RunEvent | null {
  for (const kind of PRIORITY) {
    const e = events.find((x) => x.kind === kind);
    if (e) return e;
  }
  return null;
}

export interface Caption {
  readonly element: HTMLElement;
  /** Shows the caption of a cue. */
  show(name: SoundCueName, nowMs: number): void;
  /** Clears it after CAPTION_MS. Call once per frame. */
  tick(nowMs: number): void;
}

const STYLE = `
.run-caption{min-height:2.5rem;max-width:960px;margin:0 auto var(--bones-space-2);font-size:1.25rem;font-weight:700;color:var(--bones-text)}
.run-caption span{display:inline-block;padding:0 var(--bones-space-3);background:var(--bones-surface);border:2px solid var(--bones-border-control);border-radius:var(--bones-radius-pill);line-height:2.25rem}
.run-caption span[data-cue="hit"],.run-caption span[data-cue="end"]{border-color:var(--bones-danger)}
.run-caption span[data-cue="grab"]{border-color:var(--bones-label-success)}
`;

/**
 * A short visible caption for every sound cue (Req 4.9), shown with or without sound, so nothing depends on hearing. It is plain
 * text beside a coloured border (never colour alone) and is not a live region: the live region already says hits, treasure and the end.
 */
export function createCaption(doc: Document): Caption {
  const el = doc.createElement('div');
  el.className = 'run-caption';
  const style = doc.createElement('style');
  style.textContent = STYLE;
  el.append(style);
  let chip: HTMLElement | null = null;
  let until = 0;
  return {
    element: el,
    show(name, nowMs) {
      chip?.remove();
      chip = doc.createElement('span');
      chip.dataset['cue'] = name;
      chip.textContent = cueCaption(name);
      el.append(chip);
      until = nowMs + CAPTION_MS;
    },
    tick(nowMs) {
      if (chip && nowMs >= until) {
        chip.remove();
        chip = null;
      }
    },
  };
}
