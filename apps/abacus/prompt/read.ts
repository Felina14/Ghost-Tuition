// Reading the prompt an App's Interpreter commits (task 16.1). Pure. The Skeleton draws the text and knows nothing about what it means.
import { PROMPT_MAX_CHARS } from '../board/constants';

export interface PromptState {
  readonly text: string;
}

const isPlain = (v: unknown): v is Record<string, unknown> => {
  if (typeof v !== 'object' || v === null || Array.isArray(v)) return false;
  const proto: unknown = Object.getPrototypeOf(v);
  return proto === Object.prototype || proto === null;
};

/**
 * The prompt, or null for anything that is not exactly `{ text: string }` with some text left after trimming. The text is cut to
 * `PROMPT_MAX_CHARS` characters (code points), then trimmed again, so a token never grows past one line of a small screen.
 */
export function readPrompt(json: unknown): PromptState | null {
  if (!isPlain(json)) return null;
  const keys = Object.keys(json);
  if (keys.length !== 1 || keys[0] !== 'text') return null;
  const text = json['text'];
  if (typeof text !== 'string') return null;
  const cut = Array.from(text.trim()).slice(0, PROMPT_MAX_CHARS).join('').trim();
  return cut.length === 0 ? null : { text: cut };
}

export interface CommittedPrompt {
  /** The `prompt` key was there, valid or not. */
  readonly hasPrompt: boolean;
  readonly prompt: PromptState | null;
}

/** Reads `prompt` out of what an Interpreter committed. Never throws. */
export function readCommittedPrompt(committed: unknown): CommittedPrompt {
  if (!isPlain(committed) || !('prompt' in committed)) return { hasPrompt: false, prompt: null };
  return { hasPrompt: true, prompt: readPrompt(committed['prompt']) };
}
