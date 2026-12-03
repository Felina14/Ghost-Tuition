export const STATS_START: string;
export const STATS_END: string;
export function count(dir: string): number;
export function codeLines(text: string): number;
export function countCode(dir: string): number;
export function collectStats(root?: string, counter?: (dir: string) => number): { name: string; lines: number }[];
export function renderTable(rows: readonly { name: string; lines: number }[]): string;
export function updateReadmeText(readme: string, table: string): string | null;
