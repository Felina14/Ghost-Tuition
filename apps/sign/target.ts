// The one place that reads an Item's `target` (design.md "Types", Req 4.1, 5.1, 11.1). It returns a validated target, or `null` for any invalid
// shape, so a malformed manifest becomes `uncertain` and never a verdict. Pure apart from one diagnostic naming the App and the item.
import { diagnostic, framesOfRecording } from '../../skeleton/index';
import type { Item, JsonObject, JsonValue, Recording } from '../../skeleton/index';
import { phraseOf, SYNONYMS } from './glosses';
import { SIGN_STATUSES, ZONES, type AnswerTarget, type HandUse, type SignFeatures, type SignStatus, type SignTarget, type Take, type Zone } from './types';

const APP_ID = 'sign';

const KEYS = ['kind', 'status', 'hands', 'touches', 'variant', 'features', 'reviewedBy', 'volunteerCaption'];
const ASK_KEYS = ['kind', 'sign'];

const isObj = (v: JsonValue | undefined): v is JsonObject => typeof v === 'object' && v !== null && !Array.isArray(v);
const nonEmpty = (v: JsonValue | undefined): v is string => typeof v === 'string' && v.trim().length > 0;
const onlyKeys = (o: JsonObject, allowed: readonly string[]): boolean => Object.keys(o).every((k) => allowed.includes(k));

/** The features a person confirmed. Any unknown key, wrong type or empty text is invalid: a typo must never silently drop a check. */
function readFeatures(v: JsonValue | undefined): SignFeatures | null {
  if (!isObj(v) || !onlyKeys(v, ['location', 'handshape', 'movement', 'face'])) return null;
  const out: { location?: { zone: Zone }; handshape?: { say?: string }; movement?: { say?: string }; face?: { indices: readonly number[]; say: string } } = {};
  const loc = v['location'];
  if (loc !== undefined) {
    if (!isObj(loc) || !onlyKeys(loc, ['zone']) || !(ZONES as readonly JsonValue[]).includes(loc['zone'] as JsonValue)) return null;
    out.location = { zone: loc['zone'] as Zone };
  }
  for (const name of ['handshape', 'movement'] as const) {
    const f = v[name];
    if (f === undefined) continue;
    if (!isObj(f) || !onlyKeys(f, ['say']) || (f['say'] !== undefined && !nonEmpty(f['say']))) return null;
    out[name] = f['say'] !== undefined ? { say: f['say'] as string } : {};
  }
  const face = v['face'];
  if (face !== undefined) {
    if (!isObj(face) || !onlyKeys(face, ['indices', 'say']) || !nonEmpty(face['say'])) return null;
    const idx = face['indices'];
    if (!Array.isArray(idx) || idx.length === 0 || !idx.every((n) => typeof n === 'number' && Number.isInteger(n) && n >= 0)) return null;
    out.face = { indices: [...(idx as number[])], say: face['say'] as string };
  }
  return out;
}

interface SignFields {
  readonly status: SignStatus;
  readonly hands: HandUse;
  readonly touches: boolean;
  readonly features: SignFeatures;
}

/** The fields of a `sign` target, or null. */
function readSignFields(t: JsonObject | undefined): SignFields | null {
  if (!isObj(t) || !onlyKeys(t, KEYS) || t['kind'] !== 'sign') return null;
  const status = t['status'];
  if (!(SIGN_STATUSES as readonly JsonValue[]).includes(status as JsonValue)) return null;
  if (t['hands'] !== 'one' && t['hands'] !== 'two') return null;
  if (typeof t['touches'] !== 'boolean') return null;
  if (typeof t['variant'] !== 'string') return null;
  if (t['reviewedBy'] !== undefined && !nonEmpty(t['reviewedBy'])) return null;
  if (t['volunteerCaption'] !== undefined && !nonEmpty(t['volunteerCaption'])) return null;
  const features = readFeatures(t['features']);
  if (!features) return null;
  return { status: status as SignStatus, hands: t['hands'], touches: t['touches'], features };
}

/** The takes as the Checker sees them, sorted by id (the manifest path). Without a path for each take, positions name them, so the order is still fixed. */
function takesOf(item: Item, takes: readonly Recording[], paths: readonly string[]): readonly Take[] {
  const named = paths.length === takes.length;
  return takes
    .map((r, i): Take => ({ id: named ? (paths[i] as string) : `${item.id}#${String(i).padStart(2, '0')}`, frames: framesOfRecording(r) }))
    .sort((a, b) => (a.id < b.id ? -1 : a.id > b.id ? 1 : 0));
}

/**
 * Reads a sign or question Item as a SignTarget. A `sign` Item holds its own features; an `ask` Item names a sign by `target.sign` and takes that sign's
 * features, status, hands and gloss from `items` (the manifest's items), and judges against its own takes (the same files as the sign's, Decision 7).
 * Returns null, with one diagnostic, for any invalid shape, an unknown sign or a question about a question.
 */
export function readTarget(item: Item | null | undefined, takes: readonly Recording[], paths: readonly string[], items: readonly Item[]): SignTarget | null {
  const bad = (why: string): null => {
    diagnostic('checker', APP_ID, `item "${item?.id ?? ''}" has an invalid target: ${why}`);
    return null;
  };
  if (!item) return bad('no item');
  const t = item.target;
  if (isObj(t) && t['kind'] === 'ask') {
    if (!onlyKeys(t, ASK_KEYS) || !nonEmpty(t['sign'])) return bad('a question needs only kind and sign');
    const source = items.find((i) => i.id === t['sign']);
    const fields = readSignFields(source?.target);
    if (!source || !fields) return bad(`"${String(t['sign'])}" is not a sign of this lesson`);
    return { sign: source.id, gloss: phraseOf(source.label), ...fields, takes: takesOf(item, takes, paths) };
  }
  const fields = readSignFields(t);
  if (!fields) return bad('not a valid sign target');
  return { sign: item.id, gloss: phraseOf(item.label), ...fields, takes: takesOf(item, takes, paths) };
}

/** The frame Checker's `targetFor`, bound to the manifest's items. */
export function signTarget(items: readonly Item[]): (item: Item, takes: readonly Recording[], paths: readonly string[]) => SignTarget | null {
  return (item, takes, paths) => readTarget(item, takes, paths, items);
}

/** The phrases that name each sign of the vocabulary: its gloss and its synonyms. */
export function answersOf(items: readonly Item[]): Readonly<Record<string, readonly string[]>> {
  const out: Record<string, readonly string[]> = {};
  for (const i of items) {
    if (isObj(i.target) && i.target['kind'] === 'sign') out[i.id] = [phraseOf(i.label), ...(SYNONYMS[i.id] ?? []).map(phraseOf)];
  }
  return out;
}

/**
 * The transcript Checker's `targetFor`, bound to the manifest's items. A question names its sign in `target.sign`; a sign Item answers for itself.
 * Returns null, with one diagnostic, when the Item names no sign of the lesson.
 */
export function answerTarget(items: readonly Item[]): (item: Item) => AnswerTarget | null {
  const answers = answersOf(items);
  return (item) => {
    const t = item.target;
    const sign = isObj(t) ? (t['kind'] === 'ask' ? t['sign'] : t['kind'] === 'sign' ? item.id : undefined) : undefined;
    if (typeof sign !== 'string' || answers[sign] === undefined) {
      diagnostic('checker', APP_ID, `item "${item.id}" names no sign to answer`);
      return null;
    }
    return { sign, answers };
  };
}
