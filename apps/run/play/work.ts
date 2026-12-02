import { createSoundOutput } from '../../../skeleton/index';
import type { SoundOutput, WorkHost, WorkState, WorkView } from '../../../skeleton/index';
import { PRE_RUN_HINT, PRE_RUN_TITLE } from '../draw/constants';
import type { OverlayPhase } from '../draw/render';
import { readCommitted } from '../game/committed';
import type { RunCommitted } from '../game/committed';
import { demoDone, demoStep, newDemo } from '../game/demo';
import { readTarget } from '../game/attempt';
import { isGameKey, moveFromTap } from '../game/input';
import { runLevelOf } from '../game/levels';
import type { RunState } from '../game/types';
import { mountSetup } from '../setup/screen';
import type { SetupDeps, SetupResult } from '../setup/screen';
import { RUN_THEME_CSS, RUN_TOKENS_CSS } from '../theme';
import { canPlay, isSetupStep, nextStep, playReason } from './flow';
import type { FlowEvent, FlowStep } from './flow';
import { createRunStage } from './stage';
import type { RunStage } from './stage';

/** What the work view is doing now: one step of the flow (`play/flow.ts`). */
export type WorkPhase = FlowStep;

export const DEMO_LABEL = 'Bones shows you';
/** The one primary button after the three stickers (photo-run-polish Req 12.3). */
export const PLAY_LABEL = 'Play';
/** What the live region says at the start overlay: the overlay's own words, because the canvas cannot be read. */
export const READY_TEXT = `${PRE_RUN_TITLE} ${PRE_RUN_HINT}.`;

export interface WorkDeps {
  /** Replaced in tests. */
  readonly setup?: Pick<SetupDeps, 'cut' | 'loadScene' | 'pickerDeps' | 'scenes'>;
  readonly sound?: SoundOutput;
  readonly reducedMotion?: () => boolean;
  readonly raf?: (cb: (nowMs: number) => void) => number;
  readonly caf?: (handle: number) => void;
}

export interface WorkControl extends WorkView {
  /** For tests. */
  phase(): WorkPhase;
}

const STYLE = `
.run-work .run-actions{display:flex;flex-wrap:wrap;gap:var(--bones-space-3);align-items:center;justify-content:center;max-width:960px;margin:var(--bones-space-3) auto 0}
.run-work button{min-height:var(--bones-control-height);padding:0 var(--bones-space-4);border-radius:var(--bones-radius-pill);border:2px solid var(--bones-bone);background:transparent;color:var(--bones-bone);font:inherit;font-weight:700;cursor:pointer}
.run-work button.primary{background:var(--bones-accent-warm);border-color:var(--bones-accent-warm);color:var(--bones-on-warm);min-height:56px}
.run-work button:disabled{border-color:var(--bones-border-control);color:var(--bones-text-muted);cursor:not-allowed}
.run-work button.primary:disabled{background:transparent}
.run-work button:focus-visible{outline:var(--bones-focus-width) solid var(--bones-focus-color);outline-offset:var(--bones-focus-offset)}
.run-work .run-why{color:var(--bones-text-muted);margin:var(--bones-space-2) auto 0;max-width:960px;text-align:center}
.run-work .run-tools{display:flex;justify-content:flex-end;max-width:960px;margin:var(--bones-space-2) auto 0}
`;

/**
 * The Photo Run work area inside the lesson (Req 5.1, 5.4, 5.5; photo-run-polish Req 12). One flow on one route: choose a sample scene or
 * "Use your own photo", tap a hero, a monster and a treasure (each with "Tap again"), then one primary Play button. Play starts Bones's
 * demo on the same road, a separate throwaway run that never reaches the Interpreter; then the start overlay waits for the first arrow key,
 * A, D or tap; then the player's run, drawn from what the Interpreter commits. The work view keeps no game state of its own.
 */
