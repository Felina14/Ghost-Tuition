// What the two Bones Sign author scripts share: reading lesson.json and the take files it lists from disk (needs no network and no secret).
// The reading goes through a small `FileSource`, so the tests can give the scripts a fake folder.
import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { parseManifest } from '../skeleton/index';
import type { Item, JsonObject, LessonManifest } from '../skeleton/index';
import type { TakeFile } from '../apps/sign/releaseCheck';

/** Reads a file of the App's folder by its path relative to that folder (`lesson.json`, `recordings/hello-take1.json`), or null when it is not there. */
export interface FileSource {
  read(path: string): string | null;
}

/** The App's folder on disk. */
export function folderSource(root: string): FileSource {
  return { read: (path) => (existsSync(join(root, path)) ? readFileSync(join(root, path), 'utf8') : null) };
}

export type LoadedLesson =
  | { readonly ok: true; readonly manifest: LessonManifest; readonly signs: readonly Item[]; readonly files: Readonly<Record<string, readonly TakeFile[]>> }
  | { readonly ok: false; readonly errors: readonly string[] };

const isSign = (item: Item): boolean => typeof item.target === 'object' && item.target !== null && (item.target as JsonObject)['kind'] === 'sign';

/**
 * Reads and checks lesson.json with the Skeleton's parser, and reads every take file each sign lists. A listed file that is not there is `text: null`, which the
 * release check reports as missing. (The parser is told that every listed take exists, so that a missing file is reported by the release check, with its sign,
 * and not as a manifest error.)
 */
export function loadLesson(src: FileSource): LoadedLesson {
  const text = src.read('lesson.json');
  if (text === null) return { ok: false, errors: ['apps/sign/lesson.json was not found.'] };
  let listed: string[] = [];
  try {
    const doc = JSON.parse(text) as { items?: { recordings?: unknown }[] };
    listed = (doc.items ?? []).flatMap((i) => (Array.isArray(i.recordings) ? i.recordings.filter((r): r is string => typeof r === 'string') : []));
  } catch {
    // parseManifest reports the malformed JSON.
  }
  const parsed = parseManifest(text, { recordingPaths: new Set(listed) });
  if (!parsed.ok) return { ok: false, errors: parsed.errors.map((e) => `lesson.json ${e.path || '(file)'}: ${e.message}`) };
  const signs = parsed.manifest.items.filter(isSign);
  const files: Record<string, TakeFile[]> = {};
  for (const s of signs) files[s.id] = (s.recordings ?? []).map((path) => ({ path, text: src.read(path) }));
  return { ok: true, manifest: parsed.manifest, signs, files };
}

/** Where the output goes. */
export interface Output {
  out(text: string): void;
  err(text: string): void;
}

export const consoleOutput: Output = {
  out: (t) => void process.stdout.write(`${t}\n`),
  err: (t) => void process.stderr.write(`${t}\n`),
};
