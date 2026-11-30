// Draws a generated demonstration, or the placeholder, in the "Bones shows you" panel (first-run-fixes 5.4). Browser-bound; it is exercised in Node with jsdom. It only
// shows: it reads a player and a list of steps, and it never judges anything.
import { renderBoard } from '../board/render';
import { renderIllustration } from '../illustration/illustration';
import { demoAt, demoTimeline, buildGuide, type GuideModel } from '../strokes/guide';
import { guideScene, paintScene, type CanvasLike, type GuideColors } from '../strokes/guideDraw';
import type { ItemIllustration } from '../types/lesson';
import { h } from '../ui/dom';
import type { DemoStep } from './model';
import type { DemoPlayer } from './player';
import { renderPlaceholder } from './placeholder';

export interface DemoViewOptions {
  readonly doc: Document;
  /** A fresh coach character (size about 96) each time it is called, since a node can only be in one place. Decorative. */
  readonly character: () => Element;
  /** Drawing colours for strokes, read from the shared tokens. Null: the strokes are not painted (the caption still says what to do). */
  readonly colors: () => GuideColors | null;
}

export type DemoViewMode = 'none' | 'generated' | 'placeholder';

export interface DemoView {
  readonly element: HTMLElement;
  showGenerated(steps: readonly DemoStep[], player: DemoPlayer): void;
  showPlaceholder(text: string): void;
  /** Hides the view (a recording is shown on the canvas instead). */
  clear(): void;
  mode(): DemoViewMode;
  /** Repaints the stroke being drawn. Call it on every animation frame; it does nothing when nothing moves. */
  tick(): void;
  destroy(): void;
}

const CANVAS_W = 480;
const CANVAS_H = 420;
/** The six dots of one cell in reading order: two columns of three, as the dots are numbered. */
const CELL: readonly (readonly [number, number, number])[] = [[1, 0.3, 0.2], [2, 0.3, 0.5], [3, 0.3, 0.8], [4, 0.7, 0.2], [5, 0.7, 0.5], [6, 0.7, 0.8]];

/** The six-dot cell as an illustration, so it is drawn by the Skeleton's own labelled-dot picture: each dot is numbered text, and a raised dot is filled while the others are outlined. */
export function cellIllustration(on: readonly number[]): ItemIllustration {
  return {
    caption: on.length === 0 ? 'No dots are raised' : `Raised dots: ${on.join(', ')}`,
    shapes: CELL.map(([n, x, y]) => ({ id: `dot${n}`, kind: 'dot' as const, x, y, label: String(n), part: `dot ${n}`, on: on.includes(n) })),
  };
}

export function createDemoView(opts: DemoViewOptions): DemoView {
  const { doc } = opts;
  const element = h(doc, 'div', 'bones-demo-view');
  element.hidden = true;
  const coach = h(doc, 'div', 'bones-demo-coach');
  coach.setAttribute('aria-hidden', 'true');
  const visual = h(doc, 'div', 'bones-demo-visual');
  const stepLine = h(doc, 'div', 'bones-demo-step');
  const live = h(doc, 'div', 'bones-sr-only'); // the same caption for a screen reader, once for each step (a live region, without the status role the lesson's own announcements use)
  live.setAttribute('aria-live', 'polite');
  const placeholder = renderPlaceholder(doc);
  element.append(coach, visual, stepLine, live, placeholder.element);

  let mode: DemoViewMode = 'none';
  let player: DemoPlayer | null = null;
  let steps: readonly DemoStep[] = [];
  let off: (() => void) | null = null;
  let canvas: HTMLCanvasElement | null = null;
  let model: GuideModel | null = null;
  let timeline: ReturnType<typeof demoTimeline> | null = null;
  let lastPaint = '';

  const stopListening = (): void => {
    off?.();
    off = null;
    player = null;
    canvas = null;
    model = null;
    timeline = null;
    lastPaint = '';
  };

  const paintStrokes = (): void => {
    if (!canvas || !model || !timeline || !player) return;
    const colors = opts.colors();
    const ctx = colors ? (canvas.getContext('2d') as CanvasLike | null) : null;
    if (!ctx || !colors) return;
    const playing = player.state() === 'Playing' && player.progress() < 1;
    const frame = playing ? demoAt(timeline, player.progress() * timeline.totalMs) : null;
    const key = playing ? `${player.frameIndex()}|${(frame?.finished ?? 0)}|${(frame?.progress ?? 0).toFixed(3)}` : `${player.frameIndex()}|static`;
    if (key === lastPaint) return;
    lastPaint = key;
    // While it plays the strokes are drawn one by one; at rest (paused, stepped to, ended, reduced motion) the whole numbered sequence is shown.
    paintScene(ctx, guideScene(model, 'full', canvas.width, canvas.height, frame, !playing), colors, canvas.width, canvas.height);
  };

  const renderStep = (): void => {
    if (!player) return;
    const i = player.frameIndex();
    const step = steps[i];
    visual.replaceChildren();
    canvas = null;
    model = null;
    timeline = null;
    lastPaint = '';
    if (!step) return;
    stepLine.textContent = steps.length > 1 ? `Step ${i + 1} of ${steps.length}: ${step.caption}` : step.caption;
    live.textContent = step.caption;
    const v = step.visual;
    visual.hidden = v === undefined;
    if (!v) return;
    if (v.kind === 'board') {
      const board = renderBoard(doc);
      board.update({ board: v.board, mode: 'visible', liveText: step.caption });
      visual.append(board.element);
    } else if (v.kind === 'strokes') {
      canvas = h(doc, 'canvas', 'bones-demo-canvas-strokes');
      canvas.width = CANVAS_W;
      canvas.height = CANVAS_H;
      canvas.setAttribute('role', 'img');
      canvas.setAttribute('aria-label', step.caption);
      model = buildGuide({ strokes: v.strokes });
      timeline = demoTimeline(model);
      visual.append(canvas);
      paintStrokes();
    } else {
      const picture = renderIllustration(doc, visual);
      picture.update({ illustration: v.kind === 'dots' ? cellIllustration(v.on) : v.illustration, mistakePart: null, result: null });
    }
  };

  const show = (next: DemoViewMode): void => {
    mode = next;
    element.hidden = next === 'none';
    coach.replaceChildren(...(next === 'none' ? [] : [opts.character()]));
    visual.hidden = next !== 'generated';
    stepLine.hidden = next !== 'generated';
    live.hidden = next !== 'generated';
    placeholder.element.hidden = next !== 'placeholder';
  };

  return {
    element,
    showGenerated(newSteps, newPlayer) {
      stopListening();
      steps = newSteps;
      player = newPlayer;
      show('generated');
      placeholder.setText('');
      off = newPlayer.subscribe(renderStep);
      renderStep();
    },
    showPlaceholder(text) {
      stopListening();
      steps = [];
      show('placeholder');
      visual.replaceChildren();
      stepLine.textContent = '';
      live.textContent = '';
      placeholder.setText(text);
    },
    clear() {
      stopListening();
      steps = [];
      show('none');
      visual.replaceChildren();
      stepLine.textContent = '';
      live.textContent = '';
      placeholder.setText('');
    },
    mode: () => mode,
    tick: paintStrokes,
    destroy() {
      stopListening();
      element.remove();
    },
  };
}
