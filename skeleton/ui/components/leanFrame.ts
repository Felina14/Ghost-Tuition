import { STAGE_WIDE_MIN_PX } from '../../constants';
import { h } from '../dom';
import { toolsTray, type ToolsTray } from './toolsTray';

export interface LeanFrameOptions {
  /** A short name for the screen, written to `data-view` so styles and tests can tell screens apart. */
  readonly view: string;
}

/** The one-screen frame of an App (lean-ui design, "Lean frame"). Slots only: the caller mounts its own elements. */
export interface LeanFrame {
  readonly root: HTMLElement;
  /** Top bar slot (a `header`). */
  readonly bar: HTMLElement;
  /** The Work_Area slot, the centre of the screen (a `main`). */
  readonly work: HTMLElement;
  /** Bones. Decorative (`aria-hidden`). */
  readonly teacher: HTMLElement;
  /** The speech bubble slot. `aria-live="polite"`. */
  readonly bubble: HTMLElement;
  /** The one Primary_Action slot. */
  readonly action: HTMLElement;
  /** The Corner_Camera slot. Hidden until the caller shows it (Air mode only). */
  readonly camera: HTMLElement;
  readonly tray: ToolsTray;
  /** Sets `data-wide`. Called by the frame itself on resize; also callable by a test or a host. */
  setWide(wide: boolean): void;
  /** Replaces whatever is in the action slot with this one button, so there is never more than one. */
  setPrimary(button: HTMLElement): void;
  /** Stops the resize watching. */
  destroy(): void;
}

/**
 * Builds the frame. DOM order is the tab order (Req 7.1): bar, work, teacher (not focusable), bubble, action, the Tools
 * toggle and its panel, then the camera slot. CSS (lean.css) places the slots in a grid that fills the viewport and
 * never scrolls. The frame follows the viewport width with a `ResizeObserver`, or a `resize` listener where there is none.
 */
export function leanFrame(doc: Document, opts: LeanFrameOptions): LeanFrame {
  const root = h(doc, 'div', 'bones-lean');
  root.dataset['view'] = opts.view;
  const bar = h(doc, 'header', 'bones-lean-bar');
  const work = h(doc, 'main', 'bones-lean-work');
  const teacher = h(doc, 'div', 'bones-lean-teacher');
  teacher.setAttribute('aria-hidden', 'true');
  const bubble = h(doc, 'div', 'bones-lean-bubble');
  bubble.setAttribute('aria-live', 'polite');
  bubble.setAttribute('aria-atomic', 'true');
  const action = h(doc, 'div', 'bones-lean-action');
  const tray = toolsTray(doc);
  const tools = h(doc, 'div', 'bones-lean-tools');
  tools.append(tray.toggle, tray.panel);
  const camera = h(doc, 'div', 'bones-lean-camera');
  camera.hidden = true;
  root.append(bar, work, teacher, bubble, action, tools, camera);

  const setWide = (wide: boolean): void => {
    root.dataset['wide'] = String(wide);
  };
  const win = doc.defaultView;
  let stop: () => void = () => undefined;
  if (win) {
    setWide(win.innerWidth >= STAGE_WIDE_MIN_PX);
    if (typeof win.ResizeObserver === 'function') {
      const ro = new win.ResizeObserver((entries) => {
        const w = entries[0]?.contentRect.width;
        if (w !== undefined) setWide(w >= STAGE_WIDE_MIN_PX);
      });
      ro.observe(root);
      stop = () => ro.disconnect();
    } else {
      const onResize = (): void => setWide(win.innerWidth >= STAGE_WIDE_MIN_PX);
      win.addEventListener('resize', onResize);
      stop = () => win.removeEventListener('resize', onResize);
    }
  } else {
    setWide(true);
  }

  return {
    root,
    bar,
    work,
    teacher,
    bubble,
    action,
    camera,
    tray,
    setWide,
    setPrimary(b) {
      action.replaceChildren(b);
    },
    destroy: () => stop(),
  };
}
