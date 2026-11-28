import type { Clock } from '../clock';
import { RECORDING_FRAME_RATE_HZ } from '../constants';
import type { GateEffect } from '../gate/gate';
import { createRecorder, type Recorder } from '../recorder/recorder';
import { serializeRecording } from '../recorder/serialize';
import type { TimerHost } from '../tracker/camera';
import type { DeliveredFrame } from '../tracker/runner';
import type { NormalisationMode } from '../types/frame';
import type { LessonManifest, Recording } from '../types/lesson';
import { recordingFileName, validateItemName } from './logic';

export interface AuthorRecordingDeps {
  readonly clock: Clock;
  readonly timers: TimerHost;
  readonly mode: NormalisationMode;
  /** The selected App's manifest, or null when the author chose no App. */
  readonly manifest: LessonManifest | null;
  /** True while the gate is Active, so calibration frames and lost frames are never recorded. */
  readonly gateActive: () => boolean;
}

export type BeginResult = { readonly ok: true; readonly itemName: string } | { readonly ok: false; readonly error: string };

export interface CapturedRecording {
  readonly recording: Recording;
  readonly itemName: string;
  readonly frameCount: number;
  readonly durationMs: number;
  readonly hasGap: boolean;
  readonly fileName: string;
  /** The text a download would contain (Req 24.10). */
  readonly text: string;
}

export type FinishResult = { readonly ok: true; readonly captured: CapturedRecording } | { readonly ok: false; readonly error: string };

export interface AuthorRecording {
  recording(): boolean;
  /** Validates the item name, then starts the Recorder. A rejected name starts nothing (Req 24.5, 24.6). */
  begin(rawName: string): BeginResult;
  /** From the gate: a delivered frame. Only the Active gate delivers, so low-confidence and lost frames never arrive (Req 24.12 note in design.md). */
  onDeliver(frame: DeliveredFrame): void;
  onGateEffect(effect: GateEffect): void;
  /** Stops recording. An empty recording is an error (Req 8.4). */
  finish(): FinishResult;
}

/**
 * The recording half of Author Mode (Req 24.4 to 24.10), with no DOM. It samples the latest
 * delivered frame at the recording rate, marks gaps while the gate is Paused, and prepares the
 * canonical file text and name.
 */
export function createAuthorRecording(deps: AuthorRecordingDeps): AuthorRecording {
  let recorder: Recorder | null = null;
  let timer: number | null = null;
  let itemName = '';

  const stopTimer = (): void => {
    if (timer !== null) deps.timers.clearInterval(timer);
    timer = null;
  };

  return {
    recording: () => recorder !== null,
    begin(rawName) {
      if (recorder) return { ok: false, error: 'Already recording' };
      const checked = validateItemName(rawName, deps.manifest);
      if (!checked.ok) return checked;
      if (!deps.gateActive()) return { ok: false, error: 'Wait until calibration finishes, with all body parts in view, before recording.' };
      itemName = checked.name;
      recorder = createRecorder(deps.clock, deps.mode);
      recorder.start();
      timer = deps.timers.setInterval(() => recorder?.sample(), 1000 / RECORDING_FRAME_RATE_HZ);
      return { ok: true, itemName };
    },
    onDeliver(frame) {
      recorder?.push(frame.normalised);
    },
    onGateEffect(effect) {
      if (!recorder) return;
      if (effect.type === 'pause') recorder.setPaused(true);
      else if (effect.type === 'resume') recorder.setPaused(false);
    },
    finish() {
      if (!recorder) return { ok: false, error: 'Not recording' };
      stopTimer();
      const result = recorder.stop();
      recorder = null;
      if (!result.ok) return { ok: false, error: `${result.error}. Stand in view and try again.` };
      return {
        ok: true,
        captured: {
          recording: result.recording,
          itemName,
          frameCount: result.frameCount,
          durationMs: result.durationMs,
          hasGap: result.recording.hasGap,
          fileName: recordingFileName(itemName),
          text: serializeRecording(result.recording),
        },
      };
    },
  };
}
