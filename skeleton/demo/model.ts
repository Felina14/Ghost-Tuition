// What the "Bones shows you" panel shows for an item (first-run-fixes, design.md "Demonstration model"). Pure and generic: it names no App. It is output only: a
// demonstration never decides whether anything is correct.
import { readBoard } from '../board/read';
import type { BoardState } from '../board/types';
import { MAX_DEMO_STEPS, NOTE_MAX_CHARS } from '../constants';
import { diagnostic } from '../diagnostic';
import type { CoachSkinId } from '../types/coach';
import type { GuideStroke, Item, ItemIllustration, LessonManifest } from '../types/lesson';

/** One thing the demonstration panel can draw for a step. */
export type DemoVisual =
  | { readonly kind: 'board'; readonly board: BoardState }
  | { readonly kind: 'strokes'; readonly strokes: readonly GuideStroke[]; readonly drawn: number }
  | { readonly kind: 'dots'; readonly on: readonly (1 | 2 | 3 | 4 | 5 | 6)[] }
  | { readonly kind: 'illustration'; readonly illustration: ItemIllustration };

/** One step of a generated demonstration: a plain caption and, optionally, one visual. */
export interface DemoStep {
  readonly caption: string;
  readonly visual?: DemoVisual;
}

/** What the "Bones shows you" panel shows for an item. */
export type Demonstration =
  | { readonly kind: 'recording' }
  | { readonly kind: 'generated'; readonly steps: readonly DemoStep[] }
  | { readonly kind: 'placeholder'; readonly text: string };

export interface DemonstrationInput {
  readonly item: Item;
  readonly manifest: LessonManifest;
  /** The coach's display name ("Bones", "Ghost"). */
  readonly coachName: string;
  /** The coach skin. With the ghost skin the placeholder reads "The ghost hasn't learned…". Absent: the display name is used as it is. */
  readonly coachId?: CoachSkinId;
  /** True when a recording of the item loaded. */
  readonly recordingLoaded: boolean;
  /** The App's optional hook that builds steps from lesson data. */
  readonly hook?: (item: Item) => readonly DemoStep[] | null;
  /** Names the App in a diagnostic. Defaults to the manifest id. */
  readonly appId?: string;
}

const DOTS: readonly number[] = [1, 2, 3, 4, 5, 6];
const chars = (s: string): number => Array.from(s.trim()).length;
const isObj = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null && !Array.isArray(v);

function captionProblem(v: unknown): string | null {
  if (typeof v !== 'string' || v.trim().length === 0) return 'a caption must be a non-blank string';
  if (chars(v) > NOTE_MAX_CHARS) return `a caption must be at most ${NOTE_MAX_CHARS} characters, not ${chars(v)}`;
  return null;
}

function visualProblem(v: unknown): string | null {
  if (!isObj(v)) return 'a visual must be an object';
  switch (v['kind']) {
    case 'board':
      return readBoard(v['board']) === null ? 'the board is not valid' : null;
    case 'strokes': {
      const strokes = v['strokes'];
      if (!Array.isArray(strokes) || strokes.length === 0) return 'strokes must be a non-empty list';
      for (const s of strokes) {
        if (!isObj(s) || !Array.isArray(s['points']) || s['points'].length === 0) return 'every stroke needs points';
        for (const p of s['points'] as unknown[]) {
          if (!(Array.isArray(p) && p.length === 2 && p.every((n) => typeof n === 'number' && Number.isFinite(n)))) return 'every point must be [x, y] with finite numbers';
        }
        if (s['says'] !== undefined && captionProblem(s['says']) !== null) return 'a stroke caption must be non-blank text';
      }
      const drawn = v['drawn'];
      if (!(typeof drawn === 'number' && Number.isInteger(drawn) && drawn >= 0 && drawn <= strokes.length)) return 'drawn must be a whole number from 0 to the number of strokes';
      return null;
    }
    case 'dots': {
      const on = v['on'];
      if (!Array.isArray(on) || !on.every((d) => typeof d === 'number' && DOTS.includes(d))) return 'dots must be numbers from 1 to 6';
      if (new Set(on).size !== on.length) return 'dots must not repeat';
      return null;
    }
    case 'illustration':
      return isObj(v['illustration']) && typeof v['illustration']['caption'] === 'string' && Array.isArray(v['illustration']['shapes']) ? null : 'the illustration is not valid';
    default:
      return 'a visual must be a board, strokes, dots or an illustration';
  }
}

