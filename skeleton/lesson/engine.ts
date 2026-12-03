import { LOWER_SUPPORT_TRIGGER, RAISE_SUPPORT_TRIGGER, UNDO_DEPTH, WEAK_ITEM_THRESHOLD } from '../constants';
import type { MistakeEvent } from '../types/judging';
import type { Action, Item, ItemId, ItemProgress, LessonManifest, LessonState, PassCriteria } from '../types/lesson';

export type LessonEffect =
  | { readonly type: 'mistake'; readonly item: ItemId; readonly mistake: MistakeEvent }
  | { readonly type: 'success'; readonly item: ItemId; readonly streak: number }
  | { readonly type: 'item-passed'; readonly item: ItemId }
  | { readonly type: 'support-change'; readonly from: string; readonly to: string; readonly reason: 'mistakes' | 'streak' }
  | { readonly type: 'lesson-complete' };

export interface ReduceOutcome {
  readonly state: LessonState;
  readonly effects: readonly LessonEffect[];
}

const NO_EFFECTS: readonly LessonEffect[] = Object.freeze([]);

function freezeProgress(p: ItemProgress): ItemProgress {
  Object.freeze(p.mistakeCodes);
  Object.freeze(p.recent);
  return Object.freeze(p);
}

const fresh = (): ItemProgress =>
  freezeProgress({ attempts: 0, mistakes: 0, streak: 0, runCorrect: 0, runMistake: 0, passed: false, mistakeCodes: [], abandoned: false, recent: [] });

function itemOf(manifest: LessonManifest, id: ItemId): Item | undefined {
  return manifest.items.find((i) => i.id === id);
}

/**
 * Item ids of a level in manifest order, without duplicates, limited to items the manifest defines. A level that is `unavailable` has none: it is never started,
 * and it does not hold the lesson back (the shell says why it is not there).
 */
function levelItems(manifest: LessonManifest, levelIndex: number): ItemId[] {
  const level = manifest.levels[levelIndex];
  if (!level || level.unavailable !== undefined) return [];
  return [...new Set(level.items)].filter((id) => itemOf(manifest, id) !== undefined);
}

/** The window of recent attempts that the pass criteria need. */
function windowOf(pass: PassCriteria): number {
  return 'correctOf' in pass ? pass.correctOf.attempts : 0;
}

function isPassed(pass: PassCriteria, p: ItemProgress): boolean {
  if ('consecutiveCorrect' in pass) return p.streak >= pass.consecutiveCorrect;
  const { correct } = pass.correctOf;
  return p.recent.filter(Boolean).length >= correct;
}

function allPassed(state: LessonState, manifest: LessonManifest): boolean {
  return manifest.levels.every((_l, i) => levelItems(manifest, i).every((id) => state.items[id]?.passed === true));
}

interface Selection {
  readonly item: ItemId | null;
  /** True when every candidate had been abandoned, so a new round starts and the flags clear. */
  readonly newRound: boolean;
  readonly candidates: readonly ItemId[];
}

/**
 * Next item (Req 17.1 to 17.4, 17.11). Only the first level with an unpassed item is eligible.
 * Within it, items not abandoned this round come first; among them unpassed Weak_Items, then
 * manifest order. When all candidates were abandoned, a new round starts.
 */
function select(state: LessonState, manifest: LessonManifest): Selection {
  for (let i = 0; i < manifest.levels.length; i++) {
    const candidates = levelItems(manifest, i).filter((id) => state.items[id]?.passed !== true);
    if (candidates.length === 0) continue;
    const open = candidates.filter((id) => state.items[id]?.abandoned !== true);
    const newRound = open.length === 0;
    const pool = newRound ? candidates : open;
    const weak = pool.find((id) => (state.items[id]?.mistakes ?? 0) >= WEAK_ITEM_THRESHOLD);
    return { item: weak ?? (pool[0] as ItemId), newRound, candidates };
  }
  return { item: null, newRound: false, candidates: [] };
}

/** The item the engine would present next in this state, or null when the lesson is complete. */
export function nextItem(state: LessonState, manifest: LessonManifest): ItemId | null {
  return select(state, manifest).item;
}

function make(state: Omit<LessonState, never>): LessonState {
  Object.freeze(state.items);
  return Object.freeze(state);
}

/** Starting state: nothing attempted, the manifest's `initialSupport` (the most supportive level when it names none), the first item selected. */
export function initialLessonState(manifest: LessonManifest): LessonState {
  const items: Record<ItemId, ItemProgress> = {};
  for (const item of manifest.items) items[item.id] = fresh();
  const start = manifest.initialSupport === undefined ? -1 : manifest.supportLevels.indexOf(manifest.initialSupport);
  const base: LessonState = { items, currentItem: null, supportLevel: Math.max(0, start), complete: false };
  return finish(base, manifest);
}

/** Sets currentItem and complete from the items, applying the new-round reset when needed. */
function finish(state: LessonState, manifest: LessonManifest): LessonState {
  const sel = select(state, manifest);
  let items = state.items;
  if (sel.newRound) {
    const reset: Record<ItemId, ItemProgress> = { ...items };
    for (const id of sel.candidates) reset[id] = freezeProgress({ ...(items[id] as ItemProgress), abandoned: false });
    items = reset;
  }
  const complete = sel.item === null && allPassed({ ...state, items }, manifest);
  return make({ items, currentItem: sel.item, supportLevel: state.supportLevel, complete });
}

function withItem(state: LessonState, id: ItemId, progress: ItemProgress): LessonState {
  return { ...state, items: { ...state.items, [id]: freezeProgress(progress) } };
}

/**
 * Pure reducer for result, abandon and select-next (Req 16, 17). `uncertain` returns the same
 * state reference. A result only counts for the current item; results for any other item, for a
 * passed item, or for an unknown id leave the state unchanged. undo and redo are handled by
 * `stepSession`, and are no-ops here.
 */
