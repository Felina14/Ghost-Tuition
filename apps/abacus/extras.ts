// The parts Phantom Abacus adds to the lesson screen through the Skeleton's `extras` hook: the practice-test panel (only with `?test=1`), the typed answer in the
// Tools tray, and the "Ask Bones any sum" field beside the primary action. Everything here reaches the lesson only through the generic session the hook hands over.
import type { LessonExtras } from '../../skeleton/index';
import type { FreeInput } from './freeInput/types';
import { ASK_HINT, ASK_LABEL } from './messages';
import { resolveAsk } from './ask';
import { MAX_PRACTICE_RECORDS } from './constants';
import { renderFreeInput } from './freeInput/control';
import { createFreeSession } from './freeInput/session';
import { createBrowserDownloader } from './practice/download';
import { practiceEnabled } from './practice/gate';
import { createPracticeLog } from './practice/log';
import { renderPracticePanel } from './practice/panel';
import { DEFAULT_TYPED_LANGUAGE, renderTypedAnswer, showsTypedAnswer } from './typedAnswer/typedAnswer';

/** The extras for a free input (its label, hint and `resolve`). The App registers `extras`, made with its own "Ask Bones any sum". */
export const createExtras = (freeInput: FreeInput): LessonExtras => (host) => {
  const { doc, win, clock, session } = host;
  const disposers: (() => void)[] = [];

  // Practice-test mode: only when the address has the hidden query. Otherwise nothing is made.
  if (practiceEnabled(win.location?.search ?? '')) {
    const log = createPracticeLog({ now: () => clock.now(), epoch: () => host.epoch() }, MAX_PRACTICE_RECORDS);
    const panel = renderPracticePanel(doc, { appId: host.appId, log, download: createBrowserDownloader(win, doc), epoch: () => host.epoch() });
    host.tray.add('practice', panel.element);
    disposers.push(session.addObserver(log), () => panel.destroy());
  }

  // "Ask Bones any sum": a typed sum becomes a one-off practice item that the lesson never counts.
  const free = createFreeSession(host.appId, session, freeInput);
  disposers.push(() => free.dispose());

  // The typed answer, in the Tools tray. It goes to the free input first, then to the lesson's answer Checker.
  if (showsTypedAnswer(host.manifest.inputs)) {
    const typedHost = doc.createElement('div');
    host.tray.add('typed', typedHost);
    const typed = renderTypedAnswer(doc, typedHost, { language: DEFAULT_TYPED_LANGUAGE, now: () => clock.now(), deliver: (transcript) => free.hearAnswer(transcript) });
    disposers.push(() => typed.destroy());
  }

  const control = renderFreeInput(doc, host.slot, {
    label: freeInput.label,
    hint: freeInput.hint,
    idPrefix: `${host.idPrefix}-free`,
    ask: (text) => free.ask(text),
    retry: () => session.retry(),
    leave: () => free.leave(),
    view: () => free.view(),
    demoPlaying: () => host.demoPlaying(),
    ...(host.look ? { inline: { detail: host.look.detail }, notify: (text: string) => host.look?.say(text) } : {}),
  });
  disposers.push(session.subscribe(() => control.update()), host.onDemoChange(() => control.update()), () => control.destroy());

  return () => {
    for (const dispose of disposers.splice(0).reverse()) dispose();
  };
};

export const extras: LessonExtras = createExtras({ label: ASK_LABEL, hint: ASK_HINT, resolve: resolveAsk });
