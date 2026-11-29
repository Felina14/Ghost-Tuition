// Ordered steps in the manifest (G1): parsing of `items[i].steps`, the rules that need the whole manifest,
// and the copy the printer uses. Generic: it names no App and no script.
import { GUIDE_MAX_ALTERNATIVES, GUIDE_MAX_POINTS, GUIDE_MAX_STROKES, MAX_ITEM_STEPS, STEP_NOUN_MAX_CHARS } from '../constants';
import type { GuideStroke, ItemStep, StepGuide, StepSlot } from '../types/lesson';
import type { SpeechLanguage } from '../types/transcript';
import { noteProblem, SPEECH_LANGUAGES, type ManifestError } from './validate';

type Obj = Record<string, unknown>;
const isObj = (v: unknown): v is Obj => typeof v === 'object' && v !== null && !Array.isArray(v);
const show = (v: unknown): string => {
  try {
    return JSON.stringify(v) ?? String(v);
  } catch {
    return String(v);
  }
};

export const STEP_SLOTS: readonly StepSlot[] = ['stroke', 'transcript', 'event'];
const STEP_KEYS = ['slot', 'label', 'prompt', 'language', 'accepts', 'commit', 'guide', 'alternatives'];

/** Validates a list of guide strokes (points in 0..1, a caption per stroke at most). Returns the strokes, or undefined with errors added. */
function parseStrokes(v: unknown, path: string, errors: ManifestError[]): GuideStroke[] | undefined {
  if (!Array.isArray(v) || v.length === 0) {
    errors.push({ path, message: 'strokes must be a non-empty list' });
    return undefined;
  }
  const before = errors.length;
  if (v.length > GUIDE_MAX_STROKES) errors.push({ path, message: `strokes must list at most ${GUIDE_MAX_STROKES} strokes, not ${v.length}` });
  const out: GuideStroke[] = [];
  v.forEach((s: unknown, i) => {
    const at = `${path}[${i}]`;
    if (!isObj(s)) {
      errors.push({ path: at, message: 'stroke must be an object with points' });
      return;
    }
    for (const key of Object.keys(s)) if (key !== 'points' && key !== 'says') errors.push({ path: `${at}.${key}`, message: `Unknown field "${key}"` });
    const pts = s['points'];
    const points: [number, number][] = [];
    if (!Array.isArray(pts) || pts.length < 2) errors.push({ path: `${at}.points`, message: 'points must list at least 2 points' });
    else {
      if (pts.length > GUIDE_MAX_POINTS) errors.push({ path: `${at}.points`, message: `points must list at most ${GUIDE_MAX_POINTS} points, not ${pts.length}` });
      pts.forEach((p: unknown, k) => {
        const ok = Array.isArray(p) && p.length === 2 && p.every((n) => typeof n === 'number' && Number.isFinite(n) && n >= 0 && n <= 1);
        if (!ok) errors.push({ path: `${at}.points[${k}]`, message: `A point must be [x, y] with both numbers from 0 to 1, not ${show(p)}` });
        else points.push([(p as number[])[0] as number, (p as number[])[1] as number]);
      });
    }
    if (s['says'] !== undefined) {
      const problem = noteProblem(s['says']);
      if (problem) errors.push({ path: `${at}.says`, message: `says ${problem}` });
    }
    out.push({ points, ...(typeof s['says'] === 'string' ? { says: s['says'] } : {}) });
  });
  return errors.length > before ? undefined : out;
}

