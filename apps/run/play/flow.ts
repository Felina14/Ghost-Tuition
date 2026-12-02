/**
 * The Photo Run flow inside `#/run` (photo-run-polish Req 12), as a pure step machine: choose a picture, tap three stickers, press Play,
 * watch Bones's opening stretch, see the start overlay, run, and see the end. The work view holds the current step and feeds it events;
 * nothing here touches the page.
 */
export type FlowStep = 'choose' | 'tap' | 'ready' | 'demo' | 'overlay' | 'running' | 'done';

export type FlowEvent =
  /** A photo or a sample scene was chosen. */
  | { readonly kind: 'picture' }
  /** The tray changed: the number of stickers, and whether a cut or a "Tap again" is still waiting. */
  | { readonly kind: 'progress'; readonly stickers: number; readonly waiting: boolean }
  | { readonly kind: 'play' }
  | { readonly kind: 'demo_end' }
  /** The first arrow key, A, D or tap on the road at the start overlay. */
  | { readonly kind: 'first_input' }
  | { readonly kind: 'run_end' }
  /** The lesson gave a fresh run: a retry, a dropped run after a pause, or a new item or level. */
  | { readonly kind: 'fresh_run' };

/** Stickers a run needs: a hero, a monster and a treasure. */
export const STICKERS_NEEDED = 3;

/** True when Play may start the run: all three stickers exist and nothing is waiting. */
export function canPlay(stickers: number, waiting: boolean): boolean {
  return stickers >= STICKERS_NEEDED && !waiting;
}

/** The text reason shown beside a disabled Play button (Req 12.5), or '' when Play is enabled. */
export function playReason(stickers: number, waiting: boolean): string {
  if (waiting) return 'Wait for the sticker to finish.';
  if (stickers < STICKERS_NEEDED) return `Tap a hero, a monster and a treasure first: ${Math.max(0, stickers)} of ${STICKERS_NEEDED} ready.`;
  return '';
}

/** The next step for an event. An event that does not fit the step changes nothing. */
export function nextStep(step: FlowStep, event: FlowEvent): FlowStep {
  switch (event.kind) {
    case 'picture':
      return step === 'choose' ? 'tap' : step;
    case 'progress':
      if (step !== 'tap' && step !== 'ready') return step;
      return canPlay(event.stickers, event.waiting) ? 'ready' : 'tap';
    case 'play':
      return step === 'ready' ? 'demo' : step;
    case 'demo_end':
      return step === 'demo' ? 'overlay' : step;
    case 'first_input':
      return step === 'overlay' ? 'running' : step;
    case 'run_end':
      return step === 'running' ? 'done' : step;
    case 'fresh_run':
      return step === 'running' || step === 'done' ? 'overlay' : step;
  }
}

/** True for the steps where the setup (pictures, taps, tray, Play) is on screen; the road is shown in the others. */
export const isSetupStep = (step: FlowStep): boolean => step === 'choose' || step === 'tap' || step === 'ready';
