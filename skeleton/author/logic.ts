import type { Gradeability } from '../checker/features';
import { validateLandmarkerMode, type ManifestError } from '../manifest/validate';
import type { LandmarkerName, NormalisationMode } from '../types/frame';
import type { LessonManifest } from '../types/lesson';

/**
 * The grading check shown after a recording (requirement 2.10): how well the item can be graded, and which features cannot be, in words
 * (never colour alone). `null` means the App did not list the features its checker judges, so nothing could be checked.
 */
export function gradeabilityText(grading: Gradeability | null): string {
  if (grading === null) return 'Grading check: this App does not list the features its checker judges, so this recording could not be checked.';
  const names = [...new Set(grading.ungradable.map((u) => u.bodyPart))].join(', ');
  switch (grading.level) {
    case 'full':
      return 'Grading check: every feature was clearly visible in this recording, so the item can be fully graded.';
    case 'partial':
      return `Grading check: partly gradable. These were not clearly visible and will not be graded: ${names}. To grade them, record again with the hands apart before or after any contact.`;
    case 'demo-only':
      return `Grading check: demonstration only. Nothing could be graded from this recording (not clearly visible: ${names || 'every feature'}). Learners can watch it, but their attempts will read as not seen. Record again with the hands apart before or after any contact.`;
  }
}

export const ITEM_NAME_REQUIRED = 'Item name is required';

/** Leading and trailing whitespace is removed from the item name (Req 24.4). */
export function trimItemName(raw: string): string {
  return raw.trim();
}

export type ItemNameResult = { readonly ok: true; readonly name: string } | { readonly ok: false; readonly error: string };

/**
 * Checks the item name (Req 24.4 to 24.6). An empty name is rejected with "Item name is required".
 * With an App selected, the name must be the id of one of its items, otherwise the error names it.
 * A rejected name must never start a recording.
 */
export function validateItemName(raw: string, manifest: LessonManifest | null): ItemNameResult {
  const name = trimItemName(raw);
  if (name.length === 0) return { ok: false, error: ITEM_NAME_REQUIRED };
  if (manifest && !manifest.items.some((i) => i.id === name)) {
    return { ok: false, error: `"${name}" is not an item in ${manifest.title}. Use one of: ${manifest.items.map((i) => i.id).join(', ')}.` };
  }
  return { ok: true, name };
}

/** File name for a saved recording: the lowercased trimmed name with anything outside [a-z0-9._-] replaced by "-", plus ".json" (Req 24.10). */
export function recordingFileName(name: string): string {
  const base = trimItemName(name).toLowerCase().replace(/[^a-z0-9._-]/g, '-');
  // A blank name is rejected before saving; this keeps the helper from ever making a hidden ".json" file.
  return `${base.length > 0 ? base : 'recording'}.json`;
}

export interface AuthorConfig {
  readonly declared: readonly LandmarkerName[];
  readonly mode: NormalisationMode;
  readonly requiredHands?: readonly ('left' | 'right')[];
}

/** The tracking set-up of an App: its landmarkers, mode and required hands (Req 24.2). */
export function configOfApp(manifest: LessonManifest): AuthorConfig {
  return { declared: manifest.landmarkers, mode: manifest.normalisation ?? 'body', ...(manifest.requiredHands ? { requiredHands: manifest.requiredHands } : {}) };
}

export type SetupResult = { readonly ok: true; readonly config: AuthorConfig } | { readonly ok: false; readonly errors: readonly ManifestError[] };

/** The author's own choice when no App is selected, checked by the same function the Manifest_Parser uses (Req 24.3, 15.7 to 15.11). */
export function configOfChoice(landmarkers: readonly string[], mode: string | undefined): SetupResult {
  const errors = validateLandmarkerMode(landmarkers, mode);
  return errors.length > 0 ? { ok: false, errors } : { ok: true, config: { declared: landmarkers as LandmarkerName[], mode: mode as NormalisationMode } };
}

export interface DownloadWindow {
  readonly Blob: typeof Blob;
  readonly URL: Pick<typeof URL, 'createObjectURL' | 'revokeObjectURL'>;
  setTimeout(fn: () => void, ms: number): unknown;
}

export interface DownloadDocument {
  createElement(tag: 'a'): { href: string; download: string; hidden: boolean; click(): void; remove(): void };
  readonly body: { append(node: never): void };
}

/**
 * Offers text as a local file: a Blob and a temporary link with `download` (Req 24.10, 24.11).
 * Nothing is sent anywhere. The object URL is released right after the click.
 */
export function downloadText(doc: DownloadDocument, win: DownloadWindow, fileName: string, text: string): void {
  const url = win.URL.createObjectURL(new win.Blob([text], { type: 'application/json' }));
  const a = doc.createElement('a');
  a.href = url;
  a.download = fileName;
  a.hidden = true;
  doc.body.append(a as never);
  a.click();
  a.remove();
  win.setTimeout(() => win.URL.revokeObjectURL(url), 0);
}
