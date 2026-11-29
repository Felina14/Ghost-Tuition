// @vitest-environment jsdom
import { describe, expect, it } from 'vitest';
import type { Chant, ChantState } from './chant';
import { chantNote, renderChant } from './chantView';

// The chant controls and the beat row (app-ghostwriter tasks 8.4, 8.6), with a fake controller.

function fake(initial: Partial<ChantState> = {}, available = true) {
  let state: ChantState = { phase: 'idle', marker: 0, sound: 'on', voice: 'none', bpm: 90, ...initial };
  const listeners = new Set<() => void>();
  const calls: string[] = [];
  const chant: Chant = {
    available: () => available,
    start: () => void calls.push('start'),
    stop: () => void calls.push('stop'),
    setMuted: (m) => void calls.push(`mute:${m}`),
    state: () => state,
    subscribe: (l) => (listeners.add(l), () => void listeners.delete(l)),
    destroy: () => undefined,
  };
  return { chant, calls, set: (s: Partial<ChantState>) => { state = { ...state, ...s }; listeners.forEach((l) => l()); } };
}
function mount(f: ReturnType<typeof fake>, reduced = false) {
  const root = document.createElement('div');
  document.body.append(root);
  const view = renderChant(document, root, { chant: f.chant, label: 'Chant with the ghost', coachName: 'Ghost', reducedMotion: () => reduced });
  const buttons = (): HTMLButtonElement[] => [...root.querySelectorAll('button')];
  const markers = (): HTMLElement[] => [...root.querySelectorAll<HTMLElement>('.bones-beat-marker')];
  return { root, view, buttons, markers, note: () => root.querySelector('.bones-chant-note')?.textContent ?? '' };
}

describe('the chant controls', () => {
  it('has a start button with the label as text and a mute toggle with aria-pressed, both native buttons', () => {
    const m = mount(fake());
    const [start, mute] = m.buttons();
    expect(start?.textContent?.trim()).toBe('Chant with the ghost');
    expect(mute?.textContent?.trim()).toBe('Mute the beat');
    expect(start?.getAttribute('aria-pressed')).toBe('false');
    expect(mute?.getAttribute('aria-pressed')).toBe('false');
    expect(start?.tagName).toBe('BUTTON');
    expect(start?.tabIndex).toBe(0);
    expect(m.root.querySelector('.bones-chant')?.getAttribute('role')).toBe('group');
  });

  it('is hidden when no beat was asked for', () => {
    const m = mount(fake({}, false));
    expect((m.root.querySelector('.bones-chant') as HTMLElement).hidden).toBe(true);
  });

  it('start starts the chant; while it plays the same button is pressed and stops it', () => {
    const f = fake();
    const m = mount(f);
    m.buttons()[0]?.click();
    expect(f.calls).toEqual(['start']);
    f.set({ phase: 'playing' });
    expect(m.buttons()[0]?.getAttribute('aria-pressed')).toBe('true');
    m.buttons()[0]?.click();
    expect(f.calls).toEqual(['start', 'stop']);
  });

  it('the mute toggle works only while playing with sound, and its state is aria-pressed', () => {
    const f = fake();
    const m = mount(f);
    m.buttons()[1]?.click();
    expect(f.calls).toEqual([]); // not playing: nothing to mute
    f.set({ phase: 'playing', sound: 'on' });
    m.buttons()[1]?.click();
    expect(f.calls).toEqual(['mute:true']);
    f.set({ sound: 'muted' });
    expect(m.buttons()[1]?.getAttribute('aria-pressed')).toBe('true');
    m.buttons()[1]?.click();
    expect(f.calls).toEqual(['mute:true', 'mute:false']);
    f.set({ sound: 'unavailable' });
    expect(m.buttons()[1]?.getAttribute('aria-disabled')).toBe('true');
    m.buttons()[1]?.click();
    expect(f.calls).toHaveLength(2);
  });
});

describe('the visual beat (Req 11.5)', () => {
  it('is hidden until the chant plays, then one marker is current, by a ring (data) and a different symbol, not by colour', () => {
    const f = fake();
    const m = mount(f);
    expect((m.root.querySelector('.bones-beat-row') as HTMLElement).hidden).toBe(true);
    f.set({ phase: 'playing', marker: 2 });
    expect((m.root.querySelector('.bones-beat-row') as HTMLElement).hidden).toBe(false);
    expect(m.markers()).toHaveLength(4);
    expect(m.markers().map((x) => x.dataset['current'])).toEqual(['false', 'false', 'true', 'false']);
    expect(m.markers().map((x) => x.textContent)).toEqual(['○', '○', '◉', '○']);
    expect(m.markers()[2]?.getAttribute('aria-current')).toBe('true');
    expect(m.markers()[0]?.hasAttribute('aria-current')).toBe(false);
    expect(m.markers().every((x) => x.getAttribute('aria-label')?.startsWith('Beat '))).toBe(true);
    f.set({ marker: 3 });
    expect(m.markers().map((x) => x.textContent)).toEqual(['○', '○', '○', '◉']);
  });

  it('under reduced motion the row is static: the first marker stays outlined and nothing moves with the beat', () => {
    const f = fake();
    const m = mount(f, true);
    f.set({ phase: 'playing', marker: 3 });
    expect(m.markers().map((x) => x.dataset['current'])).toEqual(['true', 'false', 'false', 'false']);
    f.set({ marker: 1 });
    expect(m.markers().map((x) => x.dataset['current'])).toEqual(['true', 'false', 'false', 'false']);
    expect(m.note()).toContain('A steady beat, 90 a minute.');
  });

  it('goes back to rest when the chant ends', () => {
    const f = fake({ phase: 'playing' });
    const m = mount(f);
    f.set({ phase: 'ended' });
    expect((m.root.querySelector('.bones-beat-row') as HTMLElement).hidden).toBe(true);
    expect(m.markers().every((x) => x.textContent === '○')).toBe(true);
    expect(m.note()).toBe('The chant is over.');
  });
});

describe('chantNote (words for every state)', () => {
  const s = (o: Partial<ChantState>): ChantState => ({ phase: 'playing', marker: 0, sound: 'on', voice: 'speaking', bpm: 90, ...o });
  it('names what is going on, in words', () => {
    expect(chantNote(s({ phase: 'idle' }), 'Ghost', false)).toBe('');
    expect(chantNote(s({}), 'Ghost', false)).toBe('Ghost is chanting. Follow the beat.');
    expect(chantNote(s({ voice: 'none' }), 'Ghost', false)).toBe('Read the chant along with the beat.');
    expect(chantNote(s({ voice: 'unavailable' }), 'Ghost', false)).toContain('cannot chant out loud now');
    expect(chantNote(s({ sound: 'unavailable' }), 'Ghost', false)).toContain('no sound here');
    expect(chantNote(s({ sound: 'muted' }), 'Ghost', false)).toContain('The beat sound is off.');
    expect(chantNote(s({ phase: 'ended' }), 'Ghost', false)).toBe('The chant is over.');
  });
});
