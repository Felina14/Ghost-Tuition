import { MAX_SOURCES, MAX_SOURCE_FIELD_CHARS, MAX_AUDIENCE_CHARS, MAX_INFO_CHARS, MAX_ITEM_NOTICES, MAX_LESSON_NOTES, NOTE_MAX_CHARS, PLAYBACK_SPEED_MAX, PLAYBACK_SPEED_MIN, ROUTE_ID_PATTERN, STYLEGUIDE_ROUTE_ID } from '../constants';
import { DOOR_ART_IDS } from '../types/lesson';
import { ICON_IDS, UI_ICON_IDS } from '../ui/icons';

export interface ManifestError {
  /** Field path such as `items[2].recording`. The empty string is the document root. */
  readonly path: string;
  readonly message: string;
}

export const INPUT_KINDS = ['touch', 'voice'] as const;
/** The Amazon Transcribe streaming languages the Skeleton supports (design.md, "Relay: Transcribe streaming"). */
export const SPEECH_LANGUAGES = ['en-IN', 'en-US', 'ta-IN', 'hi-IN'] as const;
export const COACH_SKINS = ['bones', 'ghost'] as const;
/** The coach used when the manifest has no `coach` field (Req 10.1). The parser leaves the field absent; consumers apply this. */
export const DEFAULT_COACH = 'bones' as const;

const show = (v: unknown): string => {
  try {
    return JSON.stringify(v) ?? String(v);
  } catch {
    return String(v);
  }
};

/**
 * Validates `inputs`, `speechLanguages` and `coach` (Req 1.2, 6.2, 6.3, 10.1, 10.2).
 * Every error names its field path, and the value where the requirement asks for it.
 */
export function validateInputFields(doc: Readonly<Record<string, unknown>>): ManifestError[] {
  const errors: ManifestError[] = [];
  const inputs = doc['inputs'];
  const kinds: string[] = [];
  if (inputs !== undefined) {
    if (!Array.isArray(inputs)) errors.push({ path: 'inputs', message: 'inputs must be a list of touch, voice' });
    else {
      inputs.forEach((v: unknown, i) => {
        if (typeof v === 'string' && (INPUT_KINDS as readonly string[]).includes(v)) kinds.push(v);
        else errors.push({ path: `inputs[${i}]`, message: `Unknown input ${show(v)}. Use touch or voice` });
      });
    }
  }
  const langs = doc['speechLanguages'];
  const voice = kinds.includes('voice');
  if (langs === undefined) {
    if (voice) errors.push({ path: 'speechLanguages', message: 'The `voice` input requires speechLanguages with at least one of en-IN, en-US, ta-IN, hi-IN' });
  } else if (!Array.isArray(langs)) {
    errors.push({ path: 'speechLanguages', message: 'speechLanguages must be a list of en-IN, en-US, ta-IN, hi-IN' });
  } else {
    if (langs.length === 0 && voice) errors.push({ path: 'speechLanguages', message: 'The `voice` input requires at least one speech language' });
    langs.forEach((v: unknown, i) => {
      if (!(typeof v === 'string' && (SPEECH_LANGUAGES as readonly string[]).includes(v))) {
        errors.push({ path: `speechLanguages[${i}]`, message: `Unsupported speech language ${show(v)}. Use en-IN, en-US, ta-IN or hi-IN` });
      }
    });
  }

  const coach = doc['coach'];
  if (coach !== undefined && !(typeof coach === 'string' && (COACH_SKINS as readonly string[]).includes(coach))) {
    errors.push({ path: 'coach', message: `Invalid coach ${show(coach)}. Use "bones" or "ghost"` });
  }
  return errors;
}

/**
 * Validates the optional home-card fields `icon` and `audience` (visual-design Req 12.3, 12.4). `icon` must be one of
 * the Skeleton's icon ids, so an App can never supply a drawing. `audience` must be a non-empty string of at most
 * MAX_AUDIENCE_CHARS characters after trimming. Both may be absent.
 */
export function validateCardFields(doc: Readonly<Record<string, unknown>>): ManifestError[] {
  const errors: ManifestError[] = [];
  const icon = doc['icon'];
  if (icon !== undefined && !(typeof icon === 'string' && (ICON_IDS as readonly string[]).includes(icon))) {
    errors.push({ path: 'icon', message: `Invalid icon ${show(icon)}. Use one of: ${ICON_IDS.join(', ')}` });
  }
  const doorArt = doc['doorArt'];
  if (doorArt !== undefined && !(typeof doorArt === 'string' && (DOOR_ART_IDS as readonly string[]).includes(doorArt))) {
    errors.push({ path: 'doorArt', message: `Invalid doorArt ${show(doorArt)}. Use one of: ${DOOR_ART_IDS.join(', ')}` });
  }
  const audience = doc['audience'];
  if (audience !== undefined) {
    if (typeof audience !== 'string' || audience.trim().length === 0) errors.push({ path: 'audience', message: 'audience must be a non-empty string' });
    else if (audience.trim().length > MAX_AUDIENCE_CHARS) errors.push({ path: 'audience', message: `audience must be at most ${MAX_AUDIENCE_CHARS} characters, not ${audience.trim().length}` });
  }
  return errors;
}

