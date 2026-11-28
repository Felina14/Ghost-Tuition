// The release check (design.md "Release check", Req 3.1, 3.2, 3.3, 3.5, 11.6): may this app go to learners yet?
// Pure: it reads the parsed manifest and the text of the take files it is given, and says, for each sign, what is still missing. A sign is ready only
// when it has a citation with a source, an entry address and a variant, 3 to 5 takes that parse, the status `reviewed` and a reviewer on record.
// Nothing here marks a sign reviewed: only a person edits `status` and `reviewedBy` (Req 3.7).
import { parseRecording } from '../../skeleton/index';
import type { Item, JsonObject, LessonManifest } from '../../skeleton/index';
import { CONVERSATION_LEVEL, MAX_TAKES, MIN_TAKES, NOT_REVIEWED_TEXT } from './constants';
import { SIGN_STATUSES, type SignStatus } from './types';

export type ReleaseRule = 'target' | 'citation.source' | 'citation.url' | 'citation.variant' | 'takes.count' | 'take.missing' | 'take.parse' | 'take.mode' | 'status' | 'reviewedBy' | 'notice' | 'level';

export interface ReleaseFailure {
  readonly rule: ReleaseRule;
  /** What is missing, in words an author can act on. */
  readonly message: string;
}

/** One take file the manifest lists: its path as the manifest writes it, and its text, or null when the file does not exist. */
export interface TakeFile {
  readonly path: string;
  readonly text: string | null;
}

export interface SignRelease {
  readonly id: string;
  /** The sign's status, or null when its target cannot be read. */
  readonly status: SignStatus | null;
  readonly failures: readonly ReleaseFailure[];
}

export interface ReleaseReport {
  /** True only when every sign has no failure and the consistency rules hold. */
  readonly ok: boolean;
  /** Every sign item, in manifest order. */
  readonly signs: readonly SignRelease[];
  /** Where the notice, the badge or the conversation level disagree with the statuses. */
  readonly consistency: readonly ReleaseFailure[];
  /** Ids of signs that are `reviewed` and of those that are not. */
  readonly reviewed: readonly string[];
  readonly pending: readonly string[];
}

/** A source that still says it is a placeholder is not a source. */
const PLACEHOLDER_SOURCE = /\(pending\)|to be chosen/i;

const isObj = (v: unknown): v is JsonObject => typeof v === 'object' && v !== null && !Array.isArray(v);
const filled = (v: unknown): v is string => typeof v === 'string' && v.trim().length > 0;
const isSign = (item: Item): boolean => isObj(item.target) && item.target['kind'] === 'sign';
const hasNotice = (item: Item): boolean => (item.notices ?? []).some((n) => n.text === NOT_REVIEWED_TEXT && n.icon.length > 0);
const statusOf = (item: Item): SignStatus | null => {
  const s = isObj(item.target) ? item.target['status'] : undefined;
  return (SIGN_STATUSES as readonly unknown[]).includes(s) ? (s as SignStatus) : null;
};

