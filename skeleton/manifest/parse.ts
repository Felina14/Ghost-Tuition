import type { LandmarkerName, NormalisationMode, Side } from '../types/frame';
import type { JsonObject } from '../types/judging';
import type { Citation, DoorArt, GuideMode, Item, ItemNotice, LessonManifest, Level, PassCriteria, SourceEntry, ZoneGuideSpec } from '../types/lesson';
import type { InputKind } from '../types/lesson';
import type { CoachSkinId } from '../types/coach';
import type { SpeechLanguage } from '../types/transcript';
import type { IconId } from '../ui/icons';
import { MAX_DEMO_STEPS, MAX_KEY_HINTS, MAX_TAKES_PER_ITEM } from '../constants';
import type { AnyIconId } from '../ui/icons';
import { parseIllustration, validateKeys, validatePad, validateReadout } from './keysPad';
import { checkSteps, parseSteps, stepNounProblem } from './steps';
import { allowsNoLandmarkers, validateGuideModes, noteProblem, validateCardFields, validateImmersiveFields, validateInputFields, validateLandmarkerMode, validateNoteFields, validateNotices, validateSources, SOURCE_KEYS, validateRequiredHands, validateZoneFields, type ManifestError } from './validate';

export interface ManifestContext {
  /** Recording paths found at build time, written as they appear in `item.recording`. */
  readonly recordingPaths: ReadonlySet<string>;
}

export type ParseManifestResult =
  | { readonly ok: true; readonly manifest: LessonManifest }
  | { readonly ok: false; readonly errors: readonly ManifestError[] };

type Obj = Record<string, unknown>;

const isObj = (v: unknown): v is Obj => typeof v === 'object' && v !== null && !Array.isArray(v);
const isStr = (v: unknown): v is string => typeof v === 'string';
const isNonEmptyStr = (v: unknown): v is string => typeof v === 'string' && v.trim().length > 0;
const isPosInt = (v: unknown): v is number => typeof v === 'number' && Number.isInteger(v) && v >= 1;

const ROOT_KEYS = ['id', 'title', 'description', 'icon', 'doorArt', 'audience', 'route', 'infoSheet', 'cameraFreePath', 'hidden', 'order', 'featured', 'landmarkers', 'normalisation', 'requiredHands', 'requiresCitation', 'inputs', 'penHand', 'zones', 'speechLanguages', 'keys', 'pad', 'readout', 'coach', 'practiceTest', 'airOptIn', 'keyHints', 'guideModes', 'stepNoun', 'supportLevels', 'initialSupport', 'demoSpeeds', 'lessonNotes', 'sources', 'noDemoText', 'minimalChrome', 'items', 'levels'];
const ITEM_KEYS = ['id', 'label', 'recording', 'recordings', 'prompt', 'notices', 'citation', 'attemptWindowMs', 'pass', 'target', 'steps', 'illustration', 'demo', 'requiredHands'];
const CITATION_KEYS = ['source', 'url', 'variant'];

/** Reports unknown keys, so a typo such as `requiresCitations` is an error and never silently ignored. */
function unknownKeys(o: Obj, allowed: readonly string[], prefix: string, errors: ManifestError[]): void {
  for (const key of Object.keys(o)) {
    if (!allowed.includes(key)) errors.push({ path: prefix + key, message: `Unknown field "${key}"` });
  }
}

function parseCitation(v: unknown, path: string, errors: ManifestError[]): Citation | undefined {
  if (!isObj(v)) {
    errors.push({ path, message: 'citation must be an object with a source' });
    return undefined;
  }
  unknownKeys(v, CITATION_KEYS, `${path}.`, errors);
  let ok = true;
  if (!isNonEmptyStr(v['source'])) {
    errors.push({ path: `${path}.source`, message: 'citation.source must be a non-empty string' });
    ok = false;
  }
  for (const k of ['url', 'variant']) {
    if (v[k] !== undefined && !isNonEmptyStr(v[k])) {
      errors.push({ path: `${path}.${k}`, message: `citation.${k} must be a non-empty string` });
      ok = false;
    }
  }
  if (!ok) return undefined;
  return { source: v['source'] as string, ...(v['url'] !== undefined ? { url: v['url'] as string } : {}), ...(v['variant'] !== undefined ? { variant: v['variant'] as string } : {}) };
}

