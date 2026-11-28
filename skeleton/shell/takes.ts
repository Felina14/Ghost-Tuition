// Finds and loads the reference recordings (takes) of an item (the several-takes additions, K1 and K1b). Generic and pure: the recording texts come from the caller.
import { diagnostic } from '../diagnostic';
import { parseRecording } from '../recorder/parse';
import type { Item, Recording } from '../types/lesson';

/** The recording paths of an item, relative to its App folder, in manifest order: the one `recording`, or the `recordings` list (possibly empty). */
export function demonstrationPaths(item: Item | null | undefined): readonly string[] {
  if (!item) return [];
  if (item.recording !== undefined) return [item.recording];
  return item.recordings ?? [];
}

/** `/apps/demo/lesson.json` and `recordings/hello.json` give `/apps/demo/recordings/hello.json`. */
export function recordingPath(appPath: string, recording: string): string {
  return `${appPath.slice(0, appPath.lastIndexOf('/'))}/${recording}`;
}

/**
 * Parses the takes of an item, in manifest order. A take whose text is missing or does not parse is dropped with a diagnostic naming the App and the
 * path, so one bad file never stops the others. `index[i]` is the position of take `i` in the manifest list, for tools that show take numbers.
 */
export function loadTakes(
  appId: string,
  appPath: string,
  item: Item | null | undefined,
  texts: Readonly<Record<string, string>>,
): { readonly takes: readonly Recording[]; readonly index: readonly number[] } {
  const takes: Recording[] = [];
  const index: number[] = [];
  demonstrationPaths(item).forEach((path, i) => {
    const text = texts[recordingPath(appPath, path)];
    const parsed = text === undefined ? null : parseRecording(text);
    if (parsed && parsed.ok) {
      takes.push(parsed.recording);
      index.push(i);
    } else {
      diagnostic('lesson', appId, `recording "${path}" for item "${item?.id ?? ''}" could not be loaded${parsed && !parsed.ok ? `: ${parsed.error.message}` : ''}`);
    }
  });
  return { takes, index };
}
