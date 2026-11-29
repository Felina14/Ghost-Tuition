// The chant controls and the visual beat (G3): a "Chant with the coach" button, a "Mute the beat" button, a row of beat markers, and a note in words.
// Everything is native, keyboard-operable and visible as text. The current marker is shown by shape (a ring and a different symbol) and position,
// never by colour alone. Under reduced motion the row is static: nothing moves or fades, and one marker stays outlined while the beat plays.
import { BEAT_MARKERS } from '../constants';
import { button } from '../ui/components/button';
import { h } from '../ui/dom';
import type { Chant, ChantState } from './chant';

export interface ChantViewDeps {
  readonly chant: Chant;
  /** The visible text of the start button, for example "Chant with the ghost". */
  readonly label: string;
  /** The name of the coach, for the notes ("The ghost is chanting"). */
  readonly coachName: string;
  readonly reducedMotion: () => boolean;
}

export interface ChantView {
  readonly element: HTMLElement;
  /** Re-reads the controller. Call it when the recap changes; the view also listens to the controller itself. */
  refresh(): void;
  destroy(): void;
}

export const MUTE_LABEL = 'Mute the beat';
/** Shown with the markers and read by assistive technology. */
export const BEAT_ROW_LABEL = 'Beat';

/** The note in words for a chant state. Pure. Empty when there is nothing to say. */
export function chantNote(s: ChantState, coachName: string, reduced: boolean): string {
  if (s.phase === 'idle') return '';
  if (s.phase === 'ended') return 'The chant is over.';
  const parts: string[] = [];
  if (s.voice === 'speaking') parts.push(`${coachName} is chanting. Follow the beat.`);
  else if (s.voice === 'unavailable') parts.push(`${coachName} cannot chant out loud now. Read the chant along with the beat.`);
  else parts.push('Read the chant along with the beat.');
  if (s.sound === 'unavailable') parts.push('There is no sound here, so follow the beat on the screen.');
  else if (s.sound === 'muted') parts.push('The beat sound is off.');
  if (reduced && s.bpm !== null) parts.push(`A steady beat, ${Math.round(s.bpm)} a minute.`);
  return parts.join(' ');
}

export function renderChant(doc: Document, root: HTMLElement, deps: ChantViewDeps): ChantView {
  const { chant } = deps;
  const wrap = h(doc, 'div', 'bones-chant');
  wrap.setAttribute('role', 'group');
  wrap.setAttribute('aria-label', deps.label);
  const start = button(doc, { label: deps.label, variant: 'secondary', pressed: false });
  const mute = button(doc, { label: MUTE_LABEL, variant: 'secondary', pressed: false });
  const row = h(doc, 'ol', 'bones-beat-row');
  row.setAttribute('aria-label', BEAT_ROW_LABEL);
  const markers: HTMLElement[] = [];
  for (let i = 0; i < BEAT_MARKERS; i++) {
    const li = h(doc, 'li', 'bones-beat-marker');
    li.setAttribute('aria-label', `Beat ${i + 1}`);
    li.textContent = '○';
    markers.push(li);
    row.append(li);
  }
  const note = h(doc, 'p', 'bones-chant-note');
  note.setAttribute('role', 'status');
  wrap.append(start, mute, row, note);
  root.append(wrap);

  const render = (): void => {
    const s = chant.state();
    wrap.hidden = !chant.available();
    const playing = s.phase === 'playing';
    start.setAttribute('aria-pressed', String(playing));
    mute.setAttribute('aria-pressed', String(s.sound === 'muted'));
    mute.setAttribute('aria-disabled', String(!playing || s.sound === 'unavailable'));
    row.hidden = !playing;
    // Reduced motion: the first marker stays outlined, so the row is a static picture of the beat (no marker moves or fades).
    const current = !playing ? -1 : deps.reducedMotion() ? 0 : s.marker;
    markers.forEach((m, i) => {
      const on = i === current;
      m.dataset['current'] = String(on);
      m.textContent = on ? '◉' : '○';
      if (on) m.setAttribute('aria-current', 'true');
      else m.removeAttribute('aria-current');
    });
    note.textContent = chantNote(s, deps.coachName, deps.reducedMotion());
  };

  start.addEventListener('click', () => {
    if (chant.state().phase === 'playing') chant.stop();
    else chant.start();
  });
  mute.addEventListener('click', () => {
    if (mute.getAttribute('aria-disabled') === 'true') return;
    chant.setMuted(chant.state().sound !== 'muted');
  });
  const off = chant.subscribe(render);
  render();

  return {
    element: wrap,
    refresh: render,
    destroy() {
      off();
      wrap.remove();
    },
  };
}