function parsePass(v: unknown, path: string, errors: ManifestError[]): PassCriteria | undefined {
  if (!isObj(v)) {
    errors.push({ path, message: 'pass must be { consecutiveCorrect: n } or { correctOf: { correct, attempts } }' });
    return undefined;
  }
  const keys = Object.keys(v);
  if (keys.length === 1 && keys[0] === 'consecutiveCorrect') {
    if (isPosInt(v['consecutiveCorrect'])) return { consecutiveCorrect: v['consecutiveCorrect'] };
    errors.push({ path: `${path}.consecutiveCorrect`, message: 'consecutiveCorrect must be an integer of at least 1' });
    return undefined;
  }
  if (keys.length === 1 && keys[0] === 'correctOf') {
    const c = v['correctOf'];
    if (isObj(c) && Object.keys(c).length === 2 && isPosInt(c['correct']) && isPosInt(c['attempts'])) {
      if (c['correct'] <= c['attempts']) return { correctOf: { correct: c['correct'], attempts: c['attempts'] } };
      errors.push({ path: `${path}.correctOf`, message: 'correctOf.correct must not exceed correctOf.attempts' });
      return undefined;
    }
    errors.push({ path: `${path}.correctOf`, message: 'correctOf must be { correct, attempts } with integers of at least 1' });
    return undefined;
  }
  errors.push({ path, message: 'pass must have exactly one of consecutiveCorrect or correctOf' });
  return undefined;
}

function parseItem(v: unknown, path: string, errors: ManifestError[]): Item | undefined {
  if (!isObj(v)) {
    errors.push({ path, message: 'item must be an object' });
    return undefined;
  }
  const before = errors.length;
  unknownKeys(v, ITEM_KEYS, `${path}.`, errors);
  for (const k of ['id', 'label']) {
    if (!isNonEmptyStr(v[k])) errors.push({ path: `${path}.${k}`, message: `${k} must be a non-empty string` });
  }
  // `recording` is optional here; whether it is required depends on the App's landmarkers (checked in parseManifest).
  if (v['recording'] !== undefined && !isNonEmptyStr(v['recording'])) errors.push({ path: `${path}.recording`, message: 'recording must be a non-empty string' });
  let recordings: string[] | undefined;
  if (v['recordings'] !== undefined) {
    const list = v['recordings'];
    if (!Array.isArray(list)) errors.push({ path: `${path}.recordings`, message: 'recordings must be a list of recording paths' });
    else {
      if (v['recording'] !== undefined) errors.push({ path: `${path}.recordings`, message: 'An item lists `recording` or `recordings`, not both' });
      if (list.length > MAX_TAKES_PER_ITEM) errors.push({ path: `${path}.recordings`, message: `recordings must list at most ${MAX_TAKES_PER_ITEM} takes, not ${list.length}` });
      const seenPaths = new Set<string>();
      list.forEach((r: unknown, i) => {
        if (!isNonEmptyStr(r)) errors.push({ path: `${path}.recordings[${i}]`, message: 'recording path must be a non-empty string' });
        else if (seenPaths.has(r)) errors.push({ path: `${path}.recordings[${i}]`, message: `Duplicate recording "${r}"` });
        else seenPaths.add(r);
      });
      recordings = list.filter(isNonEmptyStr);
    }
  }
  if (v['prompt'] !== undefined) {
    const problem = noteProblem(v['prompt']);
    if (problem) errors.push({ path: `${path}.prompt`, message: `prompt ${problem}` });
  }
  let notices: ItemNotice[] | undefined;
  if (v['notices'] !== undefined) {
    const problems = validateNotices(v['notices'], `${path}.notices`);
    errors.push(...problems);
    if (problems.length === 0) notices = (v['notices'] as { icon: AnyIconId; text: string }[]).map((n) => ({ icon: n.icon, text: n.text }));
  }
  const citation = v['citation'] === undefined ? undefined : parseCitation(v['citation'], `${path}.citation`, errors);
  if (v['attemptWindowMs'] !== undefined && !(typeof v['attemptWindowMs'] === 'number' && Number.isFinite(v['attemptWindowMs']) && v['attemptWindowMs'] > 0)) {
    errors.push({ path: `${path}.attemptWindowMs`, message: 'attemptWindowMs must be a positive number' });
  }
  const pass = v['pass'] === undefined ? (errors.push({ path: `${path}.pass`, message: 'pass is required' }), undefined) : parsePass(v['pass'], `${path}.pass`, errors);
  if (v['target'] !== undefined && !isObj(v['target'])) errors.push({ path: `${path}.target`, message: 'target must be an object' });
  const steps = v['steps'] === undefined ? undefined : parseSteps(v['steps'], `${path}.steps`, errors);
  const illustration = v['illustration'] === undefined ? undefined : parseIllustration(v['illustration'], `${path}.illustration`, errors);
  let demo: string[] | undefined;
  if (v['demo'] !== undefined) {
    const list = v['demo'];
    if (!Array.isArray(list)) errors.push({ path: `${path}.demo`, message: 'demo must be a list of steps, each a short sentence' });
    else {
      if (list.length === 0) errors.push({ path: `${path}.demo`, message: 'demo must list at least one step' });
      if (list.length > MAX_DEMO_STEPS) errors.push({ path: `${path}.demo`, message: `demo must list at most ${MAX_DEMO_STEPS} steps, not ${list.length}` });
      let ok = true;
      list.forEach((step: unknown, i) => {
        const problem = noteProblem(step);
        if (problem) {
          errors.push({ path: `${path}.demo[${i}]`, message: `demo step ${problem}` });
          ok = false;
        }
      });
      if (ok && list.length > 0 && list.length <= MAX_DEMO_STEPS) demo = list.map((step: unknown) => (step as string).trim());
    }
  }
  const itemHands = v['requiredHands'] === undefined ? undefined : validateRequiredHands(v['requiredHands'], `${path}.requiredHands`, { strict: true });
  if (itemHands) errors.push(...itemHands.errors);
  if (errors.length > before || !pass) return undefined;
  return {
    id: v['id'] as string,
    label: v['label'] as string,
    ...(v['recording'] !== undefined ? { recording: v['recording'] as string } : {}),
    ...(recordings !== undefined ? { recordings } : {}),
    ...(v['prompt'] !== undefined ? { prompt: v['prompt'] as string } : {}),
    ...(notices !== undefined ? { notices } : {}),
    ...(citation ? { citation } : {}),
    ...(v['attemptWindowMs'] !== undefined ? { attemptWindowMs: v['attemptWindowMs'] as number } : {}),
    ...(itemHands?.hands ? { requiredHands: itemHands.hands } : {}),
    pass,
    ...(v['target'] !== undefined ? { target: v['target'] as JsonObject } : {}),
    ...(steps !== undefined ? { steps } : {}),
    ...(demo !== undefined ? { demo } : {}),
    ...(illustration ? { illustration } : {}),
  };
}

