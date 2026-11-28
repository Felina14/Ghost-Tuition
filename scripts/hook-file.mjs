// Used by the hooks in .kiro/hooks. Reads the hook event JSON from stdin and prints the file path
// it names, relative to the working directory. Prints nothing when no path is found.
import { relative, isAbsolute } from 'node:path';
import { pathToFileURL } from 'node:url';

const KEYS = ['file_path', 'filePath', 'path', 'file'];

/** Finds the first string under a known path key, searching nested objects. */
export function fileFromEvent(event, depth = 0) {
  if (typeof event !== 'object' || event === null || depth > 4) return undefined;
  for (const k of KEYS) if (typeof event[k] === 'string' && event[k] !== '') return event[k];
  for (const v of Object.values(event)) {
    const found = fileFromEvent(v, depth + 1);
    if (found !== undefined) return found;
  }
  return undefined;
}

export function relativeToCwd(file, cwd = process.cwd()) {
  return isAbsolute(file) ? relative(cwd, file) : file;
}

const isMain = process.argv[1] !== undefined && import.meta.url === pathToFileURL(process.argv[1]).href;
if (isMain) {
  let raw = '';
  process.stdin.setEncoding('utf8');
  for await (const chunk of process.stdin) raw += chunk;
  try {
    const file = fileFromEvent(JSON.parse(raw));
    if (file !== undefined) console.log(relativeToCwd(file));
  } catch {
    // No usable event: print nothing.
  }
}
