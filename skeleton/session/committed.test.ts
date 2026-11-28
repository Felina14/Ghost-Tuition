import { describe, expect, it } from 'vitest';
import { setDiagnosticSink } from '../diagnostic';
import type { GateState } from '../gate/gate';
import type { Interpreter } from '../types/judging';
import type { LessonManifest } from '../types/lesson';
import { bindInterpreter, createSessionController } from './controller';

const ACTIVE: GateState = { phase: 'Active', required: [], nonCameraPath: true, lowSince: null, holdSince: null };
const manifest: LessonManifest = { id: 'fixture', title: 't', description: 'd', order: 1, landmarkers: [], supportLevels: ['s'], inputs: ['touch'], items: [{ id: 'a', label: 'a', pass: { consecutiveCorrect: 1 } }], levels: [{ id: 'L', items: ['a'] }] };
const deps = { manifest, gateState: () => ACTIVE, now: () => 0, coach: { startLesson: () => undefined, handleEffect: () => undefined, ask: () => undefined }, avatar: { showResult: () => undefined, clearResult: () => undefined, onGateEffect: () => undefined } };

const counting = (committed: (n: number) => unknown): Interpreter<{ n: number }> => ({
  eventTypes: ['x'],
  initial: () => ({ n: 0 }),
  step: (s, i) => (i.kind === 'key' ? { state: { n: s.n + 1 }, events: [] } : { state: s, events: [] }),
  inProgress: () => false,
  resetGesture: (s) => s,
  committed: (s) => committed(s.n) as never,
});

describe('SessionController.committed (tasks.md 15.7)', () => {
  it('is null for an App with no Interpreter', () => {
    expect(createSessionController(deps).committed()).toBeNull();
  });

  it('gives what the Interpreter commits for its current state, and follows the state', () => {
    const c = createSessionController({ ...deps, interpreter: bindInterpreter('fixture', counting((n) => ({ n }))) });
    expect(c.committed()).toEqual({ n: 0 });
    c.begin();
    c.key('a');
    c.key('a');
    expect(c.committed()).toEqual({ n: 2 });
  });

  it('is null and writes one diagnostic naming the Interpreter when committed throws, and does not disturb the lesson', () => {
    const lines: string[] = [];
    const before = setDiagnosticSink((l) => void lines.push(l));
    try {
      const c = createSessionController({
        ...deps,
        interpreter: bindInterpreter('fixture', counting(() => {
          throw new Error('boom');
        })),
      });
      expect(c.committed()).toBeNull();
      expect(lines).toHaveLength(1);
      expect(lines[0]).toContain('fixture');
      expect(lines[0]).toContain('boom');
      c.begin();
      expect(c.view().started).toBe(true);
    } finally {
      setDiagnosticSink(before);
    }
  });
});
