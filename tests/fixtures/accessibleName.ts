/**
 * A small accessible-name computation for tests (enough for buttons, links and landmarks): aria-labelledby,
 * then aria-label, then the text content without `aria-hidden` subtrees, then `title`. Not a full ARIA implementation.
 */
export function accessibleName(el: Element): string {
  const by = el.getAttribute('aria-labelledby');
  if (by) {
    const doc = el.ownerDocument;
    return by
      .split(/\s+/)
      .map((id) => doc.getElementById(id))
      .filter((e): e is HTMLElement => e !== null)
      .map((e) => accessibleName(e))
      .join(' ')
      .trim();
  }
  const label = el.getAttribute('aria-label')?.trim();
  if (label) return label;
  const text = textOf(el).replace(/\s+/g, ' ').trim();
  return text !== '' ? text : (el.getAttribute('title')?.trim() ?? '');
}

function textOf(node: Node): string {
  if (node.nodeType === 3) return node.textContent ?? '';
  if (node.nodeType !== 1) return '';
  const e = node as Element;
  if (e.getAttribute('aria-hidden') === 'true') return '';
  return [...e.childNodes].map(textOf).join(' ');
}

/** Every element a person can operate: buttons, links with an href and `[role=button]`. */
export function operables(root: ParentNode): Element[] {
  return [...root.querySelectorAll('button, a[href], [role="button"]')];
}

/** Elements in tab order, for tests with no `tabindex` above 0. DOM order. */
export function tabbables(root: ParentNode): HTMLElement[] {
  return [...root.querySelectorAll<HTMLElement>('button:not([disabled]), a[href], input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]')].filter((e) => e.tabIndex >= 0);
}
