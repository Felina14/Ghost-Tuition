import { describe, expect, it } from 'vitest';
import type { Checker, InputBySlot, InterpreterInput, NormalisedStrokes, SessionRecap, Stroke, Transcript, Item, LessonManifest } from '../index';
import type { ClientMessage, RelayMessage, VoiceEvent } from '../voice/events';

// These tests are mostly compile-time: `npm run build` type-checks them (tsc --noEmit covers *.test.ts).
describe('skeleton-extensions types', () => {
  it('give touch and air-pen strokes the same type and normalised strokes no source', () => {
    const touch: Stroke = { source: 'touch', points: [{ x: 0, y: 0, t: 0 }] };
    const air: Stroke = { source: 'air', points: touch.points };
    const normalised: NormalisedStrokes = { strokes: [{ points: touch.points }] };
    expect(Object.keys(touch)).toEqual(Object.keys(air));
    expect(Object.keys(normalised.strokes[0] ?? {})).toEqual(['points']);
  });

  it('let a Checker be declared for each input slot, and default to frames', () => {
    const frames: Checker<null> = { check: (input) => ({ status: input.length > 0 ? 'correct' : 'uncertain' }) };
    const strokes: Checker<null, 'stroke'> = { check: (input) => ({ status: input.strokes.length > 0 ? 'correct' : 'uncertain' }) };
    const words: Checker<{ expected: string }, 'transcript'> = { check: (input, target) => ({ status: input.text === target.expected ? 'correct' : 'uncertain' }) };
    const t: Transcript = { text: 'cat', language: 'en-IN', source: 'typed', timestamp: 1 };
    expect(words.check(t, { expected: 'cat' }).status).toBe('correct');
    expect(strokes.check({ strokes: [] }, null).status).toBe('uncertain');
    expect(frames.check([], null).status).toBe('uncertain');
    const slotInput: InputBySlot['transcript'] = t;
    expect(slotInput.language).toBe('en-IN');
  });

  it('add the stroke, attempt-end and transcript interpreter inputs', () => {
    const t: Transcript = { text: 'x', language: 'ta-IN', source: 'speech', timestamp: 2 };
    const inputs: InterpreterInput[] = [
      { kind: 'stroke', t: 1, stroke: { source: 'touch', points: [] } },
      { kind: 'attempt-end', t: 2 },
      { kind: 'transcript', t: 3, transcript: t },
    ];
    expect(inputs.map((i) => i.kind)).toEqual(['stroke', 'attempt-end', 'transcript']);
  });

  it('carry the coach on every voice event and the new relay messages', () => {
    const events: VoiceEvent[] = [
      { type: 'lesson-start', coach: 'ghost', lessonId: 'l', item: 'i' },
      { type: 'mistake', coach: 'bones', item: 'i', code: 'c', bodyPart: 'b', expected: 'e', actual: 'a', hint: 'h' },
      { type: 'success', coach: 'ghost', item: 'i', streak: 1 },
      { type: 'question', coach: 'bones', item: 'i', text: 'q' },
    ];
    expect(events.every((e) => e.coach === 'bones' || e.coach === 'ghost')).toBe(true);
    const client: ClientMessage[] = [
      { v: 1, type: 'audio_start', id: 'a', sampleRate: 16000, format: 'pcm_s16le', purpose: 'answer', language: 'hi-IN' },
      { v: 1, type: 'recap_request', id: 'r', coach: 'ghost', style: 'rhyme', language: 'en-US', learned: ['cat'], practise: [] },
    ];
    const relay: RelayMessage[] = [
      { v: 1, type: 'transcript', id: 'a', text: 'cat', language: 'en-IN', final: true },
      { v: 1, type: 'recap_text', id: 'r', text: 'A rhyme' },
      { v: 1, type: 'unavailable', reason: 'region', retryable: false, scope: 'transcribe', id: 'a' },
      { v: 1, type: 'unavailable', reason: 'down', retryable: true },
    ];
    expect(client).toHaveLength(2);
    expect(relay).toHaveLength(4);
  });

  it('describe a recap with labels and counts only', () => {
    const recap: SessionRecap = { lessonId: 'l', coach: 'ghost', learned: ['a'], practise: ['b'], totals: { attempts: 3, mistakes: 1 } };
    expect(Object.keys(recap).sort()).toEqual(['coach', 'learned', 'lessonId', 'practise', 'totals']);
  });

  it('let a manifest declare inputs, pen hand, languages and coach, and an item omit its recording', () => {
    const item: Item = { id: 'cat', label: 'cat', pass: { consecutiveCorrect: 2 } };
    const m: Pick<LessonManifest, 'inputs' | 'penHand' | 'speechLanguages' | 'coach'> = {
      inputs: ['touch', 'air', 'voice'],
      penHand: 'left',
      speechLanguages: ['en-IN', 'en-US', 'ta-IN', 'hi-IN'],
      coach: 'ghost',
    };
    expect(item.recording).toBeUndefined();
    expect(m.speechLanguages).toHaveLength(4);
  });
});
