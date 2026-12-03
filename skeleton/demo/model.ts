// What the "Bones shows you" panel shows for an item (first-run-fixes, design.md "Demonstration model"). Pure and generic: it names no App. It is output only: a
// demonstration never decides whether anything is correct.
import { readBoard } from '../board/read';
import type { BoardState } from '../board/types';
import { MAX_DEMO_STEPS, NOTE_MAX_CHARS } from '../constants';
import { jsonCopy } from '../interpreter/validate';
import { diagnostic } from '../diagnostic';
import type { CoachSkinId } from '../types/coach';
import type { JsonValue } from '../types/judging';
import type { Item, LessonManifest } from '../types/lesson';

/** One thing the demonstration panel can draw for a step. */
export type DemoVisual =
  | { readonly kind: 'board'; readonly board: BoardState };

/**
 * One step of a generated demonstration: a plain caption and, optionally, one visual (true-skeleton design.md, "The three generic hooks"). The visual is
 * opaque JSON: the Skeleton passes it on to the App that drew it and never reads it to judge anything.
 */
export interface DemoStep {
  readonly caption: string;
  readonly visual?: JsonValue;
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

const chars = (s: string): number => Array.from(s.trim()).length;
const isObj = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null && !Array.isArray(v);

function captionProblem(v: unknown): string | null {
  if (typeof v !== 'string' || v.trim().length === 0) return 'a caption must be a non-blank string';
  if (chars(v) > NOTE_MAX_CHARS) return `a caption must be at most ${NOTE_MAX_CHARS} characters, not ${chars(v)}`;
  return null;
}

/** The board of a step's visual, when the visual is a valid `{ kind: 'board', board }`; null for anything else. Pure. Only the drawing reads it. */
export function boardVisual(v: JsonValue | undefined): BoardState | null {
  return isObj(v) && v['kind'] === 'board' ? readBoard(v['board']) : null;
}

/** A step list an App's hook gave, checked: 1 to `MAX_DEMO_STEPS` steps, non-blank captions, and visuals that are plain JSON. Returns a copy or the first problem. */
export function validateDemoSteps(value: unknown): { readonly ok: true; readonly steps: readonly DemoStep[] } | { readonly ok: false; readonly reason: string } {
  if (!Array.isArray(value)) return { ok: false, reason: 'steps must be a list' };
  if (value.length === 0) return { ok: false, reason: 'steps must not be empty' };
  if (value.length > MAX_DEMO_STEPS) return { ok: false, reason: `steps must be at most ${MAX_DEMO_STEPS}, not ${value.length}` };
  const out: DemoStep[] = [];
  for (const [i, s] of value.entries()) {
    if (!isObj(s)) return { ok: false, reason: `step ${i}: a step must be an object` };
    const c = captionProblem(s['caption']);
    if (c) return { ok: false, reason: `step ${i}: ${c}` };
    // The visual is opaque to the Skeleton (true-skeleton 3.3): it only has to be plain JSON, so it can be passed on unchanged.
    const visual = s['visual'] === undefined ? undefined : jsonCopy(s['visual']);
    if (s['visual'] !== undefined && visual === undefined) return { ok: false, reason: `step ${i}: a visual must be plain JSON` };
    out.push({ caption: (s['caption'] as string).trim(), ...(visual !== undefined ? { visual } : {}) });
  }
  return { ok: true, steps: out };
}

/** The steps that the item's own data gives with no App hook: its `demo` text. Empty when it has none. */
export function derivedSteps(item: Item): readonly DemoStep[] {
  if (item.demo !== undefined && item.demo.length > 0) return item.demo.map((caption) => ({ caption }));
  return [];
}

/** What the panel says when an item has no demonstration at all, unless the App words it itself (`noDemoText`). */
export function placeholderText(manifest: Pick<LessonManifest, 'noDemoText'>, coachName: string, coachId?: CoachSkinId): string {
  if (manifest.noDemoText !== undefined && manifest.noDemoText.trim().length > 0) return manifest.noDemoText.trim();
  const who = coachId === 'ghost' ? 'The ghost' : coachName;
  return `${who} hasn't learned this one yet`;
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
