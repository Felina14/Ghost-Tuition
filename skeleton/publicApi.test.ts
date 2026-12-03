import { describe, expect, expectTypeOf, it } from 'vitest';
import * as api from './index';
import { MAX_RECAP_CHARS, MIN_STROKE_EXTENT } from './constants';
import type { StageArt, AppRegistration, Checker, InputBySlot, InputSlot, NormalisedStrokes, RecapGenerator, RecapRequest, SessionRecap, SpeechLanguage, Stroke, Transcript, CoachSkinId, DoorPreview, DoorPreviewFactory, DoorPreviewHost } from './index';

describe('public API surface (8.4)', () => {
  it('exports the input helpers and the constants an App may read', () => {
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
        'registerApp', 'parseManifest', 'diagnostic', 'demonstrationFor',
        // What an App's `extras` draws with: a pill button and the word shown while a lesson is paused.
        'button', 'PAUSE_MESSAGE',
        'MIN_STROKE_EXTENT', 'MAX_RECAP_CHARS',
        // The Look bar sizes and the brief's numbers an App's own layout reads (true-skeleton task 4).
        'LEAN_BUBBLE_MIN_PX', 'LEAN_PAD_PX', 'LEAN_PHONE_TEACHER_PX', 'LOOK_BANNER_MS', 'LOOK_BAR_PX', 'LOOK_LABEL_STRIP_PX', 'LOOK_MARGIN_PX', 'LOOK_READOUT_STRIP_PX',
        'LOOK_TEACHER_PX', 'STAGE_WIDE_MIN_PX', 'LOOK_CHECK_PX', 'LOOK_PHONE_H_PX', 'LOOK_PHONE_W_PX', 'LOOK_WORK_MIN_FRACTION',
        // The limits of a tone and the 100 ms response an App's tests check against.
        'LOOK_RESPONSE_MS', 'TONE_DUR_MAX_MS', 'TONE_FREQ_MAX_HZ', 'TONE_FREQ_MIN_HZ',
        // Building blocks for an App's own work view (true-skeleton task 4): element makers, icons, the ghost, a seeded random source, the bubble fit.
        'h', 'svgEl', 'iconSvg', 'ghostSvg', 'seeded', 'bubbleFit',
        'setDiagnosticSink', 'createSoundOutput', 'cueCaption', 'isMotionReduced', // sound cues and the motion setting (the game spec)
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

describe('the board and the prompt tokens are not on the public API (true-skeleton task 4)', () => {
  it('exports no board layout, board constant or prompt constant: they are the App\'s own now', () => {
    for (const name of ['columnAtX', 'columnCenterX', 'counterAt', 'lowerCounterY', 'upperCounterY', 'BOARD_BEAM_Y', 'BOARD_COUNTER_H', 'PROMPT_MAX_CHARS']) expect(name in api, name).toBe(false);
    expect(Object.keys(api).filter((n) => /(render|board|mount|element|prompt|banish|token)/i.test(n))).toEqual([]);
  });
});

describe('stage art types (immersive-ui task 1.4, true-skeleton task 4)', () => {
  it('exposes StageArt as a type only, with exactly the work view and the three hooks', () => {
    expect(Object.keys(api)).not.toContain('StageArt');
    // drawDemo, locate and label were removed in true-skeleton task 4: no App and no Skeleton code used them.
    expectTypeOf<keyof StageArt>().toEqualTypeOf<'mountWork' | 'layout' | 'chrome'>();
    const art: StageArt = { mountWork: (host) => ({ update: () => undefined, destroy: () => host.element.replaceChildren() }) };
    const reg: AppRegistration = { stageArt: art };
    expect(reg.stageArt).toBe(art);
  });
});
