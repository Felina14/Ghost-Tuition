export interface BoundaryFile {
  path: string;
  text: string;
}
export interface Violation {
  file: string;
  line: number;
  rule: string;
  detail: string;
}
export function stripComments(text: string): string;
export function importsOf(code: string): { spec: string; line: number; typeOnly: boolean }[];
/** `appNames` are App titles that must not appear in Skeleton code (comments excepted). */
export function checkFiles(files: readonly BoundaryFile[], appIds?: readonly string[], appNames?: readonly string[]): Violation[];
/** The `apps/<name>` or `examples/<name>` folder a repo-relative path is in, or null. */
export function appRootOf(path: string): string | null;
export function readAppIds(root: string): string[];
export function readAppNames(root: string): string[];
export function checkRepo(root: string): Violation[];
export interface DomainHit {
  file: string;
  /** 1-based line, or 0 for a word in the file path. */
  line: number;
  word: string;
}
export interface AllowEntry {
  file: string;
  word: string;
  reason: string;
}
export interface CrossAppHit {
  file: string;
  line: number;
  spec: string;
  target: string;
}
export const DOMAIN_WORDS: readonly string[];
export const DOMAIN_SCAN_EXTENSIONS: readonly string[];
export const DOMAIN_ALLOW_LIST: readonly AllowEntry[];
export function wordTokens(text: string): { word: string; line: number }[];
export function findDomainWords(path: string, text: string, allow?: readonly Partial<AllowEntry>[]): DomainHit[];
export function checkAllowList(allow: readonly Partial<AllowEntry>[], raw: readonly DomainHit[]): { entry: Partial<AllowEntry>; problem: 'no reason' | 'matches nothing' }[];
export function crossAppImports(path: string, text: string): CrossAppHit[];
export function domainMessage(hit: DomainHit): string;
export function crossAppMessage(hit: CrossAppHit): string;
export function allowListMessage(p: { entry: Partial<AllowEntry>; problem: 'no reason' | 'matches nothing' }): string;
export function checkDomain(files: readonly BoundaryFile[], allow?: readonly Partial<AllowEntry>[]): Violation[];
