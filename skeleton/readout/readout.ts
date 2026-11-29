// The live readout (manifest `readout`): named on or off indicators fed by the Interpreter, shown with a shape, a label and the word "down" or "up", never colour alone.
// A row that a mistake points at gets an outline and a text label. A polite line says what changed. Output only: it reads state and decides nothing. Generic.
import type { ReadoutRow, ReadoutSpec } from '../types/lesson';
import { h, svgEl } from '../ui/dom';
import { iconSvg } from '../ui/icons';
import { highlightFor } from '../ui/partMatch';

export const READOUT_DOWN = 'down';
export const READOUT_UP = 'up';
/** The text label of a row that a mistake points at. */
export const READOUT_MARK_TEXT = 'Check this one';

/** One state for each row, in the row order: true only when the Interpreter said `true` for the row's id. A missing or non-boolean value is off, and so is no data at all. */
export function indicatorStates(rows: readonly ReadoutRow[], raw: Readonly<Record<string, unknown>> | null): Record<string, boolean> {
  return Object.fromEntries(rows.map((r) => [r.id, raw !== null && raw[r.id] === true]));
}

export interface ReadoutInput {
  /** What the Interpreter shows now, or null when it shows nothing (every row is off). */
  readonly states: Readonly<Record<string, unknown>> | null;
  /** The `bodyPart` of the last mistake, or null. */
  readonly mistakePart: string | null;
}

export interface ReadoutView {
  readonly element: HTMLElement;
  update(input: ReadoutInput): void;
  /** The state shown for each row now. */
  shown(): Readonly<Record<string, boolean>>;
  destroy(): void;
}

let counter = 0;

export function renderReadout(doc: Document, root: HTMLElement, spec: ReadoutSpec): ReadoutView {
  const id = `bones-readout-${++counter}`;
  const wrap = h(doc, 'section', 'bones-readout');
  wrap.setAttribute('role', 'group');
  wrap.setAttribute('aria-labelledby', `${id}-title`);
  const title = h(doc, 'p', 'bones-readout-title', spec.title);
  title.id = `${id}-title`;
  const list = h(doc, 'ul', 'bones-readout-list');
  const live = h(doc, 'p', 'bones-readout-live');
  live.setAttribute('role', 'status');
  live.setAttribute('aria-live', 'polite');
  wrap.append(title, list, live);

  const rows = spec.rows.map((r) => {
    const li = h(doc, 'li', 'bones-readout-row');
    li.dataset['id'] = r.id;
    const shape = svgEl(doc, 'svg', { viewBox: '0 0 20 20', class: 'bones-readout-shape', 'aria-hidden': 'true', focusable: 'false' });
    shape.append(svgEl(doc, 'circle', { cx: '10', cy: '10', r: '7', class: 'bones-readout-dot' }));
    const label = h(doc, 'span', 'bones-readout-label', r.label);
    const word = h(doc, 'span', 'bones-readout-word', READOUT_UP);
    const mark = h(doc, 'span', 'bones-readout-mark');
    mark.hidden = true;
    mark.append(iconSvg(doc, 'warning'), h(doc, 'span', 'bones-readout-mark-text', READOUT_MARK_TEXT));
    li.append(shape, label, word, mark);
    list.append(li);
    return { spec: r, li, word, mark };
  });
  root.append(wrap);

  let shown: Record<string, boolean> = indicatorStates(spec.rows, null);
  function update(input: ReadoutInput): void {
    const next = indicatorStates(spec.rows, input.states);
    const marked = new Set(input.mistakePart === null ? [] : highlightFor(input.mistakePart, spec.rows));
    const changes: string[] = [];
    for (const r of rows) {
      const on = next[r.spec.id] === true;
      if (on !== shown[r.spec.id]) changes.push(`${r.spec.label} ${on ? READOUT_DOWN : READOUT_UP}`);
      r.li.dataset['down'] = String(on);
      r.li.dataset['marked'] = String(marked.has(r.spec.id));
      r.word.textContent = on ? READOUT_DOWN : READOUT_UP;
      r.mark.hidden = !marked.has(r.spec.id);
    }
    if (changes.length > 0) live.textContent = changes.join('. ');
    shown = next;
  }
  update({ states: null, mistakePart: null });

  return { element: wrap, update, shown: () => ({ ...shown }), destroy: () => wrap.remove() };
}
