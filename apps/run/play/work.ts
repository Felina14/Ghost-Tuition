import { createSoundOutput } from '../../../skeleton/index';
import type { SoundOutput, WorkHost, WorkState, WorkView } from '../../../skeleton/index';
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
import { PRE_RUN_HINT, PRE_RUN_TITLE } from '../draw/constants';
import { createRunStage } from './stage';
import type { RunStage } from './stage';

/** What the work view is doing now. */
export type WorkPhase = 'setup' | 'ready' | 'demo' | 'running' | 'done';

export const DEMO_LABEL = 'Bones shows you';
/** The run's own start button. Named apart from the lesson's generic Start control. */
export const START_LABEL = 'Start the run';
/** What the live region says on the start screen: the words of the canvas overlay, then the buttons. */
export const READY_TEXT = `${PRE_RUN_TITLE} ${PRE_RUN_HINT}, or press Start the run. Press Show me to watch Bones first.`;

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
.run-work button:focus-visible{outline:var(--bones-focus-width) solid var(--bones-focus-color);outline-offset:var(--bones-focus-offset)}
.run-work .run-why{color:var(--bones-text-muted);margin:var(--bones-space-2) auto 0;max-width:960px;text-align:center}
.run-work .run-tools{display:flex;justify-content:flex-end;max-width:960px;margin:var(--bones-space-2) auto 0}
`;

/**
 * The Photo Run work area inside the lesson (Req 5.1, 5.4, 5.5). It first runs the setup (choose a scene or photo, cut three stickers), then shows the road
 * drawn from what the Interpreter commits. It keeps no game state: ticks and lane moves go to the Interpreter, and the road shows what comes back. Bones's
 * demo is a separate, throwaway run drawn on the same road, labelled "Bones shows you"; it is never sent to the Interpreter and never touches the player's run.
 */
export function mountWork(host: WorkHost, deps: WorkDeps = {}): WorkControl {
  const doc = host.element.ownerDocument;
  const root = doc.createElement('div');
  root.className = 'run-work';
  const style = doc.createElement('style');
  style.textContent = RUN_THEME_CSS + RUN_TOKENS_CSS + STYLE;
  const setupHost = doc.createElement('div');
  const stageHost = doc.createElement('div');
  stageHost.hidden = true;
  root.append(style, setupHost, stageHost);
  host.element.append(root);

  const sound = deps.sound ?? createSoundOutput();
  let assets: { photo: ImageBitmap; hero: ImageBitmap; monster: ImageBitmap; treasure: ImageBitmap } | null = null;
  let phase: WorkPhase = 'setup';
  let last: WorkState | null = null;
  let committed: RunCommitted | null = null;
  let contextKey = '';
  let runAttempt = -1;
  let ticksSent = 0;
  let demoShown = false;
  let demo: RunState | null = null;
  let frameNow = 0;
  let destroyed = false;
  /** The run state last shown and a signature of it, so a notification that changes nothing is not shown (or heard) twice. */
  let prevRun: RunState | null = null;
  let shownSig = '';

  const stage: RunStage = createRunStage(doc, stageHost, {
    assets: () => assets,
    sound,
    reducedMotion: deps.reducedMotion,
    raf: deps.raf,
    caf: deps.caf,
    onTap: ({ x }) => {
      // On the start screen a tap on the road starts the run, as its overlay says.
      if (phase === 'ready') {
        beginRun();
        return;
      }
      if (phase !== 'running') return;
      const m = moveFromTap(x);
      if (m !== null) host.press(m === -1 ? 'ArrowLeft' : 'ArrowRight');
    },
  });

  // The two actions of the step, and a small sound switch (off by default).
  const actions = doc.createElement('div');
  actions.className = 'run-actions';
  const showMe = doc.createElement('button');
  showMe.type = 'button';
  showMe.textContent = 'Show me';
  const start = doc.createElement('button');
  start.type = 'button';
  start.className = 'primary';
  start.textContent = START_LABEL;
  actions.append(showMe, start);
  const why = doc.createElement('p');
  why.className = 'run-why';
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
  stageHost.append(actions, why, tools);

  const level = () => runLevelOf(last?.supportLevel ?? 'L1');
  const seed = () => readTarget(last?.item?.target).seed;

  const syncActions = (): void => {
    const showing = phase === 'ready' || phase === 'demo';
    actions.hidden = !showing;
    showMe.disabled = phase === 'demo';
    start.disabled = phase === 'demo';
    why.textContent = phase === 'demo' ? 'Bones is showing you. Start the run comes back when the demo ends.' : '';
    why.hidden = phase !== 'demo';
  };

  const setPhase = (next: WorkPhase): void => {
    phase = next;
    syncActions();
  };

  /** The road between runs: the start overlay while ready, the end overlay when done. */
  const draw = (): void => {
    if (committed) stage.show(null, [], committed.state, frameNow, { phase: phase === 'done' ? 'after' : phase === 'ready' ? 'before' : 'running' });
  };

  const beginDemo = (): void => {
    if (!assets) return;
    demoShown = true;
    demo = newDemo(seed(), level());
    stage.setLabel(DEMO_LABEL);
    stage.say(`${DEMO_LABEL}.`);
    setPhase('demo');
    stage.show(null, [], demo, frameNow, { demo: true });
  };

  const endDemo = (): void => {
    demo = null;
    stage.setLabel(null);
    setPhase('ready');
    stage.say(READY_TEXT);
    draw();
  };

  const beginRun = (): void => {
    if (phase !== 'ready' || !committed) return;
    runAttempt = committed.attempt;
    ticksSent = 0;
    prevRun = committed.state;
    shownSig = '';
    setPhase('running');
    stage.field.focus();
  };

  showMe.addEventListener('click', () => {
    if (phase === 'ready') beginDemo();
  });
  start.addEventListener('click', beginRun);
  // On the start screen an arrow key (or A or D) on the road starts the run too; the lesson also delivers that key to the run as its first move.
  stage.field.element.addEventListener('keydown', (e) => {
    if (phase === 'ready' && isGameKey(e.key)) beginRun();
  });

  const screen = mountSetup(doc, setupHost, {
    ...deps.setup,
    onComplete: (r: SetupResult) => {
      const [hero, monster, treasure] = r.stickers;
      if (!hero || !monster || !treasure) return;
      assets = { photo: r.photo, hero: hero.sticker, monster: monster.sticker, treasure: treasure.sticker };
      setupHost.hidden = true;
      stageHost.hidden = false;
      setPhase('ready');
      draw();
      // Bones runs the first stretch before the player does (Req 5.5).
      if (!demoShown) beginDemo();
      else stage.say(READY_TEXT);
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
          setPhase('ready');
          stage.say(READY_TEXT);
          draw();
          return;
        }
        const sig = `${c.attempt}|${c.state.distance}|${c.state.lane}|${c.state.lives}|${c.state.score}`;
        if (sig !== shownSig) {
          shownSig = sig;
          stage.show(prevRun, c.events, c.state, frameNow);
          prevRun = c.state;
        }
        if (c.outcome !== null) {
          setPhase('done');
          draw();
        }
        return;
      }
      if (phase === 'done') {
        if (c.outcome === null) {
          setPhase('ready');
          stage.say(READY_TEXT);
          draw();
        }
        return;
      }
      if (phase === 'ready') draw();
    },
    destroy() {
      destroyed = true;
      stage.destroy();
      screen.destroy();
      sound.close();
      root.remove();
    },
  };
}
