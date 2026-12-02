// @vitest-environment jsdom
// home-alive task 7 (P39 final, P40, P42, P43; Req 12, 5.7): the final checks on the Home. It lives in the host `tests/` folder because it reads the real
// manifests and the whole repository. The must-not-appear texts are written here as plain strings from Felina's brief.
import { readFileSync, readdirSync, statSync } from 'node:fs';
import { join, relative, sep } from 'node:path';
import fc from 'fast-check';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { HOME_SUBLINE } from '../brand';
import { visibleWords } from '../skeleton/a11y/wordCount';
import { createMotionStore } from '../skeleton/ambient/motion';
import { HOME_DOOR_AREA_MIN_FRACTION, HOME_PHONE_H_PX, HOME_PHONE_W_PX, HOME_REF_H_PX, HOME_REF_W_PX, LOOK_WORD_LIMIT } from '../skeleton/constants';
import { bubbleRect } from '../skeleton/home/bonesPlay';
import { doorGroupRect } from '../skeleton/home/doorFrame';
import { discoverRegistry } from '../skeleton/shell/discovery';
import { buildHomeModel, FOOTER_LINE, renderHome, type HomeView } from '../skeleton/shell/home';
import { hubLayout } from '../skeleton/stage/hubLayout';
import type { Rect } from '../skeleton/stage/rect';

const ROOT = join(import.meta.dirname, '..');
/** The two canonical viewports of the brief, written here: a common laptop and a common phone. */
const LAPTOP = { w: 1280, h: 720 };
const PHONE = { w: 360, h: 640 };

