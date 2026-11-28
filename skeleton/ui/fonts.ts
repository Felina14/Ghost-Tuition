/**
 * The single Google Fonts CSS2 request (theme.md, "Typography"): Baloo Thambi 2 for display, Noto Sans
 * for Latin body text and Noto Sans Tamil for Tamil. `display=swap` shows fallback text at once.
 * `index.html` carries the same URL; a test compares them.
 */
export const FONT_STYLESHEET_URL =
  'https://fonts.googleapis.com/css2?family=Baloo+Thambi+2:wght@500;700;800&family=Noto+Sans:wght@400;600;700&family=Noto+Sans+Tamil:wght@400;600;700&display=swap';

export const FONT_PRECONNECTS: readonly { readonly href: string; readonly crossorigin: boolean }[] = [
  { href: 'https://fonts.googleapis.com', crossorigin: false },
  { href: 'https://fonts.gstatic.com', crossorigin: true },
];

/** Adds the preconnect links and the stylesheet link to `doc.head` once. For the styleguide and hosts without the page `<link>`s. */
export function injectFonts(doc: Document): void {
  // Compare attributes in code: a selector with the URL in it is unreliable in some DOM implementations.
  if ([...doc.head.querySelectorAll('link')].some((l) => l.getAttribute('href') === FONT_STYLESHEET_URL)) return;
  for (const p of FONT_PRECONNECTS) {
    const link = doc.createElement('link');
    link.rel = 'preconnect';
    link.href = p.href;
    if (p.crossorigin) link.crossOrigin = '';
    doc.head.append(link);
  }
  const sheet = doc.createElement('link');
  sheet.rel = 'stylesheet';
  sheet.href = FONT_STYLESHEET_URL;
  doc.head.append(sheet);
}
