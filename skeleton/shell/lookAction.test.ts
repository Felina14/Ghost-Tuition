import fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import type { SessionView } from '../session/controller';
import { LOOK_CHECK_REASONS, lookActionFor } from './lessonScreen';

const view = (o: { complete: boolean; paused: boolean; started: boolean }): SessionView => ({ lesson: { complete: o.complete }, paused: o.paused, started: o.started } as unknown as SessionView);

describe('lookActionFor (screens-look Req 2.11)', () => {
  it('is the recap at the end, otherwise the App\'s action, enabled only when started, not paused and not blocked by the work view, with a reason in words when not', () => {
    fc.assert(
      fc.property(fc.boolean(), fc.boolean(), fc.boolean(), fc.option(fc.string({ minLength: 1, maxLength: 30 }), { nil: null }), (complete, paused, started, blocked) => {
        const a = lookActionFor(view({ complete, paused, started }), blocked);
        if (complete) {
          expect(a).toEqual({ kind: 'recap', label: 'See your recap', enabled: true, reason: null });
          return;
        }
        expect(a.kind).toBe('check');
        expect(a.label).toBe('Check');
        expect(a.enabled).toBe(started && !paused && blocked === null);
        if (a.enabled) expect(a.reason).toBeNull();
        else expect([...Object.values(LOOK_CHECK_REASONS), blocked]).toContain(a.reason);
        if (!paused && started && blocked !== null) expect(a.reason).toBe(blocked); // the work view's own reason, in its words
        if (paused) expect(a.reason).toBe(LOOK_CHECK_REASONS.paused);
      }),
    );
  });
});
