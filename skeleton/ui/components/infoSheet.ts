// The info sheet: a modal dialog that holds what must not sit on a Look bar screen: disclaimers, sources and key lists (theme.md, "Look bar").
// Generic: the caller gives the title and the sections. Built with createElement, never innerHTML.
import { h } from '../dom';
import { button } from './button';

export interface InfoSection {
  readonly heading: string;
  /** Plain lines (each a paragraph), or ready-made elements. */
  readonly body: readonly (string | HTMLElement)[];
}

export interface InfoSheet {
  /** The `<dialog>`. Append it anywhere in the page; it shows only while open. */
  readonly element: HTMLElement;
  /** Opens the sheet. Focus moves into it, and returns to `opener` (or the previously focused element) on close. */
  open(opener?: HTMLElement | null): void;
  close(): void;
  isOpen(): boolean;
  /** Replaces the sections. */
  setSections(sections: readonly InfoSection[]): void;
  destroy(): void;
}

let nextId = 0;

/** A modal sheet with a title, sections and one Close button. Esc closes it. With no native `showModal` (a test, an old browser) it opens by the `open` attribute. */
export function infoSheet(doc: Document, opts: { readonly title: string; readonly sections: readonly InfoSection[] }): InfoSheet {
  const dialog = h(doc, 'dialog', 'bones-sheet') as HTMLDialogElement;
  const titleId = `bones-sheet-${++nextId}`;
  dialog.setAttribute('aria-labelledby', titleId);
  const title = h(doc, 'h2', 'bones-sheet-title', opts.title);
  title.id = titleId;
  const body = h(doc, 'div', 'bones-sheet-body');
  const close = button(doc, { label: 'Close', variant: 'secondary', onClick: () => api.close() });
  dialog.append(title, body, close);

  let returnTo: HTMLElement | null = null;
  const fill = (sections: readonly InfoSection[]): void => {
    body.replaceChildren();
    for (const s of sections) {
      const sec = h(doc, 'section', 'bones-sheet-section');
      sec.append(h(doc, 'h3', 'bones-sheet-heading', s.heading));
      for (const part of s.body) sec.append(typeof part === 'string' ? h(doc, 'p', undefined, part) : part);
      body.append(sec);
    }
  };
  fill(opts.sections);

  const onKey = (e: KeyboardEvent): void => {
    if (e.key !== 'Escape' || !dialog.hasAttribute('open')) return;
    e.preventDefault();
    api.close();
  };
  const onCancel = (e: Event): void => {
    e.preventDefault(); // the native cancel would close without returning focus
    api.close();
  };
  dialog.addEventListener('keydown', onKey);
  dialog.addEventListener('cancel', onCancel);

  const api: InfoSheet = {
    element: dialog,
    open(opener) {
      if (dialog.hasAttribute('open')) return;
      returnTo = opener ?? (doc.activeElement as HTMLElement | null);
      if (typeof dialog.showModal === 'function') {
        try {
          dialog.showModal();
        } catch {
          dialog.setAttribute('open', '');
        }
      } else dialog.setAttribute('open', '');
      close.focus();
    },
    close() {
      if (!dialog.hasAttribute('open')) return;
      if (typeof dialog.close === 'function') {
        try {
          dialog.close();
        } catch {
          dialog.removeAttribute('open');
        }
      } else dialog.removeAttribute('open');
      dialog.removeAttribute('open');
      returnTo?.focus();
      returnTo = null;
    },
    isOpen: () => dialog.hasAttribute('open'),
    setSections: fill,
    destroy() {
      dialog.removeEventListener('keydown', onKey);
      dialog.removeEventListener('cancel', onCancel);
      dialog.remove();
    },
  };
  return api;
}
