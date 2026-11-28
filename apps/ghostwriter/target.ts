// Reads and validates an Item's data (design.md "Data Models", Req 3). `null` is returned for any invalid shape; nothing here throws.
// The Item's `steps` field is added to the Skeleton's Item type by task 6 (G1), so it is read from `unknown` here.
import { MAX_TEMPLATE_STROKES, STROKE_MIN_LENGTH, TEMPLATE_MIN_POINTS } from './constants';
import { directionClass, normaliseTemplate, pathLength } from './templates';
import type { Cells, Item, Point, SayTarget, SpeechLanguage, StrokeStep, Template, TemplateStroke } from './types';

const SPEECH_LANGUAGES: readonly SpeechLanguage[] = ['en-IN', 'en-US', 'ta-IN', 'hi-IN'];

type Obj = { readonly [key: string]: unknown };

const isObj = (v: unknown): v is Obj => typeof v === 'object' && v !== null && !Array.isArray(v);
const isStr = (v: unknown): v is string => typeof v === 'string' && v.trim().length > 0;
const unit = (v: unknown): v is number => typeof v === 'number' && Number.isFinite(v) && v >= 0 && v <= 1;

/** The raw `steps` array of an Item, or null. */
function rawSteps(item: Item): readonly unknown[] | null {
  const steps = (item as unknown as Obj).steps;
  return Array.isArray(steps) ? steps : null;
}

/** One authored stroke list (`guide.strokes`, or one alternative) as a Template, not yet normalised. Null when invalid (Req 3.4). */
function parseStrokes(raw: unknown): Template | null {
  if (!Array.isArray(raw) || raw.length < 1 || raw.length > MAX_TEMPLATE_STROKES) return null;
  const strokes: TemplateStroke[] = [];
  for (const s of raw) {
    if (!isObj(s) || !Array.isArray(s.points) || s.points.length < TEMPLATE_MIN_POINTS) return null;
    const points: Point[] = [];
    for (const p of s.points) {
      if (!Array.isArray(p) || p.length !== 2 || !unit(p[0]) || !unit(p[1])) return null;
      points.push([p[0], p[1]]);
    }
    if (s.says !== undefined && typeof s.says !== 'string') return null;
    strokes.push(typeof s.says === 'string' ? { points, says: s.says } : { points });
  }
  return strokes;
}

/** A normalised Template whose every stroke is long enough and has a direction that is symmetric or clear (never `weak`). Null otherwise. */
function checkedTemplate(raw: unknown): Template | null {
  const parsed = parseStrokes(raw);
  if (parsed === null) return null;
  const normalised = normaliseTemplate(parsed);
  if (normalised === null) return null;
  for (const s of normalised) {
    if (pathLength(s.points) < STROKE_MIN_LENGTH) return null;
    if (directionClass(s.points) === 'weak') return null;
  }
  return normalised;
}

/** Validates one step as a stroke step: its label and its normalised Templates, the primary first, then the alternatives. */
function parseStrokeStep(raw: unknown): StrokeStep | null {
  if (!isObj(raw) || raw.slot !== 'stroke' || !isStr(raw.label)) return null;
  if (!isObj(raw.guide)) return null;
  const primary = checkedTemplate(raw.guide.strokes);
  if (primary === null) return null;
  const templates: Template[] = [primary];
  if (raw.alternatives !== undefined) {
    if (!Array.isArray(raw.alternatives)) return null;
    for (const alt of raw.alternatives) {
      const t = checkedTemplate(alt);
      if (t === null) return null;
      templates.push(t);
    }
  }
  return { label: raw.label, templates };
}

/** The validated stroke step at `index`, or null when it is missing, not a stroke step, or invalid. */
export function readStrokeStep(item: Item, index: number): StrokeStep | null {
  try {
    const steps = rawSteps(item);
    if (steps === null || !Number.isInteger(index) || index < 0 || index >= steps.length) return null;
    return parseStrokeStep(steps[index]);
  } catch {
    return null;
  }
}

/** The Say_Target of an Item: `target.say` with a Speech_Language and at least one non-empty accepted form. Null when invalid. */
export function readSay(item: Item): SayTarget | null {
  try {
    const target = item.target as unknown;
    if (!isObj(target) || !isObj(target.say)) return null;
    const { language, forms } = target.say;
    if (typeof language !== 'string' || !SPEECH_LANGUAGES.includes(language as SpeechLanguage)) return null;
    if (!Array.isArray(forms) || forms.length === 0 || !forms.every(isStr)) return null;
    return { forms: [...(forms as string[])], language: language as SpeechLanguage };
  } catch {
    return null;
  }
}

/**
 * All of an Item's data: the stroke steps (then exactly one transcript step at the end), `target.glyphs` equal to the stroke steps' labels,
 * and the Say_Target. Null for any invalid shape.
 */
export function readCells(item: Item): Cells | null {
  try {
    const steps = rawSteps(item);
    const say = readSay(item);
    if (steps === null || say === null || steps.length < 2) return null;
    const last = steps[steps.length - 1];
    if (!isObj(last) || last.slot !== 'transcript') return null;
    const strokeSteps: StrokeStep[] = [];
    for (const raw of steps.slice(0, -1)) {
      const step = parseStrokeStep(raw);
      if (step === null) return null;
      strokeSteps.push(step);
    }
    const glyphs = (item.target as unknown as Obj | undefined)?.glyphs;
    if (!Array.isArray(glyphs) || glyphs.length !== strokeSteps.length) return null;
    if (!glyphs.every((g, i) => g === (strokeSteps[i] as StrokeStep).label)) return null;
    return { glyphs: strokeSteps.map((s) => s.label), steps: strokeSteps, say };
  } catch {
    return null;
  }
}
