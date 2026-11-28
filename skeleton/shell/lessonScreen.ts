import { createLiveRegion } from '../a11y/liveRegion';
import { watchReducedMotion } from '../a11y/reducedMotion';
import { createAvatar, readColors } from '../avatar/renderer';
import { getCoachSkin } from '../coach/skins';
import { canvasLabel, heardText, liveRegionLabel, micExplanation, ungradableCaption } from '../coach/text';
import { gradeability } from '../checker/features';
import { framesOfRecording } from '../recorder/frames';
import { PEN_KEY, TALK_KEY } from '../constants';
import { DEFAULT_COACH, DEFAULT_PEN_HAND } from '../manifest/validate';
import { diagnostic } from '../diagnostic';
import { createPlayer, type Player } from '../player/player';
import { parseRecording } from '../recorder/parse';
import { bindChecker, bindInterpreter, createSessionController, type SessionController } from '../session/controller';
import { renderLessonControls, type LessonControls } from '../session/controls';
import { pauseStatus } from '../gate/gate';
import { createAudioOutput, type AudioContextLike } from '../voice/audio';
import { createRecapFlow } from '../recap/flow';
import { renderRecapPanel } from '../recap/panel';
import { createRecapRelay } from '../recap/relayAdapter';
import { createAirPenController, type AirPenController } from '../strokes/airPenController';
import { createAttemptStore } from '../strokes/attemptStore';
import { renderPenControl, type PenControl } from '../strokes/penControl';
import { renderStrokeControls, showsEditing, type StrokeControls } from '../strokes/strokeControls';
import { mountTouchCanvas, type MountedTouchCanvas } from '../strokes/touchCanvas';
import { renderTypedAnswer, showsTypedAnswer, typedLanguage, type TypedAnswer } from '../strokes/typedAnswer';
import { normalise } from '../tracker/normalise';
import { createAnswerPushToTalk, type AnswerPushToTalk } from '../transcript/pushToTalkClient';
import { renderTalkControl as renderAnswerTalkControl, type TalkControl as AnswerTalkControl } from '../transcript/talkControl';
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
 * The real lesson screen: canvas with the Avatar, caption panel, lesson controls, the demonstration Player, the
 * session controller, the Voice_Coach and the recap, plus the input slots the App declares in `inputs`: the Touch_Canvas,
 * the air pen, the writing controls, the typed answer and the answer microphone. Strokes, Done and Transcripts go to the
 * session controller, which hands them to the slot router, so they reach an App's Checker or Interpreter and nothing
 * else (Req 9.1). Browser-bound; it is exercised in Node with a fake window in `lessonInputs.test.ts`.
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
    // The input slots this App declares (Req 1.6). Only these are started; an App without `inputs` is a camera App as before.
    const inputs = m.inputs ?? [];
    const usesTouch = inputs.includes('touch');
    const usesAir = inputs.includes('air');
    const usesVoice = inputs.includes('voice');
    const store = createAttemptStore();
    let airPen: AirPenController | null = null;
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
    const inputHost = doc.createElement('div'); // the Touch_Canvas, the pen, the writing controls, the typed answer, the answer microphone
    const endButton = doc.createElement('button');
    endButton.type = 'button';
    endButton.textContent = 'End lesson and see recap';
    wrap.append(heading, canvas, itemLine, captionPanel.element, heard, controlsHost, inputHost, endButton);
    ctx.container.append(wrap);

    const live = createLiveRegion(doc);
    live.element.setAttribute('aria-label', liveRegionLabel(coachName));
    wrap.append(live.element as unknown as HTMLElement);
    const reduced = watchReducedMotion(win, () => undefined);
    const avatar = createAvatar({ canvas, win, now: () => clock.now(), live, reducedMotion: reduced.current, mode: m.normalisation ?? 'body', coach: coachId, ...(usesAir ? { airTrail: () => airPen?.trail() ?? null } : {}) });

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

    // The recap (Req 11.1): built from the lesson at its end, shown at once as plain text, and a creative version is
    // asked of the Relay only if the App's generator wants one. The Relay link is narrowed to the recap's messages.
    const recapFlow = createRecapFlow({
      manifest: m,
      appId: ctx.app.id,
      ...(reg?.recap ? { generator: reg.recap } : {}),
      relay: createRecapRelay(client),
      clock,
      newId: () => (win.crypto?.randomUUID ? win.crypto.randomUUID() : String(Math.random()).slice(2)),
      newSession: ctx.newSession,
      language: typedLanguage(m.speechLanguages),
    });
    const recapPanel = renderRecapPanel(doc, wrap, { flow: recapFlow, live, reducedMotion: reduced.current });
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
      ...(reg?.strokeChecker ? { strokeChecker: { checker: reg.strokeChecker.checker, targetFor: (item: Item) => reg.strokeChecker!.targetFor(item) } } : {}),
      ...(reg?.transcriptChecker ? { transcriptChecker: { checker: reg.transcriptChecker.checker, targetFor: (item: Item) => reg.transcriptChecker!.targetFor(item) } } : {}),
      ...(reg?.onAppEvent ? { onAppEvent: reg.onAppEvent } : {}),
    });

    // ---- The input slots (task 15.1). Every stroke, Done and Transcript goes through the controller to the slot router. ----
    const gateActive = (): boolean => ctx.gateState().phase === 'Active';
    const accent = readColors(win.getComputedStyle ? win.getComputedStyle(canvas) : { getPropertyValue: () => '' }).accent;
    let touch: MountedTouchCanvas | null = null;
    let penControl: PenControl | null = null;
    let strokeControls: StrokeControls | null = null;
    let typed: TypedAnswer | null = null;
    let answerPtt: AnswerPushToTalk | null = null;
    let answerTalk: AnswerTalkControl | null = null;
    let offRelay: (() => void) | null = null;

    if (usesTouch) {
      touch = mountTouchCanvas(doc, inputHost, { label: 'Write your answer here with your finger', store, initialActive: gateActive(), colors: { line: accent }, onStroke: (stroke) => controller.onStroke(stroke) });
    }
    if (usesAir) {
      airPen = createAirPenController({ penHand: m.penHand ?? DEFAULT_PEN_HAND, store, initialActive: gateActive(), onStroke: (stroke) => controller.onStroke(stroke) });
      penControl = renderPenControl(doc, inputHost, airPen);
    }
    if (usesTouch || usesAir) {
      strokeControls = renderStrokeControls(doc, inputHost, {
        store,
        showEditing: showsEditing({ hasInterpreter: reg?.interpreter !== undefined, hasStrokeChecker: reg?.strokeChecker !== undefined }),
        onDone: (attempt) => controller.onDone(attempt),
      });
    }
    if (showsTypedAnswer(m.inputs)) {
      typed = renderTypedAnswer(doc, inputHost, { language: typedLanguage(m.speechLanguages), now: () => clock.now(), deliver: (transcript) => controller.onTranscript(transcript) });
    }
    if (usesVoice) {
      answerPtt = createAnswerPushToTalk({
        capture: createBrowserMicCapture(win),
        send: (message) => client.send(message),
        newId: () => (win.crypto?.randomUUID ? win.crypto.randomUUID() : String(Math.random()).slice(2)),
        now: () => clock.now(),
        initialActive: gateActive(),
        deliver: (transcript) => controller.onTranscript(transcript),
        showHearing: (text) => captionPanel.hearing(text),
      });
      const answers = answerPtt;
      offRelay = client.onMessage((message) => answers.onRelayMessage(message));
      answerTalk = renderAnswerTalkControl(doc, inputHost, { ptt: answerPtt, languages: m.speechLanguages ?? ['en-US'], explanation: micExplanation(coachName) });
    }
    const setInputsActive = (active: boolean): void => {
      touch?.controller.setActive(active);
      airPen?.setActive(active);
      answerPtt?.setGateActive(active);
    };

    // The recap is emitted when the lesson completes, or when the learner ends the session (Req 11.1). A recap that is due
    // while the gate is Paused waits for the gate to resume, or for the learner to end the session (Req 11.8).
    let lessonWasComplete = false;
    const watchComplete = (): void => {
      const v = controller.view();
      if (v.lesson.complete && !lessonWasComplete) {
        lessonWasComplete = true;
        recapFlow.lessonComplete(v.lesson, pauseStatus(ctx.gateState()) === 'Paused');
      }
    };
    const offComplete = controller.subscribe(watchComplete);
    endButton.addEventListener('click', () => recapFlow.endSession(controller.view().lesson));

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
          // If the recording cannot be fully graded, say so now, in words, and point at the demonstration (requirement 2.10).
          const features = reg?.features?.(item);
          if (features) {
            const text = ungradableCaption(gradeability(framesOfRecording(parsed.recording), features), coachName);
            if (text) captionPanel.show(text, 'local');
          }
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
        store.clear(); // writing for the last item is not the answer to the next one
        loadPlayer(v.currentItem);
      }
    };
    const offView = controller.subscribe(refreshItem);
    refreshItem();

    let frameHandle = win.requestAnimationFrame(function loop() {
      player?.tick();
      recapFlow.tick(); // ends a creative request that has waited too long
      answerPtt?.tick(); // stops a recording that is too long, and ends a wait for an answer that never comes
      frameHandle = win.requestAnimationFrame(loop);
    });
    avatar.start();

    const onKey = (e: KeyboardEvent): void => {
      const target = e.target as HTMLElement | null;
      const tag = target?.tagName;
      if (!reg?.interpreter || e.ctrlKey || e.metaKey || e.altKey || tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT' || tag === 'BUTTON') return;
      // P and T belong to the air pen and the answer microphone when the App declares them.
      const k = e.key.toLowerCase();
      if ((usesAir && k === PEN_KEY) || (usesVoice && k === TALK_KEY)) return;
      controller.key(e.key);
    };
    doc.addEventListener('keydown', onKey);

    return {
      sink: {
        onDeliver: (f) => controller.onDeliver(f),
        onGateEffect: (e, s) => {
          controller.onGateEffect(e, s);
          setInputsActive(s.phase === 'Active');
          if (e.type === 'resume') recapFlow.resume();
        },
        onRawFrame: (f) => {
          avatar.setLearner(f);
          if (airPen !== null) airPen.onFrame(f, normalise(f, m.normalisation ?? 'body').ok);
        },
      },
      start: () => controller.begin(),
      unmount() {
        doc.removeEventListener('keydown', onKey);
        win.cancelAnimationFrame(frameHandle);
        client.stop();
        audio.flush();
        ptt.dispose();
        talk.destroy();
        offRelay?.();
        answerTalk?.destroy();
        answerPtt?.dispose();
        typed?.destroy();
        strokeControls?.destroy();
        penControl?.destroy();
        airPen?.destroy();
        touch?.controller.destroy();
        avatar.stop();
        offView();
        offComplete();
        recapPanel.destroy();
        controls?.destroy();
        reduced.stop();
        wrap.remove();
      },
    };
  };
}
