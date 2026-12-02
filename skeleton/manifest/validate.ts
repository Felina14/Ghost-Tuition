import type { Side } from '../types/frame';
import { AUTHOR_ROUTE_ID, MAX_SOURCES, MAX_SOURCE_FIELD_CHARS, MAX_AUDIENCE_CHARS, MAX_INFO_CHARS, MAX_ITEM_NOTICES, MAX_LESSON_NOTES, NOTE_MAX_CHARS, PLAYBACK_SPEED_MAX, PLAYBACK_SPEED_MIN, ROUTE_ID_PATTERN, STYLEGUIDE_ROUTE_ID, ZONE_LABEL_MAX_CHARS, ZONE_MAX_BANDS, ZONE_RANGE_MIN_HEIGHT } from '../constants';
import { DOOR_ART_IDS } from '../types/lesson';
import { ICON_IDS, UI_ICON_IDS } from '../ui/icons';

export interface ManifestError {
  /** Field path such as `items[2].recording`. The empty string is the document root. */
  readonly path: string;
  readonly message: string;
}

export const LANDMARKER_NAMES = ['pose', 'hands', 'face'] as const;
export const MODE_NAMES = ['body', 'hand'] as const;
export const INPUT_KINDS = ['touch', 'air', 'voice'] as const;
/** The Amazon Transcribe streaming languages the Skeleton supports (design.md, "Relay: Transcribe streaming"). */
export const SPEECH_LANGUAGES = ['en-IN', 'en-US', 'ta-IN', 'hi-IN'] as const;
export const COACH_SKINS = ['bones', 'ghost'] as const;
/** The coach used when the manifest has no `coach` field (Req 10.1). The parser leaves the field absent; consumers apply this. */
export const DEFAULT_COACH = 'bones' as const;
/** The pen hand used when the manifest has no `penHand` field (Req 3.1). The parser leaves the field absent; consumers apply this. */
export const DEFAULT_PEN_HAND = 'right' as const;

const show = (v: unknown): string => {
  try {
    return JSON.stringify(v) ?? String(v);
  } catch {
    return String(v);
  }
};

/**
 * Validates the Declared_Landmarkers list and the Normalisation_Mode together (Req 15.7 to 15.11).
 * Shared by the manifest parser and by Author Mode when no App is selected (Req 24.3).
 * `landmarkers` and `normalisation` are the raw values; paths are `landmarkers` and `normalisation`.
 */
export function validateLandmarkerMode(landmarkers: unknown, normalisation: unknown, options: { readonly allowEmpty?: boolean } = {}): ManifestError[] {
  const errors: ManifestError[] = [];
  let names: string[] | null = null;
  // An App with touch or voice input and no `air` input may list no landmarkers and no mode (Req 1.4).
  const cameraless = options.allowEmpty === true && Array.isArray(landmarkers) && landmarkers.length === 0;
  if (cameraless) {
    names = [];
    if (normalisation === undefined) return errors;
  } else if (landmarkers === undefined || (Array.isArray(landmarkers) && landmarkers.length === 0)) {
    errors.push({ path: 'landmarkers', message: 'landmarkers is required and must list at least one of pose, hands, face' });
  } else if (!Array.isArray(landmarkers)) {
    errors.push({ path: 'landmarkers', message: 'landmarkers must be a list of pose, hands, face' });
  } else {
    names = [];
    landmarkers.forEach((name: unknown, i) => {
      if (typeof name === 'string' && (LANDMARKER_NAMES as readonly string[]).includes(name)) names?.push(name);
      else errors.push({ path: `landmarkers[${i}]`, message: `Unknown landmarker ${show(name)}. Use pose, hands or face` });
    });
  }

  const modeOk = normalisation === 'body' || normalisation === 'hand';
  if (!modeOk) {
    errors.push({
      path: 'normalisation',
      message: normalisation === undefined ? 'normalisation is required and must be "body" or "hand"' : `Invalid normalisation ${show(normalisation)}. Use "body" or "hand"`,
    });
  } else if (names) {
    if (normalisation === 'hand' && !names.includes('hands')) {
      errors.push({ path: 'normalisation', message: 'Mode "hand" requires the `hands` landmarker' });
    }
    if (normalisation === 'body' && !names.includes('pose')) {
      errors.push({ path: 'normalisation', message: 'Mode "body" requires the `pose` landmarker' });
    }
  }
  return errors;
}

/** True when the raw `inputs` value is a list that contains `touch` or `voice` and not `air`: the App may then have no landmarkers (Req 1.4). */
export function allowsNoLandmarkers(inputs: unknown): boolean {
  if (!Array.isArray(inputs)) return false;
  return !inputs.includes('air') && (inputs.includes('touch') || inputs.includes('voice'));
}

