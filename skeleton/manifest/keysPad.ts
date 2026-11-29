// Declared keys, the on-screen pad, the live readout and the Item illustration in the manifest (generic; it names no App and no key set).
// Parsing and validation of `keys`, `pad`, `readout` and `items[i].illustration`, and the copies the printer uses. Every error names its path.
import { MAX_DECLARED_KEYS, PEN_KEY, TALK_KEY } from '../constants';
import type { IllustrationShape, ItemIllustration, PadSpec, ReadoutSpec } from '../types/lesson';
import { noteProblem, type ManifestError } from './validate';

type Obj = Record<string, unknown>;
const isObj = (v: unknown): v is Obj => typeof v === 'object' && v !== null && !Array.isArray(v);
const show = (v: unknown): string => {
  try {
    return JSON.stringify(v) ?? String(v);
  } catch {
    return String(v);
  }
};
const unit = (v: unknown): v is number => typeof v === 'number' && Number.isFinite(v) && v >= 0 && v <= 1;

function unknownKeys(o: Obj, allowed: readonly string[], prefix: string, errors: ManifestError[]): void {
  for (const key of Object.keys(o)) if (!allowed.includes(key)) errors.push({ path: prefix + key, message: `Unknown field "${key}"` });
}

/** Validates the `keys` list: single lower-case characters, no duplicates, at most MAX_DECLARED_KEYS, and not the pen or talk key when the App uses `air` or `voice`. */
export function validateKeys(doc: Readonly<Record<string, unknown>>): ManifestError[] {
  const keys = doc['keys'];
  if (keys === undefined) return [];
  if (!Array.isArray(keys)) return [{ path: 'keys', message: 'keys must be a list of single characters' }];
  const errors: ManifestError[] = [];
  if (keys.length === 0) errors.push({ path: 'keys', message: 'keys must list at least one key, or be left out' });
  if (keys.length > MAX_DECLARED_KEYS) errors.push({ path: 'keys', message: `keys must list at most ${MAX_DECLARED_KEYS} keys, not ${keys.length}` });
  const inputs = Array.isArray(doc['inputs']) ? (doc['inputs'] as unknown[]) : [];
  const seen = new Set<string>();
  keys.forEach((k: unknown, i) => {
    const at = `keys[${i}]`;
    if (typeof k !== 'string' || Array.from(k).length !== 1 || k.trim().length === 0) {
      errors.push({ path: at, message: `A key must be one visible character, not ${show(k)}` });
      return;
    }
    if (k !== k.toLowerCase()) errors.push({ path: at, message: `Key ${show(k)} must be lower case` });
    if (seen.has(k)) errors.push({ path: at, message: `Duplicate key ${show(k)}` });
    seen.add(k);
    if (k === PEN_KEY && inputs.includes('air')) errors.push({ path: at, message: `Key ${show(k)} is the air-pen key and cannot be declared with the \`air\` input` });
    if (k === TALK_KEY && inputs.includes('voice')) errors.push({ path: at, message: `Key ${show(k)} is the talk key and cannot be declared with the \`voice\` input` });
  });
  return errors;
}

/** Validates the `pad`: a title, a column count, and 1 to MAX_DECLARED_KEYS buttons, each with a declared key, a visible label and an accessible name. */
export function validatePad(doc: Readonly<Record<string, unknown>>): { readonly errors: ManifestError[]; readonly pad?: PadSpec } {
  const pad = doc['pad'];
  if (pad === undefined) return { errors: [] };
  if (!isObj(pad)) return { errors: [{ path: 'pad', message: 'pad must be an object with title, columns and buttons' }] };
  const errors: ManifestError[] = [];
  unknownKeys(pad, ['title', 'columns', 'buttons'], 'pad.', errors);
  const title = noteProblem(pad['title']);
  if (title) errors.push({ path: 'pad.title', message: `title ${title}` });
  const columns = pad['columns'];
  const buttons = pad['buttons'];
  if (!(typeof columns === 'number' && Number.isInteger(columns) && columns >= 1)) errors.push({ path: 'pad.columns', message: `columns must be a whole number of at least 1, not ${show(columns)}` });
  const declared = Array.isArray(doc['keys']) ? (doc['keys'] as unknown[]) : null;
  if (declared === null) errors.push({ path: 'pad', message: 'A pad needs a `keys` list, since its buttons act as those keys' });
  const out: PadSpec['buttons'][number][] = [];
  if (!Array.isArray(buttons) || buttons.length === 0) errors.push({ path: 'pad.buttons', message: 'buttons must be a non-empty list' });
  else {
    if (buttons.length > MAX_DECLARED_KEYS) errors.push({ path: 'pad.buttons', message: `buttons must list at most ${MAX_DECLARED_KEYS} buttons, not ${buttons.length}` });
    if (typeof columns === 'number' && Number.isInteger(columns) && columns > buttons.length) errors.push({ path: 'pad.columns', message: `columns must not exceed the ${buttons.length} buttons` });
    const seen = new Set<string>();
    buttons.forEach((b: unknown, i) => {
      const at = `pad.buttons[${i}]`;
      if (!isObj(b)) {
        errors.push({ path: at, message: 'button must be an object with key, label and name' });
        return;
      }
      const start = errors.length;
      unknownKeys(b, ['key', 'label', 'name'], `${at}.`, errors);
      const key = b['key'];
      if (typeof key !== 'string') errors.push({ path: `${at}.key`, message: `key must be a string, not ${show(key)}` });
      else {
        if (declared !== null && !declared.includes(key)) errors.push({ path: `${at}.key`, message: `Key ${show(key)} is not in the manifest keys` });
        if (seen.has(key)) errors.push({ path: `${at}.key`, message: `Duplicate button key ${show(key)}` });
        seen.add(key);
      }
      for (const f of ['label', 'name'] as const) {
        const problem = noteProblem(b[f]);
        if (problem) errors.push({ path: `${at}.${f}`, message: `${f} ${problem}` });
      }
      if (errors.length === start) out.push({ key: b['key'] as string, label: b['label'] as string, name: b['name'] as string });
    });
  }
  if (errors.length > 0) return { errors };
  return { errors, pad: { title: pad['title'] as string, columns: columns as number, buttons: out } };
}