/** Parses `items[i].steps`. Errors name the path. Cross-field rules that need the manifest are in `checkSteps`. */
export function parseSteps(v: unknown, path: string, errors: ManifestError[]): ItemStep[] | undefined {
  if (!Array.isArray(v) || v.length === 0) {
    errors.push({ path, message: 'steps must be a non-empty list' });
    return undefined;
  }
  const before = errors.length;
  if (v.length > MAX_ITEM_STEPS) errors.push({ path, message: `steps must list at most ${MAX_ITEM_STEPS} steps, not ${v.length}` });
  const out: ItemStep[] = [];
  v.forEach((raw: unknown, i) => {
    const at = `${path}[${i}]`;
    if (!isObj(raw)) {
      errors.push({ path: at, message: 'step must be an object' });
      return;
    }
    const start = errors.length;
    for (const key of Object.keys(raw)) if (!STEP_KEYS.includes(key)) errors.push({ path: `${at}.${key}`, message: `Unknown field "${key}"` });
    const slot = raw['slot'];
    if (!STEP_SLOTS.includes(slot as StepSlot)) errors.push({ path: `${at}.slot`, message: `Invalid slot ${show(slot)}. Use "stroke", "transcript" or "event"` });
    const label = noteProblem(raw['label']);
    if (label) errors.push({ path: `${at}.label`, message: `label ${label}` });
    if (raw['prompt'] !== undefined) {
      const problem = noteProblem(raw['prompt']);
      if (problem) errors.push({ path: `${at}.prompt`, message: `prompt ${problem}` });
    }
    const language = raw['language'];
    if (language !== undefined) {
      if (!(SPEECH_LANGUAGES as readonly unknown[]).includes(language)) errors.push({ path: `${at}.language`, message: `Invalid language ${show(language)}. Use one of: ${SPEECH_LANGUAGES.join(', ')}` });
      else if (slot !== 'transcript') errors.push({ path: `${at}.language`, message: 'language belongs to a transcript step' });
    }
    let accepts: StepSlot[] | undefined;
    if (raw['accepts'] !== undefined) {
      const list = raw['accepts'];
      if (!Array.isArray(list) || list.length === 0) errors.push({ path: `${at}.accepts`, message: 'accepts must be a non-empty list of slots' });
      else {
        const seen = new Set<unknown>();
        list.forEach((a: unknown, k) => {
          if (!STEP_SLOTS.includes(a as StepSlot)) errors.push({ path: `${at}.accepts[${k}]`, message: `Invalid slot ${show(a)}. Use "stroke", "transcript" or "event"` });
          else if (a === slot) errors.push({ path: `${at}.accepts[${k}]`, message: 'accepts lists other slots than the slot of the step itself' });
          else if (seen.has(a)) errors.push({ path: `${at}.accepts[${k}]`, message: `Duplicate slot ${show(a)}` });
          seen.add(a);
        });
        accepts = list as StepSlot[];
      }
    }
    if (raw['commit'] !== undefined && typeof raw['commit'] !== 'boolean') errors.push({ path: `${at}.commit`, message: `commit must be true or false, not ${show(raw['commit'])}` });
    let guide: StepGuide | undefined;
    if (raw['guide'] !== undefined) {
      if (slot !== 'stroke') errors.push({ path: `${at}.guide`, message: 'guide belongs to a stroke step' });
      else if (!isObj(raw['guide'])) errors.push({ path: `${at}.guide`, message: 'guide must be an object with strokes' });
      else {
        for (const key of Object.keys(raw['guide'])) if (key !== 'strokes') errors.push({ path: `${at}.guide.${key}`, message: `Unknown field "${key}"` });
        const strokes = parseStrokes(raw['guide']['strokes'], `${at}.guide.strokes`, errors);
        if (strokes) guide = { strokes };
      }
    }
    let alternatives: GuideStroke[][] | undefined;
    if (raw['alternatives'] !== undefined) {
      const alts = raw['alternatives'];
      if (slot !== 'stroke') errors.push({ path: `${at}.alternatives`, message: 'alternatives belong to a stroke step' });
      else if (raw['guide'] === undefined) errors.push({ path: `${at}.alternatives`, message: 'alternatives need a guide' });
      else if (!Array.isArray(alts) || alts.length === 0) errors.push({ path: `${at}.alternatives`, message: 'alternatives must be a non-empty list of stroke lists' });
      else {
        if (alts.length > GUIDE_MAX_ALTERNATIVES) errors.push({ path: `${at}.alternatives`, message: `alternatives must list at most ${GUIDE_MAX_ALTERNATIVES} stroke lists, not ${alts.length}` });
        const parsed: GuideStroke[][] = [];
        alts.forEach((a: unknown, k) => {
          const strokes = parseStrokes(a, `${at}.alternatives[${k}]`, errors);
          if (strokes) parsed.push(strokes);
        });
        if (parsed.length === alts.length) alternatives = parsed;
      }
    }
    if (errors.length > start) return;
    out.push({
      slot: slot as StepSlot,
      label: raw['label'] as string,
      ...(raw['prompt'] !== undefined ? { prompt: raw['prompt'] as string } : {}),
      ...(language !== undefined ? { language: language as SpeechLanguage } : {}),
      ...(accepts ? { accepts: [...accepts] } : {}),
      ...(raw['commit'] !== undefined ? { commit: raw['commit'] as boolean } : {}),
      ...(guide ? { guide } : {}),
      ...(alternatives ? { alternatives } : {}),
    });
  });
  return errors.length > before ? undefined : out;
}

