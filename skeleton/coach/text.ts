/**
 * The words that name the coach. Captions, labels and ARIA text that speak as or about the coach use the
 * skin's display name, so an App with the ghost skin never shows "Bones says" (Req 10.5). The product name
 * "Bones" in the Shell and in the camera explanation is not the coach's name and is not changed here.
 */

/** Who is speaking a caption: the Relay's voice, or the text-only fallback. */
export function speakerLabel(displayName: string, source: 'local' | 'relay'): string {
  return source === 'relay' ? `${displayName}: ` : `${displayName} (text only): `;
}

/** Shown when a question is dropped by the cooldown. */
export function stillAnsweringNote(displayName: string): string {
  return `${displayName} is still answering. Try again in a moment.`;
}

/** The generic voice-event-sent indication (Req 20.11). */
export function heardText(displayName: string): string {
  return `${displayName} heard that`;
}

/** The label of the question box. */
export function askLabel(displayName: string): string {
  return `Ask ${displayName} a question`;
}

/** The text alternative of the canvas that shows the coach beside the learner. */
export function canvasLabel(displayName: string): string {
  return `${displayName} on the left and your skeleton on the right`;
}

/** Shown before the browser asks for microphone permission (skeleton-core Req 20.10). */
export function micExplanation(displayName: string): string {
  return `${displayName} would like to use your microphone so you can ask questions out loud. Your voice is only sent while you hold the talk button. You can type your question instead.`;
}

/** The accessible name of the live region that announces Paused, resume, mistake and success, for either skin (Req 10.15). */
export function liveRegionLabel(displayName: string): string {
  return `${displayName} updates`;
}
