// What the lesson screen says about an item and about the lesson, as plain data (the several-takes additions, K1, K6, K7, K8). Pure, so the words and the numbers
// can be tested without a page. The DOM part draws these rows with an icon and text, never colour alone.
import { PLAYBACK_SPEED_MAX, PLAYBACK_SPEED_MIN } from '../constants';
import type { Item, LessonManifest, Recording } from '../types/lesson';
import type { AnyIconId } from '../ui/icons';

export interface NoteRow {
  readonly icon: AnyIconId;
  readonly text: string;
}

/** The notes the manifest gives for the whole lesson, each with the same neutral icon. */
export function lessonNoteRows(m: LessonManifest): readonly NoteRow[] {
  return (m.lessonNotes ?? []).map((text) => ({ icon: 'spark', text }));
}

/** The notices of one item, with the icon the manifest gave each. */
export function itemNoticeRows(item: Item | null | undefined): readonly NoteRow[] {
  return (item?.notices ?? []).map((n) => ({ icon: n.icon, text: n.text }));
}

/** One row for each level that cannot start yet: its id and its reason. Such a level is never started. */
export function unavailableRows(m: LessonManifest): readonly NoteRow[] {
  return m.levels.flatMap((l) => (l.unavailable !== undefined ? [{ icon: 'hourglass' as const, text: `${l.id}: ${l.unavailable}` }] : []));
}

export interface CitationLine {
  readonly text: string;
  /** The entry's address, only when it is a web address. Anything else is shown as text, never as a link. */
  readonly href?: string;
}

const WEB = /^https?:\/\//i;

/** The citation of an item as a visible line: "Source: <source> (<variant>)", with the entry as a link when it is a web address. */
export function citationLine(item: Item | null | undefined): CitationLine | null {
  const c = item?.citation;
  if (!c) return null;
  const text = `Source: ${c.source}${c.variant ? ` (${c.variant})` : ''}`;
  if (c.url === undefined) return { text };
  return WEB.test(c.url) ? { text, href: c.url } : { text: `${text}, entry: ${c.url}` };
}

/** The demonstration speed for a support level: the manifest's `demoSpeeds`, or 1, kept inside the Player's range. `level` is the index into `supportLevels`. */
export function demoSpeedFor(m: LessonManifest, level: number): number {
  const name = m.supportLevels[level];
  const speed = name === undefined ? 1 : (m.demoSpeeds?.[name] ?? 1);
  return Number.isFinite(speed) ? Math.max(PLAYBACK_SPEED_MIN, Math.min(speed, PLAYBACK_SPEED_MAX)) : 1;
}

export interface PickerOption {
  /** The position of the take among the takes that loaded. */
  readonly value: number;
  /** "Take 2", with the signer's role when the file has one. */
  readonly label: string;
}

/**
 * The options of "Show another signer": exactly the takes that loaded, by their number in the manifest's list (`index[i]` is that position for take `i`),
 * in that order. A take that failed to load is not offered, and its number is not reused.
 */
export function pickerOptions(takes: readonly Recording[], index: readonly number[]): readonly PickerOption[] {
  return takes.map((r, i) => ({ value: i, label: `Take ${(index[i] ?? i) + 1}${r.meta?.signer ? ` (${r.meta.signer})` : ''}` }));
}