/**
 * Validates the optional immersive-ui fields (immersive-ui Req 11.3). `route` must match ROUTE_ID_PATTERN and may not be
 * the reserved id `styleguide`. `infoSheet` must be a non-empty string of at most MAX_INFO_CHARS characters after
 * trimming. `hidden` must be a boolean. All may be absent.
 */
export function validateImmersiveFields(doc: Readonly<Record<string, unknown>>): ManifestError[] {
  const errors: ManifestError[] = [];
  const route = doc['route'];
  if (route !== undefined) {
    if (typeof route !== 'string' || !ROUTE_ID_PATTERN.test(route)) {
      errors.push({ path: 'route', message: `Invalid route ${show(route)}. Use lower case letters, digits and hyphens, starting with a letter, at most 24 characters` });
    } else if (route === STYLEGUIDE_ROUTE_ID) {
      errors.push({ path: 'route', message: `The route id "${route}" is reserved. Choose another` });
    }
  }
  const info = doc['infoSheet'];
  if (info !== undefined) {
    if (typeof info !== 'string' || info.trim().length === 0) errors.push({ path: 'infoSheet', message: 'infoSheet must be a non-empty string' });
    else if (info.trim().length > MAX_INFO_CHARS) errors.push({ path: 'infoSheet', message: `infoSheet must be at most ${MAX_INFO_CHARS} characters, not ${info.trim().length}` });
  }
  const hidden = doc['hidden'];
  if (hidden !== undefined && typeof hidden !== 'boolean') errors.push({ path: 'hidden', message: 'hidden must be true or false' });
  return errors;
}

/** A text field of a note, notice or prompt: a non-empty string of at most NOTE_MAX_CHARS characters after trimming. Returns the problem or null. */
export function noteProblem(v: unknown): string | null {
  if (typeof v !== 'string' || v.trim().length === 0) return 'must be a non-empty string';
  if (Array.from(v.trim()).length > NOTE_MAX_CHARS) return `must be at most ${NOTE_MAX_CHARS} characters, not ${Array.from(v.trim()).length}`;
  return null;
}

/**
 * Validates the optional root fields `demoSpeeds` and `lessonNotes` (K6, K7). `demoSpeeds` maps declared support levels to a
 * speed within [PLAYBACK_SPEED_MIN, PLAYBACK_SPEED_MAX]; `lessonNotes` is a list of at most MAX_LESSON_NOTES notes. Every error names its field path.
 */
/** Validates the optional root field `guideModes`: it maps declared support levels to `full`, `dotted` or `none`. Every error names its path. */
export function validateGuideModes(doc: Readonly<Record<string, unknown>>): ManifestError[] {
  const modes = doc['guideModes'];
  if (modes === undefined) return [];
  if (typeof modes !== 'object' || modes === null || Array.isArray(modes)) return [{ path: 'guideModes', message: 'guideModes must be an object mapping a support level to full, dotted or none' }];
  const errors: ManifestError[] = [];
  const levels = Array.isArray(doc['supportLevels']) ? (doc['supportLevels'] as unknown[]) : [];
  for (const [key, value] of Object.entries(modes as Record<string, unknown>)) {
    if (!levels.includes(key)) errors.push({ path: `guideModes.${key}`, message: `"${key}" is not a declared support level` });
    if (value !== 'full' && value !== 'dotted' && value !== 'none') errors.push({ path: `guideModes.${key}`, message: `Invalid guide mode ${show(value)}. Use "full", "dotted" or "none"` });
  }
  return errors;
}

export function validateNoteFields(doc: Readonly<Record<string, unknown>>): ManifestError[] {
  const errors: ManifestError[] = [];
  const initial = doc['initialSupport'];
  if (initial !== undefined && !(typeof initial === 'string' && Array.isArray(doc['supportLevels']) && (doc['supportLevels'] as unknown[]).includes(initial))) {
    errors.push({ path: 'initialSupport', message: `initialSupport must be one of the declared supportLevels, not ${show(initial)}` });
  }
  const speeds = doc['demoSpeeds'];
  if (speeds !== undefined) {
    if (typeof speeds !== 'object' || speeds === null || Array.isArray(speeds)) errors.push({ path: 'demoSpeeds', message: 'demoSpeeds must be an object mapping a support level to a speed' });
    else {
      const levels = Array.isArray(doc['supportLevels']) ? (doc['supportLevels'] as unknown[]) : [];
      for (const [key, value] of Object.entries(speeds as Record<string, unknown>)) {
        if (!levels.includes(key)) errors.push({ path: `demoSpeeds.${key}`, message: `"${key}" is not a declared support level` });
        if (!(typeof value === 'number' && Number.isFinite(value) && value >= PLAYBACK_SPEED_MIN && value <= PLAYBACK_SPEED_MAX)) {
          errors.push({ path: `demoSpeeds.${key}`, message: `Speed must be a number from ${PLAYBACK_SPEED_MIN} to ${PLAYBACK_SPEED_MAX}, not ${show(value)}` });
        }
      }
    }
  }
  const notes = doc['lessonNotes'];
  if (notes !== undefined) {
    if (!Array.isArray(notes)) errors.push({ path: 'lessonNotes', message: 'lessonNotes must be a list of short notes' });
    else {
      if (notes.length > MAX_LESSON_NOTES) errors.push({ path: 'lessonNotes', message: `lessonNotes must list at most ${MAX_LESSON_NOTES} notes, not ${notes.length}` });
      notes.forEach((n: unknown, i) => {
        const problem = noteProblem(n);
        if (problem) errors.push({ path: `lessonNotes[${i}]`, message: `Lesson note ${problem}` });
      });
    }
  }
  return errors;
}

