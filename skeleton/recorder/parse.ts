import type { HandFlag, HandFlags, NormalisationMode, Point3 } from '../types/frame';
import { MAX_TAKES_PER_ITEM, SIGNER_LABEL_MAX_CHARS } from '../constants';
import type { Recording, RecordingFrame, RecordingMeta } from '../types/lesson';

export interface RecordingError {
  /** Field path including the frame and landmark position, for example `frames[3].hands.left[7].x`. */
  readonly path: string;
  readonly message: string;
}

export type ParseRecordingResult =
  | { readonly ok: true; readonly recording: Recording }
  | { readonly ok: false; readonly error: RecordingError };

type Obj = Record<string, unknown>;
const isObj = (v: unknown): v is Obj => typeof v === 'object' && v !== null && !Array.isArray(v);

class Fail extends Error {
  constructor(readonly path: string, message: string) {
    super(message);
  }
}

function readPoints(v: unknown, path: string): Point3[] {
  if (!Array.isArray(v)) throw new Fail(path, `${path} must be a list of landmarks`);
  if (v.length === 0) throw new Fail(path, `${path} must not be empty`);
  return v.map((p: unknown, i) => {
    const at = `${path}[${i}]`;
    if (!isObj(p)) throw new Fail(at, `Missing landmark at ${at}`);
    const out: Record<string, number> = {};
    for (const axis of ['x', 'y', 'z']) {
      const n = p[axis];
      if (typeof n !== 'number' || !Number.isFinite(n)) {
        throw new Fail(`${at}.${axis}`, `${at}.${axis} must be a finite number, found ${n === undefined ? 'nothing' : JSON.stringify(n) ?? String(n)}`);
      }
      out[axis] = n;
    }
    return { x: out['x'] as number, y: out['y'] as number, z: out['z'] as number };
  });
}

const HAND_FLAGS: readonly HandFlag[] = ['held', 'overlap', 'duplicate-label'];

/** The optional `handFlags` of a frame: an object whose `left` and `right` are each one of the three flags. An empty object is no flags. */
function readHandFlags(v: unknown, path: string): HandFlags | undefined {
  if (v === undefined) return undefined;
  if (!isObj(v)) throw new Fail(path, `${path} must be an object with left and/or right`);
  const out: { left?: HandFlag; right?: HandFlag } = {};
  for (const side of ['left', 'right'] as const) {
    const flag = v[side];
    if (flag === undefined) continue;
    if (!HAND_FLAGS.includes(flag as HandFlag)) throw new Fail(`${path}.${side}`, `${path}.${side} must be one of ${HAND_FLAGS.join(', ')}`);
    out[side] = flag as HandFlag;
  }
  return out.left || out.right ? out : undefined;
}

function readFrame(v: unknown, i: number, mode: NormalisationMode, previousT: number): RecordingFrame {
  const base = `frames[${i}]`;
  if (!isObj(v)) throw new Fail(base, `${base} must be an object`);
  const t = v['t'];
  if (typeof t !== 'number' || !Number.isFinite(t) || t < 0) throw new Fail(`${base}.t`, `${base}.t must be a finite number of at least 0`);
  if (t < previousT) throw new Fail(`${base}.t`, `${base}.t is earlier than the previous frame`);
  const pose = v['pose'] === undefined ? undefined : readPoints(v['pose'], `${base}.pose`);
  const face = v['face'] === undefined ? undefined : readPoints(v['face'], `${base}.face`);
  let hands: { left?: Point3[]; right?: Point3[] } | undefined;
  if (v['hands'] !== undefined) {
    const h = v['hands'];
    if (!isObj(h)) throw new Fail(`${base}.hands`, `${base}.hands must be an object with left and/or right`);
    hands = {};
    if (h['left'] !== undefined) hands.left = readPoints(h['left'], `${base}.hands.left`);
    if (h['right'] !== undefined) hands.right = readPoints(h['right'], `${base}.hands.right`);
    if (!hands.left && !hands.right) throw new Fail(`${base}.hands`, `${base}.hands has neither left nor right`);
  }
  if (mode === 'body' && !pose) throw new Fail(`${base}.pose`, `${base}.pose is required in body mode`);
  if (mode === 'hand') {
    if (!hands) throw new Fail(`${base}.hands`, `${base}.hands is required in hand mode`);
    if (pose || face) throw new Fail(`${base}.${pose ? 'pose' : 'face'}`, `${base}.${pose ? 'pose' : 'face'} is not allowed in hand mode`);
  }
  const handFlags = readHandFlags(v['handFlags'], `${base}.handFlags`);
  return { t, ...(pose ? { pose } : {}), ...(hands ? { hands } : {}), ...(face ? { face } : {}), ...(handFlags ? { handFlags } : {}) };
}

