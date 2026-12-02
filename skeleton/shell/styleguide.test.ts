// @vitest-environment jsdom
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { accessibleName, operables, tabbables } from '../../tests/fixtures/accessibleName';
import { contrast, parseTokens } from '../ui/contrast';
import { FONT_STYLESHEET_URL } from '../ui/fonts';
import { renderStyleguide, STYLEGUIDE_SECTIONS, STYLEGUIDE_TITLE, tokenRows, type StyleguidePage } from './styleguide';

const tokensCss = readFileSync(join(import.meta.dirname, '../ui/tokens.css'), 'utf8');
const declared = parseTokens(tokensCss);

let page: StyleguidePage | null = null;
const spies = { fetch: vi.fn(), ws: vi.fn(), media: vi.fn(), audio: vi.fn(), xhr: vi.fn() };
beforeEach(() => {
  vi.stubGlobal('fetch', spies.fetch);
  vi.stubGlobal('WebSocket', spies.ws);
  vi.stubGlobal('AudioContext', spies.audio);
  vi.stubGlobal('XMLHttpRequest', spies.xhr);
  Object.defineProperty(navigator, 'mediaDevices', { value: { getUserMedia: spies.media }, configurable: true });
  vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockImplementation(() => null);
});
afterEach(() => {
  page?.destroy();
  page = null;
  document.body.innerHTML = '';
  document.head.innerHTML = '';
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

function render(): HTMLElement {
  document.body.innerHTML = '<div id="app"></div>';
  const root = document.getElementById('app') as HTMLElement;
  page = renderStyleguide(document, root);
  return root;
}

describe('styleguide page (visual-design 6.2)', () => {
  it('has one h1 and every section heading, in order, each section labelled by its heading', () => {
    const root = render();
    expect([...root.querySelectorAll('h1')].map((e) => e.textContent)).toEqual([STYLEGUIDE_TITLE]);
    const sections = [...root.querySelectorAll('section.bones-sg-section')];
    expect(sections.map((s) => accessibleName(s))).toEqual([...STYLEGUIDE_SECTIONS]);
  });

  it('lists every token declared in tokens.css exactly once', () => {
    const root = render();
    const shown = [...root.querySelectorAll('tr[data-token]')].map((r) => r.getAttribute('data-token'));
    expect(shown.sort()).toEqual([...declared.keys()].sort());
    for (const name of declared.keys()) expect(root.textContent, name).toContain(name);
  });

  it('shows the contrast that contrast() computes, for colour tokens on both backgrounds', () => {
    const root = render();
    const bg = declared.get('--bones-bg') as string;
    const panel = declared.get('--bones-surface') as string;
    let checked = 0;
    for (const [name, value] of declared) {
      if (!/^#[0-9a-f]{6}$/i.test(value)) continue;
      const row = root.querySelector(`tr[data-token="${name}"]`) as HTMLElement;
      const ratios = [...row.querySelectorAll('.bones-sg-ratio')].map((c) => c.textContent);
      expect(ratios, name).toEqual([`${contrast(value, bg).toFixed(1)}:1`, `${contrast(value, panel).toFixed(1)}:1`]);
      checked++;
    }
    expect(checked).toBeGreaterThanOrEqual(15);
  });

  it('tokenRows prefers the live computed value and falls back to the declared one', () => {
    const rows = tokenRows((n) => (n === '--bones-accent' ? ' #123456 ' : ''));
    expect(rows.find((r) => r.name === '--bones-accent')?.value).toBe('#123456');
    expect(rows.find((r) => r.name === '--bones-bone')?.value).toBe(declared.get('--bones-bone'));
    expect(rows.find((r) => r.name === '--bones-space-1')?.onBg).toBeNull();
  });

  it('swatches use the token itself, never a literal colour', () => {
    const root = render();
    for (const sw of root.querySelectorAll<HTMLElement>('.bones-sg-swatch')) expect(sw.style.background).toMatch(/^var\(--bones-[\w-]+\)$/);
    const src = readFileSync(join(import.meta.dirname, 'styleguide.ts'), 'utf8');
    expect(src).not.toMatch(/#[0-9a-f]{6}\b|rgba?\(/i);
  });

  it('shows the type scale in Latin and Tamil, with lang set', () => {
    const root = render();
    const type = root.querySelector('section[aria-labelledby="bones-sg-type"]') as HTMLElement;
    expect(type.querySelectorAll('p[lang="en"]').length).toBeGreaterThanOrEqual(4);
    const tamil = [...type.querySelectorAll('p[lang="ta"]')];
    expect(tamil.length).toBeGreaterThanOrEqual(5);
    for (const p of tamil) expect(p.textContent).toMatch(/[\u0B80-\u0BFF]/);
  });

  it('shows every component sample from the real builders', () => {
    const root = render();
    const s = (id: string): HTMLElement => root.querySelector(`section[aria-labelledby="bones-sg-${id}"]`) as HTMLElement;
    const buttons = s('buttons');
    for (const v of ['primary', 'secondary', 'icon']) expect(buttons.querySelector(`.bones-btn--${v}`), v).not.toBeNull();
    expect(buttons.querySelector('button:disabled')?.textContent).toContain('Finish this step first');
    expect(buttons.querySelector('.bones-sg-focus')).not.toBeNull();
    expect([...s('top-bar').querySelectorAll('[data-control]')].map((b) => b.getAttribute('data-control'))).toEqual(['voice', 'captions', 'pause', 'back']);
    expect([...s('panels').querySelectorAll('.bones-panel')].map((p) => accessibleName(p))).toEqual(['Bones shows you', 'You']);
    expect(s('speech-bubble').querySelector('.bones-bubble-text')?.textContent).not.toBe('');
    expect([...s('bones').querySelectorAll('svg[data-character="bones"]')].map((e) => e.getAttribute('data-expression'))).toEqual(['happy', 'thinking', 'cheering']);
    expect([...s('ghost').querySelectorAll('svg[data-character="ghost"]')].map((e) => e.getAttribute('data-expression'))).toEqual(['happy', 'thinking', 'cheering']);
    expect([...s('calibration-checklist').querySelectorAll('li')].map((li) => li.getAttribute('data-status'))).toEqual(['done', 'attention', 'waiting']);
    expect(s('paused-card').querySelector('.bones-overlay-card h2')?.textContent).toBe('Paused');
    expect(s('pause-banner').querySelector('[role="status"].bones-pause-banner')?.textContent).toContain("I can't see you");
    expect(s('cards').querySelector('.bones-card:not(.bones-card--author)')).not.toBeNull();
    expect(s('cards').querySelector('.bones-card--author')).not.toBeNull();
  });

  it('shows the lean-ui samples: the Hub scene and doors, the lean screen, the corner camera and the ghosts (lean-ui Req 8)', () => {
    const root = render();
    const s = (id: string): HTMLElement => root.querySelector(`section[aria-labelledby="bones-sg-${id}"]`) as HTMLElement;
    for (const t of ['Hub scene and doors', 'Lean screen', 'Corner camera', 'Ghosts']) expect([...STYLEGUIDE_SECTIONS]).toContain(t);
    const hub = s('hub-scene-and-doors');
    expect(hub.querySelector('svg.bones-scene[aria-hidden="true"]')).not.toBeNull();
    // screens-look: two doors with the live pictures, no "Make your own lesson" and no disclaimer on the Hub (it is in the Hub's info sheet).
    expect(hub.querySelectorAll('a.bones-door')).toHaveLength(2);
    expect(hub.querySelector('.bones-door-art--board')).not.toBeNull();
    expect(hub.querySelector('.bones-door-art--road')).not.toBeNull();
    expect(hub.querySelector('.bones-scene-school')).not.toBeNull();
    expect(hub.querySelector('.bones-card--author')).toBeNull();
    const fb = s('feedback-and-demonstration');
    expect(fb.querySelector('.bones-pop')?.textContent).toBe('Correct!');
    expect(fb.querySelector('canvas[aria-hidden="true"]')).not.toBeNull();
    const lean = s('lean-screen');
    const captions = [...lean.querySelectorAll('figcaption')].map((c) => c.textContent);
    expect(captions[0]).toContain('1280 by 720');
    expect(captions[1]).toContain('390 by 844');
    expect(captions[0]).toContain('beside');
    expect(captions[1]).toContain('below');
    expect([...lean.querySelectorAll('.bones-sg-legend')].every((l) => l.textContent?.includes('Work area') && l.textContent.includes('Primary action'))).toBe(true);
    const frames = [...lean.querySelectorAll('.bones-lean')];
    expect(frames).toHaveLength(2);
    expect(frames.map((f) => f.querySelector('.bones-tray')?.hasAttribute('hidden'))).toEqual([true, false]); // closed, then open
    expect(frames.map((f) => f.querySelector('.bones-tray-toggle')?.getAttribute('aria-expanded'))).toEqual(['false', 'true']);
    for (const f of frames) expect(f.querySelectorAll('.bones-lean-action .bones-btn--primary')).toHaveLength(1);
    const corner = s('corner-camera');
    expect(corner.querySelector('.bones-lean-camera [role="img"]')?.getAttribute('aria-label')).toContain('Placeholder');
    expect(corner.querySelector('video')).toBeNull();
    const ghosts = s('ghosts');
    expect(ghosts.querySelectorAll('.bones-sg-ghost-box')).toHaveLength(2);
    for (const box of ghosts.querySelectorAll('.bones-sg-ghost-box')) {
      expect(box.querySelector('.bones-ambient')?.getAttribute('aria-hidden')).toBe('true');
      expect(box.querySelectorAll('.bones-ambient-ghost').length).toBeGreaterThan(0);
    }
    expect(root.querySelector('video')).toBeNull();
  });

  it('the lean-ui samples are keyboard-reachable, named, and use no network', () => {
    const root = render();
    for (const e of operables(root)) expect(accessibleName(e), e.outerHTML.slice(0, 80)).not.toBe('');
    for (const [name, spy] of Object.entries(spies)) expect(spy, name).not.toHaveBeenCalled();
  });

  it('touches no camera, microphone, audio, socket or network API', () => {
    render();
    for (const [name, spy] of Object.entries(spies)) expect(spy, name).not.toHaveBeenCalled();
  });

  it('links the fonts once and still renders when they cannot load (it needs nothing from them)', () => {
    render();
    page?.destroy();
    render();
    expect([...document.head.querySelectorAll('link[rel="stylesheet"]')].filter((l) => l.getAttribute('href') === FONT_STYLESHEET_URL)).toHaveLength(1);
  });

  it('focus starts on the title, and the keyboard order then starts at the first interactive element', () => {
    const root = render();
    expect(document.activeElement?.textContent).toBe(STYLEGUIDE_TITLE);
    const order = tabbables(root);
    const first = order[0] as HTMLElement;
    expect(first.textContent).toBe('Back to the app');
    const allInteractive = [...root.querySelectorAll<HTMLElement>('a[href], button:not([disabled]), input, select, textarea')];
    expect(first).toBe(allInteractive[0]);
    expect(root.querySelectorAll('[tabindex]:not([tabindex="-1"]):not([tabindex="0"])')).toHaveLength(0);
  });

  it('every control has a name', () => {
    const root = render();
    for (const e of operables(root)) expect(accessibleName(e), e.outerHTML.slice(0, 80)).not.toBe('');
  });

  // first-run-fixes task 4.6: the banner sample is shown open, is a status and not a dialog, and has nothing to tab to.
  it('the pause banner sample is open, a polite status, not a dialog, and adds no tab stop', () => {
    const root = render();
    const section = root.querySelector('section[aria-labelledby="bones-sg-pause-banner"]') as HTMLElement;
    const banner = section.querySelector('.bones-pause-banner') as HTMLElement;
    expect(banner.dataset['open']).toBe('true');
    expect(banner.getAttribute('aria-live')).toBe('polite');
    expect(section.querySelector('[role="dialog"], [aria-modal="true"], button, [tabindex]')).toBeNull();
    expect(banner.outerHTML).not.toMatch(/danger/);
  });

  it('the paused card is an inline sample: not a dialog, not modal, and it does not trap focus', () => {
    const root = render();
    const card = root.querySelector('section[aria-labelledby="bones-sg-paused-card"] .bones-overlay-card') as HTMLElement;
    expect(card.hasAttribute('role')).toBe(false);
    expect(card.hasAttribute('aria-modal')).toBe(false);
    expect(root.querySelector('[aria-modal="true"]')).toBeNull();
    const back = root.querySelector('.bones-sg-back') as HTMLElement;
    back.focus();
    document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Tab', bubbles: true }));
    expect(document.activeElement).toBe(back);
  });

  it('P9: names no App, in the page or in its source', () => {
    const root = render();
    const names = /Phantom Abacus|Bones Sign|Ghost Writer|Air Braille/;
    expect(root.textContent).not.toMatch(names);
    const src = readFileSync(join(import.meta.dirname, 'styleguide.ts'), 'utf8');
    expect(src).not.toMatch(names);
    expect(src).not.toMatch(/'abacus'|'sign'|'ghostwriter'|'braille'/);
  });

  it('destroy removes the page', () => {
    const root = render();
    page?.destroy();
    page = null;
    expect(root.childElementCount).toBe(0);
  });
});
