// The live preview inside Phantom Abacus's door on the Hub (home-alive Req 5.5). Three rods you can flick with a tap or the keys; the number above
// them is worked out from the same pure soroban state the lesson uses, never from the picture. No judging, no checker, no camera, no sound.
import type { DoorPreview, DoorPreviewFactory, DoorPreviewHost } from '../../skeleton/index';
import { applyMove, stateOf, valueOf } from './soroban';
import type { BeadState, RodIndex } from './types';

/** Time in ms without a flick after which the beads go back to zero, so the next visitor starts clean. */
const IDLE_MS = 10_000;
const NS = 'http://www.w3.org/2000/svg';
/** Rods from the left of the picture to the right: hundreds, tens, ones. Rod 0 (ones) is the learner's right (tech.md). */
const RODS_LEFT_TO_RIGHT: readonly RodIndex[] = [2, 1, 0];
/** The picture is 150 wide and 150 tall: three columns of 50, a beam at y 46. */
const COL_W = 50;
const BEAM_Y = 46;
const BEAD_GAP = 14;

/**
 * Pure. Taps a bead like a real soroban: the upper bead goes to the beam or back; tapping the i-th lower bead (1 to 4, counted from the beam)
 * brings it and every bead before it to the beam, or, when it is already there, sends it and every bead after it away. A move that is not legal
 * leaves the state as it was.
 */
export function tapBead(state: BeadState, rod: RodIndex, bead: 'upper' | 'lower', index = 1): BeadState {
  const r = state[rod];
  if (bead === 'upper') return applyMove(state, { rod, bead: 'upper', direction: r.upper === 0 ? 'set' : 'remove', count: 1, finger: 'index' }).state;
  if (index < 1 || index > 4 || !Number.isInteger(index)) return state;
  if (index > r.lower) return applyMove(state, { rod, bead: 'lower', direction: 'set', count: index - r.lower, finger: 'thumb' }).state;
  return applyMove(state, { rod, bead: 'lower', direction: 'remove', count: r.lower - (index - 1), finger: 'index' }).state;
}

/** Pure. Adds one (or takes one) at a rod's place value, as the Up and Down keys do. Past 0 or 999 the state stays. */
export function stepRod(state: BeadState, rod: RodIndex, sign: 1 | -1): BeadState {
  const next = valueOf(state) + sign * 10 ** rod;
  return next < 0 || next > 999 ? state : stateOf(next);
}

function svg(doc: Document, tag: string, attrs: Readonly<Record<string, string>>): SVGElement {
  const e = doc.createElementNS(NS, tag);
  for (const [k, v] of Object.entries(attrs)) e.setAttribute(k, v);
  return e;
}

/** Where a bead sits: `active` beads are against the beam, the others rest at the far end of the rod. */
function beadY(bead: 'upper' | 'lower', index: number, active: boolean): number {
  if (bead === 'upper') return active ? BEAM_Y - 10 : 14;
  return active ? BEAM_Y + 10 + (index - 1) * BEAD_GAP : 142 - (4 - index) * BEAD_GAP;
}

export interface AbacusPreview extends DoorPreview {
  /** The beads as the soroban state the number is worked out from. */
  state(): BeadState;
  /** The number shown. */
  shown(): string;
}

