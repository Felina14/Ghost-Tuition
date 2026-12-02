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
export function readAppIds(root: string): string[];
export function readAppNames(root: string): string[];
export function checkRepo(root: string): Violation[];
