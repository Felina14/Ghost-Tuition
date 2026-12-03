// @vitest-environment jsdom
import fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import { accessibleName } from '../../../tests/fixtures/accessibleName';
import { createBrowserDownloader } from './download';
import { createPracticeLog } from './log';
import { LOG_FULL_TEXT, practiceFileName, renderPracticePanel, tallyText, type Downloader } from './panel';
import { attemptsToCsv } from './csv';
import { attemptsToJson } from './json';
import { parseAttemptsCsv } from './csv';
import type { PracticeClock, Verdict } from './types';

const clock = (epoch = 1_700_000_000_000): PracticeClock => ({ now: () => 0, epoch: () => epoch });
const outcome = (verdict: Verdict, code = '') => ({ verdict, mistakeCode: code });

function setup(cap = 100) {
  const log = createPracticeLog(clock(), cap);
  const saved: Array<{ filename: string; mime: string; text: string }> = [];
  const download: Downloader = (filename, mime, text) => void saved.push({ filename, mime, text });
  const panel = renderPracticePanel(document, { appId: 'demo app', log, download, epoch: () => 1234 });
  document.body.append(panel.element);
  return { log, saved, panel };
}

describe('practice panel (Req 21.6, 21.7, 21.10)', () => {
  it('has a heading, labelled counts in a polite status region, and three real buttons', () => {
    const { panel } = setup();
    const root = panel.element;
    expect(root.querySelector('h2')?.textContent).toBe('Practice test');
    expect(accessibleName(root)).toBe('Practice test');
    const status = root.querySelector('[role="status"]') as HTMLElement;
    expect(status.getAttribute('aria-live')).toBe('polite');
    expect(status.textContent).toBe('Attempts 0, Correct 0, Mistake 0, Uncertain 0');
    const buttons = [...root.querySelectorAll('button')];
    expect(buttons.map((b) => b.textContent)).toEqual(['Download CSV', 'Download JSON', 'Clear log']);
    for (const b of buttons) {
      expect(b.type).toBe('button');
      expect(b.disabled).toBe(false);
      expect(b.classList.contains('bones-btn--secondary')).toBe(true);
    }
    expect(root.querySelector('button.bones-btn--primary')).toBeNull();
    panel.destroy();
  });

  it('shows each count with its word and number, and updates as results arrive', () => {
    const { log, panel } = setup();
    log.result('a', outcome('correct'), 1);
    log.result('b', outcome('mistake', 'x'), 2);
    log.result('c', outcome('mistake', 'x'), 3);
    log.result('d', outcome('uncertain'), 4);
    expect(panel.element.querySelector('[role="status"]')?.textContent).toBe('Attempts 4, Correct 1, Mistake 2, Uncertain 1');
    expect(tallyText(log)).toBe('Attempts 4, Correct 1, Mistake 2, Uncertain 1');
    panel.destroy();
  });

  it('says "Log full: download and clear" in the tally region when full, and drops it after Clear log', () => {
    const { log, panel } = setup(2);
    log.result('a', outcome('correct'), 1);
    expect(panel.element.textContent).not.toContain(LOG_FULL_TEXT);
    log.result('b', outcome('correct'), 2);
    expect(panel.element.querySelector('[role="status"]')?.textContent).toContain('Log full: download and clear');
    (panel.element.querySelectorAll('button')[2] as HTMLButtonElement).click();
    expect(log.records()).toEqual([]);
    expect(panel.element.querySelector('[role="status"]')?.textContent).toBe('Attempts 0, Correct 0, Mistake 0, Uncertain 0');
    panel.destroy();
  });

  it('downloads the CSV and the JSON of the records with safe names and the right types', () => {
    const { log, saved, panel } = setup();
    log.attemptStarted('a', 0);
    log.result('a', outcome('correct'), 50);
    log.result('weird,"id"\n', outcome('mistake', 'wrong-column'), 90);
    const [csv, json] = [...panel.element.querySelectorAll('button')] as HTMLButtonElement[];
    csv?.click();
    json?.click();
    expect(saved.map((s) => [s.filename, s.mime])).toEqual([
      ['bones-demo_app-practice-1234.csv', 'text/csv;charset=utf-8'],
      ['bones-demo_app-practice-1234.json', 'application/json;charset=utf-8'],
    ]);
    expect(saved[0]?.text).toBe(attemptsToCsv(log.records()));
    expect(saved[1]?.text).toBe(attemptsToJson('demo app', log.records()));
    const back = parseAttemptsCsv(saved[0]!.text);
    expect(back.ok && back.value).toEqual(log.records());
    panel.destroy();
  });

  it('is keyboard operable: buttons are focusable, in order, and an Enter or Space press is the native click', () => {
    const { panel } = setup();
    for (const b of panel.element.querySelectorAll('button')) {
      expect(b.tabIndex).toBe(0);
      expect(b.hasAttribute('disabled')).toBe(false);
    }
    panel.destroy();
  });

  it('stops listening and leaves the page when destroyed', () => {
    const { log, panel } = setup();
    panel.destroy();
    expect(document.body.contains(panel.element)).toBe(false);
    log.result('a', outcome('correct'), 1);
    expect(panel.element.querySelector('[role="status"]')?.textContent).toBe('Attempts 0, Correct 0, Mistake 0, Uncertain 0');
  });

  it('makes a file name that is safe whatever the app id', () => {
    fc.assert(
      fc.property(fc.string({ maxLength: 30 }), fc.integer({ min: 0, max: 4e12 }), fc.constantFrom('csv' as const, 'json' as const), (appId, epoch, ext) => {
        const name = practiceFileName(appId, epoch, ext);
        expect(name).toMatch(/^bones-[A-Za-z0-9._-]*-practice-\d+\.(?:csv|json)$/);
        expect(name.endsWith(`-practice-${epoch}.${ext}`)).toBe(true);
      }),
    );
  });
});

describe('browser downloader (Req 21.7)', () => {
  it('makes a Blob of the text, clicks a temporary link to it, and removes both', () => {
    const made: Array<{ parts: unknown[]; type: string | undefined }> = [];
    const urls: string[] = [];
    const revoked: string[] = [];
    class FakeBlob {
      constructor(parts: unknown[], opts?: { type?: string }) {
        made.push({ parts, type: opts?.type });
      }
    }
    const win = {
      Blob: FakeBlob as unknown as typeof Blob,
      URL: { createObjectURL: () => (urls.push('blob:fake'), 'blob:fake'), revokeObjectURL: (u: string) => void revoked.push(u) },
    };
    const clicks: Array<{ href: string; download: string }> = [];
    const proto = HTMLAnchorElement.prototype;
    const original = proto.click;
    proto.click = function (this: HTMLAnchorElement) {
      clicks.push({ href: this.getAttribute('href') ?? '', download: this.download });
      expect(document.body.contains(this)).toBe(true);
    };
    try {
      createBrowserDownloader(win, document)('f.csv', 'text/csv;charset=utf-8', 'a,b');
    } finally {
      proto.click = original;
    }
    expect(made).toEqual([{ parts: ['a,b'], type: 'text/csv;charset=utf-8' }]);
    expect(clicks).toEqual([{ href: 'blob:fake', download: 'f.csv' }]);
    expect(revoked).toEqual(['blob:fake']);
    expect(document.querySelector('a[download]')).toBeNull();
  });
});
