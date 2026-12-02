import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import * as c from './constants';

describe('constants', () => {
  it('has the fixed landmark indices and key start values', () => {
    expect([c.POSE_LEFT_SHOULDER, c.POSE_RIGHT_SHOULDER, c.HAND_WRIST, c.HAND_MIDDLE_MCP]).toEqual([11, 12, 0, 9]);
    expect(c.CONFIDENCE_THRESHOLD).toBe(0.5);
    expect(c.RECORDING_FRAME_RATE_HZ).toBe(20);
    expect(c.DTW_MIN_TIME_SCALE).toBe(0.5);
    expect(c.DTW_MAX_TIME_SCALE).toBe(2);
  });

  it('has the take and note constants (app-sign K1, K5 to K9)', () => {
    expect([c.MAX_TAKES_PER_ITEM, c.SIGNER_LABEL_MAX_CHARS, c.MAX_LESSON_NOTES, c.NOTE_MAX_CHARS, c.MAX_ITEM_NOTICES, c.RECAP_MAX_CODES_PER_ITEM]).toEqual([5, 40, 4, 160, 3, 10]);
    expect(c.PLAYBACK_SPEED_MIN).toBeLessThan(c.PLAYBACK_SPEED_MAX);
    const lines = readFileSync(new URL('./constants.ts', import.meta.url), 'utf8').split('\n');
    const start = lines.findIndex((l) => l.startsWith('// Several recordings per item'));
    const stop = lines.findIndex((l) => l.startsWith('// Declared keys, the on-screen pad'));
    expect(start).toBeGreaterThan(0);
    expect(stop).toBeGreaterThan(start);
    let count = 0;
    lines.slice(start, stop).forEach((line, i) => {
      if (!line.startsWith('export const ')) return;
      count += 1;
      const doc = lines[start + i - 1] ?? '';
      expect(doc.startsWith('/**') && doc.length > 40, line).toBe(true);
    });
    expect(count).toBe(6);
  });

  it('documents every exported constant with a rationale comment', () => {
    const lines = readFileSync(new URL('./constants.ts', import.meta.url), 'utf8').split('\n');
    lines.forEach((line, i) => {
      if (line.startsWith('export const ')) expect(lines[i - 1]?.startsWith('/**'), line).toBe(true);
    });
  });

  it('has the skeleton-extensions constants with documented values and ranges', () => {
    // Values from design.md "Named constants".
    expect(c.MIN_STROKE_POINT_DISTANCE).toBe(0.004);
    expect(c.MAX_STROKE_POINTS).toBe(600);
    expect(c.MIN_STROKE_EXTENT).toBe(0.03);
    expect(c.HAND_INDEX_TIP).toBe(8);
    expect(c.MAX_PUSH_TO_TALK_MS).toBe(8000);
    expect(c.TRANSCRIPT_WAIT_MS).toBe(10000);
    expect(c.MAX_TRANSCRIPT_CHARS).toBe(200);
    expect(c.MAX_RECAP_CHARS).toBe(400);
    expect(c.RECAP_TIMEOUT_MS).toBe(8000);
    expect(c.RECAP_MAX_LABELS).toBe(20);
    expect(c.RECAP_LABEL_MAX_CHARS).toBe(40);
    expect(c.GHOST_FILL_ALPHA).toBe(0.9);
    expect(c.GHOST_BOB_PX).toBe(3);
    expect(c.GHOST_BOB_PERIOD_MS).toBe(3000);
    expect(c.PEN_KEY).toBe('p');
    expect(c.TALK_KEY).toBe('t');
    expect(c.BONES_SWAY_PX).toBe(2);
    expect(c.BONES_SWAY_PERIOD_MS).toBe(4000);
    expect(c.BONES_SWAY_PX).toBeLessThanOrEqual(c.GHOST_BOB_PX); // Bones moves no more than the ghost does
    // Relations that matter to behaviour.
    expect(c.MIN_STROKE_EXTENT).toBeGreaterThan(c.MIN_STROKE_POINT_DISTANCE);
    expect(c.GHOST_FILL_ALPHA).toBeGreaterThan(0);
    expect(c.GHOST_FILL_ALPHA).toBeLessThanOrEqual(1);
    expect(c.MAX_TRANSCRIPT_CHARS).toBeLessThanOrEqual(500); // relay MAX_FIELD_CHARS
    expect(c.RECAP_MAX_LABELS * c.RECAP_LABEL_MAX_CHARS * 4).toBeLessThan(16384); // relay MAX_MESSAGE_BYTES, 4 bytes per char worst case
    expect(c.MAX_PUSH_TO_TALK_MS).toBeLessThan(c.TRANSCRIPT_WAIT_MS * 2);
    expect(c.PEN_KEY).not.toBe(c.TALK_KEY);
    for (const k of ['f', 'd', 's', 'j', 'k', 'l']) {
      expect([c.PEN_KEY, c.TALK_KEY]).not.toContain(k); // keys an App is likely to declare
    }
  });

  it('gives every skeleton-extensions constant a rationale comment of at least a sentence', () => {
    const lines = readFileSync(new URL('./constants.ts', import.meta.url), 'utf8').split('\n');
    const start = lines.findIndex((l) => l.startsWith('// Input slots, coach skin and recap'));
    const end = lines.findIndex((l) => l.startsWith('// Several recordings per item'));
    expect(start).toBeGreaterThan(0);
    expect(end).toBeGreaterThan(start);
    let count = 0;
    lines.slice(start, end).forEach((line, i) => {
      if (!line.startsWith('export const ')) return;
      count += 1;
      const doc = lines[start + i - 1] ?? '';
      expect(doc.startsWith('/**') && doc.length > 40, line).toBe(true);
    });
    expect(count).toBe(18); // the 16 of design.md plus the two sway constants of task 12.3
  });

  it('has the hand-overlap-tracking constants with their start values and sane ranges', () => {
    // Values from .kiro/specs/hand-overlap-tracking/design.md, "New named constants".
    expect([c.POSE_LEFT_ELBOW, c.POSE_RIGHT_ELBOW, c.POSE_LEFT_WRIST, c.POSE_RIGHT_WRIST]).toEqual([13, 14, 15, 16]);
    expect(c.HAND_HOLD_MS).toBe(250);
    expect(c.HAND_POSE_WRIST_MAX_DIST).toBe(0.15);
    expect(c.HAND_CONTINUITY_MAX_AGE_MS).toBe(1000);
    expect(c.HAND_CONTINUITY_MAX_DX).toBe(0.25);
    expect(c.HAND_ASSIGN_MARGIN).toBe(0.02);
    expect(c.HAND_OVERLAP_IOU).toBe(0.15);
    expect(c.HAND_OVERLAP_SETTLE_MS).toBe(100);
    expect([c.HAND_NUM_HANDS, c.HAND_MIN_DETECTION_CONFIDENCE, c.HAND_MIN_PRESENCE_CONFIDENCE, c.HAND_MIN_TRACKING_CONFIDENCE]).toEqual([2, 0.5, 0.4, 0.3]);
    expect(c.MIN_FEATURE_VISIBLE_FRAMES).toBe(3);
    expect(c.POSE_CONTACT_DISTANCE).toBe(0.3);
    expect(c.MAX_UNSEEN_FEATURES).toBe(8);

    // Positive durations and distances.
    for (const v of [c.HAND_HOLD_MS, c.HAND_CONTINUITY_MAX_AGE_MS, c.HAND_OVERLAP_SETTLE_MS, c.HAND_POSE_WRIST_MAX_DIST, c.HAND_CONTINUITY_MAX_DX, c.HAND_ASSIGN_MARGIN, c.POSE_CONTACT_DISTANCE]) {
      expect(v).toBeGreaterThan(0);
    }
    // Thresholds are probabilities or overlap ratios, strictly inside 0..1.
    for (const v of [c.HAND_OVERLAP_IOU, c.HAND_MIN_DETECTION_CONFIDENCE, c.HAND_MIN_PRESENCE_CONFIDENCE, c.HAND_MIN_TRACKING_CONFIDENCE]) {
      expect(v).toBeGreaterThan(0);
      expect(v).toBeLessThan(1);
    }
    expect(Number.isInteger(c.HAND_NUM_HANDS) && c.HAND_NUM_HANDS === 2).toBe(true);
    expect(Number.isInteger(c.MIN_FEATURE_VISIBLE_FRAMES) && c.MIN_FEATURE_VISIBLE_FRAMES >= 1).toBe(true);

    // Relations that matter to behaviour.
    expect(c.HAND_HOLD_MS).toBeLessThan(c.LOSS_DEBOUNCE_WINDOW_MS); // a short hold, added to the debounce, not a second pause timer
    expect(c.HAND_HOLD_MS + c.LOSS_DEBOUNCE_WINDOW_MS).toBeLessThan(1000); // a really lost hand still pauses in under a second
    expect(c.HAND_HOLD_MS).toBeGreaterThanOrEqual(3 * (1000 / c.RECORDING_FRAME_RATE_HZ) - 1); // several frames at the minimum rate
    expect(c.HAND_OVERLAP_SETTLE_MS).toBeLessThanOrEqual(c.HAND_HOLD_MS);
    expect(c.HAND_CONTINUITY_MAX_AGE_MS).toBeGreaterThan(c.HAND_HOLD_MS);
    expect(c.HAND_ASSIGN_MARGIN).toBeLessThan(c.HAND_POSE_WRIST_MAX_DIST);
    expect(c.HAND_MIN_TRACKING_CONFIDENCE).toBeLessThanOrEqual(c.MP_MIN_TRACKING_CONFIDENCE); // looser than the default, on purpose
    expect(c.HAND_MIN_PRESENCE_CONFIDENCE).toBeLessThanOrEqual(c.MP_MIN_DETECTION_CONFIDENCE);
    expect(c.HAND_MIN_DETECTION_CONFIDENCE).toBe(c.MP_MIN_DETECTION_CONFIDENCE); // palm detection stays at the default
    expect(c.POSE_CONTACT_DISTANCE).toBeGreaterThan(c.UNCERTAIN_MARGIN); // the uncertain band is narrower than the contact distance
    expect(c.MIN_FEATURE_VISIBLE_FRAMES / c.RECORDING_FRAME_RATE_HZ).toBeLessThan(0.5); // under half a second of a fast sign
  });

  it('gives every hand-overlap-tracking constant a rationale comment of at least a sentence', () => {
    const lines = readFileSync(new URL('./constants.ts', import.meta.url), 'utf8').split('\n');
    const start = lines.findIndex((l) => l.startsWith('// Hands that overlap or drop out'));
    // The counter-board constants follow the hand-overlap ones, then the practice-test ones, then the input-slot ones.
    const end = lines.findIndex((l) => l.startsWith('// Counter board'));
    expect(start).toBeGreaterThan(0);
    expect(end).toBeGreaterThan(start);
    let count = 0;
    for (let i = start; i < end; i++) {
      const line = lines[i] as string;
      if (!line.startsWith('export const ')) continue;
      count += 1;
      const doc = lines[i - 1] ?? '';
      expect(doc.startsWith('/**') && doc.length > 40, line).toBe(true);
    }
    expect(count).toBe(18);
  });

  it('has the practice-test constants with their values and a rationale comment of at least a sentence each', () => {
    expect(c.MAX_PRACTICE_RECORDS).toBe(1000);
    expect(c.PRACTICE_QUERY).toBe('test=1');
    expect([...c.PRACTICE_CSV_COLUMNS]).toEqual(['itemId', 'verdict', 'mistakeCode', 'trackingLossCount', 'durationMs', 'timestamp']);
    const lines = readFileSync(new URL('./constants.ts', import.meta.url), 'utf8').split('\n');
    const start = lines.findIndex((l) => l.startsWith('// Practice-test mode'));
    const end = lines.findIndex((l) => l.startsWith('// Input slots, coach skin and recap'));
    expect(start).toBeGreaterThan(0);
    expect(end).toBeGreaterThan(start);
    let count = 0;
    for (let i = start; i < end; i++) {
      const line = lines[i] as string;
      if (!line.startsWith('export const ')) continue;
      count += 1;
      const doc = lines[i - 1] ?? '';
      expect(doc.startsWith('/**') && doc.length > 40, line).toBe(true);
    }
    expect(count).toBe(3);
  });

  it('has the counter-board constants with their values and a rationale comment of at least a sentence each', () => {
    expect([c.BOARD_BEAM_Y, c.BOARD_COUNTER_H, c.BOARD_MAX_COLUMNS, c.BOARD_LABEL_MAX_CHARS, c.BOARD_MOVE_MS]).toEqual([0.3, 0.1, 8, 40, 600]);
    expect(c.BOARD_BEAM_Y + 4 * c.BOARD_COUNTER_H).toBeLessThanOrEqual(1);
    const lines = readFileSync(new URL('./constants.ts', import.meta.url), 'utf8').split('\n');
    const start = lines.findIndex((l) => l.startsWith('// Counter board'));
    const end = lines.findIndex((l) => l.startsWith('// Zone guide'));
    expect(start).toBeGreaterThan(0);
    expect(end).toBeGreaterThan(start);
    let count = 0;
    for (let i = start; i < end; i++) {
      const line = lines[i] as string;
      if (!line.startsWith('export const ')) continue;
      count += 1;
      const doc = lines[i - 1] ?? '';
      expect(doc.startsWith('/**') && doc.length > 40, line).toBe(true);
    }
    expect(count).toBe(5);
  });

  it('has the prompt-token constants with their values and a rationale comment of at least a sentence each', () => {
    expect([c.PROMPT_MAX_CHARS, c.BANISH_MS, c.PROMPT_GHOST_PX]).toEqual([40, 900, 56]);
    // A fade slower than 3 changes a second, so it can never count as a flash.
    expect(c.BANISH_MS).toBeGreaterThanOrEqual(1000 / 3);
    const lines = readFileSync(new URL('./constants.ts', import.meta.url), 'utf8').split('\n');
    const start = lines.findIndex((l) => l.startsWith('// Prompt tokens'));
    const end = lines.findIndex((l) => l.startsWith('// Practice-test mode'));
    expect(start).toBeGreaterThan(0);
    expect(end).toBeGreaterThan(start);
    let count = 0;
    for (let i = start; i < end; i++) {
      const line = lines[i] as string;
      if (!line.startsWith('export const ')) continue;
      count += 1;
      const doc = lines[i - 1] ?? '';
      expect(doc.startsWith('/**') && doc.length > 40, line).toBe(true);
    }
    expect(count).toBe(3);
  });

  it('has the zone-guide constants with their values and a rationale comment of at least a sentence each', () => {
    expect([c.ZONE_MAX_BANDS, c.ZONE_LABEL_MAX_CHARS]).toEqual([8, 24]);
    const lines = readFileSync(new URL('./constants.ts', import.meta.url), 'utf8').split('\n');
    const start = lines.findIndex((l) => l.startsWith('// Zone guide'));
    const end = lines.findIndex((l) => l.startsWith('// Prompt tokens'));
    expect(start).toBeGreaterThan(0);
    expect(end).toBeGreaterThan(start);
    let count = 0;
    for (let i = start; i < end; i++) {
      const line = lines[i] as string;
      if (!line.startsWith('export const ')) continue;
      count += 1;
      const doc = lines[i - 1] ?? '';
      expect(doc.startsWith('/**') && doc.length > 40, line).toBe(true);
    }
    expect(count).toBe(2);
  });
  it('has the declared-keys, pad and notice constants with documented values and rationale comments', () => {
    expect(c.PAD_MIN_HIT_PX).toBe(64);
    expect(c.MAX_DECLARED_KEYS).toBe(12);
    expect(c.HAND_NOTICE_MS).toBe(1000);
    expect(c.APP_TEXT_MAX_CHARS).toBe(600);
    expect(c.APP_TEXT_MAX_CHARS).toBeGreaterThanOrEqual(c.NOTE_MAX_CHARS); // longer than a manifest note, since an App writes whole guides
    expect(c.PAD_MIN_HIT_PX).toBeGreaterThanOrEqual(44); // theme.md: 44px minimum hit area
    expect(Number.isInteger(c.MAX_DECLARED_KEYS) && c.MAX_DECLARED_KEYS >= 8).toBe(true); // six dots and two help keys fit
    expect(c.HAND_NOTICE_MS).toBeGreaterThan(c.HAND_OVERLAP_SETTLE_MS);
    expect(c.HAND_NOTICE_MS).toBeGreaterThan(c.HAND_HOLD_MS);
    // The pen and talk keys never clash with a key an App is likely to declare for keys pressed together and help keys.
    for (const k of ['f', 'd', 's', 'j', 'k', 'l', 'r', 'h']) expect([c.PEN_KEY, c.TALK_KEY]).not.toContain(k);
    const lines = readFileSync(new URL('./constants.ts', import.meta.url), 'utf8').split('\n');
    const start = lines.findIndex((l) => l.startsWith('// Declared keys, the on-screen pad'));
    expect(start).toBeGreaterThan(0);
    let count = 0;
    const stop = lines.findIndex((l) => l.startsWith('// First-run fixes')); // the next section has its own test below
    expect(stop).toBeGreaterThan(start);
    lines.slice(start, stop).forEach((line, i) => {
      if (!line.startsWith('export const ')) return;
      count += 1;
      const doc = lines[start + i - 1] ?? '';
      expect(doc.startsWith('/**') && doc.length > 40, line).toBe(true);
    });
    expect(count).toBe(4);
  });

  it('has the demonstration step limit (first-run-fixes 3.1)', () => {
    expect(c.MAX_DEMO_STEPS).toBe(12);
    expect(Number.isInteger(c.MAX_DEMO_STEPS) && c.MAX_DEMO_STEPS >= 4).toBe(true); // the longest real item has 4 steps
    const lines = readFileSync(new URL('./constants.ts', import.meta.url), 'utf8').split('\n');
    const at = lines.findIndex((l) => l.startsWith('export const MAX_DEMO_STEPS'));
    expect(lines[at - 1]?.startsWith('/**') && (lines[at - 1]?.length ?? 0) > 40).toBe(true);
  });

  it('has the pause banner height ratio, "about one fifth" (first-run-fixes 4.5)', () => {
    expect(c.PAUSE_BANNER_MAX_HEIGHT_RATIO).toBe(0.2);
    expect(c.PAUSE_BANNER_MAX_HEIGHT_RATIO).toBeGreaterThan(0);
    expect(c.PAUSE_BANNER_MAX_HEIGHT_RATIO).toBeLessThanOrEqual(0.25); // it must leave the learner visible
    const lines = readFileSync(new URL('./constants.ts', import.meta.url), 'utf8').split('\n');
    const at = lines.findIndex((l) => l.startsWith('export const PAUSE_BANNER_MAX_HEIGHT_RATIO'));
    expect(lines[at - 1]?.startsWith('/**') && (lines[at - 1]?.length ?? 0) > 40).toBe(true);
  });

  it('has the generated-demonstration and bubble constants, each with a rationale comment (first-run-fixes 5.1, 5.5)', () => {
    expect([c.DEMO_STEP_MS, c.DEMO_STROKE_PX_PER_S, c.BUBBLE_FONT_SCALE]).toEqual([2000, 0.6, 1.25]);
    expect(c.DEMO_SPEED_MIN).toBe(c.PLAYBACK_SPEED_MIN);
    expect(c.DEMO_SPEED_MAX).toBe(c.PLAYBACK_SPEED_MAX);
    expect(c.DEMO_SPEED_MIN).toBeLessThan(c.DEMO_SPEED_MAX);
    expect(c.DEMO_STEP_MS).toBeGreaterThanOrEqual(1000); // long enough to read a short line
    expect(c.DEMO_STROKE_PX_PER_S).toBeGreaterThan(0);
    expect(c.BUBBLE_FONT_SCALE).toBeGreaterThanOrEqual(1.25); // bugfix 2.13: at least about 1.25 times the body size
    const lines = readFileSync(new URL('./constants.ts', import.meta.url), 'utf8').split('\n');
    for (const name of ['DEMO_STEP_MS', 'DEMO_SPEED_MIN', 'DEMO_SPEED_MAX', 'DEMO_STROKE_PX_PER_S', 'BUBBLE_FONT_SCALE']) {
      const at = lines.findIndex((l) => l.startsWith(`export const ${name} `));
      expect(at, name).toBeGreaterThan(0);
      expect(lines[at - 1]?.startsWith('/**') && (lines[at - 1]?.length ?? 0) > 40, name).toBe(true);
    }
  });

  it('has the home card limits, each with a rationale comment (first-run-fixes 6.1)', () => {
    expect([c.CARD_AUDIENCE_MAX_CHARS, c.CARD_DESCRIPTION_MAX_CHARS, c.CARD_DESCRIPTION_MAX_LINES, c.CARD_NOTES_MAX]).toEqual([40, 110, 2, 1]);
    expect(c.CARD_AUDIENCE_MAX_CHARS).toBeLessThanOrEqual(c.MAX_AUDIENCE_CHARS); // the parser's limit stays the looser one (80)
    expect(c.MAX_AUDIENCE_CHARS).toBe(80);
    expect(c.CARD_DESCRIPTION_MAX_CHARS).toBeLessThanOrEqual(c.NOTE_MAX_CHARS);
    expect(c.CARD_DESCRIPTION_MAX_LINES).toBeGreaterThanOrEqual(1);
    expect(c.CARD_NOTES_MAX).toBeGreaterThanOrEqual(1); // the disclaimer line
    const lines = readFileSync(new URL('./constants.ts', import.meta.url), 'utf8').split('\n');
    for (const name of ['CARD_AUDIENCE_MAX_CHARS', 'CARD_DESCRIPTION_MAX_CHARS', 'CARD_DESCRIPTION_MAX_LINES', 'CARD_NOTES_MAX']) {
      const at = lines.findIndex((l) => l.startsWith(`export const ${name} `));
      expect(at, name).toBeGreaterThan(0);
      expect(lines[at - 1]?.startsWith('/**') && (lines[at - 1]?.length ?? 0) > 40, name).toBe(true);
    }
  });

  it('has the camera-mirror-fix constants with documented values in range, each with a rationale comment (camera-mirror-fix 3.1)', () => {
    expect(c.MIRRORED_PREVIEW).toBe(true);
    expect(c.HANDEDNESS_SWAPPED_FOR_UNMIRRORED_INPUT).toBe(false);
    expect(c.SIDE_BORDER_TOLERANCE).toBeGreaterThan(0.01); // wrist jitter is about 0.005 to 0.01 of the frame width
    expect(c.SIDE_BORDER_TOLERANCE).toBeLessThan(1 / 3 / 2); // far under half a zone, so a zone keeps a decided middle
    expect(c.ZONE_RANGE_MIN_HEIGHT).toBeGreaterThan(0);
    expect(c.ZONE_RANGE_MIN_HEIGHT).toBeLessThanOrEqual(0.5);
    expect(c.ZONE_FACE_SAFE_TOP).toBeGreaterThan(0);
    expect(c.ZONE_FACE_SAFE_TOP).toBeLessThan(0.5);
    expect(c.HAND_ANCHOR_MARGIN_UNITS).toBeGreaterThan(0);
    expect(c.STREAM_ASPECT_MIN).toBeLessThan(c.STREAM_ASPECT_FALLBACK);
    expect(c.STREAM_ASPECT_FALLBACK).toBeLessThan(c.STREAM_ASPECT_MAX);
    expect(c.STATUS_CARD_MAX_HEIGHT_RATIO).toBeGreaterThan(0);
    expect(c.STATUS_CARD_MAX_HEIGHT_RATIO).toBeLessThanOrEqual(c.PAUSE_BANNER_MAX_HEIGHT_RATIO);
    expect(c.BOARD_MIN_WIDTH_RATIO).toBeGreaterThan(0.5);
    expect(c.BOARD_MIN_WIDTH_RATIO).toBeLessThan(1);
    expect(c.PAUSE_BANNER_MAX_HEIGHT_RATIO).toBe(0.2); // unchanged
    const lines = readFileSync(new URL('./constants.ts', import.meta.url), 'utf8').split('\n');
    for (const name of ['MIRRORED_PREVIEW', 'HANDEDNESS_SWAPPED_FOR_UNMIRRORED_INPUT', 'SIDE_BORDER_TOLERANCE', 'ZONE_RANGE_MIN_HEIGHT', 'ZONE_FACE_SAFE_TOP', 'HAND_ANCHOR_MARGIN_UNITS', 'STREAM_ASPECT_FALLBACK', 'STREAM_ASPECT_MIN', 'STREAM_ASPECT_MAX', 'STATUS_CARD_MAX_HEIGHT_RATIO', 'BOARD_MIN_WIDTH_RATIO']) {
      const at = lines.findIndex((l) => l.startsWith(`export const ${name} `));
      expect(at, name).toBeGreaterThan(0);
      expect(lines[at - 1]?.startsWith('/**') && (lines[at - 1]?.length ?? 0) > 80, name).toBe(true);
    }
  });

  it('has the sources constants with documented values (abacus-solver design.md)', () => {
    expect(c.MAX_SOURCES).toBe(20);
    expect(c.MAX_SOURCE_FIELD_CHARS).toBe(300);
    expect(c.MAX_SOURCE_FIELD_CHARS).toBeGreaterThan(150);
  });
  it('has the tap-to-cut constants with documented values and ranges (photo-run Req 1.8)', () => {
    expect([c.MASK_PIXEL_THRESHOLD, c.MASK_MIN_COVERAGE, c.MASK_MAX_COVERAGE]).toEqual([0.5, 0.01, 0.85]);
    expect([c.CUT_MAX_SIDE_PX, c.STICKER_MAX_SIDE_PX, c.STICKER_PAD_PX, c.OUTLINE_PX, c.OUTLINE_STEPS]).toEqual([512, 256, 8, 4, 16]);
    expect([c.CROP_FRACTION, c.CROP_RADIUS_FRACTION]).toEqual([0.28, 0.25]);
    expect(c.MASK_MIN_COVERAGE).toBeGreaterThan(0);
    expect(c.MASK_MIN_COVERAGE).toBeLessThan(c.MASK_MAX_COVERAGE);
    expect(c.MASK_MAX_COVERAGE).toBeLessThan(1);
    // The pad must hold the outline, and the ring needs enough steps to leave no gap on a solid edge (2*pi*r/steps < 2 px).
    expect(c.STICKER_PAD_PX).toBeGreaterThanOrEqual(c.OUTLINE_PX);
    expect((2 * Math.PI * c.OUTLINE_PX) / c.OUTLINE_STEPS).toBeLessThan(2);
    const lines = readFileSync(new URL('./constants.ts', import.meta.url), 'utf8').split('\n');
    const start = lines.findIndex((l) => l.startsWith('// Tap-to-cut'));
    expect(start).toBeGreaterThan(0);
    const next = lines.findIndex((l, i) => i > start && l.startsWith('// '));
    const end = next < 0 ? lines.length : next;
    let count = 0;
    for (let i = start; i < end; i++) {
      const line = lines[i] as string;
      if (!line.startsWith('export const ')) continue;
      count += 1;
      const doc = lines[i - 1] ?? '';
      expect(doc.startsWith('/**') && doc.length > 60, line).toBe(true);
    }
    expect(count).toBe(15);
  });

  it('has the stricter fallback limits with documented values (photo-run-polish Req 10.5)', () => {
    expect([c.MASK_MAX_BBOX_COVERAGE, c.MASK_MAX_RAGGED_RATIO]).toEqual([0.4, 40]);
    // The box limit sits under the whole-photo limit, and the ragged limit is well above a disc (4*pi).
    expect(c.MASK_MAX_BBOX_COVERAGE).toBeLessThan(c.MASK_MAX_COVERAGE);
    expect(c.MASK_MAX_RAGGED_RATIO).toBeGreaterThan(2 * 4 * Math.PI);
  });

  it('has the mask clean-up constants with documented values and ranges (photo-run-polish Req 9.2, 9.3)', () => {
    expect([c.MASK_SMOOTH_RADIUS_PX, c.MASK_HOLE_FILL_MAX_PX, c.MASK_CLEAN_MAX_PASSES]).toEqual([1, 24, 4]);
    expect(Number.isInteger(c.MASK_SMOOTH_RADIUS_PX) && c.MASK_SMOOTH_RADIUS_PX >= 1).toBe(true);
    // A filled hole stays far smaller than the smallest mask that is kept (MASK_MIN_COVERAGE of a 512 px cut).
    expect(c.MASK_HOLE_FILL_MAX_PX).toBeLessThan(c.MASK_MIN_COVERAGE * c.CUT_MAX_SIDE_PX * c.CUT_MAX_SIDE_PX);
    expect(c.MASK_CLEAN_MAX_PASSES).toBeGreaterThan(1);
  });

  it('has the photo size limit with a rationale comment (photo-run Req 2.2)', () => {
    expect(c.PHOTO_MAX_SIDE_PX).toBe(1280);
    expect(c.PHOTO_MAX_SIDE_PX).toBeGreaterThan(c.CUT_MAX_SIDE_PX);
    const lines = readFileSync(new URL('./constants.ts', import.meta.url), 'utf8').split('\n');
    const i = lines.findIndex((l) => l.startsWith('export const PHOTO_MAX_SIDE_PX'));
    expect((lines[i - 1] ?? '').startsWith('/**') && (lines[i - 1] ?? '').length > 60).toBe(true);
  });
  it('has the sound cue loudness with a rationale comment (photo-run Req 4.7)', () => {
    expect(c.CUE_GAIN).toBe(0.15);
    expect(c.CUE_GAIN).toBeGreaterThan(0);
    expect(c.CUE_GAIN).toBeLessThanOrEqual(0.3);
    const lines = readFileSync(new URL('./constants.ts', import.meta.url), 'utf8').split('\n');
    const i = lines.findIndex((l) => l.startsWith('export const CUE_GAIN'));
    expect((lines[i - 1] ?? '').startsWith('/**') && (lines[i - 1] ?? '').length > 60).toBe(true);
  });
  it('has the Look bar constants with the brief\'s values and a rationale comment each (screens-look P2)', () => {
    // Felina's brief, word for word.
    expect([c.LOOK_BAR_PX, c.LOOK_FRAME_THICK_PX, c.LOOK_FRAME_RADIUS_PX, c.LOOK_BEAD_W_PX, c.LOOK_BEAD_H_PX, c.LOOK_BEAD_BEAM_GAP_PX]).toEqual([56, 14, 18, 64, 40, 6]);
    expect([c.LOOK_BEAD_SLIDE_MS, c.LOOK_BANNER_MS, c.LOOK_TEACHER_PX, c.LOOK_HOME_TEACHER_PX, c.LOOK_BUBBLE_FONT_PX, c.LOOK_BUBBLE_LINES, c.LOOK_CHECK_PX]).toEqual([150, 1200, 220, 260, 22, 2, 64]);
    expect([c.LOOK_DOOR_W_PX, c.LOOK_DOOR_H_PX, c.LOOK_BOARD_WIDTH_FRACTION, c.LOOK_BOARD_HEIGHT_FRACTION, c.LOOK_REST_BRIGHTNESS]).toEqual([360, 300, 0.6, 0.7, 0.55]);
    expect([c.LOOK_RESPONSE_MS, c.LOOK_WORD_LIMIT, c.LOOK_REF_FRAME_H_PX]).toEqual([100, 25, 504]);
    // Relations.
    expect(c.LOOK_BAR_PX).toBe(c.LEAN_BAR_PX);
    expect(c.LOOK_HOME_GHOSTS).toBe(c.AMBIENT_HUB_GHOSTS);
    expect(c.LOOK_HOME_GHOSTS).toBeGreaterThanOrEqual(2);
    expect(c.LOOK_HOME_GHOSTS).toBeLessThanOrEqual(3);
    expect(c.LOOK_BAR_ICON_PX).toBeGreaterThanOrEqual(44);
    expect(c.LOOK_CHECK_PX).toBeGreaterThanOrEqual(56);
    expect(c.LOOK_REST_BRIGHTNESS).toBeGreaterThan(0);
    expect(c.LOOK_REST_BRIGHTNESS).toBeLessThan(1);
    // The one wide screen budget at 720 px: bar + readout + frame + labels + action row fits.
    expect(c.LOOK_BAR_PX + c.LOOK_READOUT_STRIP_PX + c.LOOK_REF_FRAME_H_PX + c.LOOK_LABEL_STRIP_PX + c.LOOK_ACTION_ROW_PX).toBeLessThanOrEqual(720);
    const lines = readFileSync(new URL('./constants.ts', import.meta.url), 'utf8').split('\n');
    const start = lines.findIndex((l) => l.startsWith('// Look bar screens'));
    // The scan stops where the home-alive constants begin; they have their own test below.
    const stop = lines.findIndex((l) => l.startsWith('// Home alive'));
    expect(start).toBeGreaterThan(0);
    expect(stop).toBeGreaterThan(start);
    let count = 0;
    lines.slice(start, stop).forEach((line, i) => {
      if (!line.startsWith('export const ')) return;
      count += 1;
      const doc = lines[start + i - 1] ?? '';
      expect(doc.startsWith('/**') && doc.length > 40, line).toBe(true);
    });
    expect(count).toBe(67);
  });

  it('has the home-alive constants with documented values and ranges (home-alive P-constants)', () => {
    // Values from the home-alive design.md "Named constants" and the brief.
    expect(c.HOME_PARALLAX_MAX_PX).toBe(24);
    expect(c.HOME_LAYER_COUNT).toBe(5);
    expect(c.HOME_LAYER_DEPTHS).toHaveLength(c.HOME_LAYER_COUNT);
    c.HOME_LAYER_DEPTHS.forEach((d, i) => {
      expect(d).toBeLessThanOrEqual(1);
      if (i > 0) expect(d).toBeGreaterThan(c.HOME_LAYER_DEPTHS[i - 1] as number);
    });
    expect(c.HOME_STAR_MAX).toBeLessThanOrEqual(60);
    expect(c.HOME_STAR_MAX_OPACITY).toBeLessThanOrEqual(0.5);
    expect(c.HOME_STAR_TWINKLE_MS).toBeGreaterThanOrEqual(3000);
    expect(c.HOME_FIREFLIES).toBeLessThanOrEqual(c.HOME_FIREFLIES_MAX);
    expect(c.HOME_FIREFLIES_MAX).toBe(6);
    expect(c.HOME_BAT_GAP_MS).toBe(20_000);
    expect(1000 / c.HOME_WINDOW_FLICKER_MS).toBeLessThanOrEqual(3);
    expect(c.HOME_PUMPKINS).toBeGreaterThanOrEqual(3);
    expect(c.HOME_PUMPKINS).toBeLessThanOrEqual(4);
    expect(c.HOME_GRAVESTONES).toBe(2);
    expect([c.HOME_WAVE_RANGE_PX, c.HOME_HEAD_TURN_MAX_DEG, c.HOME_EYE_SHIFT_PX]).toEqual([160, 15, 4]);
    expect(c.HOME_TRICK_MS).toBeLessThanOrEqual(2500);
    expect([c.HOME_TRICK_LINE_MAX_WORDS, c.HOME_GHOST_FLEE_RANGE_PX, c.HOME_GHOSTS_MIN, c.HOME_GHOSTS_MAX]).toEqual([8, 120, 2, 4]);
    expect(c.HOME_GHOST_FLEE_SPEED_PX_S).toBeGreaterThan(c.AMBIENT_GHOST_SPEED_PX_S);
    expect(c.HOME_GHOST_FLEE_SPEED_PX_S).toBeLessThan(c.AMBIENT_MAX_SPEED_PX_S);
    expect([c.HOME_BOO_TEXT, c.HOME_DING_TEXT, c.HOME_DING_TEXT_MS]).toEqual(['boo', 'Ding', 1000]);
    expect([c.HOME_DOOR_OPEN_DEG, c.HOME_DOOR_OPEN_TOLERANCE_DEG]).toEqual([30, 5]);
    expect(c.HOME_WALK_IN_MS).toBeLessThanOrEqual(600);
    expect(c.HOME_ARRIVAL_MS).toBeGreaterThanOrEqual(c.HOME_ARRIVAL_MIN_MS);
    expect(c.HOME_ARRIVAL_MS).toBeLessThanOrEqual(c.HOME_ARRIVAL_MAX_MS);
    expect([c.HOME_ARRIVAL_MIN_MS, c.HOME_ARRIVAL_MAX_MS]).toEqual([1200, 1800]);
    expect(c.HOME_SOUND_MASTER_GAIN).toBeLessThanOrEqual(c.HOME_SOUND_MASTER_GAIN_MAX);
    expect(c.HOME_SOUND_MASTER_GAIN_MAX).toBe(0.25);
    expect([c.HOME_FPS_FLOOR, c.HOME_FPS_WINDOW_MS]).toEqual([20, 2000]);
    expect([c.HOME_GLOW_BLUR_MAX_PX, c.HOME_BAT_MAX, c.HOME_HIT_MIN_PX]).toEqual([12, 1, 44]);
    expect([c.HOME_REF_W_PX, c.HOME_REF_H_PX, c.HOME_PHONE_W_PX, c.HOME_PHONE_H_PX]).toEqual([1280, 720, 360, 640]);
    expect(c.HOME_DOOR_AREA_MIN_FRACTION).toBe(0.55);
  });
});
