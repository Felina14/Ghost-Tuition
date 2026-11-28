// @vitest-environment jsdom
import { describe, expect, it } from 'vitest';
import { accessibleName } from '../../../tests/fixtures/accessibleName';
import { parseManifest } from '../../manifest/parse';
import { speechBubble } from '../components/bubble';
import { panel } from '../components/panel';
import { coachCharacter, demoPanelTitle } from './coach';

const recordings = new Set(['recordings/a.json']);
const manifestText = (coach?: string): string =>
  JSON.stringify({
    id: 'demo', title: 'Demo', description: 'A demo', order: 1, landmarkers: ['pose'], normalisation: 'body', supportLevels: ['full', 'none'],
    items: [{ id: 'a', label: 'a', recording: 'recordings/a.json', pass: { consecutiveCorrect: 1 } }], levels: [{ id: 'L1', items: ['a'] }],
    ...(coach !== undefined ? { coach } : {}),
  });
const coachOf = (coach?: string) => {
  const r = parseManifest(manifestText(coach), { recordingPaths: recordings });
  if (!r.ok) throw new Error(JSON.stringify(r.errors));
  return r.manifest.coach;
};

/** What the lesson screen builds for the left panel title and the speech bubble. */
function screenParts(coach: ReturnType<typeof coachOf>) {
  const c = coachCharacter(document, coach, { size: 56 });
  const title = panel(document, { title: demoPanelTitle(c.name), titleId: 'demo-title' });
  const bubble = speechBubble(document, { character: c.element, coachName: c.name });
  bubble.setText('Copy me.');
  return { c, title, bubble };
}

describe('coach character for a manifest', () => {
  it('a ghost manifest gives the ghost character and "Ghost" in the panel title and the bubble', () => {
    const { c, title, bubble } = screenParts(coachOf('ghost'));
    expect(c.element.getAttribute('data-character')).toBe('ghost');
    expect(c.name).toBe('Ghost');
    expect(title.heading.textContent).toBe('Ghost shows you');
    document.body.append(title.element); // aria-labelledby resolves through the document
    expect(accessibleName(title.element)).toBe('Ghost shows you');
    title.element.remove();
    expect(bubble.element.textContent).toContain('Ghost says:');
    expect(bubble.element.querySelector('[data-character="ghost"]')).not.toBeNull();
    expect(bubble.element.textContent).not.toContain('Bones');
    expect(title.element.textContent).not.toContain('Bones');
  });

  it('a bones manifest gives Bones and "Bones shows you"', () => {
    const { c, title, bubble } = screenParts(coachOf('bones'));
    expect(c.element.getAttribute('data-character')).toBe('bones');
    expect(title.heading.textContent).toBe('Bones shows you');
    expect(bubble.element.textContent).toContain('Bones says:');
    expect(bubble.element.querySelector('[data-character="ghost"]')).toBeNull();
  });

  it('a manifest without a coach uses the default, which is Bones', () => {
    const { c, title } = screenParts(coachOf(undefined));
    expect(c.name).toBe('Bones');
    expect(c.element.getAttribute('data-character')).toBe('bones');
    expect(title.heading.textContent).toBe('Bones shows you');
  });

  it('the expression comes from the Coach_Expression through the mapping', () => {
    expect(coachCharacter(document, 'bones', { size: 40, expression: 'cheering' }).element.getAttribute('data-expression')).toBe('cheering');
    expect(coachCharacter(document, 'ghost', { size: 40, expression: 'encouraging' }).element.getAttribute('data-expression')).toBe('thinking');
    expect(coachCharacter(document, 'ghost', { size: 40 }).element.getAttribute('data-expression')).toBe('happy');
  });

  it('passes reduced motion and the label through', () => {
    const still = coachCharacter(document, 'bones', { size: 40, reducedMotion: true, waving: true });
    expect(still.element.getAttribute('class')).not.toContain('bones-bob');
    expect(still.element.querySelector('.bones-wave')).toBeNull();
    const named = coachCharacter(document, 'ghost', { size: 40, label: 'Ghost, smiling' });
    expect(named.element.getAttribute('aria-label')).toBe('Ghost, smiling');
  });
});
