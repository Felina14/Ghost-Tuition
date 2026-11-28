import fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import type { Clock } from '../clock';
import type { HandFlag, HandFlags, NormalisedFrame, Point3 } from '../types/frame';
import type { Recording } from '../types/lesson';
import { framesOfRecording } from './frames';
import { parseRecording } from './parse';
import { createRecorder } from './recorder';
import { serializeRecording } from './serialize';

// hand-overlap-tracking, task 6.5: a recording keeps which hands were held, overlapping or duplicate-label, so the Skeleton can tell
// which features of it can be graded. The field is optional: older recordings have none.
const hand = (x = 0): Point3[] => Array.from({ length: 21 }, (_, i) => ({ x: x + i / 20, y: 0.5, z: 0 }));
const pose = (): Point3[] => Array.from({ length: 33 }, (_, i) => ({ x: i / 10, y: 0, z: 0 }));
const flag = fc.constantFrom<HandFlag>('held', 'overlap', 'duplicate-label');

function make(flags: (HandFlags | undefined)[], mode: 'body' | 'hand' = 'body'): Recording {
  return {
    formatVersion: 1, frameRate: 20, mode, hasGap: false,
    frames: flags.map((handFlags, i) => ({ t: i * 50, ...(mode === 'body' ? { pose: pose() } : {}), hands: { right: hand() }, ...(handFlags ? { handFlags } : {}) })),
  };
}

describe('Recording handFlags', () => {
  it('round-trips through serialize and parse, and frames without flags have no field', () => {
    const r = make([undefined, { right: 'overlap' }, { left: 'held', right: 'duplicate-label' }]);
    const parsed = parseRecording(serializeRecording(r));
    expect(parsed).toEqual({ ok: true, recording: r });
    expect(serializeRecording(make([undefined]))).not.toContain('handFlags');
  });

  it('property: any flags round-trip exactly, and equal recordings give equal text', () => {
    const flags = fc.option(fc.record({ left: fc.option(flag, { nil: undefined }), right: fc.option(flag, { nil: undefined }) }).map((f): HandFlags => ({ ...(f.left ? { left: f.left } : {}), ...(f.right ? { right: f.right } : {}) })), { nil: undefined });
    fc.assert(
      fc.property(fc.array(flags, { minLength: 1, maxLength: 12 }), (fs) => {
        const r = make(fs.map((f) => (f && (f.left || f.right) ? f : undefined)));
        const text = serializeRecording(r);
        expect(serializeRecording(r)).toBe(text);
        expect(parseRecording(text)).toEqual({ ok: true, recording: r });
      }),
    );
  });

  it('rejects a flag that is not held, overlap or duplicate-label, naming the field', () => {
    const doc = JSON.parse(serializeRecording(make([{ right: 'held' }])));
    doc.frames[0].handFlags = { right: 'covered' };
    const r = parseRecording(JSON.stringify(doc));
    expect(r.ok).toBe(false);
    if (!r.ok) expect(r.error.path).toBe('frames[0].handFlags.right');
    doc.frames[0].handFlags = 'held';
    const s = parseRecording(JSON.stringify(doc));
    expect(!s.ok && s.error.path).toBe('frames[0].handFlags');
  });

  it('treats an empty handFlags object as no flags, and reads a recording from before the field existed', () => {
    const doc = JSON.parse(serializeRecording(make([undefined])));
    doc.frames[0].handFlags = {};
    const r = parseRecording(JSON.stringify(doc));
    expect(r.ok && r.recording.frames[0]?.handFlags).toBeUndefined();
    expect(parseRecording(serializeRecording(make([undefined, undefined]))).ok).toBe(true);
  });

  it('the recorder keeps the flags of the sampled frame', () => {
    let now = 0;
    const clock: Clock = { now: () => now };
    const rec = createRecorder(clock, 'hand');
    rec.start();
    const frame = (handFlags?: HandFlags): NormalisedFrame => ({ mode: 'hand', t: now, confidence: 1, hands: { right: hand() }, ...(handFlags ? { handFlags } : {}) });
    rec.push(frame({ right: 'overlap' }));
    now = 50;
    rec.sample();
    rec.push(frame());
    now = 100;
    rec.sample();
    const out = rec.stop();
    expect(out.ok && out.recording.frames.map((f) => f.handFlags)).toEqual([{ right: 'overlap' }, undefined]);
  });
});

describe('framesOfRecording', () => {
  it('gives body or hand frames with the flags kept and confidence 1', () => {
    const body = framesOfRecording(make([undefined, { right: 'held' }]));
    expect(body.map((f) => f.mode)).toEqual(['body', 'body']);
    expect(body[1]?.handFlags).toEqual({ right: 'held' });
    expect(body[0]?.handFlags).toBeUndefined();
    expect(body[0]?.confidence).toBe(1);
    const handMode = framesOfRecording(make([{ right: 'overlap' }], 'hand'));
    expect(handMode[0]).toMatchObject({ mode: 'hand', handFlags: { right: 'overlap' } });
  });
});
