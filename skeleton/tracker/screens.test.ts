// @vitest-environment jsdom
import { describe, expect, it, vi } from 'vitest';
import { accessibleName } from '../../tests/fixtures/accessibleName';
import type { PartStatus, RequiredPartName } from '../types/frame';
import { primaryButtons } from '../ui/components/button';
import { calibrationChecklistRows, calibrationRows, EXPLANATION, PART_HINTS, renderCalibration, renderExplanation, renderUnavailable, SKIP_LABEL, unavailableView } from './ui';

// visual-design 5.4: calibration, explanation and unavailable screens built from the shared components.

const ALL: RequiredPartName[] = ['leftShoulder', 'rightShoulder', 'head', 'leftHand', 'rightHand'];
const parts = (d: Partial<Record<RequiredPartName, boolean>>): Record<RequiredPartName, PartStatus> => Object.fromEntries(ALL.map((n) => [n, { detected: d[n] ?? false, confidence: 1 }])) as Record<RequiredPartName, PartStatus>;
const host = (): HTMLElement => {
  document.body.innerHTML = '<div id="h"></div>';
  return document.getElementById('h') as HTMLElement;
};

describe('calibration checklist', () => {
  const required: RequiredPartName[] = ['head', 'leftHand', 'rightHand'];

  it('is a real list of rows, each with an icon, a label and a status badge; every row starts waiting', () => {
    const root = host();
    renderCalibration(document, root, required);
    const list = root.querySelector('ul.bones-checklist') as HTMLUListElement;
    expect(list).not.toBeNull();
    const rows = [...list.children];
    expect(rows.map((r) => r.tagName)).toEqual(['LI', 'LI', 'LI']);
    for (const r of rows) {
      expect(r.querySelector('.bones-check-icon svg')?.getAttribute('aria-hidden')).toBe('true');
      expect(r.querySelector('.bones-badge')?.textContent).toBe('Waiting');
      expect(r.querySelector('.bones-badge svg')).not.toBeNull();
    }
    expect(rows.map((r) => r.querySelector('.bones-check-label')?.textContent)).toEqual(['Head', 'Left hand', 'Right hand']);
  });

  it('shows done and needs attention with an icon and text each, and a plain-words hint for attention rows only', () => {
    const root = host();
    const p = renderCalibration(document, root, required);
    p.update(parts({ head: true }));
    const rows = [...root.querySelectorAll('.bones-check-row')];
    expect(rows.map((r) => r.getAttribute('data-status'))).toEqual(['done', 'attention', 'attention']);
    expect(rows.map((r) => r.querySelector('.bones-badge')?.textContent)).toEqual(['Done', 'Needs attention', 'Needs attention']);
    expect(rows[0]?.querySelector('.bones-check-hint')).toBeNull();
    expect(rows[1]?.querySelector('.bones-check-hint')?.textContent).toBe(PART_HINTS.leftHand);
    // The three statuses draw three different icons.
    const icons = new Set([
      rows[0]?.querySelector('.bones-badge svg')?.innerHTML,
      rows[1]?.querySelector('.bones-badge svg')?.innerHTML,
      renderCalibration(document, host(), required) && document.querySelector('.bones-badge svg')?.innerHTML,
    ]);
    expect(icons.size).toBe(3);
  });

  it('updates rows in place without moving focus', () => {
    const root = host();
    const p = renderCalibration(document, root, required, { skip: () => undefined });
    const skip = [...root.querySelectorAll('button')].find((b) => b.textContent === SKIP_LABEL) as HTMLButtonElement;
    skip.focus();
    const firstRow = root.querySelector('.bones-check-row');
    p.update(parts({ head: true }));
    p.update(parts({ head: true, leftHand: true }));
    p.update(parts({}));
    expect(document.activeElement).toBe(skip);
    expect(root.querySelector('.bones-check-row')).toBe(firstRow);
  });

  it('offers "Skip, use the keyboard" only where a path without the camera exists', () => {
    const skip = vi.fn();
    const withSkip = host();
    renderCalibration(document, withSkip, required, { skip });
    const b = [...withSkip.querySelectorAll('button')].find((x) => x.textContent === SKIP_LABEL);
    expect(SKIP_LABEL).toBe('Skip, use the keyboard');
    b?.click();
    expect(skip).toHaveBeenCalledOnce();
    const without = host();
    renderCalibration(document, without, required);
    expect(without.querySelectorAll('button')).toHaveLength(0);
  });

  it('keeps the prompt and the section name, and destroy removes it', () => {
    const root = host();
    const p = renderCalibration(document, root, required);
    expect(root.textContent).toContain('Stand so your head and hands are visible.');
    expect(root.querySelector('section[aria-label="Calibration"]')).not.toBeNull();
    p.destroy();
    expect(root.querySelector('section[aria-label="Calibration"]')).toBeNull();
  });

  it('the rows still come from calibrationRows: same parts, same order, detected means done', () => {
    for (const d of [{}, { head: true }, { head: true, leftHand: true, rightHand: true }] as Partial<Record<RequiredPartName, boolean>>[]) {
      const base = calibrationRows(required, parts(d));
      const rows = calibrationChecklistRows(required, parts(d));
      expect(rows.map((r) => r.key)).toEqual(base.map((r) => r.part));
      expect(rows.map((r) => r.status === 'done')).toEqual(base.map((r) => r.detected));
    }
  });
});

describe('explanation and unavailable screens', () => {
  it('explanation: a panel with Bones thinking, the reason in words, and one primary button that has focus', () => {
    const root = host();
    const confirm = vi.fn();
    renderExplanation(document, root, { confirm });
    const section = root.querySelector('section.bones-panel') as HTMLElement;
    expect(accessibleName(section)).toBe(EXPLANATION.title);
    expect(section.textContent).toContain('Your video stays in your browser');
    expect(section.querySelector('svg[data-character="bones"]')?.getAttribute('data-expression')).toBe('thinking');
    expect(primaryButtons(root)).toHaveLength(1);
    expect(document.activeElement).toBe(primaryButtons(root)[0]);
    expect(document.activeElement?.textContent).toBe(EXPLANATION.confirmLabel);
    (document.activeElement as HTMLButtonElement).click();
    expect(confirm).toHaveBeenCalledOnce();
  });

  it('unavailable: role="alert", Try again is the primary with focus, and the non-camera path is secondary', () => {
    const root = host();
    const retry = vi.fn();
    const nonCamera = vi.fn();
    renderUnavailable(document, root, unavailableView('denied', true), { retry, nonCamera });
    const section = root.querySelector('section') as HTMLElement;
    expect(section.getAttribute('role')).toBe('alert');
    expect(section.textContent).toMatch(/camera is unavailable/i);
    expect(primaryButtons(root).map((b) => b.textContent)).toEqual(['Try again']);
    expect(document.activeElement?.textContent).toBe('Try again');
    const alt = [...root.querySelectorAll('button')].find((b) => b.textContent === 'Continue without the camera') as HTMLButtonElement;
    expect(alt.classList.contains('bones-btn--secondary')).toBe(true);
    alt.click();
    expect(nonCamera).toHaveBeenCalledOnce();
  });

  it('unavailable without a non-camera path offers only Try again', () => {
    const root = host();
    renderUnavailable(document, root, unavailableView('no-camera', false), { retry: () => undefined });
    expect([...root.querySelectorAll('button')].map((b) => b.textContent)).toEqual(['Try again']);
  });
});
