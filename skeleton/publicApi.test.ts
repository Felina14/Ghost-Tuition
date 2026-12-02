import { describe, expect, expectTypeOf, it } from 'vitest';
import * as api from './index';
import { MAX_PUSH_TO_TALK_MS, MAX_RECAP_CHARS, MAX_TRANSCRIPT_CHARS, MIN_STROKE_EXTENT } from './constants';
import { normaliseStrokes } from './strokes/normalise';
import { normaliseTranscript } from './transcript/normalise';
import type { DemoSurface, StageArt, UnitRect, AppRegistration, ContactState, FeatureKind, FeatureSpec, FeatureVerdict, Gradeability, HandFlag, HandFlags, UnseenFeature, Checker, InputBySlot, InputSlot, NormalisedStrokes, RecapGenerator, RecapRequest, SessionRecap, SpeechLanguage, Stroke, Transcript, CoachSkinId, DoorPreview, DoorPreviewFactory, DoorPreviewHost } from './index';

describe('public API surface (8.4)', () => {
  it('exports the input helpers and the constants an App may read', () => {
    expect(api.normaliseStrokes).toBe(normaliseStrokes);
    expect(api.normaliseTranscript).toBe(normaliseTranscript);
    expect(api.MIN_STROKE_EXTENT).toBe(MIN_STROKE_EXTENT);
    expect(api.MAX_TRANSCRIPT_CHARS).toBe(MAX_TRANSCRIPT_CHARS);
    expect(api.MAX_RECAP_CHARS).toBe(MAX_RECAP_CHARS);
    expect(api.MAX_PUSH_TO_TALK_MS).toBe(MAX_PUSH_TO_TALK_MS);
  });

  it('exposes the door preview types and the optional registration field, with no device handle (compile-time check; home-alive P42)', () => {
    const factory: DoorPreviewFactory = (host: DoorPreviewHost): DoorPreview => ({
      start: () => void host.motionAllowed(),
      stop: () => undefined,
      dispose: () => host.element.replaceChildren(),
    });
    const reg: AppRegistration = { doorPreview: factory };
    expect(typeof reg.doorPreview).toBe('function');
    // The host carries only the opening and a motion flag.
    expectTypeOf<keyof DoorPreviewHost>().toEqualTypeOf<'element' | 'motionAllowed'>();
    expectTypeOf<keyof DoorPreview>().toEqualTypeOf<'start' | 'stop' | 'dispose'>();
  });

  it('keeps registration, which now takes a checker per slot', () => {
    expect(typeof api.registerApp).toBe('function');
    expect(typeof api.registerChecker).toBe('function');
    expect(typeof api.registerInterpreter).toBe('function');
  });

  it('exports no handle on the pointer, the canvas, the camera, MediaPipe, the audio context, the microphone or a socket, and nothing internal', () => {
    const names = Object.keys(api);
    const forbidden = /(pointer|touchcapture|canvas|camera|tracker|mediapipe|landmarker|audio|mic|socket|websocket|relay|voice|transcribe|stream|getCoachSkin|createAvatar|createRecapFlow|deliver|slots?router|airpen|stepTouch|stepAirPen)/i;
    expect(names.filter((n) => forbidden.test(n))).toEqual([]);
    // Only functions and plain constants: nothing that holds a device or a connection.
    for (const [name, value] of Object.entries(api)) expect(['function', 'number', 'string'], name).toContain(typeof value);
  });

  it('exports exactly the expected runtime names', () => {
    expect(Object.keys(api).sort()).toEqual(
      [
        'registerApp', 'registerChecker', 'registerInterpreter', 'comparePose', 'compareSequence', 'createPlayer',
        'parseManifest', 'printManifest', 'closestTake', 'symmetricDistance', 'takeDistances', 'parseRecording', 'framesOfRecording', 'diagnostic',
        'POSE_LEFT_ELBOW', 'POSE_RIGHT_ELBOW', 'POSE_LEFT_WRIST', 'POSE_RIGHT_WRIST', 'POSE_CONTACT_DISTANCE', 'MIN_FEATURE_VISIBLE_FRAMES', 'HAND_OVERLAP_SETTLE_MS', 'MAX_TAKES_PER_ITEM', 'SIGNER_LABEL_MAX_CHARS',
        'judgeFeatures', 'contactFromPose', 'gradeability', 'featureKind', 'isFeatureVisible', 'visibleFrames',
        'normaliseStrokes', 'normaliseTranscript', 'demonstrationFor',
        'tallyOf', 'attemptsToCsv', 'parseAttemptsCsv', 'attemptsToJson', 'parseAttemptsJson',
        'columnAtX', 'columnCenterX', 'columnWidth', 'counterAt', 'counterPositions', 'lowerCounterY', 'upperCounterY', 'BOARD_BEAM_Y', 'BOARD_COUNTER_H', 'PROMPT_MAX_CHARS',
        'POSE_LEFT_SHOULDER', 'POSE_RIGHT_SHOULDER', 'HAND_WRIST', 'HAND_MIDDLE_MCP', 'CONFIDENCE_THRESHOLD', 'DEFAULT_POSE_TOLERANCE',
        'UNCERTAIN_MARGIN', 'DTW_MATCH_THRESHOLD', 'DTW_BAND_FRACTION', 'DTW_MIN_TIME_SCALE', 'DTW_MAX_TIME_SCALE', 'MIN_SEQUENCE_FRAMES',
        'RECORDING_FRAME_RATE_HZ', 'DEFAULT_ATTEMPT_WINDOW_MS', 'WEAK_ITEM_THRESHOLD', 'LOWER_SUPPORT_TRIGGER', 'RAISE_SUPPORT_TRIGGER',
        'PLAYBACK_SPEED_MIN', 'PLAYBACK_SPEED_MAX', 'MIN_STROKE_EXTENT', 'MAX_TRANSCRIPT_CHARS', 'MAX_RECAP_CHARS', 'MAX_PUSH_TO_TALK_MS',
        'toDisplayX', 'sideOfRawX', 'sideOfDisplayX', 'zoneIndexAtRawX', 'displayBand', 'frameRect', 'rawXToBoxX', 'zoneAt', 'SIDE_BORDER_TOLERANCE', 'displayIsMirrored', // the one coordinate convention (camera-mirror-fix)
        'cutSticker', 'closeCutter', 'maskVerdict', 'maskCoverage', // tap-to-cut (photo-run)
        'cleanBits', 'cleanMask', 'maskToBits', 'maskShape', // mask clean-up and its shape (photo-run-polish)
        'createSoundOutput', 'cueCaption', 'isMotionReduced', // sound cues and the motion setting (photo-run)
        'createPlayfield', // a generic playing surface (photo-run)
        'pickStillImage', 'stillImageButtons', 'showBitmap', 'bitmapFromMarkup', 'STILL_IMAGE_ERROR_TEXT', // still pictures (photo-run)
        'BEAT_MIN_BPM', 'BEAT_MAX_BPM', // the tempo range an App's recap may ask for (G3)
      ].sort(),
    );
  });

  it('exposes the types an App needs for the new slots (compile-time check)', () => {
    const stroke: Stroke = { source: 'air', points: [] };
    const normalised: NormalisedStrokes = { strokes: [] };
    const lang: SpeechLanguage = 'ta-IN';
    const t: Transcript = { text: 'x', language: lang, source: 'speech', timestamp: 0 };
    const slot: InputSlot = 'transcript';
    const input: InputBySlot['transcript'] = t;
    const checker: Checker<null, 'transcript'> = { check: (i) => ({ status: i.text.length > 0 ? 'correct' : 'uncertain' }) };
    const strokeChecker: Checker<null, 'stroke'> = { check: (i) => ({ status: i.strokes.length > 0 ? 'correct' : 'uncertain' }) };
    const recap: RecapGenerator = (r: SessionRecap): RecapRequest => ({ plainText: r.learned.join(', ') || 'Keep going', creativeStyle: 'rhyme' });
    const coach: CoachSkinId = 'ghost';
    const reg: AppRegistration<null> = { transcriptChecker: { checker, targetFor: () => null }, strokeChecker: { checker: strokeChecker, targetFor: () => null }, recap };
    expect([stroke.source, normalised.strokes.length, slot, input.text, coach, typeof reg.recap]).toEqual(['air', 0, 'transcript', 'x', 'ghost', 'function']);
    expect(checker.check(t, null).status).toBe('correct');
  });

  it('exposes the types of the occlusion-aware checking helpers (compile-time check)', () => {
    const feature: FeatureSpec = { name: 'handshape-right', bodyPart: 'right hand', parts: [{ name: 'right hand', source: 'rightHand', indices: [0, 1] }] };
    const kind: FeatureKind = 'hand';
    const verdict: FeatureVerdict = { status: 'uncertain' };
    const contact: ContactState = 'unknown';
    const flag: HandFlag = 'held';
    const flags: HandFlags = { left: flag };
    const unseen: UnseenFeature = { feature: feature.name, bodyPart: feature.bodyPart };
    const checker: Checker<null> = { occlusionAware: true, check: () => ({ status: 'uncertain', unseen: [unseen] }) };
    expect([kind, verdict.status, contact, flags.left, checker.occlusionAware]).toEqual(['hand', 'uncertain', 'unknown', 'held', true]);
  });
});