/** The optional `meta` of a recording: a take number 1 to MAX_TAKES_PER_ITEM and a short signer label. Unknown keys are ignored, as older parsers do. */
function readMeta(v: unknown): RecordingMeta | undefined {
  if (v === undefined) return undefined;
  if (!isObj(v)) throw new Fail('meta', 'meta must be an object');
  const take = v['take'];
  const signer = v['signer'];
  if (take !== undefined && !(typeof take === 'number' && Number.isInteger(take) && take >= 1 && take <= MAX_TAKES_PER_ITEM)) {
    throw new Fail('meta.take', `meta.take must be a whole number from 1 to ${MAX_TAKES_PER_ITEM}`);
  }
  if (signer !== undefined && !(typeof signer === 'string' && signer.trim().length > 0 && Array.from(signer.trim()).length <= SIGNER_LABEL_MAX_CHARS)) {
    throw new Fail('meta.signer', `meta.signer must be a non-empty label of at most ${SIGNER_LABEL_MAX_CHARS} characters`);
  }
  if (take === undefined && signer === undefined) return undefined;
  return { ...(take !== undefined ? { take: take as number } : {}), ...(signer !== undefined ? { signer: (signer as string).trim() } : {}) };
}

/**
 * Parses Recording JSON text (Req 9.2). Returns the first error, naming the field path and the
 * frame and landmark position (Req 9.3): malformed JSON, unsupported formatVersion, unknown mode,
 * and any missing or non-finite landmark value.
 */
export function parseRecording(text: string): ParseRecordingResult {
  try {
    let doc: unknown;
    try {
      doc = JSON.parse(text);
    } catch (error) {
      throw new Fail('', `Malformed JSON: ${error instanceof Error ? error.message : String(error)}`);
    }
    if (!isObj(doc)) throw new Fail('', 'Recording must be a JSON object');
    if (doc['formatVersion'] !== 1) throw new Fail('formatVersion', `Unsupported formatVersion ${JSON.stringify(doc['formatVersion']) ?? 'missing'}; this build reads version 1`);
    const mode = doc['mode'];
    if (mode !== 'body' && mode !== 'hand') throw new Fail('mode', `Unknown mode ${JSON.stringify(mode) ?? 'missing'}; use "body" or "hand"`);
    const rate = doc['frameRate'];
    if (typeof rate !== 'number' || !Number.isFinite(rate) || rate <= 0) throw new Fail('frameRate', 'frameRate must be a positive number');
    if (typeof doc['hasGap'] !== 'boolean') throw new Fail('hasGap', 'hasGap must be true or false');
    if (!Array.isArray(doc['frames'])) throw new Fail('frames', 'frames must be a list');
    const frames: RecordingFrame[] = [];
    let previousT = 0;
    doc['frames'].forEach((raw: unknown, i) => {
      const f = readFrame(raw, i, mode, previousT);
      previousT = f.t;
      frames.push(f);
    });
    const meta = readMeta(doc['meta']);
    return { ok: true, recording: { formatVersion: 1, frameRate: rate, mode, hasGap: doc['hasGap'], frames, ...(meta ? { meta } : {}) } };
  } catch (error) {
    if (error instanceof Fail) return { ok: false, error: { path: error.path, message: error.message } };
    throw error;
  }
}
