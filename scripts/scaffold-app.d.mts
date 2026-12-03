export const DEFAULT_SKELETON_IMPORT: string;
export const APP_ID_PATTERN: RegExp;
/** The folders a new app may be scaffolded in: `apps/<name>` or `examples/<name>`. */
export const SCAFFOLD_DIR_PATTERN: RegExp;
/** The files of a new app, keyed by their path inside the app folder. */
export function appTemplate(id: string, opts?: { skeleton?: string }): Record<string, string>;
/** Writes the template into an apps/<name> folder, skipping files that exist. */
export function scaffoldApp(appDir: string, opts?: { skeleton?: string }): { created: string[]; skipped: string[] };
