// `npm run sign:confusion`: which signs look too alike to the Checker? Compares every take of every sign with every take of every other sign and prints a
// table, then the same report as JSON (or only the JSON with --json). It is advice for choosing the vocabulary and changes nothing, so it exits with 0.
// Reads apps/sign/lesson.json and the take files it lists, and makes no network call.
import { framesOfRecording, parseRecording } from '../skeleton/index';
import { confusionReport, type SignTakes } from '../apps/sign/confusion';
import { formatConfusionReport } from '../apps/sign/reports';
import type { Take } from '../apps/sign/types';
import { consoleOutput, folderSource, loadLesson, type FileSource, type Output } from './sign-files';

/** Returns the exit code: 0 when the report was made (even with nothing to compare), 2 when lesson.json cannot be read. */
export function main(args: readonly string[] = [], src: FileSource = folderSource('apps/sign'), io: Output = consoleOutput): number {
  const lesson = loadLesson(src);
  if (!lesson.ok) {
    for (const e of lesson.errors) io.err(e);
    return 2;
  }
  const signs: SignTakes[] = lesson.signs.map((s) => {
    const takes: Take[] = [];
    for (const file of lesson.files[s.id] ?? []) {
      const parsed = file.text === null ? null : parseRecording(file.text);
      if (parsed && parsed.ok) takes.push({ id: file.path, frames: framesOfRecording(parsed.recording) });
      else io.err(`${s.id}: take left out, ${file.text === null ? 'file not found' : 'does not parse'}: ${file.path}`);
    }
    return { id: s.id, takes };
  });
  const report = confusionReport(signs);
  if (args.includes('--json')) io.out(JSON.stringify(report, null, 2));
  else {
    io.out(formatConfusionReport(report));
    io.out('');
    io.out(JSON.stringify(report, null, 2));
  }
  return 0;
}
