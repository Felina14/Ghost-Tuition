// Test helpers that read the App's own lesson.json (app-ghostwriter task 9). Not shipped code.
import { readFileSync } from 'node:fs';
import { parseManifest } from '../../../skeleton/index';
import type { Item, LessonManifest } from '../../../skeleton/index';
import { readCells } from '../target';
import type { Template } from '../types';

export const LESSON_TEXT = readFileSync(new URL('../lesson.json', import.meta.url), 'utf8');

export function loadManifest(): LessonManifest {
  const r = parseManifest(LESSON_TEXT, { recordingPaths: new Set() });
  if (!r.ok) throw new Error(`lesson.json does not parse: ${JSON.stringify(r.errors)}`);
  return r.manifest;
}

export const itemById = (m: LessonManifest, id: string): Item => {
  const item = m.items.find((i) => i.id === id);
  if (!item) throw new Error(`no item ${id}`);
  return item;
};

/** Every Glyph of the lesson with its normalised primary Template, in the order first met. */
export function glyphTemplates(m: LessonManifest = loadManifest()): ReadonlyMap<string, Template> {
  const out = new Map<string, Template>();
  for (const item of m.items) {
    const cells = readCells(item);
    if (cells === null) throw new Error(`item ${item.id} is not valid`);
    for (const step of cells.steps) if (!out.has(step.label)) out.set(step.label, step.templates[0] as Template);
  }
  return out;
}