function parseLevel(v: unknown, path: string, errors: ManifestError[]): Level | undefined {
  if (!isObj(v)) {
    errors.push({ path, message: 'level must be an object' });
    return undefined;
  }
  const before = errors.length;
  unknownKeys(v, ['id', 'items', 'unavailable'], `${path}.`, errors);
  if (!isNonEmptyStr(v['id'])) errors.push({ path: `${path}.id`, message: 'id must be a non-empty string' });
  const ids = v['items'];
  if (!Array.isArray(ids)) errors.push({ path: `${path}.items`, message: 'items must be a list of item ids' });
  else ids.forEach((x, i) => { if (!isStr(x)) errors.push({ path: `${path}.items[${i}]`, message: 'item id must be a string' }); });
  if (v['unavailable'] !== undefined) {
    const problem = noteProblem(v['unavailable']);
    if (problem) errors.push({ path: `${path}.unavailable`, message: `unavailable ${problem}` });
  }
  if (errors.length > before) return undefined;
  return { id: v['id'] as string, items: [...(ids as string[])], ...(v['unavailable'] !== undefined ? { unavailable: v['unavailable'] as string } : {}) };
}

/** Copies the validated zones so the manifest never shares objects with the parsed JSON. */
function copyZones(z: ZoneGuideSpec): ZoneGuideSpec {
  return { bands: z.bands.map((b) => b.trim()), ...(z.line ? { line: { at: z.line.at, label: z.line.label.trim() } } : {}), ...(z.from !== undefined ? { from: z.from } : {}), ...(z.to !== undefined ? { to: z.to } : {}) };
}

