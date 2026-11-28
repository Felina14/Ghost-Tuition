import { describe, expect, it } from 'vitest';
import type { AppEvent, Interpreter, InterpreterInput } from '../types/judging';
import type { Stroke } from '../types/stroke';
import type { Transcript } from '../types/transcript';
import { createHost, hostStep } from './host';

interface S { readonly seen: readonly string[]; readonly open: boolean }
/** A fixture Interpreter: records every input kind it sees, holds a gesture while strokes arrive, emits on attempt-end and transcript. */
const fixture: Interpreter<S> = {
  eventTypes: ['attempt', 'heard'],
  initial: () => ({ seen: [], open: false }),
  step(state, input: InterpreterInput) {
    const seen = [...state.seen, input.kind];
    const events: AppEvent[] = [];
    if (input.kind === 'attempt-end') events.push({ type: 'attempt', payload: { strokes: state.seen.filter((k) => k === 'stroke').length } });
    if (input.kind === 'transcript') events.push({ type: 'heard', payload: { text: input.transcript.text } });
    return { state: { seen, open: input.kind === 'stroke' }, events };
  },
  inProgress: (s) => s.open,
  resetGesture: (s) => ({ ...s, open: false }),
  committed: (s) => [...s.seen],
};

const stroke: Stroke = { source: 'touch', points: [{ x: 0, y: 0, t: 0 }] };
const heard: Transcript = { text: 'cat', language: 'hi-IN', source: 'typed', timestamp: 9 };

describe('Interpreter host with the stroke, attempt-end and transcript inputs', () => {
  it('delivers each new input kind to the Interpreter and validates the events it returns', () => {
    let host = createHost('fx', fixture);
    host = hostStep(host, { kind: 'stroke', t: 1, stroke }).host;
    expect(host.phase).toBe('InGesture');
    host = hostStep(host, { kind: 'stroke', t: 2, stroke }).host;
    const end = hostStep(host, { kind: 'attempt-end', t: 3 });
    expect(end.events).toEqual([{ type: 'attempt', payload: { strokes: 2 } }]);
    expect(end.host.phase).toBe('Idle');
    const tr = hostStep(end.host, { kind: 'transcript', t: 9, transcript: heard });
    expect(tr.events).toEqual([{ type: 'heard', payload: { text: 'cat' } }]);
  });

  it('ignores the new inputs while Suspended (Paused or Calibrating) and emits nothing', () => {
    let host = createHost('fx', fixture);
    host = hostStep(host, { kind: 'stroke', t: 1, stroke }).host;
    const suspended = hostStep(host, { kind: 'suspend' });
    expect(suspended.events).toEqual([]);
    expect(suspended.host.phase).toBe('Suspended');
    expect(fixture.inProgress(suspended.host.state)).toBe(false); // the gesture was reset
    for (const input of [{ kind: 'stroke', t: 2, stroke }, { kind: 'attempt-end', t: 3 }, { kind: 'transcript', t: 4, transcript: heard }] as InterpreterInput[]) {
      const r = hostStep(suspended.host, input);
      expect(r.events).toEqual([]);
      expect(r.host).toBe(suspended.host);
    }
    const resumed = hostStep(suspended.host, { kind: 'resume' });
    expect(resumed.host.phase).toBe('Idle');
    expect(hostStep(resumed.host, { kind: 'transcript', t: 5, transcript: heard }).events).toHaveLength(1);
  });

  it('handles a throw on a new input as before: no event, gesture reset, back to Idle', () => {
    const throwing: Interpreter<S> = { ...fixture, step: (s, i) => { if (i.kind === 'transcript') throw new Error('oops'); return fixture.step(s, i); } };
    let host = createHost('fx', throwing);
    host = hostStep(host, { kind: 'stroke', t: 1, stroke }).host;
    const r = hostStep(host, { kind: 'transcript', t: 2, transcript: heard });
    expect(r.faulted).toBe(true);
    expect(r.events).toEqual([]);
    expect(r.host.phase).toBe('Idle');
    expect(throwing.inProgress(r.host.state)).toBe(false);
  });

  it('discards an undeclared event type from a new input', () => {
    const wrong: Interpreter<S> = { ...fixture, step: (s) => ({ state: s, events: [{ type: 'undeclared', payload: {} }] }) };
    const r = hostStep(createHost('fx', wrong), { kind: 'attempt-end', t: 1 });
    expect(r.events).toEqual([]);
  });

  it('is deterministic: the same input sequence gives the same events from a fresh host', () => {
    const inputs: InterpreterInput[] = [{ kind: 'stroke', t: 1, stroke }, { kind: 'attempt-end', t: 2 }, { kind: 'transcript', t: 3, transcript: heard }];
    const run = () => {
      let h = createHost('fx', fixture);
      return inputs.flatMap((i) => { const r = hostStep(h, i); h = r.host; return [...r.events]; });
    };
    expect(run()).toEqual(run());
  });
});
