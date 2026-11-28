import { createLiveRegion } from '../a11y/liveRegion';
import { watchReducedMotion } from '../a11y/reducedMotion';
import { createAvatar } from '../avatar/renderer';
import { diagnostic } from '../diagnostic';
import { createPlayer, type Player } from '../player/player';
import { parseRecording } from '../recorder/parse';
import { bindChecker, bindInterpreter, createSessionController, type SessionController } from '../session/controller';
import { renderLessonControls, type LessonControls } from '../session/controls';
import { createVoiceCoach } from '../voice/coach';
import type { Clock } from '../clock';
import type { Item } from '../types/lesson';
import { bundledRecordings } from './discovery';
import type { LessonMount, LessonMountContext } from './shell';

export interface LessonScreenEnv {
  readonly win: Window;
  readonly doc: Document;
  readonly clock: Clock;
  /** Recording texts by full path. Defaults to the ones bundled at build time. */
  readonly recordings?: Readonly<Record<string, string>>;
}

/** `/apps/sign/lesson.json` and `recordings/hello.json` give `/apps/sign/recordings/hello.json`. */
function recordingPath(appPath: string, recording: string): string {
  return `${appPath.slice(0, appPath.lastIndexOf('/'))}/${recording}`;
}

/**
 * The real lesson screen: canvas with the Avatar, caption panel, lesson controls, the demonstration
 * Player, the session controller and the Voice_Coach. This build has no Relay client yet, so the
 * coach starts in text-only mode and every prompt is captioned locally (Req 21.6). Browser-bound,
 * so it is checked by hand (task 19.5) and not in Node.
 */
export function createLessonMount(env: LessonScreenEnv): (ctx: LessonMountContext) => LessonMount {
  const recordings = env.recordings ?? bundledRecordings;
  const { doc, win, clock } = env;

  return (ctx) => {
    const m = ctx.app.manifest;
    const reg = ctx.registration;
    const wrap = doc.createElement('div');
    wrap.className = 'bones-lesson';
    const heading = doc.createElement('h2');
    heading.textContent = m.title;
    const canvas = doc.createElement('canvas');
    canvas.width = 960;
    canvas.height = 420;
    canvas.className = 'bones-canvas';
    canvas.setAttribute('role', 'img');
    canvas.setAttribute('aria-label', 'Bones on the left and your skeleton on the right');
    canvas.style.width = '100%';
    canvas.style.maxWidth = '960px';
    canvas.style.height = 'auto';
    const itemLine = doc.createElement('p');
    const captions = doc.createElement('div');
    captions.className = 'bones-captions';
    captions.setAttribute('aria-label', 'Captions');
    captions.setAttribute('role', 'log');
    const heard = doc.createElement('p');
    heard.setAttribute('role', 'status');
    const controlsHost = doc.createElement('div');
    wrap.append(heading, canvas, itemLine, captions, heard, controlsHost);
    ctx.container.append(wrap);

    const live = createLiveRegion(doc);
    wrap.append(live.element as unknown as HTMLElement);
    const reduced = watchReducedMotion(win, () => undefined);
    const avatar = createAvatar({ canvas, win, now: () => clock.now(), live, reducedMotion: reduced.current, mode: m.normalisation });

    let voiceOn = true;
    const coach = createVoiceCoach({
      now: () => clock.now(),
      send: () => false, // no Relay client in this build: nothing can be sent
      connect: () => undefined,
      closeSocket: () => undefined,
      newId: () => String(Math.random()),
      showCaption: (text) => {
        const p = doc.createElement('p');
        p.textContent = text;
        captions.append(p);
        while (captions.childElementCount > 20) captions.firstElementChild?.remove();
      },
      showNote: (text) => void (heard.textContent = text),
      playAudio: () => undefined,
      onVoiceEventSent: () => void (heard.textContent = 'Bones heard that'),
    });
    coach.socketError(); // text-only until the Relay client exists
    const tickTimer = win.setInterval(() => coach.tick(), 500);

    const controller: SessionController = createSessionController({
      manifest: m,
      gateState: ctx.gateState,
      now: () => clock.now(),
      coach,
      avatar,
      ...(reg?.checker ? { checker: bindChecker(ctx.app.id, reg.checker.checker, (item) => reg.checker!.targetFor(item)) } : {}),
      ...(reg?.interpreter ? { interpreter: bindInterpreter(ctx.app.id, reg.interpreter) } : {}),
      ...(reg?.onAppEvent ? { onAppEvent: reg.onAppEvent } : {}),
    });

    // The demonstration Player follows the current item.
    let player: Player | null = null;
    let playerItem: string | null = null;
    let controls: LessonControls | null = null;
    const loadPlayer = (item: Item | null): void => {
      controls?.destroy();
      controlsHost.replaceChildren();
      player = null;
      if (item) {
        const text = recordings[recordingPath(ctx.app.path, item.recording)];
        const parsed = text === undefined ? null : parseRecording(text);
        if (parsed && parsed.ok) {
          player = createPlayer(parsed.recording, { clock, reducedMotion: reduced.current(), onFrame: (f) => avatar.setBones(f) });
          player.autoplay();
        } else {
          diagnostic('lesson', ctx.app.id, `recording for item "${item.id}" could not be loaded`);
        }
      }
      playerItem = item?.id ?? null;
      controls = renderLessonControls(doc, controlsHost, {
        controller,
        ...(player ? { player } : {}),
        toggleVoice: () => (voiceOn = !voiceOn),
        initialVoiceOn: voiceOn,
      });
    };
    const refreshItem = (): void => {
      const v = controller.view();
      itemLine.textContent = v.currentItem ? `Now practising: ${v.currentItem.label}` : v.lesson.complete ? 'All done. Well played!' : '';
      if ((v.currentItem?.id ?? null) !== playerItem) {
        avatar.clearResult();
        loadPlayer(v.currentItem);
      }
    };
    const offView = controller.subscribe(refreshItem);
    refreshItem();

    let frameHandle = win.requestAnimationFrame(function loop() {
      player?.tick();
      frameHandle = win.requestAnimationFrame(loop);
    });
    avatar.start();

    const onKey = (e: KeyboardEvent): void => {
      const target = e.target as HTMLElement | null;
      const tag = target?.tagName;
      if (!reg?.interpreter || e.ctrlKey || e.metaKey || e.altKey || tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT' || tag === 'BUTTON') return;
      controller.key(e.key);
    };
    doc.addEventListener('keydown', onKey);

    return {
      sink: {
        onDeliver: (f) => controller.onDeliver(f),
        onGateEffect: (e, s) => controller.onGateEffect(e, s),
        onRawFrame: (f) => avatar.setLearner(f),
      },
      start: () => controller.begin(),
      unmount() {
        doc.removeEventListener('keydown', onKey);
        win.cancelAnimationFrame(frameHandle);
        win.clearInterval(tickTimer);
        avatar.stop();
        offView();
        controls?.destroy();
        reduced.stop();
        wrap.remove();
      },
    };
  };
}
