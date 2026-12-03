export const FORBIDDEN: RegExp;
export const SERVER_FILE: RegExp;
export function listFiles(dir: string): { path: string; size: number }[];
export function checkOutput(files: readonly { path: string; text: string }[]): string[];
export function checkDist(dist: string): { files: number; bytes: number; problems: string[] };
