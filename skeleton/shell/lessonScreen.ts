import { createLiveRegion } from '../a11y/liveRegion';
import { watchReducedMotion } from '../a11y/reducedMotion';
import { createAvatar } from '../avatar/renderer';
import { getCoachSkin } from '../coach/skins';
import { canvasLabel, heardText, liveRegionLabel, micExplanation } from '../coach/text';
import { DEFAULT_COACH } from '../manifest/validate';
import { diagnostic } from '../diagnostic';
import { createPlayer, type Player } from '../player/player';
import { parseRecording } from '../recorder/parse';
import { bindChecker, bindInterpreter, createSessionController, type SessionController } from '../session/controller';
import { renderLessonControls, type LessonControls } from '../session/controls';
import { pauseStatus } from '../gate/gate';
import { createAudioOutput, type AudioContextLike } from '../voice/audio';
import { createCaptionPanel } from '../voice/captionPanel';
import { createVoiceClient, type SocketLike } from '../voice/client';
import { createBrowserMicCapture, createPushToTalk, renderTalkControl } from '../voice/mic';
import type { Clock } from '../clock';
import type { Item } from '../types/lesson';
import { bundledRecordings } from './discovery';
import type { LessonMount, LessonMountContext } from './shell';

export interface LessonScreenEnv {
  readonly win: Window & typeof globalThis;
  readonly doc: Document;
  readonly clock: Clock;
  /** Recording texts by full path. Defaults to the ones bundled at build time. */
  readonly recordings?: Readonly<Record<string, string>>;
  /** The Relay's WebSocket URL (from the Vite env), or null for text-only captions. */
  readonly relayUrl?: string | null;
}

/** `/apps/demo/lesson.json` and `recordings/hello.json` give `/apps/demo/recordings/hello.json`. */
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
    // The coach comes from the manifest (default `bones`). Its display name replaces "Bones" wherever the coach speaks.
    const coachId = m.coach ?? DEFAULT_COACH;
    const coachName = getCoachSkin(coachId).displayName;
    const wrap = doc.createElement('div');
    wrap.className = 'bones-lesson';
    const heading = doc.createElement('h2');
    heading.textContent = m.title;
    const canvas = doc.createElement('canvas');
    canvas.width = 960;
    canvas.height = 420;
    canvas.className = 'bones-canvas';
    canvas.setAttribute('role', 'img');
    canvas.setAttribute('aria-label', canvasLabel(coachName));
    canvas.style.width = '100%';
    canvas.style.maxWidth = '960px';
    canvas.style.height = 'auto';
    const itemLine = doc.createElement('p');
    const captionPanel = createCaptionPanel(doc, coachName);
    const heard = doc.createElement('p');
    heard.setAttribute('role', 'status');
    const controlsHost = doc.createElement('div');
    wrap.append(heading, canvas, itemLine, captionPanel.element, heard, controlsHost);
    ctx.container.append(wrap);

    const live = createLiveRegion(doc);
    live.element.setAttribute('aria-label', liveRegionLabel(coachName));
    wrap.append(live.element as unknown as HTMLElement);
    const reduced = watchReducedMotion(win, () => undefined);
    const avatar = createAvatar({ canvas, win, now: () => clock.now(), live, reducedMotion: reduced.current, mode: m.normalisation ?? 'body', coach: coachId });

    let voiceOn = true;
    const audio = createAudioOutput(() => new win.AudioContext() as unknown as AudioContextLike);
    const timers = { setInterval: (f: () => void, ms: number) => win.setInterval(f, ms), clearInterval: (h: number) => win.clearInterval(h) };
    const client = createVoiceClient({
      relayUrl: env.relayUrl ?? null,
      createSocket: (url) => new win.WebSocket(url) as unknown as SocketLike,
      now: () => clock.now(),
      timers,
      newId: () => (win.crypto?.randomUUID ? win.crypto.randomUUID() : String(Math.random()).slice(2)),
      clientId: win.crypto?.randomUUID ? win.crypto.randomUUID() : String(Math.random()).slice(2),
      coach: coachId,
      isPaused: () => pauseStatus(ctx.gateState()) === 'Paused',
      showCaption: (text, source, meta) => captionPanel.show(text, source, meta),
      showNote: (text) => void (heard.textContent = text),
      playAudio: (m) => audio.play(m),
      onVoiceEventSent: () => void (heard.textContent = heardText(coachName)),
    });
    const coach = client.coach;
    client.start();
    const ptt = createPushToTalk({
      capture: createBrowserMicCapture(win),
      send: (m) => client.send(m),
      newId: () => String(Math.random()).slice(2),
    });
    const talk = renderTalkControl(doc, controlsHost, ptt, micExplanation(coachName));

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
      if (item && item.recording !== undefined) {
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
        coachName,
        toggleVoice: () => {
          voiceOn = !voiceOn;
          coach.setVoiceOn(voiceOn); // off: audio is discarded, captions continue
          if (!voiceOn) audio.flush();
          return voiceOn;
        },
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
        client.stop();
        audio.flush();
        ptt.dispose();
        talk.destroy();
        avatar.stop();
        offView();
        controls?.destroy();
        reduced.stop();
        wrap.remove();
      },
    };
  };
}
