// The Photo Run recap (Req 5.6), given to the Skeleton's existing recap through the `recap` hook. Pure: it reads only the Session_Recap (labels, the
// fixed mistake codes of the runs to try again, and the totals), never a clock, a picture or the network, and it asks for no creative text, so nothing
// leaves the browser.
import { MAX_RECAP_CHARS } from '../../skeleton/index';
import type { RecapGenerator, RecapRequest, SessionRecap } from '../../skeleton/index';

/** Why a run is worth another go, in words, from the mistake code the rules gave it. */
const REASON: Readonly<Record<string, string>> = {
  'run-no-lives': 'you ran out of lives',
  'run-too-many-hits': 'a few monsters got you',
};

function listText(items: readonly string[]): string {
  if (items.length <= 1) return items.join('');
  return `${items.slice(0, -1).join(', ')} and ${items[items.length - 1]}`;
}

const count = (n: number): number => (Number.isFinite(n) ? Math.max(0, Math.floor(n)) : 0);
const plural = (n: number, one: string, many: string): string => (n === 0 ? `no ${many}` : n === 1 ? `1 ${one}` : `${n} ${many}`);

/** The text of the recap. Labels are the lesson's own ("Run 1"); reasons come from fixed codes. */
export function recapText(recap: SessionRecap): string {
  const coach = recap.coach === 'ghost' ? 'The ghost' : 'Bones';
  const parts: string[] = [];
  if (recap.learned.length > 0) parts.push(`You finished ${listText(recap.learned)}. ${coach} says well done!`);
  else parts.push('You gave Photo Run a good try today.');
  if (recap.practise.length > 0) {
    const lines = recap.practise.map((label) => {
      const codes = recap.practiseDetail?.find((d) => d.label === label)?.codes ?? [];
      const reason = codes.map((c) => REASON[c]).find((r) => r !== undefined);
      return reason ? `${label} (${reason})` : label;
    });
    parts.push(`Runs to try again: ${listText(lines)}.`);
  }
  parts.push(`You made ${plural(count(recap.totals.attempts), 'run', 'runs')}.`);
  return parts.join(' ');
}

/** The recap request: plain text only, cut to MAX_RECAP_CHARS so it always fits the panel. */
export const recapGenerator: RecapGenerator = (recap: SessionRecap): RecapRequest => {
  const text = Array.from(recapText(recap));
  return { plainText: text.length <= MAX_RECAP_CHARS ? text.join('') : `${text.slice(0, MAX_RECAP_CHARS - 1).join('')}…` };
};