const read = (rel: string): string => readFileSync(join(ROOT, rel), 'utf8');
const strip = (css: string): string => css.replace(/\/\*[\s\S]*?\*\//g, '');
function walk(dir: string, accept: (f: string) => boolean, out: string[] = []): string[] {
  for (const name of readdirSync(dir)) {
    if (name === 'node_modules' || name === 'dist' || name.startsWith('.')) continue;
    const full = join(dir, name);
    if (statSync(full).isDirectory()) walk(full, accept, out);
    else if (accept(full)) out.push(full);
  }
  return out;
}
const rel = (f: string): string => relative(ROOT, f).split(sep).join('/');
const inside = (r: Rect, vw: number, vh: number): boolean => r.x >= 0 && r.y >= 0 && r.w > 0 && r.h > 0 && r.x + r.w <= vw && r.y + r.h <= vh;

let view: HomeView | null = null;
afterEach(() => {
  view?.destroy();
  view = null;
  document.body.replaceChildren();
  vi.restoreAllMocks();
});
function setSize(size: { w: number; h: number }): void {
  const win = document.defaultView as Window;
  Object.defineProperty(win, 'innerWidth', { configurable: true, value: size.w });
  Object.defineProperty(win, 'innerHeight', { configurable: true, value: size.h });
}
function hub(size: { w: number; h: number }): HTMLElement {
  setSize(size);
  document.body.innerHTML = '<div id="app"></div>';
  const root = document.getElementById('app') as HTMLElement;
  view = renderHome(document, root, buildHomeModel(discoverRegistry(), () => false, HOME_SUBLINE), { onSelectApp: () => undefined, onAuthorMode: () => undefined }, {
    motion: createMotionStore({ reduced: false }),
    frames: { requestAnimationFrame: () => 1, cancelAnimationFrame: () => undefined },
    storage: { getItem: () => '1', setItem: () => undefined },
  });
  return root;
}
/** The pixel box an element was placed at by the Hub (left, top, width, height in its style). */
function placed(e: HTMLElement): Rect {
  return { x: Number.parseFloat(e.style.left), y: Number.parseFloat(e.style.top), w: Number.parseFloat(e.style.width), h: Number.parseFloat(e.style.height) };
}

describe('nothing scrolls (P40; Req 12.3, 12.4)', () => {
  const look = strip(read('skeleton/ui/look.css'));
  const home = strip(read('skeleton/ui/home.css'));

  it('the Hub root is one screen high and clips what is past it, and the scene is fixed and clipped', () => {
    expect(look).toMatch(/\.bones-hub\s*\{[^}]*height:\s*100dvh;[^}]*overflow:\s*hidden/);
    expect(home).toMatch(/\.bones-home-scene\s*\{[^}]*position:\s*fixed;[^}]*inset:\s*0;[^}]*overflow:\s*hidden/);
    expect(home).toMatch(/\.bones-home-ghosts\s*\{[^}]*position:\s*fixed;[^}]*inset:\s*0/);
  });

  it('no Hub, door, scene or bubble rule sets a fixed size larger than the laptop screen, and none sets a margin or position that could push past it', () => {
    const rules = [...(look + home).matchAll(/([^{}@]+)\{([^{}]*)\}/g)].map((m) => ({ sel: (m[1] as string).trim(), body: m[2] as string }));
    const hubRules = rules.filter((r) => /\.bones-hub|\.bones-door|\.bones-home|\.bones-hat|\.bones-run/.test(r.sel));
    expect(hubRules.length).toBeGreaterThan(30);
    for (const r of hubRules) {
      for (const m of r.body.matchAll(/(?:^|[;\s])(width|height|min-width|min-height):\s*(\d+(?:\.\d+)?)px/g)) {
        const limit = m[1]!.includes('height') ? HOME_REF_H_PX : HOME_REF_W_PX;
        expect(Number(m[2]), `${r.sel} ${m[1]}`).toBeLessThanOrEqual(limit);
      }
      expect(r.body, r.sel).not.toMatch(/overflow(-[xy])?:\s*(auto|scroll)/);
    }
  });

  it('at 1280x720 and 360x640 the layout does not scroll and every rectangle, the door groups and the bubble are inside the screen', () => {
    for (const vp of [LAPTOP, PHONE]) {
      const l = hubLayout(vp.w, vp.h, 2);
      expect(l.scrolls, `${vp.w}x${vp.h}`).toBe(false);
      for (const r of [l.bar, l.title, l.line, l.teacher, l.about, ...l.doors]) expect(inside(r, vp.w, vp.h), `${vp.w}x${vp.h}`).toBe(true);
      for (const d of l.doors) expect(inside(doorGroupRect(d, l.wide), vp.w, vp.h)).toBe(true);
      expect(inside(bubbleRect(vp.w, vp.h, l.wide, l.teacher, l.doors[0] ?? null, l.about), vp.w, vp.h)).toBe(true);
    }
    expect(LAPTOP).toEqual({ w: HOME_REF_W_PX, h: HOME_REF_H_PX });
    expect(PHONE).toEqual({ w: HOME_PHONE_W_PX, h: HOME_PHONE_H_PX });
  });

  it('for any viewport from 320x480 to 1920x1080 the layout does not scroll and the bubble stays inside the screen', () => {
    fc.assert(
      fc.property(fc.integer({ min: 320, max: 1920 }), fc.integer({ min: 480, max: 1080 }), (vw, vh) => {
        const l = hubLayout(vw, vh, 2);
        expect(l.scrolls).toBe(false);
        for (const r of [l.bar, l.title, l.line, l.teacher, l.about, ...l.doors]) expect(inside(r, vw, vh)).toBe(true);
        expect(inside(bubbleRect(vw, vh, l.wide, l.teacher, l.doors[0] ?? null, l.about), vw, vh)).toBe(true);
        if (l.wide) for (const d of l.doors) expect(inside(doorGroupRect(d, true), vw, vh)).toBe(true);
      }),
    );
  });

  it('the mounted Hub places every one of its boxes inside the screen at both viewports', () => {
    for (const vp of [LAPTOP, PHONE]) {
      const root = hub(vp);
      const boxes = [...root.querySelectorAll<HTMLElement>('.bones-hub-bar, .bones-hub-title, .bones-hub-line, .bones-hub-teacher, .bones-hub-door-item, .bones-hub-about, .bones-hub-bubble, .bones-home-bell-wrap')];
      expect(boxes.length).toBeGreaterThanOrEqual(9);
      for (const b of boxes) expect(inside(placed(b), vp.w, vp.h), `${vp.w}x${vp.h} ${b.className}`).toBe(true);
      view?.destroy();
    }
  });

  it('the two doors, with their lanterns, fill at least 55% of the screen height at 1280x720 and sit side by side; on a phone both are visible and at least 44 px', () => {
    const l = hubLayout(LAPTOP.w, LAPTOP.h, 2);
    const groups = l.doors.map((d) => doorGroupRect(d, l.wide));
    for (const g of groups) expect(g.h / LAPTOP.h).toBeGreaterThanOrEqual(HOME_DOOR_AREA_MIN_FRACTION);
    expect(groups[0]!.x + groups[0]!.w).toBeLessThanOrEqual(groups[1]!.x);
    const p = hubLayout(PHONE.w, PHONE.h, 2);
    for (const d of p.doors) expect(Math.min(d.w, d.h)).toBeGreaterThanOrEqual(44);
  });
});

