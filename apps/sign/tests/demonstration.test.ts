import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { demonstrationFor, parseManifest } from '../../../skeleton/index';
import type { Item, LessonManifest } from '../../../skeleton/index';

// first-run-fixes task 1.6: Bones Sign has no recordings yet and no generated demonstration (sign-accuracy.md: no sign is invented). Every item shows
// the coach with the placeholder text, in the app's own words (`noDemoText`, added to lesson.json in task 3.6).

const text = readFileSync(new URL('../lesson.json', import.meta.url), 'utf8');
const parsed = parseManifest(text, { recordingPaths: new Set() });
const manifest = (parsed.ok ? parsed.manifest : (JSON.parse(text) as LessonManifest)) as LessonManifest;

describe('Bones Sign without recordings', () => {
  // Reproduction of first-run-fixes 1.8, a normal test since task 5.
  it('shows the placeholder naming the sign, for every item', () => {
    for (const item of manifest.items as readonly Item[]) {
      const d = demonstrationFor({ item: { ...item, recordings: [] }, manifest, coachName: 'Bones', recordingLoaded: false });
      expect(d.kind, item.id).toBe('placeholder');
      if (d.kind === 'placeholder') expect(d.text, item.id).toContain("Bones hasn't learned this sign yet - record it in Author Mode");
    }
  });
});
