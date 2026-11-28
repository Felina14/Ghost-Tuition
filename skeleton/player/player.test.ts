import fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import type { Clock } from '../clock';
import { PLAYBACK_SPEED_MAX, PLAYBACK_SPEED_MIN } from '../constants';
import type { Recording } from '../types/lesson';
import { controlsModel, SPEED_CHOICES } from './controls';
import { createPlayer, frameAt, toNormalisedFrame, type Player } from './player';

const rec = (n: number, stepMs = 50, mode: 'body' | 'hand' = 'body'): Recording => ({
  formatVersion: 1, frameRate: 20, mode, hasGap: false,
  frames: Array.from({ length: n }, (_, i) => (mode === 'body' ? { t: i * stepMs, pose: [{ x: i, y: 0, z: 0 }] } : { t: i * stepMs, hands: { left: [{ x: i, y: 0, z: 0 }] } })),
});

function setup(r: Recording = rec(5), reducedMotion = false) {
  let t = 1000;
  const clock: Clock & { to(ms: number): void; by(ms: number): void } = { now: () => t, to: (ms) => void (t = ms), by: (ms) => void (t += ms) };
  const shown: number[] = [];
  let completions = 0;
  const player = createPlayer(r, { clock, reducedMotion, onFrame: (_f, i) => void shown.push(i), onComplete: () => void completions++ });
  return { player, clock, shown, completions: () => completions };
}

describe('frameAt', () => {
  it('picks the last frame at or before the position, and 0 before the first', () => {
    const f = rec(5).frames;
    expect(frameAt(f, -10)).toBe(0);
    expect(frameAt(f, 0)).toBe(0);
    expect(frameAt(f, 49)).toBe(0);
    expect(frameAt(f, 50)).toBe(1);
    expect(frameAt(f, 1e9)).toBe(4);
  });
});

