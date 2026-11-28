import { h } from '../ui/dom';
import { button } from '../ui/components/button';
import { attemptsToCsv } from './csv';
import { attemptsToJson } from './json';
import type { PracticeLog } from './log';
import { tallyOf } from './tally';

/** Saves a text file for the learner: a name, a MIME type and the text. The browser version makes a Blob; tests pass a recording fake. */
export type Downloader = (filename: string, mime: string, text: string) => void;

export interface PracticePanelDeps {
  readonly appId: string;
  readonly log: PracticeLog;
  readonly download: Downloader;
  /** Epoch milliseconds, for the file names. */
  readonly epoch: () => number;
}

export interface PracticePanel {
  readonly element: HTMLElement;
  destroy(): void;
}

export const LOG_FULL_TEXT = 'Log full: download and clear';

let panelCounter = 0;

/** A file name that is safe on any system: the app id with anything but letters, digits, dot, dash and underscore replaced. */
export function practiceFileName(appId: string, epoch: number, extension: 'csv' | 'json'): string {
  return `bones-${appId.replace(/[^A-Za-z0-9._-]/g, '_')}-practice-${Math.round(epoch)}.${extension}`;
}

/** The labelled counts, in words and numbers, never colour alone: "Attempts 12, Correct 7, Mistake 3, Uncertain 2". */
export function tallyText(log: PracticeLog): string {
  const t = tallyOf(log.records());
  return `Attempts ${t.attempts}, Correct ${t.correct}, Mistake ${t.mistake}, Uncertain ${t.uncertain}${log.full() ? `. ${LOG_FULL_TEXT}` : ''}`;
}

/**
 * The small practice region for the bottom of the lesson stage (Req 21.6, 21.7, 21.10): a heading, the labelled counts in a polite status
 * region, and "Download CSV", "Download JSON" and "Clear log" buttons. It reads the log and calls the downloader, nothing else. No flashing.
 */
export function renderPracticePanel(doc: Document, deps: PracticePanelDeps): PracticePanel {
  const id = `bones-practice-${++panelCounter}`;
  const root = h(doc, 'section', 'bones-practice');
  root.setAttribute('aria-labelledby', id);
  const title = h(doc, 'h2', 'bones-practice-title', 'Practice test');
  title.id = id;
  const status = h(doc, 'p', 'bones-practice-tally');
  status.setAttribute('role', 'status');
  status.setAttribute('aria-live', 'polite');
  const save = (extension: 'csv' | 'json'): void => {
    const records = deps.log.records();
    const text = extension === 'csv' ? attemptsToCsv(records) : attemptsToJson(deps.appId, records);
    deps.download(practiceFileName(deps.appId, deps.epoch(), extension), extension === 'csv' ? 'text/csv;charset=utf-8' : 'application/json;charset=utf-8', text);
  };
  const csv = button(doc, { label: 'Download CSV', variant: 'secondary', onClick: () => save('csv') });
  const json = button(doc, { label: 'Download JSON', variant: 'secondary', onClick: () => save('json') });
  const clear = button(doc, { label: 'Clear log', variant: 'secondary', onClick: () => deps.log.clear() });
  root.append(title, status, csv, json, clear);
  const refresh = (): void => void (status.textContent = tallyText(deps.log));
  refresh();
  const off = deps.log.subscribe(refresh);
  return {
    element: root,
    destroy() {
      off();
      root.remove();
    },
  };
}
