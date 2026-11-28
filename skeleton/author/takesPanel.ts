// The takes list of Author_Mode (the several-takes additions, K3): for the item being recorded, each take with its signer role, its grading warning and the
// controls to preview it, download it, record over it and delete it. Every control is a native button with a name that says which take it is for, so it works
// with the keyboard alone and with a screen reader. It only shows a TakeBook and calls back; it holds no state of its own beyond the form fields.
import { MAX_TAKES_PER_ITEM, SIGNER_LABEL_MAX_CHARS } from '../constants';
import { button } from '../ui/components/button';
import { h } from '../ui/dom';
import { nextFree, occupied, slotsOf, type TakeBook } from './takeBook';

export interface TakesPanelHandlers {
  /** Plays the take in the preview. */
  onPreview(take: number): void;
  /** Offers the take's file as a download. */
  onDownload(take: number): void;
  /** Makes the next recording replace this take. */
  onRecordOver(take: number): void;
  onDelete(take: number): void;
  /** Stores the signer role. Returns an error to show, or null. */
  onSigner(take: number, label: string): string | null;
  /** The grading warning for the take, in words, or null when there is none to give. */
  gradingText(take: number): string | null;
}

export interface TakesPanel {
  readonly element: HTMLElement;
  /** Shows the takes of `item`. `recordInto` is the number the next recording is going to replace, or null for the next free one. */
  show(item: string, book: TakeBook, recordInto: number | null): void;
  hide(): void;
  /** Moves focus to the panel's heading, for after a take is deleted and its buttons are gone. */
  focus(): void;
  destroy(): void;
}

/** The words for where the next recording goes. */
export const nextRecordingText = (take: number | null, free: number | null): string =>
  take !== null ? `The next recording replaces take ${take}.` : free !== null ? `The next recording will be take ${free}.` : `All ${MAX_TAKES_PER_ITEM} takes are used. Record over one or delete one.`;

export function renderTakesPanel(doc: Document, root: HTMLElement, handlers: TakesPanelHandlers): TakesPanel {
  const element = h(doc, 'section', 'bones-takes');
  element.hidden = true;
  const heading = h(doc, 'h3', 'bones-takes-title');
  heading.tabIndex = -1;
  const where = h(doc, 'p', 'bones-note bones-takes-next');
  where.setAttribute('role', 'status');
  const list = h(doc, 'ul', 'bones-takes-list');
  const empty = h(doc, 'p', 'bones-note');
  const message = h(doc, 'p', 'bones-note');
  message.setAttribute('role', 'alert');
  element.append(heading, where, empty, list, message);
  root.append(element);

  return {
    element,
    show(item, book, recordInto) {
      const nums = occupied(book, item);
      element.hidden = false;
      heading.textContent = `Takes of "${item}": ${nums.length} of ${MAX_TAKES_PER_ITEM}`;
      where.textContent = nextRecordingText(recordInto, nextFree(book, item));
      empty.textContent = nums.length === 0 ? 'No takes yet. Record one, and it will be take 1. A sign needs several, ideally from different people.' : '';
      empty.hidden = nums.length > 0;
      message.textContent = '';
      list.replaceChildren();
      for (const n of nums) {
        const slot = slotsOf(book, item)[n - 1];
        const li = h(doc, 'li', 'bones-take');
        li.dataset['take'] = String(n);
        const title = h(doc, 'h4', 'bones-take-title', `Take ${n}`);
        const labelEl = h(doc, 'label', undefined, `Signer role for take ${n} `);
        const input = h(doc, 'input');
        input.type = 'text';
        input.name = `signer-${n}`;
        input.autocomplete = 'off';
        input.maxLength = SIGNER_LABEL_MAX_CHARS * 2;
        input.value = slot?.signer ?? '';
        input.placeholder = 'a role, such as Volunteer';
        labelEl.append(input);
        const save = (): void => {
          message.textContent = handlers.onSigner(n, input.value) ?? '';
        };
        input.addEventListener('change', save);
        input.addEventListener('keydown', (e) => {
          if (e.key === 'Enter') {
            e.preventDefault();
            save();
          }
        });
        const grading = handlers.gradingText(n);
        const note = grading ? h(doc, 'p', 'bones-grading bones-note', grading) : null;
        const actions = h(doc, 'div', 'bones-actions');
        actions.append(
          button(doc, { label: 'Preview', ariaLabel: `Preview take ${n}`, variant: 'secondary', icon: 'play', onClick: () => handlers.onPreview(n) }),
          button(doc, { label: 'Download', ariaLabel: `Download take ${n}`, variant: 'secondary', onClick: () => handlers.onDownload(n) }),
          button(doc, { label: 'Record over', ariaLabel: `Record over take ${n}`, variant: 'secondary', icon: 'record', onClick: () => handlers.onRecordOver(n) }),
          button(doc, { label: 'Delete', ariaLabel: `Delete take ${n}`, variant: 'secondary', onClick: () => handlers.onDelete(n) }),
        );
        li.append(title, labelEl, ...(note ? [note] : []), actions);
        list.append(li);
      }
    },
    hide() {
      element.hidden = true;
    },
    focus() {
      heading.focus();
    },
    destroy() {
      element.remove();
    },
  };
}
