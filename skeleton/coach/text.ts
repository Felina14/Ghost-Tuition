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

/**
 * The label of the control that reads the recap aloud over a beat. For the ghost it reads "Chant with the ghost"; for another coach it uses the coach's
 * name ("Chant with Bones"). The name comes from the skin, so the wording is the same whatever the App.
 */
export function chantLabel(skin: 'bones' | 'ghost', displayName: string): string {
  return skin === 'ghost' ? `Chant with the ${displayName.toLowerCase()}` : `Chant with ${displayName}`;
}

/** The label of the question box. */
export function askLabel(displayName: string): string {
  return `Ask ${displayName} a question`;
}

/** The text alternative of the canvas that shows the coach beside the learner. */
export function canvasLabel(displayName: string): string {
  return `${displayName} on the left and your skeleton on the right`;
}

/** The text alternative of the demonstration canvas in the two-panel lesson layout (visual-design Req 9.9). */
export function demoCanvasLabel(displayName: string): string {
  return `${displayName} showing the movement`;
}

/** Shown before the browser asks for microphone permission (skeleton-core Req 20.10). */
export function micExplanation(displayName: string): string {
  return `${displayName} would like to use your microphone so you can ask questions out loud. Your voice is only sent while you hold the talk button. You can type your question instead.`;
}

/** The accessible name of the live region that announces Paused, resume, mistake and success, for either skin (Req 10.15). */
export function liveRegionLabel(displayName: string): string {
  return `${displayName} updates`;
}

/** "a", "a and b", "a, b and c": names in the order given, without repeats. */
function joinNames(names: readonly string[]): string {
  const unique = [...new Set(names.map((n) => n.trim()).filter((n) => n.length > 0))];
  if (unique.length <= 1) return unique[0] ?? 'that';
  return `${unique.slice(0, -1).join(', ')} and ${unique[unique.length - 1] as string}`;
}

/**
 * The notice for a result that is uncertain because required features were not visible (hand-overlap-tracking, requirement 2.9). A fixed
 * template, never produced by a language model, and not a mistake: it names what could not be seen and asks the learner to turn slightly
 * or slow down. Like every caption it does not name the speaker (the caption panel adds the skin's name), so `displayName` is part of the
 * signature for a skin that wants its own wording later.
 */
export function unseenCaption(unseen: readonly { readonly bodyPart: string }[], displayName = 'Bones'): string {
  void displayName;
  return `I couldn't see your ${joinNames(unseen.map((u) => u.bodyPart))} clearly. Try turning a little, or slow down, then try again.`;
}

/**
 * Shown for an item whose recording cannot be fully graded (requirement 2.10): which parts cannot be checked, and that the
 * demonstration is there to watch. Null when everything can be checked.
 */
export function ungradableCaption(
  grading: { readonly level: 'full' | 'partial' | 'demo-only'; readonly ungradable: readonly { readonly bodyPart: string }[] },
  displayName = 'Bones',
): string | null {
  if (grading.level === 'full') return null;
  if (grading.level === 'demo-only' || grading.ungradable.length === 0) return `I can't check this one yet. Watch ${displayName} and practise.`;
  return `I can't check your ${joinNames(grading.ungradable.map((u) => u.bodyPart))} for this one yet. I'll check the rest. Watch ${displayName} and practise.`;
}
