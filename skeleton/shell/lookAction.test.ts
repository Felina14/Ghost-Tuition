import fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import type { SessionView } from '../session/controller';
import { LOOK_CHECK_REASONS, lookActionFor } from './lessonScreen';

const view = (o: { complete: boolean; paused: boolean; started: boolean }): SessionView => ({ lesson: { complete: o.complete }, paused: o.paused, started: o.started } as unknown as SessionView);

describe('lookActionFor (screens-look Req 2.11)', () => {
  it('is the recap at the end, otherwise Check, enabled only when started, not paused and the board is drawn, with a reason in words when not', () => {
    fc.assert(
      fc.property(fc.boolean(), fc.boolean(), fc.boolean(), fc.boolean(), (complete, paused, started, drawn) => {
        const a = lookActionFor(view({ complete, paused, started }), drawn);
        if (complete) {
          expect(a).toEqual({ kind: 'recap', label: 'See your recap', enabled: true, reason: null });
          return;
        }
        expect(a.kind).toBe('check');
        expect(a.label).toBe('Check');
        expect(a.enabled).toBe(started && !paused && drawn);
        if (a.enabled) expect(a.reason).toBeNull();
        else expect(Object.values(LOOK_CHECK_REASONS)).toContain(a.reason);
        if (paused) expect(a.reason).toBe(LOOK_CHECK_REASONS.paused);
      }),
    );
  });
});
