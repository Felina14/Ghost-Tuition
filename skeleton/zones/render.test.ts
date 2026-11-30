// @vitest-environment jsdom
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { renderZoneGuide } from './render';

// S3, task 17.3: the drawn guide.
const zones = { bands: ['Ones', 'Tens', 'Hundreds'], line: { at: 0.5, label: 'Beam' } };

describe('S3: drawing the zone guide', () => {
  it('shows each label as text inside an outlined band, and the line with its label', () => {
    const g = renderZoneGuide(document, zones, true);
    const bands = [...g.element.querySelectorAll<HTMLElement>('.bones-zone')];
    expect(bands.map((b) => b.querySelector('.bones-zone-label')?.textContent)).toEqual(['Ones', 'Tens', 'Hundreds']);
    expect(g.element.querySelector('.bones-zone-line')?.textContent).toBe('Beam');
    expect((g.element.querySelector('.bones-zone-line') as HTMLElement).style.top).toBe('50%');
  });

  it('places the bands at the mirrored positions, first band at the right', () => {
    const g = renderZoneGuide(document, zones, true);
    const lefts = [...g.element.querySelectorAll<HTMLElement>('.bones-zone')].map((b) => [parseFloat(b.style.left), parseFloat(b.style.width)]);
    expect(lefts[0]![0]).toBeCloseTo(66.6667, 2);
    expect(lefts[1]![0]).toBeCloseTo(33.3333, 2);
    expect(lefts[2]![0]).toBeCloseTo(0, 2);
    for (const [, w] of lefts) expect(w).toBeCloseTo(33.3333, 2);
    const plain = renderZoneGuide(document, zones, false);
    expect(parseFloat((plain.element.querySelector('.bones-zone') as HTMLElement).style.left)).toBe(0);
  });

  it('carries the description as hidden text and hides the drawing from assistive technology', () => {
    const g = renderZoneGuide(document, zones, true);
    expect(g.element.querySelector('.bones-sr-only')?.textContent).toBe('Zone 1 of 3: Ones. Zone 2 of 3: Tens. Zone 3 of 3: Hundreds. Line: Beam, half way down.');
    expect(g.element.querySelector('.bones-zones-drawing')?.getAttribute('aria-hidden')).toBe('true');
    expect(g.element.querySelector('.bones-sr-only')?.closest('[aria-hidden="true"]')).toBeNull();
  });

  it('can be hidden and removed, and draws no line without one', () => {
    const g = renderZoneGuide(document, { bands: ['a', 'b'] }, false);
    expect(g.element.querySelector('.bones-zone-line')).toBeNull();
    document.body.append(g.element);
    g.setHidden(true);
    expect(g.element.hidden).toBe(true);
    g.destroy();
    expect(document.body.contains(g.element)).toBe(false);
  });
});

describe('S3: the zone guide styles', () => {
  const css = readFileSync(join(import.meta.dirname, '../ui/components.css'), 'utf8');
  const start = css.indexOf('.bones-zones {');
  const end = css.indexOf('/* Author Mode draws both skeletons');
  const block = css.slice(start, end);

  it('has a block, ignores the pointer, and uses tokens only', () => {
    expect(start).toBeGreaterThan(-1);
    expect(end).toBeGreaterThan(start);
    expect(block).toMatch(/\.bones-zones\s*\{[^}]*pointer-events:\s*none/);
    expect(block).not.toMatch(/#[0-9a-fA-F]{3,8}\b|\brgba?\(|\bhsla?\(/);
    for (const m of block.matchAll(/(?:border-radius|font-family|color|background|border[a-z-]*)\s*:\s*([^;]+);/g)) {
      const v = m[1] as string;
      expect(v.includes('var(--bones-') || /^(?:0|none|flex-start|center)$/.test(v.trim()) || /^\d+px (?:dashed|solid) var\(/.test(v.trim()), v).toBe(true);
    }
    expect(block).not.toMatch(/animation|transition|@keyframes/);
  });

  it('draws bands behind the learner canvas by coming first in the stack', () => {
    expect(block).not.toMatch(/z-index/);
  });
});

// ---- camera-mirror-fix, task 1.5: bug 4, the zone grid covers the face ----
// The `zones` above are the same three bands and beam line the abacus manifest declares, so this is the real shape without naming an App here.
// Expected failure until task 4.4: bands get a vertical range (`from`, `to`) and start below the face.
// Local stand-in for `ZONE_FACE_SAFE_TOP` until the constant exists (task 3.1): the head and face fill the top of the frame down to about this fraction.
const ZONE_FACE_SAFE_TOP = 0.3;
describe('camera-mirror-fix: the zone guide stays off the face', () => {
  // repro of camera-mirror-fix 1.10 (P-M14)
  it.fails('no band starts above the face-safe line (it starts in the lower part of the frame)', () => {
    const g = renderZoneGuide(document, zones, true);
    const bands = [...g.element.querySelectorAll<HTMLElement>('.bones-zone')];
    expect(bands.length).toBe(3);
    for (const b of bands) {
      const top = b.style.top === '' ? 0 : parseFloat(b.style.top) / 100; // no top means the band starts at the top edge
      expect(top).toBeGreaterThanOrEqual(ZONE_FACE_SAFE_TOP);
    }
  });
});
