import { existsSync, readFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import { SAMPLE_SCENES, SCENE_HEIGHT, SCENE_WIDTH, sceneTaps } from '../scenes/index';
import { ROLES } from '../setup/steps';

const dir = join(process.cwd(), 'apps/run/scenes');
const boxOf = (svg: string, role: string): [number, number, number, number] | null => {
  const m = new RegExp(`data-role="${role}"\\s+data-box="([\\d.]+) ([\\d.]+) ([\\d.]+) ([\\d.]+)"`).exec(svg);
  return m ? [Number(m[1]), Number(m[2]), Number(m[3]), Number(m[4])] : null;
};

describe('sample scenes (R12, Req 2.5)', () => {
  it('ships exactly three scenes with distinct ids and titles', () => {
    expect(SAMPLE_SCENES).toHaveLength(3);
    expect(new Set(SAMPLE_SCENES.map((s) => s.id)).size).toBe(3);
    expect(new Set(SAMPLE_SCENES.map((s) => s.title)).size).toBe(3);
  });

  it('has one SVG file per scene, on disk and loaded, at the drawing size', () => {
    for (const s of SAMPLE_SCENES) {
      expect(existsSync(join(dir, `${s.id}.svg`)), s.id).toBe(true);
      expect(s.svg.startsWith('<svg'), s.id).toBe(true);
      expect(s.svg).toContain(`width="${SCENE_WIDTH}" height="${SCENE_HEIGHT}"`);
      expect(s.description.length).toBeGreaterThan(20);
    }
    expect(readdirSync(dir).filter((f) => f.endsWith('.svg')).sort()).toEqual(SAMPLE_SCENES.map((s) => `${s.id}.svg`).sort());
  });

  it('has a Tap_Point for every Role with x and y in [0, 1] (property over scenes and roles)', () => {
    fc.assert(
      fc.property(fc.constantFrom(...SAMPLE_SCENES), fc.constantFrom(...ROLES), (scene, role) => {
        const t = scene.taps[role];
        expect(t).toBeDefined();
        expect(t.x).toBeGreaterThanOrEqual(0);
        expect(t.x).toBeLessThanOrEqual(1);
        expect(t.y).toBeGreaterThanOrEqual(0);
        expect(t.y).toBeLessThanOrEqual(1);
      }),
    );
  });

  it('gives the taps in hero, monster, treasure order', () => {
    for (const s of SAMPLE_SCENES) expect(sceneTaps(s)).toEqual([s.taps.hero, s.taps.monster, s.taps.treasure]);
  });

  it('puts every default tap inside the box of the subject it names (drawn as a data-box in the SVG)', () => {
    for (const s of SAMPLE_SCENES) {
      for (const role of ROLES) {
        const box = boxOf(s.svg, role);
        expect(box, `${s.id} ${role}`).not.toBeNull();
        const [x, y, w, h] = box as [number, number, number, number];
        const px = s.taps[role].x * SCENE_WIDTH;
        const py = s.taps[role].y * SCENE_HEIGHT;
        expect(px, `${s.id} ${role} x`).toBeGreaterThanOrEqual(x);
        expect(px, `${s.id} ${role} x`).toBeLessThanOrEqual(x + w);
        expect(py, `${s.id} ${role} y`).toBeGreaterThanOrEqual(y);
        expect(py, `${s.id} ${role} y`).toBeLessThanOrEqual(y + h);
      }
    }
  });

  it('keeps the three taps of a scene apart, so they cut three different things', () => {
    for (const s of SAMPLE_SCENES) {
      const t = sceneTaps(s);
      for (let i = 0; i < t.length; i++) for (let j = i + 1; j < t.length; j++) expect(Math.hypot((t[i]!.x - t[j]!.x) * SCENE_WIDTH, (t[i]!.y - t[j]!.y) * SCENE_HEIGHT)).toBeGreaterThan(100);
    }
  });

  it('uses only own drawings: no external reference, image, script or font', () => {
    for (const s of SAMPLE_SCENES) {
      expect(s.svg, s.id).not.toMatch(/<image|<script|<foreignObject|<style|@import|url\((?!#)|href=|https?:\/\/(?!www\.w3\.org)/i);
    }
  });
});