describe('the must-not-appear list at both viewports (P39 final; Req 12.2, 12.5, 12.6)', () => {
  for (const vp of [LAPTOP, PHONE]) {
    it(`at ${vp.w}x${vp.h}: no paragraph, no card, no panel, no disclaimer on the screen, at most 25 words outside the bubble`, () => {
      const root = hub(vp);
      expect([...root.querySelectorAll('p')].filter((p) => p.closest('dialog') === null)).toHaveLength(0);
      for (const e of root.querySelectorAll('*')) expect(e.getAttribute('class') ?? '', e.outerHTML.slice(0, 80)).not.toMatch(/\b[\w-]*(card|panel|disclaimer|notice|footer)[\w-]*\b/i);
      const shown = visibleWords(root, '.bones-hub-bubble,.bones-brand-name');
      expect(shown).toBeLessThanOrEqual(LOOK_WORD_LIMIT);
      // Felina's list, as plain strings, and the old door.
      const dialog = root.querySelector('dialog') as HTMLElement;
      const outside = (root.textContent ?? '').replace(dialog.textContent ?? '', '');
      expect(outside).not.toContain(FOOTER_LINE);
      expect(outside).not.toMatch(/not a replacement|practice companion|disclaimer/i);
      expect(outside).not.toContain('Make your own lesson');
      expect(dialog.hasAttribute('open')).toBe(false);
    });
  }
});