/**
 * Parses lesson.json text and collects all errors, not just the first (Req 15.2). Order of checks:
 * JSON syntax, schema, landmarkers, mode, mode versus landmarker, requiredHands, duplicate item
 * ids, level references, recording paths, citations. Input fields (`inputs`, `penHand`,
 * `speechLanguages`, `coach`) are checked right after the landmarker rules.
 */
export function parseManifest(text: string, ctx: ManifestContext): ParseManifestResult {
  let doc: unknown;
  try {
    doc = JSON.parse(text);
  } catch (error) {
    return { ok: false, errors: [{ path: '', message: `Malformed JSON: ${error instanceof Error ? error.message : String(error)}` }] };
  }
  if (!isObj(doc)) return { ok: false, errors: [{ path: '', message: 'lesson.json must be a JSON object' }] };

  const errors: ManifestError[] = [];

  // 1. Schema.
  unknownKeys(doc, ROOT_KEYS, '', errors);
  for (const k of ['id', 'title', 'description']) {
    if (!isNonEmptyStr(doc[k])) errors.push({ path: k, message: `${k} must be a non-empty string` });
  }
  if (typeof doc['order'] !== 'number' || !Number.isFinite(doc['order'])) errors.push({ path: 'order', message: 'order must be a number' });
  if (doc['featured'] !== undefined && typeof doc['featured'] !== 'boolean') errors.push({ path: 'featured', message: 'featured must be true or false' });
  if (doc['practiceTest'] !== undefined && typeof doc['practiceTest'] !== 'boolean') errors.push({ path: 'practiceTest', message: 'practiceTest must be true or false' });
  if (doc['airOptIn'] !== undefined && typeof doc['airOptIn'] !== 'boolean') errors.push({ path: 'airOptIn', message: 'airOptIn must be true or false' });
  if (doc['airOptIn'] === true && !(Array.isArray(doc['landmarkers']) && doc['landmarkers'].length > 0)) errors.push({ path: 'airOptIn', message: 'airOptIn needs a declared landmarker, since the camera is what it turns on' });
  if (doc['keyHints'] !== undefined) {
    const hints = doc['keyHints'];
    if (!Array.isArray(hints) || hints.length < 1 || hints.length > MAX_KEY_HINTS) errors.push({ path: 'keyHints', message: `keyHints must be a list of 1 to ${MAX_KEY_HINTS} short lines` });
    else
      hints.forEach((h: unknown, i) => {
        const problem = noteProblem(h);
        if (problem) errors.push({ path: `keyHints[${i}]`, message: `Key hint ${problem}` });
      });
  }
  if (doc['stepNoun'] !== undefined) {
    const problem = stepNounProblem(doc['stepNoun']);
    if (problem) errors.push({ path: 'stepNoun', message: `stepNoun ${problem}` });
  }
  if (doc['minimalChrome'] !== undefined && typeof doc['minimalChrome'] !== 'boolean') errors.push({ path: 'minimalChrome', message: 'minimalChrome must be true or false' });
  if (doc['noDemoText'] !== undefined) {
    const problem = noteProblem(doc['noDemoText']);
    if (problem) errors.push({ path: 'noDemoText', message: `noDemoText ${problem}` });
  }
  if (doc['requiresCitation'] !== undefined && typeof doc['requiresCitation'] !== 'boolean') {
    errors.push({ path: 'requiresCitation', message: 'requiresCitation must be true or false' });
  }
  const levels: { index: number; level: Level }[] = [];
  const items: { index: number; item: Item }[] = [];
  let itemsOk = true;
  let levelsOk = true;
  const supportLevels = doc['supportLevels'];
  if (!Array.isArray(supportLevels) || supportLevels.length === 0 || !supportLevels.every(isNonEmptyStr)) {
    errors.push({ path: 'supportLevels', message: 'supportLevels must be a non-empty list of names, most support first' });
  }
  if (!Array.isArray(doc['items'])) {
    errors.push({ path: 'items', message: 'items must be a list' });
    itemsOk = false;
  } else {
    doc['items'].forEach((raw: unknown, i) => {
      const it = parseItem(raw, `items[${i}]`, errors);
      if (it) items.push({ index: i, item: it });
      else itemsOk = false;
    });
  }
  if (!Array.isArray(doc['levels'])) {
    errors.push({ path: 'levels', message: 'levels must be a list' });
    levelsOk = false;
  } else {
    doc['levels'].forEach((raw: unknown, i) => {
      const lv = parseLevel(raw, `levels[${i}]`, errors);
      if (lv) levels.push({ index: i, level: lv });
      else levelsOk = false;
    });
  }

  // 2. Landmarkers, mode, mode versus landmarker. A touch or voice App without `air` may list none (Req 1.4).
  errors.push(...validateLandmarkerMode(doc['landmarkers'], doc['normalisation'], { allowEmpty: allowsNoLandmarkers(doc['inputs']) }));
  errors.push(...validateInputFields(doc));
  errors.push(...validateCardFields(doc));
  errors.push(...validateImmersiveFields(doc));
  errors.push(...validateZoneFields(doc));
  errors.push(...validateNoteFields(doc));
  errors.push(...validateSources(doc));
  errors.push(...validateGuideModes(doc));
  errors.push(...validateKeys(doc));
  const padResult = validatePad(doc);
  errors.push(...padResult.errors);
  const readoutResult = validateReadout(doc);
  errors.push(...readoutResult.errors);

  // 3. requiredHands.
  const rh = doc['requiredHands'];
  if (rh !== undefined) {
    errors.push(...validateRequiredHands(rh, 'requiredHands', { strict: false }).errors);
    if (Array.isArray(rh)) {
      const lm = doc['landmarkers'];
      if (!(Array.isArray(lm) && lm.includes('hands'))) errors.push({ path: 'requiredHands', message: 'requiredHands requires the `hands` landmarker' });
    }
  }

  // 4. Item and level semantics, on the parts that parsed.
  const seen = new Set<string>();
  items.forEach(({ index, item }) => {
    if (seen.has(item.id)) errors.push({ path: `items[${index}].id`, message: `Duplicate item id "${item.id}"` });
    seen.add(item.id);
  });
  levels.forEach(({ index, level }) => {
    level.items.forEach((id, k) => {
      if (!seen.has(id) && itemsOk) errors.push({ path: `levels[${index}].items[${k}]`, message: `Level "${level.id}" references unknown item "${id}"` });
    });
  });
  const declaresLandmarker = Array.isArray(doc['landmarkers']) && doc['landmarkers'].length > 0;
  items.forEach(({ index, item }) => {
    if (item.steps) errors.push(...checkSteps(item.steps, `items[${index}].steps`, doc['inputs'], doc['speechLanguages'], { keys: doc['keys'], landmarkers: doc['landmarkers'] }));
    // An Item with ordered steps is demonstrated by its guide, and one with `demo` by its generated steps, so neither needs a hand recording.
    if (item.requiredHands !== undefined && !(Array.isArray(doc['landmarkers']) && doc['landmarkers'].includes('hands'))) {
      errors.push({ path: `items[${index}].requiredHands`, message: 'requiredHands requires the `hands` landmarker' });
    }
    if (item.recording === undefined && item.recordings === undefined && item.steps === undefined && item.demo === undefined && declaresLandmarker) {
      errors.push({ path: `items[${index}].recording`, message: `Item "${item.id}" has no recording, and this App declares a landmarker, so it needs a demonstration` });
    }
    (item.recordings ?? []).forEach((r, k) => {
      if (!ctx.recordingPaths.has(r)) errors.push({ path: `items[${index}].recordings[${k}]`, message: `Item "${item.id}" lists recording "${r}", which is not included in the build` });
    });
    if (item.recording !== undefined && !ctx.recordingPaths.has(item.recording)) {
      errors.push({ path: `items[${index}].recording`, message: `Item "${item.id}" lists recording "${item.recording}", which is not included in the build` });
    }
  });
  if (doc['requiresCitation'] === true) {
    items.forEach(({ index, item }) => {
      if (!item.citation) errors.push({ path: `items[${index}].citation`, message: `Item "${item.id}" has no source citation, and this manifest requires one` });
    });
  }

  if (errors.length > 0 || !itemsOk || !levelsOk) return { ok: false, errors };

  const manifest: LessonManifest = {
    id: doc['id'] as string,
    title: doc['title'] as string,
    description: doc['description'] as string,
    ...(doc['icon'] !== undefined ? { icon: doc['icon'] as IconId } : {}),
    ...(doc['doorArt'] !== undefined ? { doorArt: doc['doorArt'] as DoorArt } : {}),
    ...(doc['audience'] !== undefined ? { audience: doc['audience'] as string } : {}),
    ...(doc['route'] !== undefined ? { route: doc['route'] as string } : {}),
    ...(doc['infoSheet'] !== undefined ? { infoSheet: doc['infoSheet'] as string } : {}),
    ...(doc['cameraFreePath'] !== undefined ? { cameraFreePath: doc['cameraFreePath'] as boolean } : {}),
    ...(doc['hidden'] !== undefined ? { hidden: doc['hidden'] as boolean } : {}),
    order: doc['order'] as number,
    ...(doc['featured'] !== undefined ? { featured: doc['featured'] as boolean } : {}),
    landmarkers: doc['landmarkers'] as LandmarkerName[],
    ...(doc['normalisation'] !== undefined ? { normalisation: doc['normalisation'] as NormalisationMode } : {}),
    ...(rh !== undefined ? { requiredHands: rh as Side[] } : {}),
    ...(doc['requiresCitation'] !== undefined ? { requiresCitation: doc['requiresCitation'] as boolean } : {}),
    ...(doc['inputs'] !== undefined ? { inputs: doc['inputs'] as InputKind[] } : {}),
    ...(doc['penHand'] !== undefined ? { penHand: doc['penHand'] as Side } : {}),
    ...(doc['zones'] !== undefined ? { zones: copyZones(doc['zones'] as ZoneGuideSpec) } : {}),
    ...(doc['speechLanguages'] !== undefined ? { speechLanguages: doc['speechLanguages'] as SpeechLanguage[] } : {}),
    ...(doc['keys'] !== undefined ? { keys: [...(doc['keys'] as string[])] } : {}),
    ...(padResult.pad ? { pad: padResult.pad } : {}),
    ...(readoutResult.readout ? { readout: readoutResult.readout } : {}),
    ...(doc['coach'] !== undefined ? { coach: doc['coach'] as CoachSkinId } : {}),
    ...(doc['practiceTest'] !== undefined ? { practiceTest: doc['practiceTest'] as boolean } : {}),
    ...(doc['airOptIn'] !== undefined ? { airOptIn: doc['airOptIn'] as boolean } : {}),
    ...(doc['keyHints'] !== undefined ? { keyHints: (doc['keyHints'] as string[]).map((h) => h.trim()) } : {}),
    ...(doc['guideModes'] !== undefined ? { guideModes: { ...(doc['guideModes'] as Record<string, GuideMode>) } } : {}),
    ...(doc['stepNoun'] !== undefined ? { stepNoun: (doc['stepNoun'] as string).trim() } : {}),
    supportLevels: supportLevels as string[],
    ...(doc['initialSupport'] !== undefined ? { initialSupport: doc['initialSupport'] as string } : {}),
    ...(doc['demoSpeeds'] !== undefined ? { demoSpeeds: { ...(doc['demoSpeeds'] as Record<string, number>) } } : {}),
    ...(doc['lessonNotes'] !== undefined ? { lessonNotes: [...(doc['lessonNotes'] as string[])] } : {}),
    ...(doc['sources'] !== undefined ? { sources: copySources(doc['sources'] as readonly Record<string, string>[]) } : {}),
    ...(doc['noDemoText'] !== undefined ? { noDemoText: (doc['noDemoText'] as string).trim() } : {}),
    ...(doc['minimalChrome'] !== undefined ? { minimalChrome: doc['minimalChrome'] as boolean } : {}),
    items: items.map((x) => x.item),
    levels: levels.map((x) => x.level),
  };
  return { ok: true, manifest };
}

/** A validated `sources` list, with only the known fields of each entry, in the fixed order. The text is kept exactly as written. */
function copySources(list: readonly Record<string, string>[]): SourceEntry[] {
  return list.map((e) => {
    const out: Record<string, string> = {};
    for (const key of SOURCE_KEYS) if (e[key] !== undefined) out[key] = e[key] as string;
    return out as unknown as SourceEntry;
  });
}
