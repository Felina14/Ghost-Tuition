// Which items of an App look too alike? (the several-takes additions, K4). The pure part of the Author_Mode view: it loads the takes of every item from the
// bundled recordings, compares them with `takeDistances` on the parts the App names, and lists the pairs under the threshold the App gives. Advice only:
// nothing here changes a lesson, a Checker or a manifest.
import { UNCERTAIN_MARGIN } from '../constants';
import type { PartSpec } from '../checker/landmarks';
import { takeDistances } from '../checker/takes';
import { framesOfRecording } from '../recorder/frames';
import { loadTakes } from '../shell/takes';
import type { Item, LessonManifest } from '../types/lesson';

/** What an App registers to use the confusion view. */
export interface ConfusionConfig {
  /** The landmarks two takes are compared on. */
  readonly parts: readonly PartSpec[];
  /** A pair whose closest takes are at or below this distance is too alike. */
  readonly threshold: number;
  /** Items with fewer takes than this are listed and not compared. Defaults to 1. */
  readonly minTakes?: number;
}

export type ConfusionSeverity = 'too-alike' | 'close';

export interface ConfusionRow {
  /** `a` sorts before `b` by item id. */
  readonly a: string;
  readonly b: string;
  readonly takeA: string;
  readonly takeB: string;
  readonly distance: number;
  /** `too-alike`: at or below the threshold. `close`: above it but within UNCERTAIN_MARGIN. */
  readonly severity: ConfusionSeverity;
}

export interface ConfusionView {
  readonly rows: readonly ConfusionRow[];
  /** Items with too few takes to compare, sorted by id. */
  readonly notEnoughTakes: readonly string[];
  /** Pairs of items compared. */
  readonly compared: number;
}

/** The words for a row, so that the severity is text and not colour (the view adds an icon and its own wording). */
export const SEVERITY_TEXT: Readonly<Record<ConfusionSeverity, string>> = { 'too-alike': 'Too alike', close: 'Close' };

const byId = (a: string, b: string): number => (a < b ? -1 : a > b ? 1 : 0);

/** The items of an App that carry takes (`recordings`, or a single `recording`). */
const takeItems = (items: readonly Item[]): readonly Item[] => items.filter((i) => i.recording !== undefined || i.recordings !== undefined);

/**
 * The confusion view for an App. `texts` is the bundled recordings, keyed by full path. A take that does not load is left out, with the diagnostic of `loadTakes`.
 * Rows are sorted by distance and then by the two ids; each pair of items appears once; an item never pairs with itself.
 */
export function confusionView(appId: string, appPath: string, manifest: LessonManifest, texts: Readonly<Record<string, string>>, config: ConfusionConfig): ConfusionView {
  const min = config.minTakes ?? 1;
  const groups = takeItems(manifest.items).map((item) => {
    const { takes, index } = loadTakes(appId, appPath, item, texts);
    const paths = item.recording !== undefined ? [item.recording] : (item.recordings ?? []);
    return { id: item.id, takes: takes.map((r, i) => ({ key: paths[index[i] as number] as string, frames: framesOfRecording(r) })) };
  });
  const eligible = groups.filter((g) => g.takes.length >= min);
  const matrix = takeDistances(eligible, { parts: config.parts });
  const best = new Map<string, ConfusionRow>();
  for (const c of matrix.cross) {
    if (c.distance > config.threshold + UNCERTAIN_MARGIN) continue;
    const key = `${c.a}\u0000${c.b}`;
    const cur = best.get(key);
    if (cur === undefined || c.distance < cur.distance) best.set(key, { a: c.a, b: c.b, takeA: c.takeA, takeB: c.takeB, distance: c.distance, severity: c.distance <= config.threshold ? 'too-alike' : 'close' });
  }
  return {
    rows: [...best.values()].sort((x, y) => x.distance - y.distance || byId(x.a, y.a) || byId(x.b, y.b)),
    notEnoughTakes: groups.filter((g) => g.takes.length < min).map((g) => g.id).sort(byId),
    compared: eligible.length < 2 ? 0 : (eligible.length * (eligible.length - 1)) / 2,
  };
}
