// The stroke guide on the screen (G2): draws the guide on one or more canvases, plays the captioned demonstration, and offers the
// "Show me again" control. Browser-bound parts are behind thin interfaces (`GuideTarget`, `FrameScheduler`) so tests run without a canvas
// or a real clock. The guide never judges anything and never changes the lesson.
import { button } from '../ui/components/button';
import { demoAt, demoTimeline, buildGuide, EMPTY_GUIDE, type DemoTimeline, type GuideModel } from './guide';
import { guideScene, paintScene, type CanvasLike, type GuideColors } from './guideDraw';
import type { GuideMode, StepGuide } from '../types/lesson';

/** A canvas the guide draws on. Its size is read each time, so a resize needs no call. */
export interface GuideTarget {
  width(): number;
  height(): number;
  context(): CanvasLike | null;
}

/** The real target for a canvas element. */
export function canvasTarget(canvas: HTMLCanvasElement): GuideTarget {
  return { width: () => canvas.width, height: () => canvas.height, context: () => canvas.getContext('2d') as CanvasLike | null };
}

/** Animation frames. `request` calls back with a time in milliseconds on the same base as `now`. */
export interface FrameScheduler {
  request(callback: (timeMs: number) => void): number;
  cancel(handle: number): void;
}

export interface GuideViewDeps {
  readonly doc: Document;
  readonly targets: readonly GuideTarget[];
  readonly colors: GuideColors;
  /** True under `prefers-reduced-motion`: the demonstration is then a static numbered sequence. */
  readonly reducedMotion: () => boolean;
  readonly scheduler: FrameScheduler;
  /** Milliseconds, the same base as the scheduler's callback time. */
  readonly now: () => number;
}

export interface GuideView {
  /** The "Show me again" control and the caption list. Put it next to the writing area. */
  readonly element: HTMLElement;
  /** Shows the guide of a step. `key` names the step; a new key ends a demonstration and a static sequence. The same key and mode do nothing. */
  setStep(guide: StepGuide | undefined, key: string, mode: GuideMode): void;
  /** "Show me again": plays the strokes in order with their captions, or shows the numbered sequence under reduced motion. */
  replay(): void;
  /** The learner started writing: a static sequence or a demonstration in progress gives way to the guide of the support level. */
  onLearnerStroke(): void;
  /** What the view shows now, for tests and for the caption line. */
  state(): { readonly mode: GuideMode; readonly playing: boolean; readonly sequence: boolean; readonly strokes: number; readonly caption: string | null };
  destroy(): void;
}

export function createGuideView(deps: GuideViewDeps): GuideView {
  const { doc } = deps;
  let model: GuideModel = EMPTY_GUIDE;
  let timeline: DemoTimeline = demoTimeline(EMPTY_GUIDE);
  let key = '';
  let mode: GuideMode = 'none';
  let playing = false;
  let sequence = false;
  let startedAt = 0;
  let handle: number | null = null;
  let caption: string | null = null;

  const root = doc.createElement('div');
  root.className = 'bones-guide';
  root.setAttribute('role', 'group');
  root.setAttribute('aria-label', 'Writing guide');
  const replayButton = button(doc, { label: 'Show me again', variant: 'secondary', onClick: () => view.replay() });
  const list = doc.createElement('ol');
  list.className = 'bones-guide-captions';
  list.setAttribute('aria-label', 'How to write it');
  const now = doc.createElement('p');
  now.className = 'bones-guide-now';
  now.setAttribute('role', 'status');
  root.append(replayButton, list, now);
  root.hidden = true;

  const paint = (frame: ReturnType<typeof demoAt> | null): void => {
    for (const t of deps.targets) {
      const ctx = t.context();
      if (!ctx) continue;
      paintScene(ctx, guideScene(model, mode, t.width(), t.height(), frame, sequence), deps.colors, t.width(), t.height());
    }
  };

  const renderList = (current: number | null): void => {
    list.replaceChildren();
    model.strokes.forEach((s, i) => {
      const li = doc.createElement('li');
      li.textContent = s.caption;
      if (current === i) {
        li.setAttribute('aria-current', 'step');
        li.textContent = `Now: ${s.caption}`;
      }
      list.append(li);
    });
  };

  /** The caption list is shown with a dotted or full guide, during a demonstration and for the static sequence; with no guide it is hidden. */
  const refreshChrome = (current: number | null): void => {
    root.hidden = model.strokes.length === 0;
    list.hidden = !(mode !== 'none' || playing || sequence);
    renderList(current);
    now.textContent = playing || sequence ? (caption ?? '') : '';
  };

  const stop = (): void => {
    if (handle !== null) deps.scheduler.cancel(handle);
    handle = null;
    playing = false;
    caption = null;
  };

  const showStatic = (): void => {
    paint(null);
    refreshChrome(null);
  };

  const frameLoop = (timeMs: number): void => {
    handle = null;
    if (!playing) return;
    const frame = demoAt(timeline, timeMs - startedAt);
    caption = frame.caption;
    if (frame.done) {
      stop();
      showStatic();
      return;
    }
    paint(frame);
    refreshChrome(frame.stroke);
    handle = deps.scheduler.request(frameLoop);
  };

  const view: GuideView = {
    element: root,
    setStep(guide, newKey, newMode) {
      if (newKey === key && newMode === mode) return;
      const sameStep = newKey === key;
      if (!sameStep) {
        stop();
        sequence = false;
        model = buildGuide(guide);
        timeline = demoTimeline(model);
        key = newKey;
      }
      mode = newMode;
      if (!playing) showStatic();
    },
    replay() {
      if (model.strokes.length === 0) return;
      stop();
      if (deps.reducedMotion()) {
        // No animation: every stroke at once, numbered, with its caption in the list.
        sequence = true;
        caption = `All ${model.strokes.length} ${model.strokes.length === 1 ? 'stroke' : 'strokes'}, in order, are shown with their numbers.`;
        paint(null);
        refreshChrome(null);
        return;
      }
      sequence = false;
      playing = true;
      startedAt = deps.now();
      frameLoop(startedAt);
    },
    onLearnerStroke() {
      if (!playing && !sequence) return;
      stop();
      sequence = false;
      showStatic();
    },
    state: () => ({ mode, playing, sequence, strokes: model.strokes.length, caption }),
    destroy() {
      stop();
      for (const t of deps.targets) t.context()?.clearRect(0, 0, t.width(), t.height());
      root.remove();
    },
  };
  return view;
}
