/** The short sounds a game can ask for (photo-run Req 4.7). They are beeps made in the browser; there are no audio files. */
export type SoundCueName = 'grab' | 'hit' | 'lane' | 'end';

export const SOUND_CUE_NAMES: readonly SoundCueName[] = ['grab', 'hit', 'lane', 'end'];

export interface CueTone {
  readonly freqHz: number;
  readonly durMs: number;
}

/**
 * The tone of each cue. A high, bright, short tone for something good (grab 880 Hz, 90 ms); a low, longer tone for a hit
 * (160 Hz, 160 ms); a very short mid tone for a lane change (440 Hz, 40 ms); a low, long tone for the end (260 Hz, 300 ms).
 * All are soft sine tones, played at CUE_GAIN. Starting values, to be judged by ear on a real device.
 */
export const CUE_TONES: Readonly<Record<SoundCueName, CueTone>> = {
  grab: { freqHz: 880, durMs: 90 },
  hit: { freqHz: 160, durMs: 160 },
  lane: { freqHz: 440, durMs: 40 },
  end: { freqHz: 260, durMs: 300 },
};

const CAPTIONS: Readonly<Record<SoundCueName, string>> = {
  grab: 'Treasure!',
  hit: 'Ouch!',
  lane: 'Moved',
  end: 'Run over',
};

/** The words shown on screen for a cue, so nobody depends on hearing it (Req 4.9). Never empty. */
export function cueCaption(name: SoundCueName): string {
  return CAPTIONS[name];
}
