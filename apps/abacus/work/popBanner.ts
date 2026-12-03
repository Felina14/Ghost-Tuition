// The "Correct!" banner over the board, with a few sparks (screens-look Req 2.15). It shows a result the Checker already gave and decides nothing.
import { LOOK_BANNER_MS } from '../../../skeleton/index';
import { sparkPositions } from '../fx/sparks';
import { h } from '../../../skeleton/index';
import { iconSvg } from '../../../skeleton/index';

export interface PopBanner {
  /** The banner: `role="status"`, a check icon and the words. It never takes focus or the pointer. */
  readonly element: HTMLElement;
  /** Shows `text` for `LOOK_BANNER_MS`. With `motion` it pops and has sparks; without, it simply appears. A second call restarts it; two never stack. */
  show(text: string, motion: boolean): void;
  hide(): void;
  isShown(): boolean;
  destroy(): void;
}

let seed = 1;

export function popBanner(doc: Document, after: (fn: () => void, ms: number) => () => void): PopBanner {
  const element = h(doc, 'div', 'bones-pop');
  element.setAttribute('role', 'status');
  element.style.pointerEvents = 'none';
  element.hidden = true;
  const card = h(doc, 'div', 'bones-pop-card');
  const text = h(doc, 'span', 'bones-pop-text');
  card.append(iconSvg(doc, 'check'), text);
  const sparks = h(doc, 'div', 'bones-sparks');
  sparks.setAttribute('aria-hidden', 'true');
  element.append(sparks, card);
  let cancel: (() => void) | null = null;
  const hide = (): void => {
    cancel?.();
    cancel = null;
    element.hidden = true;
    element.classList.remove('bones-pop--motion');
    sparks.replaceChildren();
  };
  return {
    element,
    show(words, motion) {
      hide();
      text.textContent = words;
      element.hidden = false;
      element.classList.toggle('bones-pop--motion', motion);
      if (motion) {
        // Positions in a 100 by 100 box, used as percentages of the board, so the sparks are spread over it.
        for (const p of sparkPositions(seed++, { x: 5, y: 5, w: 90, h: 90 })) {
          const s = h(doc, 'span', 'bones-spark');
          s.append(iconSvg(doc, 'spark'));
          s.style.left = `${p.x}%`;
          s.style.top = `${p.y}%`;
          sparks.append(s);
        }
      }
      cancel = after(hide, LOOK_BANNER_MS);
    },
    hide,
    isShown: () => !element.hidden,
    destroy() {
      hide();
      element.remove();
    },
  };
}
