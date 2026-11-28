export type { SpeechLanguage } from '../voice/events';
import type { SpeechLanguage } from '../voice/events';

/** A final speech-to-text result, or a typed answer. Input to a deterministic checker, never a verdict. */
export interface Transcript {
  readonly text: string;
  readonly language: SpeechLanguage;
  readonly source: 'speech' | 'typed';
  /** Milliseconds. */
  readonly timestamp: number;
}
