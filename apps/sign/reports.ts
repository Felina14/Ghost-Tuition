// The text the two author scripts print (Req 3.2, 14.4). Pure, so the words can be tested without a file or a console.
import type { ConfusionReport } from './confusion';
import type { ReleaseReport } from './releaseCheck';

/** The release report as plain lines: one line per failing sign, then the consistency problems, then the verdict. */
export function formatReleaseReport(report: ReleaseReport): string {
  const lines: string[] = [];
  const total = report.signs.length;
  if (total > 0 && report.signs.every((s) => s.status === 'pending-recording')) lines.push(`All ${total} signs are pending: no take is recorded and none is reviewed yet.`);
  lines.push(`Reviewed: ${report.reviewed.length} of ${total}${report.reviewed.length > 0 ? ` (${report.reviewed.join(', ')})` : ''}.`);
  for (const s of report.signs) {
    if (s.failures.length === 0) lines.push(`ok    ${s.id}`);
    else {
      lines.push(`FAIL  ${s.id}`);
      for (const f of s.failures) lines.push(`        - ${f.message}`);
    }
  }
  if (report.consistency.length > 0) {
    lines.push('FAIL  the lesson disagrees with itself');
    for (const f of report.consistency) lines.push(`        - ${f.message}`);
  }
  lines.push(report.ok ? 'The release check passed.' : 'The release check failed: do not offer this app to learners yet.');
  return lines.join('\n');
}

const fixed = (n: number): string => n.toFixed(3);

/** The confusion report as a table, with the signs that were not compared and the note. */
export function formatConfusionReport(report: ConfusionReport): string {
  const lines: string[] = [];
  if (report.compared === 0) lines.push('Nothing to compare: record at least 3 takes of two or more signs first.');
  else {
    lines.push(`Compared ${report.compared} pairs of signs${report.skipped > 0 ? ` (${report.skipped} take pairs gave no distance)` : ''}.`);
    if (report.pairs.length === 0) lines.push('No pair is confusable or close.');
    else {
      lines.push('level        distance  signs                          closest takes');
      for (const p of report.pairs) lines.push(`${p.level.padEnd(12)} ${fixed(p.distance).padEnd(9)} ${`${p.a} / ${p.b}`.padEnd(30)} ${p.takeA} / ${p.takeB}`);
    }
    lines.push('Spread (the largest distance between a sign\'s own takes):');
    for (const [id, v] of Object.entries(report.spreads)) lines.push(`  ${id.padEnd(14)} ${v === null ? 'n/a' : fixed(v)}`);
  }
  if (report.notEnoughTakes.length > 0) lines.push(`Not enough takes (fewer than 3), not compared: ${report.notEnoughTakes.join(', ')}.`);
  lines.push(report.note);
  return lines.join('\n');
}
