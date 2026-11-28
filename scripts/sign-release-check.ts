// `npm run sign:release-check`: may Bones Sign go to learners yet? Lists every sign with what is still missing, and exits with 1 until none is.
// Reads apps/sign/lesson.json and the take files it lists. Marks nothing as reviewed: only a person edits a sign's status (Req 3.7).
import { releaseCheck } from '../apps/sign/releaseCheck';
import { formatReleaseReport } from '../apps/sign/reports';
import { consoleOutput, folderSource, loadLesson, type FileSource, type Output } from './sign-files';

/** Runs the check on a folder and returns the exit code: 0 when the app may be released, 1 when not, 2 when lesson.json cannot be read. */
export function main(_args: readonly string[] = [], src: FileSource = folderSource('apps/sign'), io: Output = consoleOutput): number {
  const lesson = loadLesson(src);
  if (!lesson.ok) {
    for (const e of lesson.errors) io.err(e);
    return 2;
  }
  const report = releaseCheck(lesson.manifest, lesson.files);
  io.out(formatReleaseReport(report));
  return report.ok ? 0 : 1;
}
