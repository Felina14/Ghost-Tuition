import type { HandFlags } from './frame';

/** True when at least one side of a frame has a hand flag (held, overlap or duplicate-label). Pure; used by the judging guards. */
export function hasHandFlags(frame: { readonly handFlags?: HandFlags | undefined }): boolean {
  const flags = frame.handFlags;
  return flags !== undefined && (flags.left !== undefined || flags.right !== undefined);
}