/** Validates the `readout`: a title and a non-empty list of rows with unique ids, a label and the `part` text. */
export function validateReadout(doc: Readonly<Record<string, unknown>>): { readonly errors: ManifestError[]; readonly readout?: ReadoutSpec } {
  const readout = doc['readout'];
  if (readout === undefined) return { errors: [] };
  if (!isObj(readout)) return { errors: [{ path: 'readout', message: 'readout must be an object with title and rows' }] };
  const errors: ManifestError[] = [];
  unknownKeys(readout, ['title', 'rows'], 'readout.', errors);
  const title = noteProblem(readout['title']);
  if (title) errors.push({ path: 'readout.title', message: `title ${title}` });
  const rows = readout['rows'];
  const out: ReadoutSpec['rows'][number][] = [];
  if (!Array.isArray(rows) || rows.length === 0) errors.push({ path: 'readout.rows', message: 'rows must be a non-empty list' });
  else {
    const seen = new Set<string>();
    rows.forEach((r: unknown, i) => {
      const at = `readout.rows[${i}]`;
      if (!isObj(r)) {
        errors.push({ path: at, message: 'row must be an object with id, label and part' });
        return;
      }
      const start = errors.length;
      unknownKeys(r, ['id', 'label', 'part'], `${at}.`, errors);
      for (const f of ['id', 'label', 'part'] as const) {
        const problem = noteProblem(r[f]);
        if (problem) errors.push({ path: `${at}.${f}`, message: `${f} ${problem}` });
      }
      if (typeof r['id'] === 'string') {
        if (seen.has(r['id'])) errors.push({ path: `${at}.id`, message: `Duplicate row id ${show(r['id'])}` });
        seen.add(r['id']);
      }
      if (errors.length === start) out.push({ id: r['id'] as string, label: r['label'] as string, part: r['part'] as string });
    });
  }
  if (errors.length > 0) return { errors };
  return { errors, readout: { title: readout['title'] as string, rows: out } };
}

/** Parses `items[i].illustration`: a caption and a non-empty list of dot shapes with unique ids, positions in 0..1, a label, a part and an on flag. */
export function parseIllustration(v: unknown, path: string, errors: ManifestError[]): ItemIllustration | undefined {
  if (!isObj(v)) {
    errors.push({ path, message: 'illustration must be an object with caption and shapes' });
    return undefined;
  }
  const before = errors.length;
  unknownKeys(v, ['caption', 'shapes'], `${path}.`, errors);
  const caption = noteProblem(v['caption']);
  if (caption) errors.push({ path: `${path}.caption`, message: `caption ${caption}` });
  const shapes = v['shapes'];
  const out: IllustrationShape[] = [];
  if (!Array.isArray(shapes) || shapes.length === 0) errors.push({ path: `${path}.shapes`, message: 'shapes must be a non-empty list' });
  else {
    const seen = new Set<string>();
    shapes.forEach((s: unknown, i) => {
      const at = `${path}.shapes[${i}]`;
      if (!isObj(s)) {
        errors.push({ path: at, message: 'shape must be an object' });
        return;
      }
      const start = errors.length;
      unknownKeys(s, ['id', 'kind', 'x', 'y', 'label', 'part', 'on'], `${at}.`, errors);
      for (const f of ['id', 'label', 'part'] as const) {
        const problem = noteProblem(s[f]);
        if (problem) errors.push({ path: `${at}.${f}`, message: `${f} ${problem}` });
      }
      if (s['kind'] !== 'dot') errors.push({ path: `${at}.kind`, message: `Invalid kind ${show(s['kind'])}. Use "dot"` });
      for (const f of ['x', 'y'] as const) if (!unit(s[f])) errors.push({ path: `${at}.${f}`, message: `${f} must be a number from 0 to 1, not ${show(s[f])}` });
      if (typeof s['on'] !== 'boolean') errors.push({ path: `${at}.on`, message: `on must be true or false, not ${show(s['on'])}` });
      if (typeof s['id'] === 'string') {
        if (seen.has(s['id'])) errors.push({ path: `${at}.id`, message: `Duplicate shape id ${show(s['id'])}` });
        seen.add(s['id']);
      }
      if (errors.length === start) out.push({ id: s['id'] as string, kind: 'dot', x: s['x'] as number, y: s['y'] as number, label: s['label'] as string, part: s['part'] as string, on: s['on'] as boolean });
    });
  }
  return errors.length > before ? undefined : { caption: v['caption'] as string, shapes: out };
}

/** Copies for the printer, in the fixed key order. */
export const printPad = (p: PadSpec): unknown => ({ title: p.title, columns: p.columns, buttons: p.buttons.map((b) => ({ key: b.key, label: b.label, name: b.name })) });
export const printReadout = (r: ReadoutSpec): unknown => ({ title: r.title, rows: r.rows.map((x) => ({ id: x.id, label: x.label, part: x.part })) });
export const printIllustration = (i: ItemIllustration): unknown => ({
  caption: i.caption,
  shapes: i.shapes.map((s) => ({ id: s.id, kind: s.kind, x: s.x, y: s.y, label: s.label, part: s.part, on: s.on })),
});