export function createAbacusPreview(host: DoorPreviewHost): AbacusPreview {
  const doc = host.element.ownerDocument;
  let state: BeadState = stateOf(0);
  let selected: RodIndex = 0;
  let keyed = false;
  let running = false;
  let timer: ReturnType<typeof setTimeout> | null = null;

  const root = doc.createElement('span');
  root.className = 'bones-door-abacus';
  root.setAttribute('style', 'display:flex;flex-direction:column;align-items:center;justify-content:center;width:100%;height:100%;gap:4px');
  const number = doc.createElement('span');
  number.className = 'bones-door-number';
  number.setAttribute('style', 'font-family:var(--bones-font-display);font-weight:800;font-size:1.75rem;line-height:1;color:var(--bones-bone)');
  const board = svg(doc, 'svg', { viewBox: '0 0 150 150', class: 'bones-door-art bones-door-art--abacus', focusable: 'false', style: 'width:100%;max-height:78%;touch-action:manipulation;cursor:pointer' });
  board.append(svg(doc, 'rect', { x: '2', y: '2', width: '146', height: '146', rx: '10', style: 'fill:var(--bones-board-dark);stroke:var(--bones-wood-light);stroke-width:4' }), svg(doc, 'rect', { x: '4', y: String(BEAM_Y - 3), width: '142', height: '6', style: 'fill:var(--bones-bone)' }));

  const beads = new Map<string, SVGElement>();
  const cursors = new Map<RodIndex, SVGElement>();
  RODS_LEFT_TO_RIGHT.forEach((rod, col) => {
    const cx = col * COL_W + COL_W / 2;
    board.append(svg(doc, 'line', { x1: String(cx), x2: String(cx), y1: '6', y2: '144', style: 'stroke:var(--bones-brass);stroke-width:2' }));
    // The marker of the rod the keys act on: an outline, so the choice is not colour alone. Shown once a key has been used.
    const cursor = svg(doc, 'rect', { x: String(col * COL_W + 3), y: '4', width: String(COL_W - 6), height: '142', rx: '8', 'data-cursor': String(rod), style: 'fill:none;stroke:var(--bones-bone);stroke-width:2;stroke-dasharray:5 4;display:none' });
    cursors.set(rod, cursor);
    board.append(cursor);
    const makeBead = (kind: 'upper' | 'lower', index: number): void => {
      const b = svg(doc, 'path', { d: `M${cx - 17} 0 L${cx - 9} -6 L${cx + 9} -6 L${cx + 17} 0 L${cx + 9} 6 L${cx - 9} 6 Z`, 'data-rod': String(rod), 'data-bead': kind === 'upper' ? 'upper' : `lower-${index}`, style: 'fill:var(--bones-accent-warm)' });
      beads.set(`${rod}:${kind}:${index}`, b);
      board.append(b);
    };
    makeBead('upper', 1);
    for (let i = 1; i <= 4; i += 1) makeBead('lower', i);
    // The hit zones are the whole column slices, larger than the beads, so a finger lands easily. They sit on top and carry no fill.
    const zone = (kind: 'upper' | 'lower', index: number, y: number, h: number): void => {
      const z = svg(doc, 'rect', { x: String(col * COL_W), y: String(y), width: String(COL_W), height: String(h), 'data-zone-rod': String(rod), 'data-zone': kind === 'upper' ? 'upper' : String(index), style: 'fill:transparent' });
      z.addEventListener('click', () => {
        keyed = false;
        selected = rod;
        change(tapBead(state, rod, kind, index));
      });
      board.append(z);
    };
    zone('upper', 1, 0, BEAM_Y - 3);
    for (let i = 1; i <= 4; i += 1) zone('lower', i, BEAM_Y + 3 + (i - 1) * 25, 25);
  });
  root.append(number, board);
  host.element.append(root);

  const draw = (): void => {
    number.textContent = String(valueOf(state));
    for (const rod of RODS_LEFT_TO_RIGHT) {
      const r = state[rod];
      const up = beads.get(`${rod}:upper:1`);
      up?.setAttribute('transform', `translate(0 ${beadY('upper', 1, r.upper === 1)})`);
      up?.setAttribute('style', `fill:var(--bones-accent-warm);opacity:${r.upper === 1 ? 1 : 0.55}`);
      for (let i = 1; i <= 4; i += 1) {
        const b = beads.get(`${rod}:lower:${i}`);
        const active = i <= r.lower;
        b?.setAttribute('transform', `translate(0 ${beadY('lower', i, active)})`);
        b?.setAttribute('style', `fill:var(--bones-accent-warm);opacity:${active ? 1 : 0.55}`);
      }
      const c = cursors.get(rod);
      c?.setAttribute('style', `fill:none;stroke:var(--bones-bone);stroke-width:2;stroke-dasharray:5 4;display:${keyed && rod === selected ? 'block' : 'none'}`);
    }
  };
  const schedule = (): void => {
    if (timer !== null) clearTimeout(timer);
    timer = null;
    if (!running || valueOf(state) === 0) return;
    timer = setTimeout(() => {
      timer = null;
      state = stateOf(0);
      draw();
    }, IDLE_MS);
  };
  function change(next: BeadState): void {
    state = next;
    draw();
    schedule();
  }

  const onKey = (e: Event): void => {
    const k = (e as KeyboardEvent).key;
    if (k === 'ArrowLeft' || k === 'ArrowRight') {
      // The left of the picture is the hundreds rod (rod 2), the right is the ones rod (rod 0).
      selected = Math.min(2, Math.max(0, selected + (k === 'ArrowLeft' ? 1 : -1))) as RodIndex;
      keyed = true;
      draw();
      e.preventDefault();
    } else if (k === 'ArrowUp' || k === 'ArrowDown') {
      keyed = true;
      change(stepRod(state, selected, k === 'ArrowUp' ? 1 : -1));
      e.preventDefault();
    }
  };
  host.element.addEventListener('keydown', onKey);
  draw();

  return {
    start() {
      running = true;
      schedule();
    },
    stop() {
      running = false;
      schedule();
    },
    dispose() {
      running = false;
      schedule();
      host.element.removeEventListener('keydown', onKey);
      root.remove();
    },
    state: () => state,
    shown: () => number.textContent ?? '',
  };
}

/** What Phantom Abacus registers as its `doorPreview`. */
export const doorPreview: DoorPreviewFactory = (host) => createAbacusPreview(host);
