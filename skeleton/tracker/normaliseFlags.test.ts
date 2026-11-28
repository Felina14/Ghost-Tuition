import fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import type { HandFlags, Landmark, LandmarkFrame } from '../types/frame';
import { normalise } from './normalise';

// hand-overlap-tracking, task 4.5: `normalise` carries the hand flags and the pose visibility to the Normalised_Frame.
const lm = (x: number, y: number, z = 0, visibility = 1): Landmark => ({ x, y, z, visibility });
const ok = { detected: true, confidence: 1 };
const parts = { leftShoulder: ok, rightShoulder: ok, head: ok, leftHand: ok, rightHand: ok };
const pose = (): Landmark[] => Array.from({ length: 33 }, (_, i) => lm(0.5, 0.5, 0, i / 40)).map((p, i) => (i === 11 ? lm(0.7, 0.4, 0, 0.9) : i === 12 ? lm(0.3, 0.4, 0, 0.8) : p));
const hand = (x: number): Landmark[] => Array.from({ length: 21 }, (_, i) => lm(x + i / 50, 0.5 + i / 100));
const base = { t: 1, aspect: 1, confidence: 0.9, lowConfidence: false, parts } as const;

describe('normalise and hand flags', () => {
  it('body mode copies the flags and the pose visibility of all 33 landmarks', () => {
    const frame: LandmarkFrame = { ...base, pose: pose(), hands: { left: hand(0.6), right: hand(0.2) }, handFlags: { left: 'overlap', right: 'duplicate-label' } };
    const n = normalise(frame, 'body');
    expect(n.ok).toBe(true);
    if (!n.ok || n.frame.mode !== 'body') return;
    expect(n.frame.handFlags).toEqual({ left: 'overlap', right: 'duplicate-label' });
    expect(n.frame.poseVisibility).toEqual(pose().map((p) => p.visibility));
    expect(n.frame.poseVisibility).toHaveLength(33);
  });

  it('body mode: a flag for a side that has no hands is dropped, and no flags means no handFlags field', () => {
    const noHand: LandmarkFrame = { ...base, pose: pose(), hands: { right: hand(0.2) }, handFlags: { left: 'held', right: 'held' } };
    const n = normalise(noHand, 'body');
    expect(n.ok && n.frame.handFlags).toEqual({ right: 'held' });
    const plain = normalise({ ...base, pose: pose(), hands: { right: hand(0.2) } }, 'body');
    expect(plain.ok && 'handFlags' in plain.frame).toBe(false);
  });

  it('hand mode copies flags only for sides that survive normalisation', () => {
    const tiny = Array.from({ length: 21 }, () => lm(0.5, 0.5)); // wrist to MCP is 0: not normalisable
    const frame: LandmarkFrame = { ...base, hands: { left: tiny, right: hand(0.2) }, handFlags: { left: 'overlap', right: 'overlap' } };
    const n = normalise(frame, 'hand');
    expect(n.ok && n.frame.mode === 'hand' && n.frame.hands.left).toBeFalsy();
    expect(n.ok && n.frame.handFlags).toEqual({ right: 'overlap' });
  });

  it('property: flags never name a side that the normalised frame lacks, and the landmarks are the same as without flags', () => {
    const flag = fc.option(fc.constantFrom('held' as const, 'overlap' as const, 'duplicate-label' as const), { nil: undefined });
    fc.assert(
      fc.property(fc.boolean(), fc.boolean(), flag, flag, fc.constantFrom('body' as const, 'hand' as const), (hasLeft, hasRight, fl, fr, mode) => {
        fc.pre(hasLeft || hasRight);
        const flags: HandFlags = { ...(fl ? { left: fl } : {}), ...(fr ? { right: fr } : {}) };
        const hands = { ...(hasLeft ? { left: hand(0.6) } : {}), ...(hasRight ? { right: hand(0.2) } : {}) };
        const raw: LandmarkFrame = { ...base, ...(mode === 'body' ? { pose: pose() } : {}), hands };
        const flagged = normalise({ ...raw, handFlags: flags }, mode);
        const plain = normalise(raw, mode);
        expect(flagged.ok).toBe(plain.ok);
        if (!flagged.ok || !plain.ok) return;
        expect(flagged.frame.hands).toEqual(plain.frame.hands);
        for (const side of ['left', 'right'] as const) if (flagged.frame.handFlags?.[side]) expect(flagged.frame.hands?.[side]).toBeDefined();
      }),
    );
  });
});