describe('Player controller (fake clock)', () => {
  it('shows the first frame at rest and starts Stopped', () => {
    const s = setup();
    expect(s.player.state()).toBe('Stopped');
    expect(s.shown).toEqual([0]);
    expect(s.player.frameCount()).toBe(5);
  });

  it('plays frames in timestamp order at the recording rate and completes once at the end', () => {
    const s = setup();
    s.player.play();
    s.player.tick();
    expect(s.player.state()).toBe('Playing');
    for (let i = 0; i < 12; i++) {
      s.clock.by(25);
      s.player.tick();
    }
    expect(s.shown).toEqual([0, 1, 2, 3, 4]);
    expect(s.player.state()).toBe('Ended');
    expect(s.completions()).toBe(1);
    s.clock.by(1000);
    s.player.tick();
    expect(s.completions()).toBe(1);
  });

  it('a late tick shows the frame that belongs to the current time and skips the ones between', () => {
    const s = setup(rec(10));
    s.player.play();
    s.player.tick();
    s.clock.by(220);
    s.player.tick();
    expect(s.player.frameIndex()).toBe(4);
    expect(s.shown.slice(-1)).toEqual([4]);
  });

  it('pause stops at the paused frame, resume continues from it', () => {
    const s = setup(rec(10));
    s.player.play();
    s.player.tick();
    s.clock.by(120);
    s.player.tick();
    s.player.pause();
    s.player.tick();
    const at = s.player.frameIndex();
    expect(s.player.state()).toBe('PausedPlayback');
    s.clock.by(5000);
    s.player.tick();
    expect(s.player.frameIndex()).toBe(at);
    s.player.resume();
    s.player.tick();
    expect(s.player.state()).toBe('Playing');
    s.clock.by(100);
    s.player.tick();
    expect(s.player.frameIndex()).toBe(at + 2);
  });

  it('restart goes back to the first frame and plays, from any state, and a new run completes again', () => {
    const s = setup();
    s.player.play();
    s.player.tick();
    s.clock.by(1000);
    s.player.tick();
    expect(s.completions()).toBe(1);
    s.player.restart();
    s.player.tick();
    expect(s.player.state()).toBe('Playing');
    expect(s.player.frameIndex()).toBe(0);
    s.clock.by(1000);
    s.player.tick();
    expect(s.completions()).toBe(2);
  });

  it('restart wins over pause, resume and play requested in the same tick, in any order', () => {
    for (const order of [['pause', 'restart'], ['restart', 'pause'], ['resume', 'restart'], ['restart', 'resume'], ['play', 'pause', 'restart', 'resume']] as const) {
      const s = setup(rec(10));
      s.player.play();
      s.player.tick();
      s.clock.by(200);
      s.player.tick();
      expect(s.player.frameIndex()).toBe(4);
      for (const c of order) s.player[c]();
      s.player.tick();
      expect(s.player.state(), order.join()).toBe('Playing');
      expect(s.player.frameIndex(), order.join()).toBe(0);
    }
  });

  it('seek shows that frame as a static pose and pauses; step moves by one and stays inside the recording', () => {
    const s = setup(rec(5));
    s.player.play();
    s.player.tick();
    s.player.seek(3);
    expect(s.player.state()).toBe('PausedPlayback');
    expect(s.player.frameIndex()).toBe(3);
    s.clock.by(5000);
    s.player.tick();
    expect(s.player.frameIndex()).toBe(3); // static
    s.player.step(1);
    s.player.step(1);
    s.player.step(1);
    expect(s.player.frameIndex()).toBe(4);
    s.player.step(-10);
    expect(s.player.frameIndex()).toBe(0);
    s.player.seek(99);
    expect(s.player.frameIndex()).toBe(4);
    s.player.seek(-5);
    expect(s.player.frameIndex()).toBe(0);
    s.player.seek(Number.NaN);
    expect(s.player.frameIndex()).toBe(0);
    expect(s.completions()).toBe(0); // looking at the last frame by hand is not playback completion
  });

  it('seek from Ended makes the frame static and lets the learner step back', () => {
    const s = setup();
    s.player.play();
    s.player.tick();
    s.clock.by(1000);
    s.player.tick();
    expect(s.player.state()).toBe('Ended');
    s.player.step(-1);
    expect(s.player.state()).toBe('PausedPlayback');
    expect(s.player.frameIndex()).toBe(3);
  });

  it('speed is clamped to 0.25..2 and scales the timing', () => {
    const s = setup(rec(100));
    s.player.setSpeed(10);
    expect(s.player.speed()).toBe(PLAYBACK_SPEED_MAX);
    s.player.setSpeed(0.01);
    expect(s.player.speed()).toBe(PLAYBACK_SPEED_MIN);
    s.player.setSpeed(Number.NaN);
    expect(s.player.speed()).toBe(PLAYBACK_SPEED_MIN);
    s.player.setSpeed(2);
    s.player.play();
    s.player.tick();
    s.clock.by(100);
    s.player.tick();
    expect(s.player.frameIndex()).toBe(4); // 100 ms at 2x is 200 ms of recording
    s.player.setSpeed(0.25);
    s.clock.by(400);
    s.player.tick();
    expect(s.player.frameIndex()).toBe(6); // 400 ms at 0.25x is 100 ms of recording
  });

  it('a speed change counts the time so far at the old speed', () => {
    const s = setup(rec(100));
    s.player.play();
    s.player.tick();
    s.clock.by(100);
    s.player.setSpeed(2); // 100 ms at 1x have passed
    s.clock.by(100); // then 100 ms at 2x
    s.player.tick();
    expect(s.player.frameIndex()).toBe(6);
  });

  it('every speed offered by the controls is inside the supported range', () => {
    expect(Math.min(...SPEED_CHOICES)).toBe(PLAYBACK_SPEED_MIN);
    expect(Math.max(...SPEED_CHOICES)).toBe(PLAYBACK_SPEED_MAX);
  });

  it('Reduced_Motion: nothing autoplays, step controls work, an explicit play still works', () => {
    const s = setup(rec(5), true);
    expect(s.player.autoplayAllowed).toBe(false);
    expect(s.player.autoplay()).toBe(false);
    s.clock.by(5000);
    s.player.tick();
    expect(s.player.state()).toBe('Stopped');
    expect(s.shown).toEqual([0]);
    s.player.step(1);
    expect(s.player.frameIndex()).toBe(1);
    s.player.play();
    s.player.tick();
    expect(s.player.state()).toBe('Playing');
    const normal = setup(rec(5), false);
    expect(normal.player.autoplay()).toBe(true);
    normal.player.tick();
    expect(normal.player.state()).toBe('Playing');
  });

  it('an empty recording completes at once and never throws', () => {
    const s = setup({ ...rec(0) });
    s.player.play();
    s.player.tick();
    expect(s.player.state()).toBe('Ended');
    expect(s.completions()).toBe(1);
    s.player.seek(3);
    s.player.step(1);
    expect(s.player.frameIndex()).toBe(0);
  });

  it('play while Playing or Ended-after-play behaves: play from Ended restarts, play while Playing changes nothing', () => {
    const s = setup(rec(10));
    s.player.play();
    s.player.tick();
    s.clock.by(100);
    s.player.tick();
    s.player.play();
    s.player.tick();
    expect(s.player.frameIndex()).toBe(2);
    s.clock.by(2000);
    s.player.tick();
    expect(s.player.state()).toBe('Ended');
    s.player.play();
    s.player.tick();
    expect(s.player.state()).toBe('Playing');
    expect(s.player.frameIndex()).toBe(0);
  });

  it('notifies subscribers on changes and stops after unsubscribe', () => {
    const s = setup();
    let n = 0;
    const off = s.player.subscribe(() => void n++);
    s.player.play();
    s.player.tick();
    expect(n).toBeGreaterThan(0);
    const seen = n;
    off();
    s.player.pause();
    s.player.tick();
    expect(n).toBe(seen);
  });

  it('delivers recorded frames as normalised frames of the recording mode', () => {
    expect(toNormalisedFrame(rec(2), rec(2).frames[1]!)).toMatchObject({ mode: 'body', t: 50, pose: [{ x: 1 }] });
    expect(toNormalisedFrame(rec(2, 50, 'hand'), rec(2, 50, 'hand').frames[1]!)).toMatchObject({ mode: 'hand', hands: { left: [{ x: 1 }] } });
  });
});

