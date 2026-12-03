// What the lesson screen says about an item and about the lesson, as plain data (the several-takes additions, K1, K6, K7, K8). Pure, so the words and the numbers
// can be tested without a page. The DOM part draws these rows with an icon and text, never colour alone.
import { PLAYBACK_SPEED_MAX, PLAYBACK_SPEED_MIN } from '../constants';
import type { Item, LessonManifest } from '../types/lesson';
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

/** The demonstration speed for a support level: the manifest's `demoSpeeds`, or 1, kept inside the Player's range. `level` is the index into `supportLevels`. */
export function demoSpeedFor(m: LessonManifest, level: number): number {
  const name = m.supportLevels[level];
  const speed = name === undefined ? 1 : (m.demoSpeeds?.[name] ?? 1);
  return Number.isFinite(speed) ? Math.max(PLAYBACK_SPEED_MIN, Math.min(speed, PLAYBACK_SPEED_MAX)) : 1;
}