describe('practice-test mode on the public API (app-abacus Req 21.12)', () => {
  it('exports the pure writers and readers and the tally, and no DOM, Blob or storage handle', () => {
    for (const name of ['tallyOf', 'attemptsToCsv', 'parseAttemptsCsv', 'attemptsToJson', 'parseAttemptsJson'] as const) expect(typeof api[name], name).toBe('function');
    const names = Object.keys(api);
    expect(names.filter((n) => /(panel|download|log|storage|blob|observer|createPractice|renderPractice)/i.test(n))).toEqual([]);
  });

  it('round-trips records through the exported functions', () => {
    const records: api.AttemptRecord[] = [{ itemId: 'a,b', verdict: 'mistake', mistakeCode: 'wrong', trackingLossCount: 1, durationMs: 2, timestamp: 3 }];
    const csv = api.parseAttemptsCsv(api.attemptsToCsv(records));
    const json = api.parseAttemptsJson(api.attemptsToJson('x', records));
    expect(csv.ok && csv.value).toEqual(records);
    expect(json.ok && json.value).toEqual({ version: 1, appId: 'x', records });
    expect(api.tallyOf(records)).toEqual({ attempts: 1, correct: 0, mistake: 1, uncertain: 0 });
  });

  it('exposes the record types (compile-time check)', () => {
    const v: api.Verdict = 'uncertain';
    const r: api.AttemptRecord = { itemId: 'i', verdict: v, mistakeCode: '', trackingLossCount: 0, durationMs: 0, timestamp: 0 };
    const t: api.PracticeTally = api.tallyOf([r]);
    const f: api.PracticeFile = { version: 1, appId: 'x', records: [r] };
    const o: api.ParseOutcome<number> = { ok: true, value: 1 };
    expect([t.attempts, f.records.length, o.ok]).toEqual([1, 1, true]);
  });
});

