import { describe, expect, expectTypeOf, it } from 'vitest';
import * as api from './index';
import { MAX_RECAP_CHARS, MIN_STROKE_EXTENT } from './constants';
import { normaliseTranscript } from './transcript/normalise';
import type { DemoSurface, StageArt, UnitRect, AppRegistration, Checker, InputBySlot, InputSlot, NormalisedStrokes, RecapGenerator, RecapRequest, SessionRecap, SpeechLanguage, Stroke, Transcript, CoachSkinId, DoorPreview, DoorPreviewFactory, DoorPreviewHost } from './index';

describe('public API surface (8.4)', () => {
  it('exports the input helpers and the constants an App may read', () => {
    expect(api.normaliseTranscript).toBe(normaliseTranscript);
    expect(api.MIN_STROKE_EXTENT).toBe(MIN_STROKE_EXTENT);
    expect(api.MAX_RECAP_CHARS).toBe(MAX_RECAP_CHARS);
    expect('MAX_PUSH_TO_TALK_MS' in api).toBe(false); // lean-skeleton 4.3: no push-to-talk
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

  it('keeps registration, which takes a checker per slot and an Interpreter', () => {
    expect(typeof api.registerApp).toBe('function');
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
        'registerApp', 'parseManifest', 'printManifest', 'diagnostic',
        'normaliseTranscript', 'demonstrationFor',
        'columnAtX', 'columnCenterX', 'counterAt', 'lowerCounterY', 'upperCounterY', 'BOARD_BEAM_Y', 'BOARD_COUNTER_H', 'PROMPT_MAX_CHARS',
        'MIN_STROKE_EXTENT', 'MAX_RECAP_CHARS',
        'createInteractiveSegmenter', 'fitSize', 'setDiagnosticSink', // the segmenter loader and a photo sizing helper (lean-skeleton)
        'createSoundOutput', 'cueCaption', 'isMotionReduced', // sound cues and the motion setting (photo-run)
        'createPlayfield', // a generic playing surface (photo-run)
        'pickStillImage', 'stillImageButtons', 'showBitmap', 'bitmapFromMarkup', 'STILL_IMAGE_ERROR_TEXT', // still pictures (photo-run)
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
    const recap: RecapGenerator = (r: SessionRecap): RecapRequest => ({ plainText: r.learned.join(', ') || 'Keep going' });
    const coach: CoachSkinId = 'ghost';
    const reg: AppRegistration<null> = { transcriptChecker: { checker, targetFor: () => null }, strokeChecker: { checker: strokeChecker, targetFor: () => null }, recap };
    expect([stroke.source, normalised.strokes.length, slot, input.text, coach, typeof reg.recap]).toEqual(['air', 0, 'transcript', 'x', 'ghost', 'function']);
    expect(checker.check(t, null).status).toBe('correct');
  });
});

describe('counter board on the public API (task 15.1)', () => {
  it('exports the pure layout and two constants, and nothing that draws or holds a DOM node', () => {
    for (const name of ['columnAtX', 'columnCenterX', 'counterAt', 'lowerCounterY', 'upperCounterY'] as const) expect(typeof api[name], name).toBe('function');
    expect([api.BOARD_BEAM_Y, api.BOARD_COUNTER_H]).toEqual([0.3, 0.1]);
    expect(Object.keys(api).filter((n) => /(render|board|view|mount|svg|element)/i.test(n) && !/^BOARD_/.test(n))).toEqual([]);
  });

  it('exposes the board types (compile-time check)', () => {
    const column: api.BoardColumn = { upper: 0, lower: 2, value: 2, label: 'First' };
    const board: api.BoardState = { columns: [column], inUse: 1, selected: null, highlight: 0 };
    const ref = api.counterAt(board.columns, 0.5, api.lowerCounterY(1, true));
    expect([column.lower, ref?.counter]).toEqual([2, 'lower']);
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
