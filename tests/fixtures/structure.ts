import { accessibleName, operables } from './accessibleName';

/**
 * A small structural accessibility pass for a rendered screen (no axe dependency is installed; visual-design 7.1):
 * one `main`, one `h1` or a labelled `main`, a header before it, headings that never skip a level going down, a name
 * on every control, no duplicate ids, `lang` only `en` or `ta`, and Tamil text inside `lang="ta"`.
 * Returns the problems found, so a failing test lists all of them.
 */
export function structureProblems(root: Element): string[] {
  const out: string[] = [];
  const mains = [...root.querySelectorAll('main')];
  if (mains.length !== 1) out.push(`expected one main, found ${mains.length}`);
  const main = mains[0];
  const h1s = [...root.querySelectorAll('h1')];
  if (h1s.length > 1) out.push(`more than one h1: ${h1s.length}`);
  if (h1s.length === 0 && main && accessibleName(main) === '') out.push('no h1 and main has no name');
  const header = root.querySelector('header');
  if (!header) out.push('no header');
  else if (main && header.compareDocumentPosition(main) & 2) out.push('main comes before the header');

  let prev = 0;
  for (const h of root.querySelectorAll('h1, h2, h3, h4, h5, h6')) {
    const level = Number(h.tagName.slice(1));
    if (prev !== 0 && level > prev + 1) out.push(`heading jumps from h${prev} to h${level}: "${h.textContent}"`);
    if (prev === 0 && level > 2) out.push(`first heading is h${level}`);
    prev = level;
  }

  for (const e of operables(root)) if (accessibleName(e) === '') out.push(`control without a name: ${e.outerHTML.slice(0, 80)}`);

  const ids = new Map<string, number>();
  for (const e of root.querySelectorAll('[id]')) ids.set(e.id, (ids.get(e.id) ?? 0) + 1);
  for (const [id, n] of ids) if (n > 1) out.push(`duplicate id "${id}" (${n})`);

  for (const e of root.querySelectorAll('[lang]')) if (!['en', 'ta'].includes(e.getAttribute('lang') ?? '')) out.push(`unexpected lang "${e.getAttribute('lang')}"`);
  const walker = root.ownerDocument.createTreeWalker(root, 4);
  for (let n = walker.nextNode(); n; n = walker.nextNode()) {
    if (/[\u0B80-\u0BFF]/.test(n.textContent ?? '') && n.parentElement?.closest('[lang]')?.getAttribute('lang') !== 'ta') out.push(`Tamil text outside lang="ta": "${n.textContent}"`);
  }
  return out;
}