export function mountWork(host: WorkHost, deps: WorkDeps = {}): WorkControl {
  const doc = host.element.ownerDocument;
  const root = doc.createElement('div');
  root.className = 'run-work';
  const style = doc.createElement('style');
  style.textContent = RUN_THEME_CSS + RUN_TOKENS_CSS + STYLE;
  const setupHost = doc.createElement('div');
  const playBar = doc.createElement('div');
  playBar.className = 'run-actions';
  const stageHost = doc.createElement('div');
  stageHost.hidden = true;
  root.append(style, setupHost, playBar, stageHost);
  host.element.append(root);

  const sound = deps.sound ?? createSoundOutput();
  let assets: { photo: ImageBitmap; hero: ImageBitmap; monster: ImageBitmap; treasure: ImageBitmap } | null = null;
  let phase: WorkPhase = 'choose';
  let progress = { stickers: 0, waiting: false };
  let last: WorkState | null = null;
  let committed: RunCommitted | null = null;
  let contextKey = '';
  let runAttempt = -1;
  let ticksSent = 0;
  let demo: RunState | null = null;
  let frameNow = 0;
  let destroyed = false;
  /** The run state last shown and a signature of it, so a notification that changes nothing is not shown (or heard) twice. */
  let prevRun: RunState | null = null;
  let shownSig = '';

  const level = () => runLevelOf(last?.supportLevel ?? 'L1');
  const seed = () => readTarget(last?.item?.target).seed;

  // The one primary action after the three stickers, disabled with a reason in words until they exist (Req 12.3, 12.5).
  const play = doc.createElement('button');
  play.type = 'button';
  play.className = 'primary';
  play.textContent = PLAY_LABEL;
  const playWhy = doc.createElement('p');
  playWhy.className = 'run-why';
  playWhy.id = 'run-play-why';
  play.setAttribute('aria-describedby', playWhy.id);
  playBar.append(play, playWhy);

  const stage: RunStage = createRunStage(doc, stageHost, {
    assets: () => assets,
    sound,
    reducedMotion: deps.reducedMotion,
    raf: deps.raf,
    caf: deps.caf,
    onTap: ({ x }) => {
      // At the start overlay a tap on the road starts the run, as the overlay says.
      if (phase === 'overlay') {
        beginRun();
        return;
      }
      if (phase === 'done') {
        tryAgain();
        return;
      }
      if (phase !== 'running') return;
      const m = moveFromTap(x);
      if (m !== null) host.press(m === -1 ? 'ArrowLeft' : 'ArrowRight');
    },
  });

  // A small sound switch (off by default), under the road.
  const tools = doc.createElement('div');
  tools.className = 'run-tools';
  const soundButton = doc.createElement('button');
  soundButton.type = 'button';
  const paintSound = (): void => {
    soundButton.setAttribute('aria-pressed', String(sound.enabled()));
    soundButton.textContent = sound.enabled() ? 'Sound: on' : 'Sound: off';
  };
  paintSound();
  soundButton.addEventListener('click', () => {
    sound.setEnabled(!sound.enabled());
    paintSound();
  });
  tools.append(soundButton);
  stageHost.append(tools);

  const sync = (): void => {
    const setup = isSetupStep(phase);
    setupHost.hidden = !setup;
    stageHost.hidden = setup;
    playBar.hidden = phase !== 'tap' && phase !== 'ready';
    play.disabled = !canPlay(progress.stickers, progress.waiting) || !assets;
    playWhy.textContent = playReason(progress.stickers, progress.waiting);
    playWhy.hidden = playWhy.textContent === '';
  };

  const go = (event: FlowEvent): void => {
    phase = nextStep(phase, event);
    sync();
  };

  /** True after a run that did not pass: the end overlay says how to try again, and the next key or tap asks the lesson for a fresh attempt. */
  const canRetry = (): boolean => phase === 'done' && committed?.outcome?.kind === 'failed';

  /** The road between runs: the start overlay at `overlay`, the end overlay when `done`. */
  const draw = (): void => {
    const p: OverlayPhase = phase === 'done' ? 'after' : phase === 'overlay' ? 'before' : 'running';
    if (committed) stage.show(null, [], committed.state, frameNow, { phase: p, canRetry: canRetry() });
  };

  /** At the end overlay of a run that did not pass: the lesson gives a fresh attempt, which brings the start overlay back. */
  const tryAgain = (): void => {
    if (canRetry()) host.retry();
  };

  const toOverlay = (): void => {
    stage.say(READY_TEXT);
    draw();
  };

  const beginDemo = (): void => {
    if (!assets) return;
    demo = newDemo(seed(), level());
    stage.setLabel(DEMO_LABEL);
    stage.say(`${DEMO_LABEL}.`);
    go({ kind: 'play' });
    stage.show(null, [], demo, frameNow, { demo: true });
    stage.field.focus();
  };

  const endDemo = (): void => {
    demo = null;
    stage.setLabel(null);
    go({ kind: 'demo_end' });
    toOverlay();
  };

  function beginRun(): void {
    if (phase !== 'overlay' || !committed) return;
    runAttempt = committed.attempt;
    ticksSent = 0;
    prevRun = committed.state;
    shownSig = '';
    go({ kind: 'first_input' });
    stage.field.focus();
  }

  play.addEventListener('click', () => {
    if (phase === 'ready' && canPlay(progress.stickers, progress.waiting)) beginDemo();
  });
  // At the start overlay the first arrow key (or A or D) starts the run; the lesson also delivers that key to the run as its first move.
  const onKey = (e: KeyboardEvent): void => {
    if (e.repeat || !isGameKey(e.key)) return;
    if (phase === 'overlay') beginRun();
    else if (phase === 'done') tryAgain();
  };
  doc.addEventListener('keydown', onKey);

  const screen = mountSetup(doc, setupHost, {
    ...deps.setup,
    onPicture: () => go({ kind: 'picture' }),
    onProgress: (p) => {
      progress = p;
      go({ kind: 'progress', stickers: p.stickers, waiting: p.waiting });
    },
    onComplete: (r: SetupResult) => {
      const [hero, monster, treasure] = r.stickers;
      if (!hero || !monster || !treasure) return;
      // The run uses this photo and these stickers; a later "Tap again" replaces them here too.
      assets = { photo: r.photo, hero: hero.sticker, monster: monster.sticker, treasure: treasure.sticker };
      sync();
      if (phase === 'ready') play.focus();
    },
  });

  stage.field.start((dt, now) => {
    frameNow = now;
    if (destroyed) return;
    if (phase === 'demo' && demo) {
      const before = demo;
      const r = demoStep(demo, dt);
      demo = r.state;
      stage.show(before, r.events, demo, now, { demo: true });
      if (demoDone(demo)) endDemo();
    } else if (phase === 'running' && last && !last.paused) {
      ticksSent += 1;
      host.tick(dt);
    }
  });
  sync();

  return {
    phase: () => phase,
    update(state) {
      if (destroyed) return;
      last = state;
      const c = readCommitted(state.committed);
      committed = c;
      // Tell the Interpreter which item and level are on the stage, whenever either changes (so a new level starts a fresh run).
      const key = `${state.item?.id ?? ''}|${state.supportLevel}`;
      if (state.item && key !== contextKey) {
        contextKey = key;
        host.context();
        return; // the context makes the lesson notify again, with the fresh commit
      }
      if (!c || !assets) return;
      if (phase === 'running') {
        if (c.attempt !== runAttempt || (ticksSent > 0 && !c.started)) {
          go({ kind: 'fresh_run' });
          toOverlay();
          return;
        }
        // The run is over once the Interpreter gives an outcome: the end overlay comes with the step's last messages, and says how to try
        // again after a run that did not pass.
        const ended = c.outcome !== null;
        if (ended) go({ kind: 'run_end' });
        const sig = `${c.attempt}|${c.state.distance}|${c.state.lane}|${c.state.lives}|${c.state.score}|${ended}`;
        if (sig !== shownSig) {
          shownSig = sig;
          stage.show(prevRun, c.events, c.state, frameNow, ended ? { phase: 'after', canRetry: canRetry() } : {});
          prevRun = c.state;
        }
        return;
      }
      if (phase === 'done') {
        if (c.outcome === null) {
          go({ kind: 'fresh_run' });
          toOverlay();
        }
        return;
      }
      if (phase === 'overlay') draw();
    },
    destroy() {
      destroyed = true;
      doc.removeEventListener('keydown', onKey);
      stage.destroy();
      screen.destroy();
      sound.close();
      root.remove();
    },
  };
}