describe('the boundary and scope (P42; Req 5.7, 12.2)', () => {
  const skeleton = walk(join(ROOT, 'skeleton'), (f) => /\.(ts|css)$/.test(f) && !/\.test\.ts$/.test(f));
  const appIds = readdirSync(join(ROOT, 'apps')).filter((n) => statSync(join(ROOT, 'apps', n)).isDirectory());

  it('no file under skeleton/ imports from apps/ or from the planning folder, and none reaches into the server', () => {
    expect(skeleton.length).toBeGreaterThan(100);
    for (const f of skeleton) {
      const code = readFileSync(f, 'utf8').replace(/\/\*[\s\S]*?\*\//g, '').replace(/(^|[^:])\/\/.*$/gm, '$1');
      for (const m of code.matchAll(/(?:from|import)\s*\(?\s*['"]([^'"]+)['"]/g)) {
        expect(m[1], `${rel(f)} imports ${m[1]}`).not.toMatch(/(^|\/)apps\/|_planning|(^|\/)server(\/|$)/);
      }
    }
  });

  it('the Home files in the Skeleton name no App, no App id and no App title', () => {
    const titles = appIds.flatMap((id) => {
      const manifest = JSON.parse(read(`apps/${id}/lesson.json`)) as { title?: string };
      return manifest.title ? [manifest.title] : [];
    });
    const files = [...skeleton.filter((f) => /skeleton\/home\//.test(rel(f)) || /skeleton\/ui\/(sceneLayers\.ts|home\.css)$/.test(rel(f)) || /skeleton\/shell\/home\.ts$/.test(rel(f))), join(ROOT, 'skeleton/types/doorPreview.ts')];
    expect(files.length).toBeGreaterThanOrEqual(15);
    for (const f of files) {
      // The words of comments count too. An App id is checked where it would be used as an id (quoted, in a route or in a path); a plain word such as "run" is just English.
      const text = readFileSync(f, 'utf8');
      for (const id of appIds) expect(text, `${rel(f)} names the app "${id}"`).not.toMatch(new RegExp(`['"\`]${id}['"\`]|#/${id}\\b|apps/${id}\\b|data-app=.${id}`, 'i'));
      for (const t of titles) expect(text, `${rel(f)} names "${t}"`).not.toContain(t);
    }
  });

  it('no judging code imports the Home: the checkers, gate, lesson engine, interpreters and slots never reach into the Home files', () => {
    const judging = skeleton.filter((f) => /skeleton\/(checker|gate|lesson|interpreter|slots|session|strokes|transcript|zones)\//.test(rel(f)));
    expect(judging.length).toBeGreaterThan(10);
    for (const f of judging) expect(readFileSync(f, 'utf8'), rel(f)).not.toMatch(/from\s+['"][^'"]*(\/home\/|sceneLayers|shell\/home)/);
    // And the Home never reads or writes a judgement.
    for (const f of skeleton.filter((x) => /skeleton\/home\//.test(rel(x)))) expect(readFileSync(f, 'utf8'), rel(f)).not.toMatch(/from\s+['"][^'"]*\/(checker|gate|lesson|interpreter|slots)\//);
  });

  it('the public API gains only the door preview types: the exported names are the ones it had, plus none', () => {
    const index = read('skeleton/index.ts');
    expect(index).toMatch(/export type \* from '\.\/types'/);
    const types = read('skeleton/types/doorPreview.ts');
    expect([...types.matchAll(/export (?:interface|type) (\w+)/g)].map((m) => m[1]).sort()).toEqual(['DoorPreview', 'DoorPreviewFactory', 'DoorPreviewHost']);
    expect(types).not.toMatch(/\bany\b/);
    expect(types).not.toMatch(/^export (const|function|class)/m);
  });

  it('the two App previews import only the public entry and their own files', () => {
    for (const f of ['apps/abacus/doorPreview.ts', 'apps/run/doorPreview.ts']) {
      const code = read(f).replace(/\/\*[\s\S]*?\*\//g, '').replace(/(^|[^:])\/\/.*$/gm, '$1');
      for (const m of code.matchAll(/from\s+['"]([^'"]+)['"]/g)) expect(m[1], `${f}: ${m[1]}`).toMatch(/^(\.\.\/\.\.\/skeleton\/index|\.\/[\w/.-]+)$/);
    }
  });

  it('has no credential or secret pattern in any file this feature touched', () => {
    const secret = /AKIA[0-9A-Z]{16}|ASIA[0-9A-Z]{16}|aws_secret_access_key|secretAccessKey|aws_session_token|-----BEGIN [A-Z ]*PRIVATE KEY-----|\bsk-[A-Za-z0-9]{20,}|ghp_[A-Za-z0-9]{20,}|xox[baprs]-[A-Za-z0-9-]{10,}|(?:password|passwd|api[_-]?key|secret|token)\s*[:=]\s*['"][^'"\s]{8,}['"]/i;
    const files = [
      ...skeleton.filter((f) => /skeleton\/home\//.test(rel(f))),
      ...walk(join(ROOT, 'skeleton/home'), (f) => /\.test\.ts$/.test(f)),
      ...walk(join(ROOT, '.kiro/specs/home-alive'), () => true),
      join(ROOT, 'skeleton/ui/sceneLayers.ts'),
      join(ROOT, 'skeleton/ui/home.css'),
      join(ROOT, 'skeleton/shell/home.ts'),
      join(ROOT, 'apps/abacus/doorPreview.ts'),
      join(ROOT, 'apps/run/doorPreview.ts'),
      join(ROOT, 'README.md'),
      join(ROOT, 'src/main.ts'),
    ];
    expect(files.length).toBeGreaterThan(30);
    for (const f of files) expect(readFileSync(f, 'utf8'), rel(f)).not.toMatch(secret);
  });

  it('the home-alive spec files exist and requirements.md and design.md are in place', () => {
    for (const name of ['requirements.md', 'design.md', 'tasks.md', '.config.kiro']) expect(statSync(join(ROOT, '.kiro/specs/home-alive', name)).isFile()).toBe(true);
    expect(read('.kiro/specs/home-alive/requirements.md')).toContain('MUST NOT APPEAR: paragraphs, cards, disclaimers, grey panels.');
  });

  it('.kiro is not git-ignored', () => {
    const ignore = readFileSync(join(ROOT, '.gitignore'), 'utf8').split('\n').map((l) => l.trim());
    expect(ignore.filter((l) => /^\/?\.kiro\/?\*?$/.test(l))).toEqual([]);
  });
});

describe('every constant has a rationale comment (P43; task 7.3)', () => {
  it('each home-alive constant has a one-line doc comment of real length right above it', () => {
    const lines = read('skeleton/constants.ts').split('\n');
    const start = lines.findIndex((l) => l.startsWith('// Home alive'));
    expect(start).toBeGreaterThan(0);
    let count = 0;
    lines.slice(start).forEach((line, i) => {
      if (!line.startsWith('export const ')) return;
      count += 1;
      const doc = lines[start + i - 1] ?? '';
      expect(doc.startsWith('/**') && doc.endsWith('*/') && doc.length >= 45, line).toBe(true);
    });
    expect(count).toBeGreaterThanOrEqual(50);
  });
});
