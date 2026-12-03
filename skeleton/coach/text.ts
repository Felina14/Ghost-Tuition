/**
 * The words that name the coach. Captions, labels and ARIA text that speak as or about the coach use the
 * skin's display name, so an App with the ghost skin never shows "Bones says" (Req 10.5). The product name
 * "Bones" in the Shell is not the coach's name and is not changed here.
 */

/** Who is speaking a caption. The words are the ones the text-only captions always had. */
export function speakerLabel(displayName: string): string {
  return `${displayName} (text only): `;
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