/** What is wrong with one sign's citation, takes, status and reviewer. */
function signFailures(item: Item, files: readonly TakeFile[]): ReleaseFailure[] {
  const out: ReleaseFailure[] = [];
  const add = (rule: ReleaseRule, message: string): void => void out.push({ rule, message });
  const status = statusOf(item);
  if (status === null) add('target', 'the sign has no readable status (pending-recording, pending-review or reviewed)');

  const c = item.citation;
  if (!c || !filled(c.source)) add('citation.source', 'no dictionary name (citation.source)');
  else if (PLACEHOLDER_SOURCE.test(c.source)) add('citation.source', `the dictionary name is still a placeholder: "${c.source}"`);
  if (!c || !filled(c.url)) add('citation.url', "no address of the dictionary's entry for this sign (citation.url)");
  if (!c || !filled(c.variant)) add('citation.variant', 'no variant named (citation.variant): say which dictionary variant the takes show');

  const listed = item.recordings ?? [];
  if (listed.length < MIN_TAKES || listed.length > MAX_TAKES) add('takes.count', `${listed.length} takes listed; a sign needs ${MIN_TAKES} to ${MAX_TAKES}`);
  for (const path of listed) {
    const file = files.find((f) => f.path === path);
    if (!file || file.text === null) {
      add('take.missing', `take file not found: ${path}`);
      continue;
    }
    const parsed = parseRecording(file.text);
    if (!parsed.ok) add('take.parse', `take does not parse: ${path} (${parsed.error.path || 'file'}: ${parsed.error.message})`);
    else if (parsed.recording.mode !== 'body') add('take.mode', `take is not a full-body recording: ${path}`);
  }

  if (status !== 'reviewed') add('status', `status is ${status ?? 'unknown'}, not reviewed: a signer has not signed it off`);
  const by = isObj(item.target) ? item.target['reviewedBy'] : undefined;
  if (!filled(by)) add('reviewedBy', 'no reviewer on record (target.reviewedBy: the reviewer\'s role and the date)');
  return out;
}

/**
 * Decides, from the parsed manifest and the take files it lists, whether the app may be released, and lists every failing sign with the missing item.
 * `takesBySign` maps a sign's id to the files its `recordings` list names (a file that is not there has `text: null`); a listed file that is not supplied
 * counts as missing. Also checks that the data agrees with itself: a sign (and the question about it) has the "Not yet reviewed" badge exactly while its status
 * is not `reviewed`, and the conversation level is `unavailable` exactly while no sign it asks about is reviewed.
 */
export function releaseCheck(manifest: LessonManifest, takesBySign: Readonly<Record<string, readonly TakeFile[]>>): ReleaseReport {
  const signItems = manifest.items.filter(isSign);
  const signs: SignRelease[] = signItems.map((item) => ({ id: item.id, status: statusOf(item), failures: signFailures(item, takesBySign[item.id] ?? []) }));
  const statusById = new Map(signs.map((s) => [s.id, s.status]));

  const consistency: ReleaseFailure[] = [];
  for (const item of manifest.items) {
    const name = isSign(item) ? item.id : isObj(item.target) && typeof item.target['sign'] === 'string' ? (item.target['sign'] as string) : null;
    if (name === null) continue;
    const reviewed = statusById.get(name) === 'reviewed';
    const badge = hasNotice(item);
    if (reviewed && badge) consistency.push({ rule: 'notice', message: `${item.id} is reviewed but still shows "${NOT_REVIEWED_TEXT}"` });
    if (!reviewed && !badge) consistency.push({ rule: 'notice', message: `${item.id} is not reviewed but does not show "${NOT_REVIEWED_TEXT}"` });
  }
  const level = manifest.levels.find((l) => l.id === CONVERSATION_LEVEL);
  if (level) {
    const asked = level.items.flatMap((id) => {
      const target = manifest.items.find((i) => i.id === id)?.target;
      return isObj(target) && typeof target['sign'] === 'string' ? [target['sign'] as string] : [];
    });
    const anyReviewed = asked.some((s) => statusById.get(s) === 'reviewed');
    const locked = level.unavailable !== undefined;
    if (anyReviewed && locked) consistency.push({ rule: 'level', message: `the ${CONVERSATION_LEVEL} level is marked unavailable although a sign it asks about is reviewed` });
    if (!anyReviewed && !locked) consistency.push({ rule: 'level', message: `the ${CONVERSATION_LEVEL} level is available although no sign it asks about is reviewed` });
  }

  return {
    ok: signs.every((s) => s.failures.length === 0) && consistency.length === 0,
    signs,
    consistency,
    reviewed: signs.filter((s) => s.status === 'reviewed').map((s) => s.id),
    pending: signs.filter((s) => s.status !== 'reviewed').map((s) => s.id),
  };
}