/** Validates an item's `notices` list (K7): at most MAX_ITEM_NOTICES entries `{icon, text}` with a known icon id. */
export function validateNotices(value: unknown, path: string): ManifestError[] {
  const errors: ManifestError[] = [];
  if (!Array.isArray(value)) return [{ path, message: 'notices must be a list of { icon, text }' }];
  if (value.length > MAX_ITEM_NOTICES) errors.push({ path, message: `notices must list at most ${MAX_ITEM_NOTICES} entries, not ${value.length}` });
  const icons: readonly string[] = [...ICON_IDS, ...UI_ICON_IDS];
  value.forEach((n: unknown, i) => {
    const at = `${path}[${i}]`;
    if (typeof n !== 'object' || n === null || Array.isArray(n)) {
      errors.push({ path: at, message: 'notice must be an object with icon and text' });
      return;
    }
    const o = n as Record<string, unknown>;
    for (const key of Object.keys(o)) if (key !== 'icon' && key !== 'text') errors.push({ path: `${at}.${key}`, message: `Unknown field "${key}"` });
    if (!(typeof o['icon'] === 'string' && icons.includes(o['icon']))) errors.push({ path: `${at}.icon`, message: `Invalid icon ${show(o['icon'])}. Use one of: ${icons.join(', ')}` });
    const problem = noteProblem(o['text']);
    if (problem) errors.push({ path: `${at}.text`, message: `Notice text ${problem}` });
  });
  return errors;
}

export const SOURCE_KEYS = ['title', 'author', 'publisher', 'year', 'url', 'note'] as const;

/**
 * Validates the optional root field `sources`: a list of at most MAX_SOURCES objects. Each has a non-empty `title`, may have `author`, `publisher`, `year`, `url`
 * and `note`, and has no other key. Every field is a string of at most MAX_SOURCE_FIELD_CHARS characters; `url` must be an `https:` address. Every error names its
 * field path, for example `sources[2].url`.
 */
export function validateSources(doc: Readonly<Record<string, unknown>>): ManifestError[] {
  const list = doc['sources'];
  if (list === undefined) return [];
  if (!Array.isArray(list)) return [{ path: 'sources', message: 'sources must be a list of sources, each with a title' }];
  const errors: ManifestError[] = [];
  if (list.length > MAX_SOURCES) errors.push({ path: 'sources', message: `sources must list at most ${MAX_SOURCES} sources, not ${list.length}` });
  list.forEach((entry: unknown, i) => {
    const path = `sources[${i}]`;
    if (typeof entry !== 'object' || entry === null || Array.isArray(entry)) {
      errors.push({ path, message: 'A source must be an object with a title' });
      return;
    }
    const e = entry as Record<string, unknown>;
    for (const key of Object.keys(e)) if (!(SOURCE_KEYS as readonly string[]).includes(key)) errors.push({ path: `${path}.${key}`, message: `Unknown field "${key}". Use ${SOURCE_KEYS.join(', ')}` });
    if (typeof e['title'] !== 'string' || e['title'].trim().length === 0) errors.push({ path: `${path}.title`, message: 'A source needs a non-empty title' });
    for (const key of SOURCE_KEYS) {
      const v = e[key];
      if (v === undefined) continue;
      if (typeof v !== 'string') {
        if (key !== 'title') errors.push({ path: `${path}.${key}`, message: `${key} must be text, not ${show(v)}` });
        continue;
      }
      if (key !== 'title' && v.trim().length === 0) errors.push({ path: `${path}.${key}`, message: `${key} must not be empty; leave it out when it is not known` });
      if (Array.from(v).length > MAX_SOURCE_FIELD_CHARS) errors.push({ path: `${path}.${key}`, message: `${key} must be at most ${MAX_SOURCE_FIELD_CHARS} characters, not ${Array.from(v).length}` });
    }
    const url = e['url'];
    if (typeof url === 'string' && url.trim().length > 0 && !isHttpsUrl(url)) errors.push({ path: `${path}.url`, message: 'url must be an https address' });
  });
  return errors;
}

/** True for a well-formed `https:` address with a host. */
function isHttpsUrl(v: string): boolean {
  try {
    const u = new URL(v);
    return u.protocol === 'https:' && u.hostname.length > 0;
  } catch {
    return false;
  }
}
