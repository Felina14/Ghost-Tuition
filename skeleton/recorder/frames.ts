import type { NormalisedFrame } from '../types/frame';
import type { Recording } from '../types/lesson';

/**
 * A Recording's frames as Normalised_Frames, with the hand flags kept, so the feature helpers can tell what was visible in the
 * recording (`gradeability`). The pose visibility is not recorded: pose landmarks of a recording count as visible. `confidence` is 1,
 * since a recording only holds frames the gate delivered.
 */
export function framesOfRecording(recording: Recording): NormalisedFrame[] {
  const out: NormalisedFrame[] = [];
  for (const f of recording.frames) {
    const flags = f.handFlags ? { handFlags: f.handFlags } : {};
    if (recording.mode === 'body') {
      if (!f.pose) continue;
      out.push({ mode: 'body', t: f.t, confidence: 1, pose: f.pose, ...(f.hands ? { hands: f.hands } : {}), ...(f.face ? { face: f.face } : {}), ...flags });
    } else if (f.hands) {
      out.push({ mode: 'hand', t: f.t, confidence: 1, hands: f.hands, ...flags });
    }
  }
  return out;
}
