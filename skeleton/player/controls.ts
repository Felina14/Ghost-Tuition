import { PLAYBACK_SPEED_MAX, PLAYBACK_SPEED_MIN } from '../constants';

export type PlayerState = 'Stopped' | 'Playing' | 'PausedPlayback' | 'Ended';

/**
 * What the demonstration controls need from something that plays a demonstration: the player of a generated demonstration.
 * A "frame" is a step of a generated demonstration.
 */
export interface DemoControls {
  /** What `frameIndex` and `frameCount` count: recorded frames (the default) or the steps of a generated demonstration. */
  readonly unit?: 'frame' | 'step';
  state(): PlayerState;
  /** Index of the frame being shown. */
  frameIndex(): number;
  frameCount(): number;
  speed(): number;
  /** The host may start the demonstration by itself only when this is true (Req 10.5). */
  readonly autoplayAllowed: boolean;
  /** Starts playback only if autoplay is allowed. Returns whether it was queued. */
  autoplay(): boolean;
  /** Queued commands, applied by the next `tick()`. When `restart` is queued with `play`, `pause` or `resume` in the same tick, restart wins (Req 10.7). */
  play(): void;
  pause(): void;
  resume(): void;
  restart(): void;
  /** Applied at once: shows frame `index` as a static pose and pauses (Req 10.6). */
  seek(index: number): void;
  /** seek(frameIndex() + delta). */
  step(delta: number): void;
  /** Applied at once, clamped to PLAYBACK_SPEED_MIN..PLAYBACK_SPEED_MAX (Req 10.2). */
  setSpeed(speed: number): void;
  /** Advances playback to the clock's time and applies queued commands. The host calls it on every animation frame. */
  tick(): void;
  /** Listener for any change of state, frame or speed (the controls use it). Returns an unsubscribe function. */
  subscribe(listener: () => void): () => void;
}

export const SPEED_CHOICES: readonly number[] = [PLAYBACK_SPEED_MIN, 0.5, 1, 1.5, PLAYBACK_SPEED_MAX];

export interface ControlsModel {
  /** The one play/pause button: its label and what it does when pressed. */
  readonly toggle: { readonly label: 'Play' | 'Pause' | 'Resume'; readonly action: 'play' | 'pause' | 'resume' };
  readonly replayEnabled: boolean;
  readonly stepBackEnabled: boolean;
  readonly stepForwardEnabled: boolean;
  readonly speeds: readonly { readonly value: number; readonly label: string }[];
  readonly speed: number;
  /** For example "Frame 3 of 40, paused". Text, so the state is not shown by colour alone. */
  readonly status: string;
}

const WORDS: Record<PlayerState, string> = { Stopped: 'stopped', Playing: 'playing', PausedPlayback: 'paused', Ended: 'finished' };

/** What the controls show for a given player state (pure, so it can be tested without a DOM). */
export function controlsModel(state: PlayerState, index: number, count: number, speed: number, unit: 'frame' | 'step' = 'frame'): ControlsModel {
  const toggle =
    state === 'Playing' ? ({ label: 'Pause', action: 'pause' } as const) : state === 'PausedPlayback' ? ({ label: 'Resume', action: 'resume' } as const) : ({ label: 'Play', action: 'play' } as const);
  return {
    toggle,
    replayEnabled: count > 0,
    stepBackEnabled: count > 0 && index > 0,
    stepForwardEnabled: count > 0 && index < count - 1,
    speeds: SPEED_CHOICES.map((value) => ({ value, label: `${value}×` })),
    speed,
    status: count === 0 ? `No ${unit}s` : `${unit === 'step' ? 'Step' : 'Frame'} ${index + 1} of ${count}, ${WORDS[state]}`,
  };
}

export interface PlayerControls {
  destroy(): void;
}

/**
 * Builds the Player controls from native elements (Req 27.1): a play/pause button, replay, step back,
 * step forward and a speed select. Every control has a text label, is reachable by Tab and
 * activated with Enter or Space, and gets the shared visible focus style. The step buttons are
 * always present, which is how Reduced_Motion users move through the demonstration (Req 10.5).
 * Pressing a button applies the command at once with `tick()`.
 */
export function renderPlayerControls(doc: Document, root: HTMLElement, player: DemoControls): PlayerControls {
  const group = doc.createElement('div');
  group.setAttribute('role', 'group');
  group.setAttribute('aria-label', 'Demonstration controls');

  const button = (text: string, onClick: () => void): HTMLButtonElement => {
    const b = doc.createElement('button');
    b.type = 'button';
    b.textContent = text;
    b.addEventListener('click', () => {
      // aria-disabled instead of disabled, so the button keeps keyboard focus when it becomes unavailable.
      if (b.getAttribute('aria-disabled') === 'true') return;
      onClick();
      player.tick();
    });
    return b;
  };
  const back = button('Step back', () => player.step(-1));
  const toggle = button('Play', () => {
    const m = controlsModel(player.state(), player.frameIndex(), player.frameCount(), player.speed(), player.unit);
    player[m.toggle.action]();
  });
  const forward = button('Step forward', () => player.step(1));
  const replay = button('Replay', () => player.restart());

  const speedLabel = doc.createElement('label');
  speedLabel.textContent = 'Speed ';
  const select = doc.createElement('select');
  for (const s of SPEED_CHOICES) {
    const o = doc.createElement('option');
    o.value = String(s);
    o.textContent = `${s}×`;
    select.append(o);
  }
  select.addEventListener('change', () => player.setSpeed(Number(select.value)));
  speedLabel.append(select);

  const status = doc.createElement('span');
  status.setAttribute('role', 'status');
  status.setAttribute('aria-live', 'polite');

  group.append(back, toggle, forward, replay, speedLabel, status);
  root.append(group);

  const update = (): void => {
    const m = controlsModel(player.state(), player.frameIndex(), player.frameCount(), player.speed(), player.unit);
    toggle.textContent = m.toggle.label;
    back.setAttribute('aria-disabled', String(!m.stepBackEnabled));
    forward.setAttribute('aria-disabled', String(!m.stepForwardEnabled));
    replay.setAttribute('aria-disabled', String(!m.replayEnabled));
    select.value = String(m.speed);
    status.textContent = m.status;
  };
  const off = player.subscribe(update);
  update();
  return {
    destroy() {
      off();
      group.remove();
    },
  };
}
