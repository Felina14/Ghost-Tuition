import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import { canPlay, isSetupStep, nextStep, playReason, STICKERS_NEEDED } from '../play/flow';
import type { FlowEvent, FlowStep } from '../play/flow';

// photo-run-polish task 8.1 (T33, Req 12.2 to 12.5, 12.9): the flow as a pure step machine.

const run = (events: readonly FlowEvent[], from: FlowStep = 'choose'): FlowStep => events.reduce(nextStep, from);
const progress = (stickers: number, waiting = false): FlowEvent => ({ kind: 'progress', stickers, waiting });
const STEPS: readonly FlowStep[] = ['choose', 'tap', 'ready', 'demo', 'overlay', 'running', 'done'];
const eventArb: fc.Arbitrary<FlowEvent> = fc.oneof(
  fc.constantFrom<FlowEvent>({ kind: 'picture' }, { kind: 'play' }, { kind: 'demo_end' }, { kind: 'first_input' }, { kind: 'run_end' }, { kind: 'fresh_run' }),
  fc.record({ stickers: fc.integer({ min: 0, max: 3 }), waiting: fc.boolean() }).map(({ stickers, waiting }) => progress(stickers, waiting)),
);

describe('flow (T33)', () => {
  it('goes choose, tap, (three stickers) ready, Play, demo, overlay, running, done', () => {
    const steps: FlowStep[] = [];
    let s: FlowStep = 'choose';
    for (const e of [{ kind: 'picture' }, progress(1), progress(2), progress(3, true), progress(3), { kind: 'play' }, { kind: 'demo_end' }, { kind: 'first_input' }, { kind: 'run_end' }] as FlowEvent[]) {
      s = nextStep(s, e);
      steps.push(s);
    }
    expect(steps).toEqual(['tap', 'tap', 'tap', 'tap', 'ready', 'demo', 'overlay', 'running', 'done']);
  });

  it('a sample scene reaches ready without taps: its three cuts are progress events', () => {
    expect(run([{ kind: 'picture' }, progress(0, true), progress(1, true), progress(2, true), progress(3)])).toBe('ready');
  });

  it('Play does nothing before three stickers, or while one is waiting', () => {
    expect(run([{ kind: 'picture' }, progress(2), { kind: 'play' }])).toBe('tap');
    expect(run([{ kind: 'picture' }, progress(3, true), { kind: 'play' }])).toBe('tap');
    expect(nextStep('choose', { kind: 'play' })).toBe('choose');
    expect(canPlay(STICKERS_NEEDED, false)).toBe(true);
    expect(canPlay(2, false)).toBe(false);
    expect(canPlay(3, true)).toBe(false);
  });

  it('"Tap again" in ready goes back to tap while it waits, and back to ready when the new sticker is in', () => {
    const ready = run([{ kind: 'picture' }, progress(3)]);
    expect(ready).toBe('ready');
    const redoing = nextStep(ready, progress(3, true));
    expect(redoing).toBe('tap');
    expect(nextStep(redoing, progress(3))).toBe('ready');
  });

  it('a fresh run after the end, a retry or a dropped run goes to the overlay, never back to the demo', () => {
    expect(nextStep('done', { kind: 'fresh_run' })).toBe('overlay');
    expect(nextStep('running', { kind: 'fresh_run' })).toBe('overlay');
    expect(nextStep('overlay', { kind: 'fresh_run' })).toBe('overlay');
  });

  it('says why Play is disabled, in words', () => {
    expect(playReason(1, false)).toBe('Tap a hero, a monster and a treasure first: 1 of 3 ready.');
    expect(playReason(3, true)).toBe('Wait for the sticker to finish.');
    expect(playReason(3, false)).toBe('');
  });

  it('never leaves the known steps, never reaches the run without Play and a demo, and only the setup steps show the setup', () => {
    fc.assert(
      fc.property(fc.array(eventArb, { maxLength: 40 }), (events) => {
        let s: FlowStep = 'choose';
        let played = false;
        let demoEnded = false;
        for (const e of events) {
          const next = nextStep(s, e);
          expect(STEPS).toContain(next);
          if (next === 'demo' && s !== 'demo') played = true;
          if (next === 'overlay' && s === 'demo') demoEnded = true;
          if (next === 'running') expect(played && demoEnded).toBe(true);
          s = next;
        }
        expect(isSetupStep(s)).toBe(s === 'choose' || s === 'tap' || s === 'ready');
      }),
    );
  });

  it('is pure: no page, clock or random access', () => {
    const code = readFileSync(join(process.cwd(), 'apps/run/play/flow.ts'), 'utf8').replace(/\/\*[\s\S]*?\*\/|\/\/.*$/gm, '');
    expect(code).not.toMatch(/\bdocument\b|\bwindow\b|Date|Math\.random|performance/);
  });
});
