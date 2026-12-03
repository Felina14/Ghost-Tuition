/** The language tag of a Transcript. A typed answer is `en-US` (lean-skeleton removed speech input and `speechLanguages`). */
export type SpeechLanguage = 'en-IN' | 'en-US' | 'ta-IN' | 'hi-IN';

/** A typed answer. Input to a deterministic checker, never a verdict. `speech` is kept as a source value for Apps that read it. */
export interface Transcript {
  readonly text: string;
  readonly language: SpeechLanguage;
  readonly source: 'speech' | 'typed';
  /** Milliseconds. */
  readonly timestamp: number;
}
