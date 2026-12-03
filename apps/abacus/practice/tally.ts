import type { AttemptRecord, PracticeTally } from './types';

/** The four counts shown on screen: attempts, and how many were correct, mistake and uncertain. Pure. */
export function tallyOf(records: readonly AttemptRecord[]): PracticeTally {
  let correct = 0;
  let mistake = 0;
  let uncertain = 0;
  for (const r of records) {
    if (r.verdict === 'correct') correct++;
    else if (r.verdict === 'mistake') mistake++;
    else uncertain++;
  }
  return { attempts: records.length, correct, mistake, uncertain };
}
