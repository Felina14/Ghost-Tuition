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
import { runStageLayout } from './layout';
import type { FlowEvent, FlowStep } from './flow';
import { createRunStage } from './stage';
import type { RunStage } from './stage';

/** What the work view is doing now: one step of the flow (`play/flow.ts`). */
export type WorkPhase = FlowStep;

export const DEMO_LABEL = 'Bones shows you';
/** The one primary button after the three stickers (photo-run-polish Req 12.3). */
export const PLAY_LABEL = 'Play';
/** The one primary button under the road at the start overlay. */
export const START_RUN_LABEL = 'Start the run';
/** The one primary button under the road at the end overlay. */
export const PLAY_AGAIN_LABEL = 'Play again';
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
.run-work{box-sizing:border-box;display:flex;flex-direction:column;overflow:hidden}
.run-work .run-stage-area{display:flex;flex-direction:column;align-items:center}
.run-work .run-row{display:flex;gap:var(--bones-space-3);align-items:center;justify-content:center;width:100%;height:56px;margin-top:var(--bones-space-2)}
.run-work .run-row .run-sound{position:absolute;right:0}
.run-work .run-row{position:relative}
.run-work > .run-actions{flex:0 0 auto;margin:var(--bones-space-2) 0 0;min-height:56px}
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
    // The keys are said by the overlays and listed in the lesson's Tools tray, so the line under the road is for screen readers only.
    hintVisible: false,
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
        leaveEnd();
        return;
      }
      if (phase !== 'running') return;
      const m = moveFromTap(x);
      if (m !== null) host.press(m === -1 ? 'ArrowLeft' : 'ArrowRight');
    },
  });

  // The row directly under the road: the one primary action of the moment (Start the run, then nothing while running, then Play again),
  // and a small sound switch (off by default).
  stageHost.className = 'run-stage-area';
  const tools = doc.createElement('div');
  tools.className = 'run-row';
  const runButton = doc.createElement('button');
  runButton.type = 'button';
  runButton.className = 'primary';
  runButton.addEventListener('click', () => {
    if (phase === 'overlay') beginRun();
    else if (phase === 'done') leaveEnd();
  });
  tools.append(runButton);
  const soundButton = doc.createElement('button');
  soundButton.type = 'button';
  soundButton.className = 'run-sound';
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
    runButton.hidden = phase !== 'overlay' && phase !== 'done';
    runButton.textContent = phase === 'done' ? PLAY_AGAIN_LABEL : START_RUN_LABEL;
  };

  const go = (event: FlowEvent): void => {
    phase = nextStep(phase, event);
    sync();
  };

  /** The last state of the run that just ended. The end overlay is drawn from it until the player moves on, even after the lesson has given a fresh run. */
  let endState: RunState | null = null;
  /** True once the player asked to go on and the lesson is giving a fresh attempt. */
  let awaitingFresh = false;

  /** The road between runs: the start overlay at `overlay`, the end overlay (from the ended run) when `done`. */
  const draw = (): void => {
    if (phase === 'done' && endState) {
      stage.show(null, [], endState, frameNow, { phase: 'after', canRetry: true });
      return;
    }
    const p: OverlayPhase = phase === 'overlay' ? 'before' : 'running';
    if (committed) stage.show(null, [], committed.state, frameNow, { phase: p });
  };

  /**
   * The end overlay stays until a key, a tap or Play again (Felina's review). Then the next run's start overlay: after a run that did not
   * pass the lesson is asked for a fresh attempt first; after one that passed the lesson has already moved on to the next run.
   */
  function leaveEnd(): void {
    if (phase !== 'done') return;
    if (committed?.outcome?.kind === 'failed') {
      awaitingFresh = true;
      host.retry();
      return;
    }
    endState = null;
    go({ kind: 'fresh_run' });
    toOverlay();
  }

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
    stage.say('Ready... Go!');
    stage.field.focus();
  }

  play.addEventListener('click', () => {
    if (phase === 'ready' && canPlay(progress.stickers, progress.waiting)) beginDemo();
  });
  // At the start overlay the first arrow key (or A or D) starts the run; the lesson also delivers that key to the run as its first move.
  const onKey = (e: KeyboardEvent): void => {
    if (e.repeat || !isGameKey(e.key)) return;
    if (phase === 'overlay') beginRun();
    else if (phase === 'done') leaveEnd();
  };
  doc.addEventListener('keydown', onKey);

  const screen = mountSetup(doc, setupHost, {
    ...deps.setup,
    onPicture: () => go({ kind: 'picture' }),
    tools: false,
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
    resize(width, height) {
      // The room the lesson gives the work area (its leanLayout work slot). The road takes the largest 16:10 size that leaves its button row
      // under it; the setup fits above its Play row. Nothing depends on how tall the content happens to be.
      root.style.width = `${Math.floor(width)}px`;
      root.style.height = `${Math.floor(height)}px`;
      const l = runStageLayout(width, height);
      stage.setSize(l.field.w, l.field.h);
      screen.layout(width, Math.max(1, height));
    },
    update(state) {
      if (destroyed) return;
      last = state;
      const c = readCommitted(state.committed);
      committed = c;
      const key = `${state.item?.id ?? ''}|${state.supportLevel}`;
      // A run that passed moves the lesson on to its next item in the same notification: see the outcome first, so the end overlay shows.
      if (phase === 'running' && c && c.outcome !== null && assets) {
        go({ kind: 'run_end' });
        endState = c.state;
        awaitingFresh = false;
        shownSig = '';
        stage.show(prevRun, c.events, c.state, frameNow, { phase: 'after', canRetry: true });
        prevRun = c.state;
      }
      // Tell the Interpreter which item and level are on the stage, whenever either changes (so a new level starts a fresh run).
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
        // The run is over once the Interpreter gives an outcome: the end overlay comes with the step's last messages and stays until the
        // player moves on.
        const ended = c.outcome !== null;
        if (ended) {
          go({ kind: 'run_end' });
          endState = c.state;
          awaitingFresh = false;
        }
        const sig = `${c.attempt}|${c.state.distance}|${c.state.lane}|${c.state.lives}|${c.state.score}|${ended}`;
        if (sig !== shownSig) {
          shownSig = sig;
          stage.show(prevRun, c.events, c.state, frameNow, ended ? { phase: 'after', canRetry: true } : {});
          prevRun = c.state;
        }
        return;
      }
      if (phase === 'done') {
        // A fresh run from the lesson does not end the end overlay by itself; only the player does (or the fresh attempt the player asked for).
        if (c.outcome === null && awaitingFresh) {
          awaitingFresh = false;
          endState = null;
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