export function reduceLesson(state: LessonState, action: Action, manifest: LessonManifest): ReduceOutcome {
  const unchanged: ReduceOutcome = { state, effects: NO_EFFECTS };
  switch (action.type) {
    case 'undo':
    case 'redo':
      return unchanged;

    case 'select-next': {
      const next = finish(state, manifest);
      return sameLesson(next, state) ? unchanged : { state: next, effects: completion(state, next) };
    }

    case 'abandon': {
      const p = state.items[action.item];
      if (!p || p.passed) return unchanged;
      const marked = withItem(state, action.item, { ...p, abandoned: true });
      const next = action.item === state.currentItem ? finish(marked, manifest) : make(marked);
      return { state: next, effects: completion(state, next) };
    }

    case 'result': {
      const { result, item: id } = action;
      if (result.status === 'uncertain') return unchanged;
      const p = state.items[id];
      const item = itemOf(manifest, id);
      if (!p || !item || p.passed || id !== state.currentItem) return unchanged;

      const effects: LessonEffect[] = [];
      const correct = result.status === 'correct';
      const window = windowOf(item.pass);
      const recent = window > 0 ? [...p.recent, correct].slice(-window) : [];
      let next: ItemProgress = correct
        ? { ...p, attempts: p.attempts + 1, streak: p.streak + 1, runCorrect: p.runCorrect + 1, runMistake: 0, abandoned: false, recent }
        : {
            ...p,
            attempts: p.attempts + 1,
            mistakes: p.mistakes + 1,
            streak: 0,
            runMistake: p.runMistake + 1,
            runCorrect: 0,
            abandoned: false,
            mistakeCodes: [...p.mistakeCodes, result.mistake.code],
            recent,
          };
      effects.push(correct ? { type: 'success', item: id, streak: next.streak } : { type: 'mistake', item: id, mistake: (result as { mistake: MistakeEvent }).mistake });

      const passed = isPassed(item.pass, next);
      if (passed) {
        next = { ...next, passed: true };
        effects.push({ type: 'item-passed', item: id });
      }

      // Support adaptation (Req 17.5 to 17.7): fire once, on equality, then reset both run counters.
      let supportLevel = state.supportLevel;
      const names = manifest.supportLevels;
      if (!correct && next.runMistake === LOWER_SUPPORT_TRIGGER && supportLevel > 0) {
        supportLevel -= 1;
        effects.push({ type: 'support-change', from: names[supportLevel + 1] as string, to: names[supportLevel] as string, reason: 'mistakes' });
        next = { ...next, runMistake: 0, runCorrect: 0 };
      } else if (correct && next.runCorrect === RAISE_SUPPORT_TRIGGER && supportLevel < names.length - 1) {
        supportLevel += 1;
        effects.push({ type: 'support-change', from: names[supportLevel - 1] as string, to: names[supportLevel] as string, reason: 'streak' });
        next = { ...next, runMistake: 0, runCorrect: 0 };
      }

      const updated = { ...withItem(state, id, next), supportLevel };
      const out = passed ? finish(updated, manifest) : make(updated);
      return { state: out, effects: [...effects, ...completion(state, out)] };
    }
  }
}

function completion(before: LessonState, after: LessonState): LessonEffect[] {
  return !before.complete && after.complete ? [{ type: 'lesson-complete' }] : [];
}

function sameLesson(a: LessonState, b: LessonState): boolean {
  if (a.currentItem !== b.currentItem || a.complete !== b.complete || a.supportLevel !== b.supportLevel) return false;
  const ka = Object.keys(a.items);
  return ka.length === Object.keys(b.items).length && ka.every((k) => a.items[k] === b.items[k] || JSON.stringify(a.items[k]) === JSON.stringify(b.items[k]));
}

// ---- Undo and redo --------------------------------------------------------------------------

export interface LessonSession {
  readonly state: LessonState;
  /** Previous snapshots, oldest first, at most UNDO_DEPTH. */
  readonly past: readonly LessonState[];
  readonly future: readonly LessonState[];
}

export type SessionNotice = 'Nothing to undo' | 'Nothing to redo';

export interface SessionOutcome {
  readonly session: LessonSession;
  readonly effects: readonly LessonEffect[];
  readonly notice?: SessionNotice;
}

export function createSession(manifest: LessonManifest): LessonSession {
  return { state: initialLessonState(manifest), past: [], future: [] };
}

/**
 * Applies an action with history (Req 18). A state-changing action pushes the previous snapshot
 * (bounded by UNDO_DEPTH) and clears redo. undo and redo swap snapshots. Effects already sent
 * (captions already shown) are not unsent.
 */
export function stepSession(session: LessonSession, action: Action, manifest: LessonManifest): SessionOutcome {
  if (action.type === 'undo') {
    const previous = session.past[session.past.length - 1];
    if (!previous) return { session, effects: NO_EFFECTS, notice: 'Nothing to undo' };
    return { session: { state: previous, past: session.past.slice(0, -1), future: [...session.future, session.state] }, effects: NO_EFFECTS };
  }
  if (action.type === 'redo') {
    const following = session.future[session.future.length - 1];
    if (!following) return { session, effects: NO_EFFECTS, notice: 'Nothing to redo' };
    return { session: { state: following, past: [...session.past, session.state].slice(-UNDO_DEPTH), future: session.future.slice(0, -1) }, effects: NO_EFFECTS };
  }
  const out = reduceLesson(session.state, action, manifest);
  if (out.state === session.state) return { session, effects: out.effects };
  return {
    session: { state: out.state, past: [...session.past, session.state].slice(-UNDO_DEPTH), future: [] },
    effects: out.effects,
  };
}