/** A step list an App's hook gave, checked: 1 to `MAX_DEMO_STEPS` steps, non-blank captions, and visuals the Skeleton can draw. Returns a copy or the first problem. */
export function validateDemoSteps(value: unknown): { readonly ok: true; readonly steps: readonly DemoStep[] } | { readonly ok: false; readonly reason: string } {
  if (!Array.isArray(value)) return { ok: false, reason: 'steps must be a list' };
  if (value.length === 0) return { ok: false, reason: 'steps must not be empty' };
  if (value.length > MAX_DEMO_STEPS) return { ok: false, reason: `steps must be at most ${MAX_DEMO_STEPS}, not ${value.length}` };
  const out: DemoStep[] = [];
  for (const [i, s] of value.entries()) {
    if (!isObj(s)) return { ok: false, reason: `step ${i}: a step must be an object` };
    const c = captionProblem(s['caption']);
    if (c) return { ok: false, reason: `step ${i}: ${c}` };
    if (s['visual'] !== undefined) {
      const v = visualProblem(s['visual']);
      if (v) return { ok: false, reason: `step ${i}: ${v}` };
    }
    out.push({ caption: (s['caption'] as string).trim(), ...(s['visual'] !== undefined ? { visual: s['visual'] as DemoVisual } : {}) });
  }
  return { ok: true, steps: out };
}

/** The steps that the item's own data gives with no App hook: the strokes of its guided steps, else its `demo` text, else the caption of its illustration. Empty when it has none. */
export function derivedSteps(item: Item): readonly DemoStep[] {
  const guided = (item.steps ?? []).filter((s) => s.guide !== undefined && s.guide.strokes.length > 0);
  if (guided.length > 0) {
    return guided.map((s) => ({ caption: (s.prompt ?? s.label).trim() || s.label, visual: { kind: 'strokes' as const, strokes: s.guide!.strokes.map((st) => ({ points: st.points, ...(st.says !== undefined ? { says: st.says } : {}) })), drawn: s.guide!.strokes.length } }));
  }
  if (item.demo !== undefined && item.demo.length > 0) return item.demo.map((caption) => ({ caption }));
  // The picture itself is already drawn in the panel (with its result marks), so this step carries its caption only.
  if (item.illustration !== undefined) return [{ caption: item.illustration.caption }];
  return [];
}

/** What the panel says when an item has no demonstration at all, unless the App words it itself (`noDemoText`). */
export function placeholderText(manifest: Pick<LessonManifest, 'noDemoText'>, coachName: string, coachId?: CoachSkinId): string {
  if (manifest.noDemoText !== undefined && manifest.noDemoText.trim().length > 0) return manifest.noDemoText.trim();
  const who = coachId === 'ghost' ? 'The ghost' : coachName;
  return `${who} hasn't learned this one yet - record it in Author Mode`;
}

/**
 * What to show for an item: its recording when one loaded; else the steps the App's hook builds from lesson data; else the steps the item's own data gives; else
 * the coach with a placeholder. The hook runs inside try/catch: a throw, an empty list or an invalid list falls through and is reported once through `diagnostic`,
 * naming the App (`null` means "nothing to add for this item" and is not reported).
 */
export function demonstrationFor(input: DemonstrationInput): Demonstration {
  if (input.recordingLoaded) return { kind: 'recording' };
  const appId = input.appId ?? input.manifest.id;
  if (input.hook) {
    let value: unknown;
    let threw = false;
    try {
      value = input.hook(input.item);
    } catch (error) {
      threw = true;
      diagnostic('demonstrate', appId, `threw for item "${input.item.id}": ${error instanceof Error ? error.message : String(error)}`);
    }
    if (!threw && value !== null && value !== undefined) {
      const checked = validateDemoSteps(value);
      if (checked.ok) return { kind: 'generated', steps: checked.steps };
      diagnostic('demonstrate', appId, `gave no usable steps for item "${input.item.id}": ${checked.reason}`);
    }
  }
  const derived = derivedSteps(input.item);
  if (derived.length > 0) {
    const checked = validateDemoSteps(derived);
    if (checked.ok) return { kind: 'generated', steps: checked.steps };
  }
  return { kind: 'placeholder', text: placeholderText(input.manifest, input.coachName, input.coachId) };
}
