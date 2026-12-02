// Counts the words a screen shows at rest (Look bar: at most 25 outside the speech bubble). Pure over a DOM tree.
// Not counted: anything hidden (`hidden`, `aria-hidden="true"`, `display: none` inline, a `<dialog>` that is not open, a `<details>` that is closed),
// and anything inside an element that matches `excludeSelector` (the bubble). The text of a script or style element is not counted.
// An element's `aria-label`, `placeholder` or `alt` counts only when it shows no text of its own, so an icon button counts once.

/** A word is a whitespace-separated piece with at least one letter or digit. */
export function wordsIn(text: string): number {
  return text.split(/\s+/).filter((w) => /[\p{L}\p{N}]/u.test(w)).length;
}

function isHidden(e: Element): boolean {
  if (e.hasAttribute('hidden') || e.getAttribute('aria-hidden') === 'true') return true;
  const style = e.getAttribute('style') ?? '';
  if (/display\s*:\s*none/i.test(style) || /visibility\s*:\s*hidden/i.test(style)) return true;
  const tag = e.tagName.toLowerCase();
  if (tag === 'dialog' && !e.hasAttribute('open')) return true;
  if (tag === 'template' || tag === 'script' || tag === 'style') return true;
  return false;
}

function count(e: Element, exclude: string): number {
  if (isHidden(e) || (exclude !== '' && e.matches(exclude))) return 0;
  const tag = e.tagName.toLowerCase();
  let own = 0;
  let child = 0;
  for (const n of Array.from(e.childNodes)) {
    if (n.nodeType === 3) {
      if (!(tag === 'details' && !e.hasAttribute('open'))) own += wordsIn(n.textContent ?? '');
    } else if (n.nodeType === 1) {
      const c = n as Element;
      // A closed <details> shows only its summary.
      if (tag === 'details' && !e.hasAttribute('open') && c.tagName.toLowerCase() !== 'summary') continue;
      child += count(c, exclude);
    }
  }
  const shown = own + child;
  if (shown > 0) return shown;
  let labelled = 0;
  for (const attr of ['aria-label', 'placeholder', 'alt']) {
    const v = e.getAttribute(attr);
    if (v) labelled = Math.max(labelled, wordsIn(v));
  }
  return labelled;
}

/** The words `root` shows at rest, not counting hidden parts or anything inside `excludeSelector` (for example the bubble). */
export function visibleWords(root: Element, excludeSelector = ''): number {
  return count(root, excludeSelector);
}
