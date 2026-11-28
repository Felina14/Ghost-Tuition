// Sign accuracy check (sign-accuracy.md). Every sign in apps/sign/lesson.json needs a source
// citation (dictionary name and an entry URL or reference) and a reference recording that exists.
// Usage: node scripts/check-sign-lessons.mjs [path/to/lesson.json]
import { existsSync, readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { pathToFileURL } from 'node:url';

const nonEmpty = (v) => typeof v === 'string' && v.trim() !== '';

/**
 * Returns { errors, warnings } for a parsed lesson. `recordingExists(path)` says whether a recording
 * file is present. A missing citation, entry reference or recording is an error. A missing variant is a warning.
 */
export function checkSignManifest(manifest, recordingExists) {
  const errors = [];
  const warnings = [];
  const items = manifest !== null && typeof manifest === 'object' && Array.isArray(manifest.items) ? manifest.items : null;
  if (items === null) return { errors: ['lesson.json has no items array'], warnings };
  items.forEach((item, i) => {
    const id = item !== null && typeof item === 'object' && nonEmpty(item.id) ? item.id : `items[${i}]`;
    const c = item?.citation;
    if (c === null || typeof c !== 'object') errors.push(`${id}: no source citation`);
    else {
      if (!nonEmpty(c.source)) errors.push(`${id}: citation has no dictionary name (source)`);
      if (!nonEmpty(c.url)) errors.push(`${id}: citation has no entry URL or reference (url)`);
      if (!nonEmpty(c.variant)) warnings.push(`${id}: citation does not name the variant used`);
    }
    // One `recording`, or a `recordings` list of takes (an empty list is no reference recording).
    const paths = nonEmpty(item?.recording) ? [item.recording] : Array.isArray(item?.recordings) ? item.recordings.filter(nonEmpty) : [];
    if (paths.length === 0) errors.push(`${id}: no reference recording`);
    for (const path of paths) if (!recordingExists(path)) errors.push(`${id}: recording "${path}" does not exist`);
  });
  return { errors, warnings };
}

/** Recording paths may be relative to the app folder or to the repository root, with an optional leading slash. */
export function recordingResolver(lessonPath, root = '.') {
  const appDir = dirname(lessonPath);
  return (rec) => {
    const clean = rec.replace(/^\/+/, '');
    return existsSync(join(appDir, clean)) || existsSync(join(root, clean));
  };
}

const isMain = process.argv[1] !== undefined && import.meta.url === pathToFileURL(process.argv[1]).href;
if (isMain) {
  const lessonPath = process.argv[2] ?? 'apps/sign/lesson.json';
  if (!existsSync(lessonPath)) {
    console.log(`${lessonPath} not found: nothing to check.`);
    process.exit(0);
  }
  let manifest;
  try {
    manifest = JSON.parse(readFileSync(lessonPath, 'utf8'));
  } catch (e) {
    console.error(`${lessonPath} is not valid JSON: ${e.message}`);
    process.exit(1);
  }
  const { errors, warnings } = checkSignManifest(manifest, recordingResolver(lessonPath));
  for (const w of warnings) console.warn(`warning: ${w}`);
  for (const e of errors) console.error(`MISSING: ${e}`);
  if (errors.length > 0) {
    console.error(`\n${errors.length} problem(s). A sign without a citation and a reference recording must not ship (.kiro/steering/sign-accuracy.md).`);
    process.exit(1);
  }
  console.log('Every sign has a citation and a reference recording.');
}