/**
 * The rules that need the whole manifest: a stroke step needs the `touch` or `air` input; a transcript step needs `voice` (spoken) or
 * `touch` or `air` (the typed answer); a step `language` must be one the manifest lists; and when there is a transcript step there is exactly one,
 * and it is the last.
 */
export function checkSteps(steps: readonly ItemStep[], path: string, inputs: unknown, speechLanguages: unknown, source: { readonly keys?: unknown; readonly landmarkers?: unknown } = {}): ManifestError[] {
  const errors: ManifestError[] = [];
  const has = (k: string): boolean => Array.isArray(inputs) && inputs.includes(k);
  const hasKeys = Array.isArray(source.keys) && source.keys.length > 0;
  const hasLandmarker = Array.isArray(source.landmarkers) && source.landmarkers.length > 0;
  /** The problem with a step waiting on `slot`, or null. */
  const slotProblem = (slot: StepSlot): string | null => {
    if (slot === 'stroke' && !(has('touch') || has('air'))) return 'A stroke step needs the touch or air input';
    if (slot === 'transcript' && !(has('voice') || has('touch') || has('air'))) return 'A transcript step needs the voice input, or touch or air for the typed answer';
    if (slot === 'event' && !(hasKeys || hasLandmarker)) return 'An event step needs an Interpreter input: declare `keys` or a landmarker';
    return null;
  };
  steps.forEach((step, i) => {
    const at = `${path}[${i}]`;
    const own = slotProblem(step.slot);
    if (own) errors.push({ path: `${at}.slot`, message: own });
    (step.accepts ?? []).forEach((a, k) => {
      const problem = slotProblem(a);
      if (problem) errors.push({ path: `${at}.accepts[${k}]`, message: problem });
    });
    if (step.language !== undefined && !(Array.isArray(speechLanguages) && speechLanguages.includes(step.language))) {
      errors.push({ path: `${at}.language`, message: `Language ${step.language} is not in the speechLanguages of the manifest` });
    }
  });
  const transcripts = steps.map((s, i) => (s.slot === 'transcript' ? i : -1)).filter((i) => i >= 0);
  if (transcripts.length > 0 && !(transcripts.length === 1 && transcripts[0] === steps.length - 1)) {
    errors.push({ path, message: 'steps must end with exactly one transcript step when they have one' });
  }
  return errors;
}

/** The problem with a `stepNoun`, or null. */
export function stepNounProblem(v: unknown): string | null {
  if (typeof v !== 'string' || v.trim().length === 0) return 'must be a non-empty string';
  if (Array.from(v.trim()).length > STEP_NOUN_MAX_CHARS) return `must be at most ${STEP_NOUN_MAX_CHARS} characters`;
  return null;
}

/** A copy of the step for the printer, in the fixed key order. */
export function printStep(s: ItemStep): unknown {
  const stroke = (g: GuideStroke): unknown => ({ points: g.points.map(([x, y]) => [x, y]), ...(g.says !== undefined ? { says: g.says } : {}) });
  return {
    slot: s.slot,
    label: s.label,
    ...(s.prompt !== undefined ? { prompt: s.prompt } : {}),
    ...(s.language !== undefined ? { language: s.language } : {}),
    ...(s.accepts ? { accepts: [...s.accepts] } : {}),
    ...(s.commit !== undefined ? { commit: s.commit } : {}),
    ...(s.guide ? { guide: { strokes: s.guide.strokes.map(stroke) } } : {}),
    ...(s.alternatives ? { alternatives: s.alternatives.map((a) => a.map(stroke)) } : {}),
  };
}
