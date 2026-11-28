// The takes an author has recorded for each item, in Author_Mode (the several-takes additions, K3). Pure: a book is plain data, every action returns a new book
// (or an error and the same book), and no action touches a take other than the one it names. The DOM part of Author_Mode only shows and drives this.
import { MAX_TAKES_PER_ITEM, SIGNER_LABEL_MAX_CHARS } from '../constants';
import { serializeRecording } from '../recorder/serialize';
import type { Recording } from '../types/lesson';
import { recordingFileName } from './logic';

/** One take: the recording as captured (without `meta`) and the optional role of the person who made it. */
export interface TakeSlot {
  readonly recording: Recording;
  readonly signer?: string;
}

/** For each item name, MAX_TAKES_PER_ITEM slots; slot `n - 1` is take number `n`, and null is empty. */
export type TakeBook = Readonly<Record<string, readonly (TakeSlot | null)[]>>;

export const EMPTY_BOOK: TakeBook = Object.freeze({});

export type BookResult = { readonly ok: true; readonly book: TakeBook; readonly take: number } | { readonly ok: false; readonly error: string };

const EMPTY_SLOTS: readonly (TakeSlot | null)[] = Object.freeze(Array.from({ length: MAX_TAKES_PER_ITEM }, () => null));

/** The slots of an item (all empty for an item with no takes). */
export const slotsOf = (book: TakeBook, item: string): readonly (TakeSlot | null)[] => book[item] ?? EMPTY_SLOTS;

/** The take numbers that hold a recording, ascending. */
export const occupied = (book: TakeBook, item: string): readonly number[] => slotsOf(book, item).flatMap((s, i) => (s ? [i + 1] : []));

/** The lowest take number with no recording, or null when all MAX_TAKES_PER_ITEM are used. */
export const nextFree = (book: TakeBook, item: string): number | null => {
  const i = slotsOf(book, item).findIndex((s) => s === null);
  return i < 0 ? null : i + 1;
};

const validTake = (take: number): boolean => Number.isInteger(take) && take >= 1 && take <= MAX_TAKES_PER_ITEM;
const range = `1 to ${MAX_TAKES_PER_ITEM}`;

function withSlot(book: TakeBook, item: string, take: number, slot: TakeSlot | null): TakeBook {
  const slots = [...slotsOf(book, item)];
  slots[take - 1] = slot;
  return { ...book, [item]: slots };
}

/**
 * Stores a recording as a take. With no `take` it goes into the lowest free number; with `take` it goes there, replacing what was there (a re-record), and
 * the old signer label is dropped, since the new recording may be by someone else. A full item with no `take` given is an error and the book is unchanged.
 * Any `meta` on the recording is dropped: the take number and signer are written when the file is made.
 */
export function recordTake(book: TakeBook, item: string, recording: Recording, take?: number): BookResult {
  const number = take ?? nextFree(book, item);
  if (number === null) return { ok: false, error: `All ${MAX_TAKES_PER_ITEM} takes of "${item}" are used. Delete one, or record over one.` };
  if (!validTake(number)) return { ok: false, error: `Take numbers go from ${range}, not ${number}.` };
  const { meta: _meta, ...plain } = recording;
  return { ok: true, book: withSlot(book, item, number, { recording: plain }), take: number };
}

/** Removes one take. Every other take, and every other item, is left exactly as it was. */
export function deleteTake(book: TakeBook, item: string, take: number): BookResult {
  if (!validTake(take)) return { ok: false, error: `Take numbers go from ${range}, not ${take}.` };
  if (slotsOf(book, item)[take - 1] === null || slotsOf(book, item)[take - 1] === undefined) return { ok: false, error: `Take ${take} of "${item}" has no recording.` };
  return { ok: true, book: withSlot(book, item, take, null), take };
}

/** The signer label as it is stored: trimmed, at most SIGNER_LABEL_MAX_CHARS characters. Empty clears the label. A name is the author's choice; the tool asks for a role. */
export function setSigner(book: TakeBook, item: string, take: number, label: string): BookResult {
  if (!validTake(take)) return { ok: false, error: `Take numbers go from ${range}, not ${take}.` };
  const slot = slotsOf(book, item)[take - 1];
  if (!slot) return { ok: false, error: `Take ${take} of "${item}" has no recording.` };
  const text = label.trim();
  if (Array.from(text).length > SIGNER_LABEL_MAX_CHARS) return { ok: false, error: `The signer label can be at most ${SIGNER_LABEL_MAX_CHARS} characters. Use a role such as "Volunteer".` };
  return { ok: true, book: withSlot(book, item, take, { recording: slot.recording, ...(text.length > 0 ? { signer: text } : {}) }), take };
}

/** The take as a recording with its `meta` (the take number and the signer), or null when the slot is empty. This is what is saved and what a Player replays. */
export function recordingOf(book: TakeBook, item: string, take: number): Recording | null {
  const slot = validTake(take) ? slotsOf(book, item)[take - 1] : null;
  return slot ? { ...slot.recording, meta: { take, ...(slot.signer !== undefined ? { signer: slot.signer } : {}) } } : null;
}

/** `hello` and take 2 give `hello-take2.json`: the item's file name (as for a single recording) with the take number. */
export function takeFileName(item: string, take: number): string {
  return `${recordingFileName(item).replace(/\.json$/, '')}-take${take}.json`;
}

/** The file a download of this take contains, in the canonical recording format, or null for an empty slot. */
export function fileOf(book: TakeBook, item: string, take: number): { readonly fileName: string; readonly text: string } | null {
  const r = recordingOf(book, item, take);
  return r ? { fileName: takeFileName(item, take), text: serializeRecording(r) } : null;
}
