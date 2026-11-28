/**
 * True for a key event a single-letter shortcut (the pen key P, the talk key T) must leave alone: typing in a text
 * field, or a combination with Ctrl, Meta or Alt that belongs to the browser or the system.
 */
export function ignoresShortcutKey(e: { readonly target: EventTarget | null; readonly ctrlKey: boolean; readonly metaKey: boolean; readonly altKey: boolean }): boolean {
  if (e.ctrlKey || e.metaKey || e.altKey) return true;
  const t = e.target as { tagName?: string; isContentEditable?: boolean } | null;
  const tag = t?.tagName?.toUpperCase();
  return tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT' || t?.isContentEditable === true;
}
