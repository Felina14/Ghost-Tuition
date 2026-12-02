import { mountSetup } from './screen';
import type { SetupResult } from './screen';

/**
 * Dev-only page at `#/dev/run-setup`: choose a picture, place the three taps, see the three stickers. `src/main.ts` loads
 * this module only when `import.meta.env.DEV` is true, so it is not linked from the hub, not registered as an app and not
 * in a production build. It exists so a person can try the setup with their own photo before the hub registration.
 */
export function mountRunSetupDev(doc: Document, root: HTMLElement): { destroy(): void } {
  const wrap = doc.createElement('main');
  wrap.className = 'run-setup-dev';
  const note = doc.createElement('p');
  note.textContent = 'Dev only. Nothing here is uploaded. Photo Run setup, step by step.';
  const host = doc.createElement('div');
  const done = doc.createElement('div');
  done.setAttribute('role', 'status');
  done.setAttribute('aria-live', 'polite');
  wrap.append(note, host, done);
  root.replaceChildren(wrap);

  let screen = start();
  function start(): ReturnType<typeof mountSetup> {
    done.replaceChildren();
    return mountSetup(doc, host, { onComplete: (r) => finish(r) });
  }
  function finish(r: SetupResult): void {
    const p = doc.createElement('p');
    p.textContent = `All three stickers are ready (${r.stickers.filter((s) => s.record.usedFallback).length} of 3 used a rounded crop).`;
    const again = doc.createElement('button');
    again.type = 'button';
    again.textContent = 'Try another photo';
    again.addEventListener('click', () => {
      screen.destroy();
      screen = start();
    });
    done.replaceChildren(p, again);
  }
  return {
    destroy: () => {
      screen.destroy();
      root.replaceChildren();
    },
  };
}
