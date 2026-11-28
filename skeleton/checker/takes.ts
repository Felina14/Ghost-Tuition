// Several reference recordings (takes) of one item (the several-takes additions, K2 and K4). Generic: the skeleton knows "take" and "group",
// never an App or a sign. Both helpers are pure and depend only on `compareSequence`.
import type { NormalisedFrame } from '../types/frame';
import { compareSequence, type SequenceComparison, type SequenceConfig } from './sequence';

/** One reference recording. `key` is a stable name (for example its file path) that breaks ties and makes results independent of list order. */
export interface TakeInput {
  readonly key: string;
  readonly frames: readonly NormalisedFrame[];
}

export interface TakeDistance {
  readonly key: string;
  /** The sequence distance, or null when no distance was computed (too short, missing landmarks, timing, unseen). */
  readonly distance: number | null;
}

export interface ClosestTakeResult {
  /** The take with the smallest distance, or null when no take gave a distance. */
  readonly best: { readonly key: string; readonly index: number; readonly distance: number; readonly comparison: SequenceComparison } | null;
  /** Every take's distance, sorted by key (then input order), so the list does not depend on the order the takes were given in. */
  readonly distances: readonly TakeDistance[];
}

const byKey = (a: { readonly key: string }, b: { readonly key: string }): number => (a.key < b.key ? -1 : a.key > b.key ? 1 : 0);

function distanceOf(comparison: SequenceComparison): number | null {
  return comparison.distance !== null && Number.isFinite(comparison.distance) ? comparison.distance : null;
}

/**
 * Compares the attempt with every take and returns the closest (K2). Takes are visited in `key` order (a stable sort, so equal keys keep their
 * input order), and the first take with the smallest distance wins, so a tie goes to the lowest key and the result never depends on the order of
 * the list. A take with no distance is never chosen. `index` is the take's position in the list the caller gave.
 */
export function closestTake(attempt: readonly NormalisedFrame[], takes: readonly TakeInput[], config: SequenceConfig): ClosestTakeResult {
  const ordered = takes.map((take, index) => ({ take, index })).sort((a, b) => byKey(a.take, b.take) || a.index - b.index);
  const distances: TakeDistance[] = [];
  let best: ClosestTakeResult['best'] = null;
  for (const { take, index } of ordered) {
    const comparison = compareSequence(attempt, take.frames, config);
    const distance = distanceOf(comparison);
    distances.push({ key: take.key, distance });
    if (distance !== null && (best === null || distance < best.distance)) best = { key: take.key, index, distance, comparison };
  }
  return { best, distances };
}

export interface TakeGroup {
  /** Unique within one call. */
  readonly id: string;
  readonly takes: readonly TakeInput[];
}

export interface CrossDistance {
  readonly a: string;
  readonly b: string;
  readonly takeA: string;
  readonly takeB: string;
  readonly distance: number;
}

export interface WithinDistance {
  readonly group: string;
  readonly takeA: string;
  readonly takeB: string;
  readonly distance: number;
}

export interface TakeDistanceMatrix {
  /** Every take of group `a` against every take of group `b`, for each pair of groups with `a` before `b` by id, sorted by `a`, `b`, `takeA`, `takeB`. */
  readonly cross: readonly CrossDistance[];
  /** Every pair of takes inside one group (`takeA` before `takeB` by key), sorted by group then keys. */
  readonly within: readonly WithinDistance[];
  /** Pairs left out because one direction gave no distance. */
  readonly skipped: number;
}

/**
 * The symmetric distance between two takes: the mean of `compareSequence(a, b)` and `compareSequence(b, a)`, so d(a, b) equals d(b, a)
 * by construction. Null when either direction has no distance.
 */
export function symmetricDistance(a: readonly NormalisedFrame[], b: readonly NormalisedFrame[], config: SequenceConfig): number | null {
  const ab = distanceOf(compareSequence(a, b, config));
  const ba = distanceOf(compareSequence(b, a, config));
  return ab === null || ba === null ? null : (ab + ba) / 2;
}

/**
 * Take-to-take distances between named groups (K4), for tools that look for items that are too alike. A group never pairs with itself in `cross`,
 * each unordered pair of groups appears once, and the output is sorted, so it does not depend on the order of the input.
 */
export function takeDistances(groups: readonly TakeGroup[], config: SequenceConfig): TakeDistanceMatrix {
  const sorted = [...groups].sort((x, y) => (x.id < y.id ? -1 : x.id > y.id ? 1 : 0));
  const cross: CrossDistance[] = [];
  const within: WithinDistance[] = [];
  let skipped = 0;
  sorted.forEach((ga, i) => {
    const ta = [...ga.takes].sort(byKey);
    ta.forEach((x, p) => {
      for (const y of ta.slice(p + 1)) {
        const d = symmetricDistance(x.frames, y.frames, config);
        if (d === null) skipped += 1;
        else within.push({ group: ga.id, takeA: x.key, takeB: y.key, distance: d });
      }
    });
    for (const gb of sorted.slice(i + 1)) {
      if (gb.id === ga.id) continue;
      for (const x of ta) {
        for (const y of [...gb.takes].sort(byKey)) {
          const d = symmetricDistance(x.frames, y.frames, config);
          if (d === null) skipped += 1;
          else cross.push({ a: ga.id, b: gb.id, takeA: x.key, takeB: y.key, distance: d });
        }
      }
    }
  });
  return { cross, within, skipped };
}