describe('Player properties', () => {
  const runs = (player: Player, clock: Clock & { by(ms: number): void }, gaps: number[]): void => {
    player.play();
    player.tick();
    for (const g of gaps) {
      clock.by(g);
      player.tick();
    }
  };

  it('uninterrupted playback shows frames in increasing order and completes exactly once, ending on the last frame', () => {
    fc.assert(
      fc.property(fc.integer({ min: 1, max: 60 }), fc.array(fc.integer({ min: 1, max: 400 }), { minLength: 1, maxLength: 80 }), fc.double({ min: 0.25, max: 2, noNaN: true }), (n, gaps, speed) => {
        const s = setup(rec(n));
        s.player.setSpeed(speed);
        runs(s.player, s.clock, [...gaps, 100_000]);
        for (let i = 1; i < s.shown.length; i++) if ((s.shown[i] as number) <= (s.shown[i - 1] as number)) return false;
        return s.completions() === 1 && s.player.state() === 'Ended' && s.player.frameIndex() === n - 1 && s.shown[s.shown.length - 1] === n - 1;
      }),
    );
  });

  it('whatever the commands, the frame index stays inside the recording and the speed inside the range', () => {
    const cmd = fc.constantFrom('play', 'pause', 'resume', 'restart', 'stepF', 'stepB', 'slow', 'fast', 'wait');
    fc.assert(
      fc.property(fc.integer({ min: 0, max: 30 }), fc.array(cmd, { maxLength: 60 }), (n, cmds) => {
        const s = setup(rec(n));
        for (const c of cmds) {
          if (c === 'stepF') s.player.step(1);
          else if (c === 'stepB') s.player.step(-1);
          else if (c === 'slow') s.player.setSpeed(0);
          else if (c === 'fast') s.player.setSpeed(99);
          else if (c === 'wait') s.clock.by(70);
          else s.player[c]();
          s.player.tick();
          const i = s.player.frameIndex();
          if (i < 0 || i > Math.max(0, n - 1)) return false;
          if (s.player.speed() < PLAYBACK_SPEED_MIN || s.player.speed() > PLAYBACK_SPEED_MAX) return false;
        }
        return true;
      }),
    );
  });
});

describe('controls model', () => {
  it('the toggle says Play, Pause or Resume and does that', () => {
    expect(controlsModel('Stopped', 0, 5, 1).toggle).toEqual({ label: 'Play', action: 'play' });
    expect(controlsModel('Ended', 4, 5, 1).toggle).toEqual({ label: 'Play', action: 'play' });
    expect(controlsModel('Playing', 2, 5, 1).toggle).toEqual({ label: 'Pause', action: 'pause' });
    expect(controlsModel('PausedPlayback', 2, 5, 1).toggle).toEqual({ label: 'Resume', action: 'resume' });
  });
  it('step buttons are unavailable at the ends and the status is text', () => {
    expect(controlsModel('Stopped', 0, 5, 1)).toMatchObject({ stepBackEnabled: false, stepForwardEnabled: true, status: 'Frame 1 of 5, stopped' });
    expect(controlsModel('Ended', 4, 5, 1)).toMatchObject({ stepBackEnabled: true, stepForwardEnabled: false, status: 'Frame 5 of 5, finished' });
    expect(controlsModel('PausedPlayback', 2, 5, 0.5).status).toBe('Frame 3 of 5, paused');
    expect(controlsModel('Stopped', 0, 0, 1)).toMatchObject({ replayEnabled: false, stepBackEnabled: false, stepForwardEnabled: false, status: 'No frames' });
  });
  it('lists the supported speeds with labels', () => {
    expect(controlsModel('Stopped', 0, 5, 1).speeds.map((s) => s.label)).toEqual(['0.25×', '0.5×', '1×', '1.5×', '2×']);
  });
});