/**
 * Validates `inputs`, `penHand`, `speechLanguages` and `coach` against the landmarkers (Req 1.2, 1.3, 3.1, 6.2, 6.3, 10.1, 10.2).
 * Every error names its field path, and the value where the requirement asks for it.
 */
export function validateInputFields(doc: Readonly<Record<string, unknown>>): ManifestError[] {
  const errors: ManifestError[] = [];
  const inputs = doc['inputs'];
  let kinds: string[] = [];
  if (inputs !== undefined) {
    if (!Array.isArray(inputs)) errors.push({ path: 'inputs', message: 'inputs must be a list of touch, air, voice' });
    else {
      inputs.forEach((v: unknown, i) => {
        if (typeof v === 'string' && (INPUT_KINDS as readonly string[]).includes(v)) kinds.push(v);
        else errors.push({ path: `inputs[${i}]`, message: `Unknown input ${show(v)}. Use touch, air or voice` });
      });
    }
  }
  const landmarkers = doc['landmarkers'];
  const hasHands = Array.isArray(landmarkers) && landmarkers.includes('hands');
  if (kinds.includes('air') && !hasHands) {
    errors.push({ path: 'inputs', message: 'Air-pen input requires the `hands` landmarker' });
  }

  const pen = doc['penHand'];
  if (pen !== undefined) {
    if (pen !== 'left' && pen !== 'right') errors.push({ path: 'penHand', message: `Invalid penHand ${show(pen)}. Use "left" or "right"` });
    else if (!kinds.includes('air')) errors.push({ path: 'penHand', message: 'penHand requires the `air` input' });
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
 * a reserved id (`author`, `styleguide`). `infoSheet` must be a non-empty string of at most MAX_INFO_CHARS characters after
 * trimming. `cameraFreePath` must be a boolean. All three may be absent.
 */
export function validateImmersiveFields(doc: Readonly<Record<string, unknown>>): ManifestError[] {
  const errors: ManifestError[] = [];
  const route = doc['route'];
  if (route !== undefined) {
    if (typeof route !== 'string' || !ROUTE_ID_PATTERN.test(route)) {
      errors.push({ path: 'route', message: `Invalid route ${show(route)}. Use lower case letters, digits and hyphens, starting with a letter, at most 24 characters` });
    } else if (route === AUTHOR_ROUTE_ID || route === STYLEGUIDE_ROUTE_ID) {
      errors.push({ path: 'route', message: `The route id "${route}" is reserved. Choose another` });
    }
  }
  const info = doc['infoSheet'];
  if (info !== undefined) {
    if (typeof info !== 'string' || info.trim().length === 0) errors.push({ path: 'infoSheet', message: 'infoSheet must be a non-empty string' });
    else if (info.trim().length > MAX_INFO_CHARS) errors.push({ path: 'infoSheet', message: `infoSheet must be at most ${MAX_INFO_CHARS} characters, not ${info.trim().length}` });
  }
  const free = doc['cameraFreePath'];
  if (free !== undefined && typeof free !== 'boolean') errors.push({ path: 'cameraFreePath', message: 'cameraFreePath must be true or false' });
  const hidden = doc['hidden'];
  if (hidden !== undefined && typeof hidden !== 'boolean') errors.push({ path: 'hidden', message: 'hidden must be true or false' });
  return errors;
}

/**
 * Validates the optional `zones` guide: 2 to ZONE_MAX_BANDS band labels of 1 to ZONE_LABEL_MAX_CHARS characters, and an
 * optional line whose `at` is above 0 and below 1, and an optional vertical range `from` to `to` (0 to 1, at least ZONE_RANGE_MIN_HEIGHT tall). Zones need a declared landmarker, since they are drawn over the camera.
 * Every error names its field path.
 */
export function validateZoneFields(doc: Readonly<Record<string, unknown>>): ManifestError[] {
  const errors: ManifestError[] = [];
  const zones = doc['zones'];
  if (zones === undefined) return errors;
  const labelProblem = (v: unknown): string | null => {
    if (typeof v !== 'string' || v.trim().length === 0) return 'must be a non-empty string';
    if (v.trim().length > ZONE_LABEL_MAX_CHARS) return `must be at most ${ZONE_LABEL_MAX_CHARS} characters, not ${v.trim().length}`;
    return null;
  };
  if (typeof zones !== 'object' || zones === null || Array.isArray(zones)) {
    return [{ path: 'zones', message: 'zones must be an object with bands and an optional line' }];
  }
  const z = zones as Record<string, unknown>;
  for (const key of Object.keys(z)) {
    if (key !== 'bands' && key !== 'line' && key !== 'from' && key !== 'to') errors.push({ path: `zones.${key}`, message: `Unknown field "${key}"` });
  }
  const landmarkers = doc['landmarkers'];
  if (!(Array.isArray(landmarkers) && landmarkers.length > 0)) {
    errors.push({ path: 'zones', message: 'zones need a declared landmarker, since they are drawn over the camera preview' });
  }
  const bands = z['bands'];
  if (!Array.isArray(bands)) errors.push({ path: 'zones.bands', message: 'zones.bands must be a list of band labels' });
  else {
    if (bands.length < 2 || bands.length > ZONE_MAX_BANDS) {
      errors.push({ path: 'zones.bands', message: `zones.bands must list 2 to ${ZONE_MAX_BANDS} labels, not ${bands.length}` });
    }
    bands.forEach((b: unknown, i) => {
      const problem = labelProblem(b);
      if (problem) errors.push({ path: `zones.bands[${i}]`, message: `Band label ${problem}` });
    });
  }
  // The vertical range: each end a number from 0 to 1, from below to, and at least ZONE_RANGE_MIN_HEIGHT tall.
  const fromV = z['from'];
  const toV = z['to'];
  const unit = (v: unknown): v is number => typeof v === 'number' && Number.isFinite(v) && v >= 0 && v <= 1;
  if (fromV !== undefined && !unit(fromV)) errors.push({ path: 'zones.from', message: 'zones.from must be a number from 0 to 1' });
  if (toV !== undefined && !unit(toV)) errors.push({ path: 'zones.to', message: 'zones.to must be a number from 0 to 1' });
  if ((fromV === undefined || unit(fromV)) && (toV === undefined || unit(toV)) && (fromV !== undefined || toV !== undefined)) {
    const from = (fromV as number | undefined) ?? 0;
    const to = (toV as number | undefined) ?? 1;
    // A span written as 0.5 to 0.7 is 0.19999999999999996 in floating point, so the minimum is compared with a tiny allowance.
    if (!(to - from >= ZONE_RANGE_MIN_HEIGHT - 1e-9)) errors.push({ path: 'zones.to', message: `zones.to (${to}) must be at least ${ZONE_RANGE_MIN_HEIGHT} more than zones.from (${from}), so the bands have height for a hand` });
  }
  const line = z['line'];
  if (line !== undefined) {
    if (typeof line !== 'object' || line === null || Array.isArray(line)) {
      errors.push({ path: 'zones.line', message: 'zones.line must be an object with at and label' });
    } else {
      const l = line as Record<string, unknown>;
      for (const key of Object.keys(l)) {
        if (key !== 'at' && key !== 'label') errors.push({ path: `zones.line.${key}`, message: `Unknown field "${key}"` });
      }
      if (!(typeof l['at'] === 'number' && Number.isFinite(l['at']) && l['at'] > 0 && l['at'] < 1)) {
        errors.push({ path: 'zones.line.at', message: 'zones.line.at must be a number above 0 and below 1' });
      }
      const problem = labelProblem(l['label']);
      if (problem) errors.push({ path: 'zones.line.label', message: `Line label ${problem}` });
    }
  }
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

/**
 * Validates a `requiredHands` list, for the manifest (`strict: false`, as before) or for an item (`strict: true`: the list must name at least one hand and no hand twice,
 * because an item that needs no hand has no reason to list any). Returns the hands when the value is usable. The check that the App declares `hands` is made by the caller,
 * which knows the landmarkers.
 */
export function validateRequiredHands(value: unknown, path: string, opts: { readonly strict: boolean }): { readonly errors: ManifestError[]; readonly hands: Side[] | undefined } {
  const errors: ManifestError[] = [];
  if (!Array.isArray(value)) {
    errors.push({ path, message: 'requiredHands must be a list of "left" and "right"' });
    return { errors, hands: undefined };
  }
  value.forEach((v: unknown, i) => {
    if (v !== 'left' && v !== 'right') errors.push({ path: `${path}[${i}]`, message: `Invalid requiredHands value ${JSON.stringify(v) ?? String(v)}. Use "left" or "right"` });
    else if (opts.strict && value.indexOf(v) !== i) errors.push({ path: `${path}[${i}]`, message: `Duplicate requiredHands value "${v}"` });
  });
  if (opts.strict && value.length === 0) errors.push({ path, message: 'requiredHands must name at least one hand, "left" or "right"' });
  return { errors, hands: errors.length === 0 ? [...(value as Side[])] : undefined };
}

/** The fields of a source entry, in the order the printer writes them. */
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
