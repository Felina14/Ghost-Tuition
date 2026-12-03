// The prompt stage (tasks 16.3, 16.4): the area where tokens float in and are banished. It keeps one token per Item, applies the Banish
// model, and shows the "Banished!" line. It reads what happened (results, skips) and draws; it never changes a result.
import { BANISH_MS } from '../board/constants';
import { h } from '../../../skeleton/index';
import { INITIAL_TOKEN, tokenStep, type ResultStatus, type TokenState } from './model';
import type { PromptState } from './read';
import { renderBanishedLine, renderToken, type TokenView } from './render';

export interface PromptStageDeps {
  readonly doc: Document;
  /** True while motion is not wanted: the ghost does not bob, and it leaves at once with no fade. */
  readonly reducedMotion: () => boolean;
  /** Runs `callback` after `ms`. Returns how to cancel it. Injected, so tests need no real timer. */
  readonly after: (callback: () => void, ms: number) => () => void;
  /** Called when a Problem is banished as solved, once, for the live region. */
  readonly onBanished?: () => void;
}

export interface PromptStage {
  readonly element: HTMLElement;
  /** Shows the token for the current Item's prompt. A new Item or a new text brings a new ghost; a ghost that is still pending fades out as skipped. */
  sync(prompt: PromptState | null, itemId: string | null): void;
  onResult(itemId: string, status: ResultStatus): void;
  onAbandon(itemId: string): void;
  destroy(): void;
}

interface Token {
  readonly itemId: string;
  readonly text: string;
  state: TokenState;
  readonly view: TokenView;
  cancel: (() => void) | null;
}

export function createPromptStage(deps: PromptStageDeps): PromptStage {
  const { doc } = deps;
  const root = h(doc, 'div', 'bones-prompt');
  const tokensEl = h(doc, 'div', 'bones-prompt-tokens');
  const banished = renderBanishedLine(doc);
  root.append(tokensEl, banished);
  let tokens: Token[] = [];

  const remove = (t: Token): void => {
    t.cancel?.();
    t.view.destroy();
    tokens = tokens.filter((x) => x !== t);
  };
  const leave = (t: Token, next: TokenState): void => {
    t.state = next;
    const animate = !deps.reducedMotion();
    t.view.banish(next.end ?? 'skipped', animate);
    if (next.end === 'solved') {
      banished.hidden = false;
      deps.onBanished?.();
    }
    // Under reduced motion the ghost is replaced at once by the check and the words (or by nothing, for a skip). Otherwise it fades, then goes.
    if (!animate) {
      t.state = tokenStep(t.state, { kind: 'done' });
      remove(t);
      return;
    }
    t.cancel = deps.after(() => {
      t.state = tokenStep(t.state, { kind: 'done' });
      remove(t);
    }, BANISH_MS);
  };
  const pending = (itemId?: string): Token | undefined => tokens.find((t) => t.state.phase === 'pending' && (itemId === undefined || t.itemId === itemId));

  return {
    element: root,
    sync(prompt, itemId) {
      if (prompt === null || itemId === null) return;
      const current = pending();
      if (current && current.itemId === itemId && current.text === prompt.text) return;
      if (current) leave(current, tokenStep(current.state, { kind: 'skip' }));
      const view = renderToken(doc, prompt.text, deps.reducedMotion());
      tokensEl.append(view.element);
      tokens.push({ itemId, text: prompt.text, state: INITIAL_TOKEN, view, cancel: null });
    },
    onResult(itemId, status) {
      const t = pending(itemId);
      if (!t) return;
      // The "Banished!" line of the last Problem stays until the learner's next attempt at the next one.
      banished.hidden = true;
      const next = tokenStep(t.state, { kind: 'result', status });
      if (next !== t.state) leave(t, next);
    },
    onAbandon(itemId) {
      const t = pending(itemId);
      if (!t) return;
      banished.hidden = true;
      leave(t, tokenStep(t.state, { kind: 'skip' }));
    },
    destroy() {
      for (const t of [...tokens]) remove(t);
      root.remove();
    },
  };
}