describe('counter board on the public API (task 15.1)', () => {
  it('exports the pure layout and two constants, and nothing that draws or holds a DOM node', () => {
    for (const name of ['columnAtX', 'columnCenterX', 'columnWidth', 'counterAt', 'counterPositions', 'lowerCounterY', 'upperCounterY'] as const) expect(typeof api[name], name).toBe('function');
    expect([api.BOARD_BEAM_Y, api.BOARD_COUNTER_H]).toEqual([0.3, 0.1]);
    expect(Object.keys(api).filter((n) => /(render|board|view|mount|svg|element)/i.test(n) && !/^BOARD_/.test(n))).toEqual([]);
  });

  it('exposes the board types (compile-time check)', () => {
    const column: api.BoardColumn = { upper: 0, lower: 2, value: 2, label: 'First' };
    const board: api.BoardState = { columns: [column], inUse: 1, selected: null, highlight: 0 };
    const mode: api.BoardMode = 'faded';
    const ref: api.CounterRef | null = api.counterAt(board.columns, 0.5, api.lowerCounterY(1, true));
    const kind: api.CounterKind = 'upper';
    const pos: api.CounterPos[] = api.counterPositions(board.columns);
    const plain: api.CounterColumn = column;
    expect([mode, kind, pos.length, plain.lower, ref?.counter]).toEqual(['faded', 'upper', 5, 2, 'lower']);
  });
});

describe('prompt tokens on the public API (task 16)', () => {
  it('exports only the length limit an App may read, and nothing that draws or holds a DOM node', () => {
    expect(api.PROMPT_MAX_CHARS).toBe(40);
    expect(Object.keys(api).filter((n) => /(prompt|ghost|banish|stage|token)/i.test(n) && n !== 'PROMPT_MAX_CHARS')).toEqual([]);
  });
});

describe('stage art types (immersive-ui task 1.4)', () => {
  it('exposes StageArt and DemoSurface as types only, with no runtime export and no device handle', () => {
    expect(Object.keys(api)).not.toContain('StageArt');
    expect(Object.keys(api)).not.toContain('DemoSurface');
    const art: StageArt = {
      drawDemo: (surface: DemoSurface) => {
        const p = surface.point(0.5, 0.5);
        surface.svg.appendChild(surface.hand('ghost', p, { pressing: true }));
      },
      locate: (id): UnitRect | null => (id === 'a' ? { x: 0, y: 0, w: 1, h: 1 } : null),
      label: () => null,
    };
    const reg: AppRegistration = { stageArt: art };
    expect(reg.stageArt).toBe(art);
    // The surface has exactly the members the design lists: nothing that could reach the learner's canvas, state or landmarks.
    const keys: readonly (keyof DemoSurface)[] = ['svg', 'width', 'height', 'point', 'hand'];
    expect(keys).toHaveLength(5);
  });
});
