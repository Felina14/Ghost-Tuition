// @vitest-environment jsdom
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { doorArt } from './doorArt';

describe('doorArt (screens-look P27, Req 3.5, 3.11 to 3.13)', () => {
  it('draws a counter board with counters that tick, a road with a running sticker, or the plain icon', () => {
    const board = doorArt(document, 'board', 'spark');
    expect(board.classList.contains('bones-door-art--board')).toBe(true);
    expect(board.querySelectorAll('.bones-door-col')).toHaveLength(3);
    expect(board.querySelectorAll('.bones-door-counter--tick').length).toBe(3);
    const road = doorArt(document, 'road', 'spark');
    expect(road.querySelector('.bones-door-sticker')).not.toBeNull();
    expect(road.querySelectorAll('.bones-door-lane')).toHaveLength(2); // two dashed dividers: three lanes (fix A2)
    for (const lane of road.querySelectorAll('.bones-door-lane')) expect(lane.getAttribute('stroke-dasharray') ?? lane.getAttribute('style') ?? '').toMatch(/\d|dash/);
    const edge = road.querySelector('.bones-door-sticker > :first-child') as SVGElement; // the sticker's white edge, drawn under the ghost
    expect(edge.getAttribute('style')).toMatch(/stroke: var\(--bones-bone\)/);
    const plain = doorArt(document, undefined, 'spark');
    expect(plain.classList.contains('bones-door-art--icon')).toBe(true);
  });

  it('is decorative and uses token colours only', () => {
    for (const art of ['board', 'road'] as const) {
      const e = doorArt(document, art, 'spark');
      expect(e.getAttribute('aria-hidden')).toBe('true');
      expect(e.outerHTML).not.toMatch(/#[0-9a-f]{3,6}\b|rgb\(/i);
      expect(e.querySelector('canvas, text')).toBeNull();
    }
  });

  it('moves only under the motion gate, and still with motion off (no animation outside the gate)', () => {
    const css = readFileSync(join(import.meta.dirname, '../look.css'), 'utf8').replace(/\/\*[\s\S]*?\*\//g, '');
    const gate = css.lastIndexOf('@media (prefers-reduced-motion: no-preference)');
    expect(css.slice(gate)).toMatch(/html\[data-motion='on'\] \.bones-door-counter--tick \{[^}]*animation:/);
    expect(css.slice(gate)).toMatch(/html\[data-motion='on'\] \.bones-door-sticker \{[^}]*animation:/);
    expect(css.slice(0, css.indexOf('@media (prefers-reduced-motion: no-preference)'))).not.toMatch(/animation:/);
  });

  it('uses no game code: it imports nothing from a work view or a game', () => {
    const src = readFileSync(join(import.meta.dirname, 'doorArt.ts'), 'utf8');
    expect(src).not.toMatch(/from '\.\.\/\.\.\/(stage\/art|apps)/);
  });
});
