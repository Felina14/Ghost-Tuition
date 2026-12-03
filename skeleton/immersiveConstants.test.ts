import { describe, expect, it } from 'vitest';
import * as c from './constants';

describe('immersive-ui constants (task 1.1)', () => {
  it('keeps sprite speeds under the hard cap', () => {
    expect(c.AMBIENT_MAX_SPEED_PX_S).toBeGreaterThanOrEqual(c.AMBIENT_BAT_SPEED_PX_S);
    expect(c.AMBIENT_MAX_SPEED_PX_S).toBeGreaterThanOrEqual(c.AMBIENT_GHOST_SPEED_PX_S);
  });

  it('uses 2 to 4 ghosts, within the sprite budget', () => {
    for (const n of [c.AMBIENT_HUB_GHOSTS, c.AMBIENT_STAGE_GHOSTS]) {
      expect(n).toBeGreaterThanOrEqual(2);
      expect(n).toBeLessThanOrEqual(4);
      expect(n + c.AMBIENT_BAT_MAX_CONCURRENT).toBeLessThanOrEqual(c.AMBIENT_MAX_SPRITES);
    }
    expect(c.AMBIENT_BAT_MAX_CONCURRENT).toBe(1);
    expect(c.AMBIENT_BAT_MIN_GAP_MS).toBeGreaterThanOrEqual(20_000);
  });

  it('keeps every loop period at 3 s or more (no flash faster than 3 per second)', () => {
    expect(c.AMBIENT_GLOW_PERIOD_MS).toBeGreaterThanOrEqual(3000);
    expect(c.AMBIENT_BOB_PERIOD_MS).toBeGreaterThanOrEqual(3000);
    expect(c.AMBIENT_FOG_PERIOD_MS).toBeGreaterThanOrEqual(3000);
  });

  it('has a governor with hysteresis and a gap equal to one frame at the target rate', () => {
    expect(c.GOVERNOR_ON_STREAK).toBeGreaterThan(c.GOVERNOR_OFF_STREAK);
    expect(c.GOVERNOR_SLOW_GAP_MS).toBe(1000 / c.AMBIENT_FPS_TARGET);
    expect(c.AMBIENT_FPS_TARGET).toBeGreaterThanOrEqual(20);
    expect(c.GOVERNOR_IGNORE_GAP_MS).toBeGreaterThan(c.GOVERNOR_SLOW_GAP_MS);
    expect(c.GOVERNOR_START_GRACE_MS).toBe(5000);
  });

  it('keeps the reward short and the chime quiet', () => {
    expect(c.REWARD_MAX_MS).toBeLessThanOrEqual(2000);
    expect(c.REWARD_CHIME_MS).toBeLessThan(c.REWARD_MAX_MS);
    expect(c.REWARD_CHIME_GAIN).toBeGreaterThan(0);
    expect(c.REWARD_CHIME_GAIN).toBeLessThanOrEqual(0.1);
    expect(c.REWARD_GHOSTS).toBeGreaterThan(0);
  });

  it('has sprite sizes in order, a stage breakpoint of 900 and a bubble of at least 20 px', () => {
    expect(c.AMBIENT_SPRITE_MIN_PX).toBeLessThanOrEqual(c.AMBIENT_SPRITE_MAX_PX);
    expect(c.STAGE_WIDE_MIN_PX).toBe(900);
    expect(c.STAGE_MAX_WIDTH_PX).toBe(1280);
    expect(c.BUBBLE_MIN_FONT_PX).toBeGreaterThanOrEqual(20);
    expect(c.POINTER_OUTLINE_PX).toBe(3);
  });

  it('has a star rule that is ordered and within range', () => {
    expect(c.STARS_FOR_CLEAN_PASS).toBe(c.MAX_STARS_PER_ITEM);
    expect(c.STARS_FOR_CLEAN_PASS).toBeGreaterThan(c.STARS_FOR_SMALL_SLIP_MAX_MISTAKES);
    expect(c.STARS_FOR_PASS_AFTER_MANY).toBeGreaterThanOrEqual(1);
    expect(c.STARS_FOR_PASS_AFTER_MANY).toBeLessThan(c.STARS_FOR_SMALL_SLIP_MAX_MISTAKES);
  });

  it('names the routing constants', () => {
    expect(c.ROUTE_TITLE_PREFIX).toBe('Ghost Tuition');
    expect(c.UNKNOWN_ROUTE_MESSAGE).toBe('That door is locked. Pick another one.');
    expect(c.STYLEGUIDE_ROUTE_ID).toBe('styleguide');
    expect('AUTHOR_ROUTE_ID' in c).toBe(false); // lean-skeleton 3.3
    expect(c.ROUTE_ID_PATTERN.test('braille')).toBe(true);
    expect(c.ROUTE_ID_PATTERN.test('Bad')).toBe(false);
    expect(c.MAX_INFO_CHARS).toBe(600);
  });
});
