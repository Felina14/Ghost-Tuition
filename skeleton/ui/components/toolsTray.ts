import { h } from '../dom';
import { iconSvg } from '../icons';
import { button } from './button';

export interface ToolsTray {
  /** Opens and closes the tray. `aria-expanded` and `aria-controls` are set, and the icon changes with the state. */
  readonly toggle: HTMLButtonElement;
  /** The overlay panel: `role="region"`, hidden while collapsed. Never in the page flow, so opening it moves nothing. */
  readonly panel: HTMLElement;
  /**
   * Puts a tool in the tray. With `disabledReason` the tool stays in place, is disabled, and the reason shows as text
   * under it and is read after its name (theme.md: never remove a control to disable it).
   */
  add(id: string, el: HTMLElement, disabledReason?: string): void;
  /** How many tools the tray holds. The toggle is shown only when this is at least one (lean-skeleton Req 6.2). */
  size(): number;
  open(): void;
  close(): void;
  isOpen(): boolean;
  /** Calls `fn` after the tray opens or closes (the screen gives the ghosts the new keep-out rectangles). Returns the unsubscribe function. */
  onChange(fn: (open: boolean) => void): () => void;
}

let nextId = 0;

type Disableable = HTMLElement & { disabled: boolean };
const canDisable = (el: HTMLElement): el is Disableable => 'disabled' in el;

/**
 * The collapsible Tools tray of the lean screen (lean-ui design, "Tools tray"). Collapsed by default. With no tools the toggle is hidden. Esc closes it and
 * returns focus to the toggle. It has no backdrop and no focus trap. Its panel scrolls inside itself when the tools do
 * not fit, so the page never scrolls. The caller positions the panel with CSS (lean.css).
 */
export function toolsTray(doc: Document): ToolsTray {
  const uid = `bones-tray-${++nextId}`;
  const panel = h(doc, 'div', 'bones-tray');
  panel.id = uid;
  panel.setAttribute('role', 'region');
  panel.setAttribute('aria-label', 'Tools');
  panel.hidden = true;
  const toggle = button(doc, { label: 'Tools', variant: 'secondary', icon: 'tools', pressed: undefined });
  toggle.classList.add('bones-tray-toggle');
  toggle.setAttribute('aria-expanded', 'false');
  toggle.setAttribute('aria-controls', uid);
  // An empty tray has no button (lean-skeleton Req 6.2): the toggle stays hidden until the first tool is added.
  toggle.hidden = true;
  let tools = 0;

  let opened = false;
  const listeners = new Set<(open: boolean) => void>();
  const onKey = (e: KeyboardEvent): void => {
    if (e.key !== 'Escape') return;
    e.preventDefault();
    close();
    toggle.focus();
  };
  const paint = (): void => {
    panel.hidden = !opened;
    toggle.setAttribute('aria-expanded', String(opened));
    toggle.querySelector('svg')?.replaceWith(iconSvg(doc, opened ? 'tools-open' : 'tools'));
    for (const fn of [...listeners]) fn(opened);
  };
  function open(): void {
    if (opened) return;
    opened = true;
    paint();
    doc.addEventListener('keydown', onKey);
  }
  function close(): void {
    if (!opened) return;
    opened = false;
    paint();
    doc.removeEventListener('keydown', onKey);
  }
  toggle.addEventListener('click', () => (opened ? close() : open()));

  return {
    toggle,
    panel,
    add(id, el, disabledReason) {
      const wrap = h(doc, 'div', 'bones-tool');
      wrap.dataset['tool'] = id;
      wrap.append(el);
      if (disabledReason !== undefined && disabledReason.trim() !== '') {
        const reasonId = `${uid}-${id}-reason`;
        const reason = h(doc, 'p', 'bones-tool-reason', disabledReason);
        reason.id = reasonId;
        if (canDisable(el)) el.disabled = true;
        el.setAttribute('aria-disabled', 'true');
        el.setAttribute('aria-describedby', reasonId);
        wrap.append(reason);
      }
      panel.append(wrap);
      tools += 1;
      toggle.hidden = false;
    },
    size: () => tools,
    open,
    close,
    isOpen: () => opened,
    onChange(fn) {
      listeners.add(fn);
      return () => {
        listeners.delete(fn);
      };
    },
  };
}
