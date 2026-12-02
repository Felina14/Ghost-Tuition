import { createLiveRegion } from '../a11y/liveRegion';
import { ambientLayer, type AmbientLayer } from '../ambient/layer';
import type { Rect } from '../stage/rect';
import { leanKeepOut, leanLayout } from '../stage/leanLayout';

/** Padding of a lesson panel in px (`--bones-space-4`), taken off the work slot when the lesson tells a work area its room. */
const LEAN_PANEL_PAD_PX = 24;
import { watchReducedMotion } from '../a11y/reducedMotion';
import { createAvatar, readColors } from '../avatar/renderer';
import { getCoachSkin } from '../coach/skins';
import { chantLabel, demoCanvasLabel, heardText, liveRegionLabel, micExplanation, ungradableCaption } from '../coach/text';
import { gradeability } from '../checker/features';
import { framesOfRecording } from '../recorder/frames';
import { AMBIENT_STAGE_GHOSTS, LEAN_PHONE_TEACHER_PX, MIRRORED_PREVIEW, PEN_KEY, STREAM_ASPECT_FALLBACK, STREAM_ASPECT_MAX, STREAM_ASPECT_MIN, TALK_KEY } from '../constants';
import { frameRect, type FrameRect } from '../tracker/convention';
import { DEFAULT_COACH, DEFAULT_PEN_HAND } from '../manifest/validate';
import { diagnostic } from '../diagnostic';
import { demonstrationFor } from '../demo/model';
import { instructionText } from '../demo/instruction';
import { createDemoPlayer, type DemoPlayer } from '../demo/player';
import { renderFreeInput, type FreeInputControl } from '../freePractice/control';
import { createDemoView } from '../demo/view';
import { createPlayer, type Player } from '../player/player';
import { bindChecker, bindInterpreter, createSessionController, type SessionController } from '../session/controller';
import { renderLessonControls, type LessonControls } from '../session/controls';
import { pauseStatus } from '../gate/gate';
import { createAudioOutput, type AudioContextLike } from '../voice/audio';
import { createRecapFlow } from '../recap/flow';
import { renderRecapPanel } from '../recap/panel';
import { createRecapRelay } from '../recap/relayAdapter';
import { createChant } from '../recap/chant';
import { createBeatPlayer } from '../recap/beatPlayer';
import { createWebBeatAudio, type WebAudioContextLike } from '../recap/webBeatAudio';
import { lostPartsText, lostRequiredParts, NO_OVERLAP, OVERLAP_NOTICE_TEXT, overlapNoticeStep, type OverlapNoticeState } from '../gate/handNotices';
import { renderIllustration, type IllustrationView } from '../illustration/illustration';
import { renderPad, type PadControl } from '../pad/pad';
import { renderReadout, type ReadoutView } from '../readout/readout';
import { filterKey, focusKind, NO_KEYS_HELD, releaseAllKeys, type KeyFilterResult, type KeyHold } from '../session/keys';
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
import type { CheckResult } from '../types/judging';
import type { WorkView } from '../stage/art';
import type { LandmarkFrame } from '../types/frame';
import type { AvatarLike } from '../session/controller';
import type { Item, Recording, StepContext } from '../types/lesson';
import type { SpeechLanguage } from '../types/transcript';
import { sessionMistakes, STEP_NOTICE_TEXT } from '../session/steps';
import { guideModeFor } from '../strokes/guide';
import type { GuideColors } from '../strokes/guideDraw';
import { canvasTarget, createGuideView, type GuideTarget, type GuideView } from '../strokes/guideView';
import { bundledRecordings } from './discovery';
import { demonstrationPaths, loadTakes } from './takes';
import { citationLine, demoSpeedFor, itemNoticeRows, lessonNoteRows, pickerOptions, unavailableRows } from './notes';
import { citationParagraph, noteList, takePicker } from './notesView';
import type { LessonChrome, LessonMount, LessonMountContext } from './shell';
import type { GateState } from '../gate/gate';
import type { SessionView } from '../session/controller';
import { mistakeColumnFor } from '../board/render';
import { renderSourcesLine } from './sources';
import { coachCharacter, demoPanelTitle } from '../ui/characters/coach';
import { speechBubble } from '../ui/components/bubble';
import { pauseBanner } from '../ui/components/banner';
import { dockPriority } from '../ui/components/dock';
import { statusCard } from '../ui/components/statusCard';
import { isDrawablePart } from '../avatar/regions';
import { pausedOverlay } from '../ui/components/overlay';
import { panel } from '../ui/components/panel';
import { cameraPlaceholder, cameraPreview, type CameraPreview } from '../ui/components/preview';
import { airSwitch } from '../ui/components/airSwitch';
import type { ZoneGuideView } from '../zones/render';
import type { AirStatus } from './shell';
import { renderZoneGuide } from '../zones/render';
import { leanFrame, type LeanFrame } from '../ui/components/leanFrame';
import { motionBarControl } from '../ui/components/motionToggle';
import { topBar } from '../ui/components/topbar';
import { button } from '../ui/components/button';
import { iconSvg } from '../ui/icons';
import { boardMode, modeStyle } from '../board/mode';
import { readCommitted } from '../board/read';
import { readCommittedPrompt } from '../prompt/read';
import { createPromptStage, type PromptStage } from '../prompt/stage';
import type { AttemptObserver } from '../practice/types';
import { renderBoard, type BoardView } from '../board/render';
import { boardValue } from '../board/value';
import type { BoardState } from '../board/types';
import { DEFAULT_LOOK_COLORS } from '../board/draw';
import { createHandOverlay, handTarget, towardBeam, type HandOverlay, type HandTarget } from '../demo/handOverlay';
import { popBanner, type PopBanner } from '../ui/components/popBanner';
import { poseFor } from '../ui/characters/pose';
import { LOOK_BANNER_MS, LOOK_BEAD_SLIDE_MS, LOOK_POSE_MS, LOOK_REF_FRAME_H_PX } from '../constants';
import type { DemoStep } from '../demo/model';
import { lookColumn, lookLayout } from '../stage/lookLayout';
import { visibleWords } from '../a11y/wordCount';
import { promptText } from '../session/appText';
import { valueReadout, type ValueReadout } from '../ui/components/valueReadout';
import { infoSheet, type InfoSheet } from '../ui/components/infoSheet';
import { createSoundOutput, type SoundOutput } from '../sound/output';
import { LOOK_MARGIN_PX, LOOK_TEACHER_PX } from '../constants';
import { MAX_PRACTICE_RECORDS } from '../constants';
import { createBrowserDownloader } from '../practice/download';
import { practiceEnabled } from '../practice/gate';
import { createPracticeLog } from '../practice/log';
import { renderPracticePanel, type PracticePanel } from '../practice/panel';

export interface LessonScreenEnv {
  readonly win: Window & typeof globalThis;
  readonly doc: Document;
  readonly clock: Clock;
  /** Recording texts by full path. Defaults to the ones bundled at build time. */
  readonly recordings?: Readonly<Record<string, string>>;
  /** The Relay's WebSocket URL (from the Vite env), or null for text-only captions. */
  readonly relayUrl?: string | null;
  /** Makes the board sounds of a Look bar screen. Default: Web Audio. Tests pass a fake. */
  readonly makeSound?: () => SoundOutput;
}

/** What the one large button at the bottom of the lesson does now (visual-design Req 9.5). Pure. */
export interface PrimaryAction {
  readonly kind: 'start' | 'retry' | 'recap';
  readonly label: string;
  readonly enabled: boolean;
}

/**
 * The primary action for a session view. A finished lesson offers its recap. After a result the learner can try
 * again. A Checker App starts each attempt with Start; an App without a Start step (an Interpreter, strokes or
 * answers) offers "Start over", which restarts the current attempt. Nothing can start while paused.
 */
export function primaryActionFor(view: SessionView, hasChecker: boolean): PrimaryAction {
  if (view.lesson.complete) return { kind: 'recap', label: 'See your recap', enabled: true };
  if (view.hasResult) return { kind: 'retry', label: 'Try again', enabled: view.started && !view.paused };
  if (!hasChecker) return { kind: 'retry', label: 'Start over', enabled: view.started && !view.paused };
  if (view.attemptInProgress) return { kind: 'start', label: 'Watching you…', enabled: false };
  return { kind: 'start', label: view.paused ? 'Paused' : 'Start', enabled: view.canStart };
}

/** The one primary action of a Look bar board screen (screens-look Req 2.11): Check, or the recap at the end. Pure. */
export interface LookAction {
  readonly kind: 'check' | 'recap';
  readonly label: string;
  readonly enabled: boolean;
  /** Why Check cannot be pressed now, in words, or null when it can. */
  readonly reason: string | null;
}

/** Said when Check is not available, so a disabled button always has a reason in text (theme.md). */
export const LOOK_CHECK_REASONS = {
  paused: 'Paused. Resume to check your answer.',
  notStarted: 'The lesson is starting.',
  hidden: 'The board is hidden now. Open Tools to give your answer.',
  demo: 'Watch Bones first, or press Escape to skip.',
} as const;

/** The words of the result banner on a Look bar board (screens-look Req 2.15). */
export const LOOK_CORRECT_TEXT = 'Correct!';
/** What the bubble says when the demonstration is over and the board is the learner's again (screens-look Req 2.13). */
export const LOOK_YOUR_TURN = 'Your turn';
/** What the bubble says when a right answer was not yet enough and the same item starts again. */
export const LOOK_ONCE_MORE = 'Once more';

/** Check, enabled once the lesson has started, while nothing pauses it, the board is drawn and no demonstration plays on it; the recap once the lesson is complete. */
export function lookActionFor(view: SessionView, boardDrawn: boolean, demoPlaying = false): LookAction {
  if (view.lesson.complete) return { kind: 'recap', label: 'See your recap', enabled: true, reason: null };
  const reason = view.paused ? LOOK_CHECK_REASONS.paused : !view.started ? LOOK_CHECK_REASONS.notStarted : !boardDrawn ? LOOK_CHECK_REASONS.hidden : demoPlaying ? LOOK_CHECK_REASONS.demo : null;
  return { kind: 'check', label: 'Check', enabled: reason === null, reason };
}

/** The first words in the speech bubble, before the coach has said anything. */
export function openingLine(coachName: string): string {
  return `Hi! I'm ${coachName}. Watch me first, then copy me.`;
}

/** What the App's Interpreter commits in its starting state, or null if it throws. The decision to draw a board or a prompt is made once, from this. */
function initialCommitted(interpreter: { initial(): unknown; committed(state: never): unknown }): unknown {
  try {
    return interpreter.committed(interpreter.initial() as never);
  } catch {
    return null;
  }
}

let lessonCounter = 0;

/**
 * The real lesson screen: canvas with the Avatar, caption panel, lesson controls, the demonstration Player, the
 * session controller, the Voice_Coach and the recap, plus the input slots the App declares in `inputs`: the Touch_Canvas,
 * the air pen, the writing controls, the typed answer and the answer microphone. Strokes, Done and Transcripts go to the
 * session controller, which hands them to the slot router, so they reach an App's Checker or Interpreter and nothing
 * else (Req 9.1). Browser-bound; it is exercised in Node with a fake window in `lessonInputs.test.ts`.
 */
/** The name of the switch that turns the optional camera path on and off. */
const AIR_SWITCH_LABEL = 'Air mode (beta)';
/** One sentence on why the camera is needed, on screen before any permission request. */
const AIR_SWITCH_REASON = 'Air mode uses your camera, only inside your browser, so I can follow your hand, and it stays off until you turn it on.';

export function createLessonMount(env: LessonScreenEnv): (ctx: LessonMountContext) => LessonMount {
  const recordings = env.recordings ?? bundledRecordings;
  const { doc, win, clock } = env;

  return (ctx) => {
    const m = ctx.app.manifest;
    const reg = ctx.registration;
    // The takes of each item, parsed once (a bad file is reported once, naming its path).
    interface Loaded {
      readonly takes: readonly Recording[];
      readonly paths: readonly string[];
      /** The position of each loaded take in the manifest's list, for take numbers. */
      readonly index: readonly number[];
    }
    const takeCache = new Map<string, Loaded>();
    const loadedTakes = (item: Item): Loaded => {
      const cached = takeCache.get(item.id);
      if (cached) return cached;
      const { takes, index } = loadTakes(ctx.app.id, ctx.app.path, item, recordings);
      const all = demonstrationPaths(item);
      const loaded = { takes, paths: index.map((i) => all[i] as string), index };
      takeCache.set(item.id, loaded);
      return loaded;
    };
    const takesOf = (item: Item): readonly Recording[] => loadedTakes(item).takes;
    // The coach comes from the manifest (default `bones`). Its display name replaces "Bones" wherever the coach speaks.
    const coachId = m.coach ?? DEFAULT_COACH;
    const coachName = getCoachSkin(coachId).displayName;
    // The input slots this App declares (Req 1.6). Only these are started; an App without `inputs` is a camera App as before.
    const inputs = m.inputs ?? [];
    // An App that mounts its own work area (`stageArt.mountWork`) takes the touch input itself, so the Skeleton's touch canvas and stroke controls are not made.
    const ownsWork = reg?.stageArt?.mountWork !== undefined;
    const usesTouch = inputs.includes('touch') && !ownsWork;
    const usesAir = inputs.includes('air');
    const usesVoice = inputs.includes('voice');
    const store = createAttemptStore();
    let airPen: AirPenController | null = null;
    // The Look bar screen (screens-look): when the App's Interpreter commits a counter board and the App does not draw its own work, the board is the screen.
    // One board, Bones and one bubble beside it, Check and the ask pill below, and every other control in the Tools tray or the info sheet.
    const startCommitted = reg?.interpreter ? initialCommitted(reg.interpreter) : null;
    const look = !ownsWork && readCommitted(startCommitted).board !== null;
    // Look bar motion: allowed only when the device allows it and the Motion toggle is on (theme.md). Otherwise every state changes at once.
    const motionOk = (): boolean => !reducedNow() && (ctx.motion ? ctx.motion.get() === 'on' : true);
    let reducedNow: () => boolean = () => false; // set once the reduced-motion watch exists, below
    // The board sounds (the soft wooden click). On by default; the top bar's sound toggle turns them off. The visible response never depends on them.
    const sound: SoundOutput | null = look ? (env.makeSound ? env.makeSound() : createSoundOutput({ makeContext: () => new win.AudioContext() as never })) : null;
    let soundOn = true;
    sound?.setEnabled(soundOn);
    /** Runs `fn` after `ms`, and returns how to cancel it. Pending ones are cancelled at unmount. */
    const pending = new Set<() => void>();
    const after = (fn: () => void, ms: number): (() => void) => {
      const set = typeof win.setTimeout === 'function' ? win.setTimeout.bind(win) : setTimeout;
      const clear = typeof win.clearTimeout === 'function' ? win.clearTimeout.bind(win) : clearTimeout;
      let cancel = (): void => undefined;
      const id = set(() => {
        pending.delete(cancel);
        fn();
      }, ms);
      cancel = (): void => {
        clear(id as never);
        pending.delete(cancel);
      };
      pending.add(cancel);
      return cancel;
    };
    // The demonstration on the board (screens-look Req 2.13). `on`: a step's board is drawn on the learner's board; `done`: it is over for this item.
    const lookDemo: { on: boolean; done: boolean; board: BoardState | null; prev: BoardState | null; caption: string; stepAt: number; target: HandTarget | null; toBeam: boolean } = {
      on: false, done: false, board: null, prev: null, caption: '', stepAt: 0, target: null, toBeam: true,
    };
    let celebrate = false;
    /** The board that was right, shown under the "Correct!" banner while the lesson already holds the next state. Display only. */
    let heldBoard: BoardState | null = null;
    /** The bubble says "Once more" after a right answer on an item that needs another (until the item changes). */
    let onceMore = false;
    const uid = `bones-lesson-${++lessonCounter}`;
    // ---- The lean frame: the Shell's, or one of our own when mounted alone (lean-ui). Every part of the screen goes into one of its slots. ----
    let ownStage: HTMLElement | null = null;
    let chrome: LessonChrome;
    let lean: LeanFrame;
    if (ctx.chrome) {
      chrome = ctx.chrome;
      lean = ctx.chrome.lean;
    } else {
      lean = leanFrame(doc, { view: 'lesson' });
      const bar = topBar(doc, { appName: m.title, controls: [] });
      lean.bar.append(bar.element);
      ctx.container.append(lean.root);
      ownStage = lean.root;
      lean.work.setAttribute('aria-label', m.title);
      chrome = { topBar: bar, main: lean.work, footer: lean.tray.panel, lean };
    }
    const wrap = doc.createElement('div');
    wrap.className = 'bones-lesson';
    const reduced = watchReducedMotion(win, () => undefined);
    reducedNow = () => reduced.current();
    const hasCamera = ctx.camera && m.landmarkers.length > 0;
    // Air mode: the camera is an optional extra. The page opens with touch and keys, the board first, and the camera block (picture, zones, calibration list,
    // tracking messages) exists only while the learner has the switch on (camera-mirror-fix 2.15, 2.16).
    const airOpt = m.airOptIn === true && ctx.air !== undefined && m.landmarkers.length > 0;

    // Demo_Panel: the coach replays the recording, with the demonstration and lesson controls under it.
    const character = coachCharacter(doc, coachId, { size: 64, reducedMotion: reduced.current() });
    const demo = panel(doc, { title: demoPanelTitle(coachName), titleId: `${uid}-demo` });
    demo.element.classList.add('bones-demo-panel');
    const canvas = doc.createElement('canvas');
    canvas.width = 480;
    canvas.height = 420;
    canvas.className = 'bones-canvas bones-demo-canvas';
    canvas.setAttribute('role', 'img');
    canvas.setAttribute('aria-label', demoCanvasLabel(coachName));
    const itemLine = doc.createElement('p');
    itemLine.className = 'bones-item-line';
    const controlsHost = doc.createElement('div');
    controlsHost.className = 'bones-demo-controls';
    // What the manifest says about the lesson and the current item: lesson notes, the item's notices, its citation, and levels that are not available yet.
    // Each row is an icon and its text (K7, K8).
    const notesHost = doc.createElement('div');
    notesHost.className = 'bones-lesson-notes';
    const lessonNotesHost = doc.createElement('div');
    const itemNotesHost = doc.createElement('div');
    itemNotesHost.setAttribute('role', 'status'); // announced politely when the item (and so its notices) changes
    notesHost.append(lessonNotesHost, itemNotesHost);
    for (const list of [noteList(doc, lessonNoteRows(m), 'bones-lesson-note-list'), noteList(doc, unavailableRows(m), 'bones-unavailable-list')]) if (list) lessonNotesHost.append(list);
    // Where the lesson's method comes from (manifest `sources`): one "How <coach> knows this" line, with the lesson's notes until the info sheet exists.
    const sourcesPara = renderSourcesLine(doc, m, coachName);
    if (sourcesPara) lessonNotesHost.append(sourcesPara);
    // A generated demonstration or the placeholder takes the place of the replayed skeleton when the item has no recording (first-run-fixes).
    const drawColors = (): GuideColors => {
      const style = win.getComputedStyle ? win.getComputedStyle(canvas) : { getPropertyValue: () => '' };
      const colors = readColors(style);
      const fontStack = (win.getComputedStyle ? win.getComputedStyle(canvas).getPropertyValue('--bones-font-display').trim() : '') || 'system-ui, sans-serif';
      return { line: colors.bone, number: colors.surface, glow: colors.glow, font: fontStack };
    };
    const demoView = createDemoView({ doc, character: () => coachCharacter(doc, coachId, { size: 96, reducedMotion: reduced.current() }).element, colors: drawColors });
    // The instruction as a large speech bubble from the coach, shown whenever the coach is not speaking aloud (no relay, relay down, or voice switched off).
    const instructionBubble = speechBubble(doc, { character: coachCharacter(doc, coachId, { size: 56, reducedMotion: reduced.current() }).element, coachName, large: true });
    instructionBubble.setLive('off'); // the bottom bubble and the transcript already announce the same words
    instructionBubble.element.hidden = true;
    // The Item picture (manifest `illustration`), between the item line and the notes. It only shows what the Item and the last result say.
    const illustration: IllustrationView | null = m.items.some((it) => it.illustration !== undefined) ? renderIllustration(doc, demo.body) : null;

    // You_Panel: the dimmed, mirrored camera image behind the learner skeleton, then the learner's own inputs.
    const you = panel(doc, { title: 'You', titleId: `${uid}-you`, tone: 'learner' });
    you.element.classList.add('bones-you-panel');
    const youStack = doc.createElement('div');
    youStack.className = 'bones-you-stack';
    let preview: CameraPreview | null = hasCamera ? cameraPreview(doc) : null;
    const learnerCanvas = doc.createElement('canvas');
    learnerCanvas.width = 480;
    learnerCanvas.height = 420;
    learnerCanvas.className = 'bones-canvas bones-learner-canvas';
    learnerCanvas.setAttribute('role', 'img');
    learnerCanvas.setAttribute('aria-label', 'Your skeleton as the camera sees it');
    // The zone guide sits between the camera image and the learner skeleton, only where the preview is. The preview is mirrored by CSS (MIRRORED_PREVIEW).
    let zoneGuide: ZoneGuideView | null = null;
    /** Puts the camera picture, the zone guide and the skeleton canvas into the box, in that order. */
    const fillCameraBox = (): void => {
      if (preview) youStack.insertBefore(preview.element, youStack.firstChild);
      zoneGuide = preview && m.zones ? renderZoneGuide(doc, m.zones, MIRRORED_PREVIEW) : null;
      if (zoneGuide) {
        zoneGuide.setHidden(true); // the preview has no stream yet
        youStack.insertBefore(zoneGuide.element, learnerCanvas.parentNode === youStack ? learnerCanvas : null);
      }
      if (learnerCanvas.parentNode !== youStack) youStack.append(learnerCanvas);
    };
    fillCameraBox();
    // The box takes the camera's own shape once the video reports it, and the frame is contained in it, so the zone bands, the overlay and the judged frame
    // are the same picture (camera-mirror-fix 2.8). Until then the box has the fallback shape. `currentRect` is where the frame sits in the box.
    let streamAspect: number | null = null;
    const boxAspectNow = (): number => {
      const w = youStack.clientWidth;
      const h = youStack.clientHeight;
      return w > 0 && h > 0 ? w / h : Math.min(STREAM_ASPECT_MAX, Math.max(STREAM_ASPECT_MIN, streamAspect ?? STREAM_ASPECT_FALLBACK));
    };
    const currentRect = (): FrameRect => frameRect(streamAspect, boxAspectNow());
    const sizeBox = (): void => {
      const v = preview?.element;
      streamAspect = v && v.videoWidth > 0 && v.videoHeight > 0 ? v.videoWidth / v.videoHeight : null;
      youStack.style.aspectRatio = String(Math.min(STREAM_ASPECT_MAX, Math.max(STREAM_ASPECT_MIN, streamAspect ?? STREAM_ASPECT_FALLBACK)));
      zoneGuide?.setFrameRect(currentRect());
    };
    const watchPreview = (): void => {
      preview?.element.addEventListener('loadedmetadata', sizeBox);
      preview?.element.addEventListener('resize', sizeBox);
    };
    watchPreview();
    // The status dock sits in the flow directly below the camera and skeleton box, so a message never covers the picture, the board or the face
    // (camera-mirror-fix 2.13, 2.14). One message at a time: the manual pause card, the tracking-loss banner (not a dialog, never takes focus) or a hint card.
    const statusDock = doc.createElement('div');
    statusDock.className = 'bones-status-dock';
    const banner = pauseBanner(doc, { reducedMotion: reduced.current });
    const hintCard = statusCard(doc);
    // The stroke guide (G2): a canvas over the writing area that never takes the pointer. The air-pen view gets one over the learner canvas.
    const hasGuides = m.items.some((it) => it.steps?.some((st) => st.guide !== undefined) === true);
    const guideTargets: GuideTarget[] = [];
    let guideView: GuideView | null = null;
    const newGuideCanvas = (width: number, height: number): HTMLCanvasElement => {
      const c = doc.createElement('canvas');
      c.width = width;
      c.height = height;
      c.className = 'bones-guide-canvas';
      c.setAttribute('aria-hidden', 'true');
      guideTargets.push(canvasTarget(c));
      return c;
    };
    if (hasGuides && usesAir) youStack.append(newGuideCanvas(480, 420));
    // With `minimalChrome` the App's work area is the whole lesson: none of the generic parts below that it does not use are drawn.
    const minimal = m.minimalChrome === true;
    // With no camera the box holds nothing of use to a minimal screen, so it is not shown at all and the work area comes first.
    if (!hasCamera && minimal) youStack.hidden = true;
    if (!hasCamera && !airOpt && !minimal) youStack.append(cameraPlaceholder(doc, reg?.nonCameraPath || m.landmarkers.length === 0 ? 'No camera needed here. Use the controls below.' : 'The camera is off.'));
    const calibrationHost = doc.createElement('div');
    calibrationHost.className = 'bones-calibration-host';
    const heard = doc.createElement('p');
    heard.setAttribute('role', 'status');
    const inputHost = doc.createElement('div'); // the Touch_Canvas, the pen, the writing controls, the typed answer, the answer microphone
    inputHost.className = 'bones-input-host';
    // Ordered steps (G1, G4): the progress line ("Letter 2 of 4: m") is plain text; a notice says when an input was not for this step.
    const stepLine = doc.createElement('p');
    stepLine.className = 'bones-step-line';
    stepLine.hidden = true;
    const stepNotice = doc.createElement('p');
    stepNotice.className = 'bones-step-notice';
    stepNotice.setAttribute('role', 'status');
    // The keyboard hints are plain visible text (manifest `keyHints`), so the keys are never a secret.
    const keyHints = m.keyHints ? doc.createElement('ul') : null;
    if (keyHints && m.keyHints) {
      keyHints.className = 'bones-key-hints';
      keyHints.setAttribute('aria-label', 'Keyboard');
      for (const line of m.keyHints) {
        const li = doc.createElement('li');
        li.textContent = line;
        keyHints.append(li);
      }
    }
    // Air mode: the switch, its status handler, and the camera block that exists only while the switch is on.
    let airSw: ReturnType<typeof airSwitch> | null = null;
    let airNotice: string | null = null; // one sentence in the dock when the camera could not start
    let cameraBlockOn = false;
    let relayout: () => void = () => undefined; // set where the ambient layer is made, below
    const showCameraBlock = (): void => {
      if (cameraBlockOn) return;
      cameraBlockOn = true;
      preview = cameraPreview(doc);
      fillCameraBox();
      watchPreview();
      // The camera picture, the zone guide and the skeleton overlay stay together as one box, now in the small corner window (lean-ui Req 4.2).
      lean.camera.append(youStack);
      lean.camera.hidden = false;
      statusDock.insertBefore(banner.element, hintCard.element);
      relayout();
    };
    const hideCameraBlock = (): void => {
      if (!cameraBlockOn) return;
      cameraBlockOn = false;
      preview?.destroy(); // clears the stream reference, so no camera track stays alive through the page
      preview = null;
      zoneGuide?.destroy();
      zoneGuide = null;
      streamAspect = null;
      youStack.style.removeProperty('aspect-ratio');
      youStack.remove();
      lean.camera.hidden = true;
      relayout();
      banner.hide();
      banner.element.remove();
      lostText = null;
      avatar.setLearner(null);
    };
    const setAirStatus = (st: AirStatus): void => {
      if (st.kind === 'off' || st.kind === 'unavailable') {
        airSw?.setOn(false);
        hideCameraBlock();
        airNotice = st.kind === 'unavailable' ? st.message : null;
      } else {
        airNotice = null;
        airSw?.setOn(true);
        showCameraBlock();
      }
      syncDock();
    };
    if (airOpt) {
      airSw = airSwitch(doc, {
        label: AIR_SWITCH_LABEL,
        reason: AIR_SWITCH_REASON,
        onToggle: (next) => (next ? ctx.air?.enable() : ctx.air?.disable()),
      });
    }
    // ---- Look bar screen parts (screens-look). Made only when `look`. ----
    // The status side: the dock (pause card, tracking banner, hint card) and the short status lines, under Bones on a wide screen. Never over the board.
    const lookSide = doc.createElement('div');
    lookSide.className = 'bones-look-side';
    // The free-practice card and the ask messages, under Bones too; the ask field itself is the pill beside Check.
    const freeDetail = doc.createElement('div');
    freeDetail.className = 'bones-look-free';
    const readoutView: ValueReadout | null = look ? valueReadout(doc) : null;
    let sheet: InfoSheet | null = null;
    if (look) {
      lean.root.classList.add('bones-lean--look');
      chrome.topBar.setIconOnly(true);
      if (readoutView) lean.work.append(readoutView.element);
      lean.work.append(inputHost); // the board goes in here below, alone: no panel, no title, no second picture
      // The current item in words for screen readers; the bubble says it aloud and in text.
      itemLine.classList.add('bones-sr-only');
      lean.work.append(itemLine);
      heard.classList.add('bones-sr-only');
      lookSide.append(statusDock, calibrationHost, heard, stepLine, stepNotice, freeDetail);
      lean.root.append(lookSide);
      // A camera App that is not Air mode shows its camera in the corner window from the start.
      if (!airOpt && hasCamera) {
        cameraBlockOn = true;
        lean.camera.append(youStack);
        lean.camera.hidden = false;
      }
      if (airSw) lean.tray.add('air', airSw.element);
      // Disclaimers, sources and the key list live in the info sheet (theme.md, "Look bar").
      sheet = infoSheet(doc, {
        title: m.title,
        sections: [{ heading: 'About this lesson', body: [notesHost] }, ...(keyHints ? [{ heading: 'Keyboard', body: [keyHints] }] : [])],
      });
      lean.root.append(sheet.element);
    } else if (airOpt) {
      // Touch and keys first: the board (inside inputHost) and the hints, then the switch, then the messages. The camera block (picture, zones, skeleton) lives in the corner window while the switch is on.
      you.body.append(inputHost, ...(keyHints ? [keyHints] : []), (airSw as NonNullable<typeof airSw>).element, statusDock, calibrationHost, heard, stepLine, stepNotice);
    } else {
      // Camera apps show the camera box first. With no camera at all the box holds only the friendly placeholder, which lean.css shrinks to one line.
      // With `minimalChrome` the work area says its own keys, so the generic key list is not repeated under it, and the work area may use the whole slot.
      you.body.append(youStack, statusDock, calibrationHost, heard, stepLine, stepNotice, inputHost, ...(keyHints && !minimal ? [keyHints] : []));
      if (minimal) lean.root.classList.add('bones-lean--minimal');
    }
    if (!look) lean.work.append(you.element);

    // Bottom_Bar: the coach's speech bubble with the active prompt, the primary action, the transcript and End.
    // On a Look bar screen Bones stands beside the board, so the bubble carries no second head.
    // A minimal lesson shows Bones once, in his column, with one bubble: the bubble carries no second head either.
    const bubble = speechBubble(doc, { character: look || m.minimalChrome === true ? doc.createElement('span') : character.element, coachName });
    bubble.setText(openingLine(coachName));
    const primary = button(doc, { label: 'Start', variant: 'primary' });
    primary.classList.add('bones-primary-action');
    const captionPanel = createCaptionPanel(doc, coachName);
    const transcript = doc.createElement('div');
    transcript.className = 'bones-transcript';
    transcript.append(captionPanel.element);
    const endButton = button(doc, { label: 'End lesson and see recap', variant: 'secondary' });
    // The lean screen (lean-ui Req 3): Bones beside the work (below it on a phone) with his bubble, the result feedback and the ask control under it; the one
    // primary action; and every other control in the Tools tray. The demonstration drawing sits under the bubble, small, so the words stay in view.
    const askHost = doc.createElement('div');
    askHost.className = 'bones-ask-host';
    // The Look bar screen: one bubble, Bones about 220 px beside the board, and Check with the ask pill and the Tools button in the bottom row.
    // The demonstration drawing and the coach canvas are not shown: the demonstration plays on the board itself (screens-look Req 2.13).
    const retryButton = button(doc, { label: 'Start over', variant: 'secondary', onClick: () => controller.retry() });
    if (look) {
      lean.bubble.append(bubble.element);
      lean.teacher.append(coachCharacter(doc, coachId, { size: LOOK_TEACHER_PX, reducedMotion: reduced.current() }).element);
      primary.classList.add('bones-look-check');
      lean.action.replaceChildren(primary, ...(minimal ? [] : [askHost]), lean.tray.toggle);
      if (!minimal) lean.tray.add('demo-controls', controlsHost);
      if (!minimal) lean.tray.add('retry', retryButton);
      lean.tray.add('captions', transcript);
      lean.tray.add('end', endButton);
    } else {
      demo.element.classList.add('bones-demo-panel--lean');
      // A minimal lesson: one bubble (it already carries the instruction), the item line, and no demonstration drawing or coach canvas.
      demo.body.prepend(...(minimal ? [bubble.element, itemLine] : [instructionBubble.element, bubble.element, askHost, demoView.element, canvas, itemLine]));
      lean.bubble.append(demo.element);
      lean.teacher.append(coachCharacter(doc, coachId, { size: LEAN_PHONE_TEACHER_PX, reducedMotion: reduced.current() }).element);
      lean.setPrimary(primary);
      if (!minimal) lean.tray.add('demo-controls', controlsHost);
      // A minimal lesson keeps its key list in the Tools tray instead of under the work area.
      if (minimal && keyHints) lean.tray.add('keys', keyHints);
      lean.tray.add('captions', transcript);
      lean.tray.add('notes', notesHost);
      lean.tray.add('end', endButton);
    }
    wrap.className = 'bones-lesson bones-lesson--lean';
    lean.root.append(wrap); // the live region and the recap panel
    // The bubble repeats the active prompt; while the transcript log is visible, the log is the one that announces it.
    bubble.setLive('off');

    // A manual pause (the Top_Bar Pause control) makes the lesson see a Paused gate, exactly as tracking loss does,
    // so nothing can start, be judged or be committed while it lasts (correctness.md). The gate itself is unchanged.
    let manualPause = false;
    const gateState = (): GateState => {
      const real = ctx.gateState();
      return manualPause && real.phase === 'Active' ? { ...real, phase: 'Paused' } : real;
    };
    const live = createLiveRegion(doc);
    live.element.setAttribute('aria-label', liveRegionLabel(coachName));
    wrap.append(live.element as unknown as HTMLElement);
    const avatar = createAvatar({ canvas, layout: 'panels', learnerCanvas, win, now: () => clock.now(), live, reducedMotion: reduced.current, mode: m.normalisation ?? 'body', coach: coachId, frameRect: currentRect, ...(usesAir ? { airTrail: () => airPen?.trail() ?? null } : {}) });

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
      isPaused: () => pauseStatus(gateState()) === 'Paused',
      showCaption: (text, source, meta) => {
        captionPanel.show(text, source, meta);
        bubble.setText(text); // every spoken prompt is also in the bubble (Req 9.6)
      },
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
    // The chant (G3): a beat made in the browser and the coach reading the recap aloud, both only when the learner asks. The beat's sound is Web Audio
    // behind a thin interface; with no Web Audio, or no sound allowed, the visual beat and the text are still there.
    const beatPlayer = createBeatPlayer({
      audio: typeof win.AudioContext === 'function' ? createWebBeatAudio(() => new win.AudioContext() as unknown as WebAudioContextLike) : null,
      timers: { setInterval: (f, ms) => win.setInterval(f, ms), clearInterval: (h) => win.clearInterval(h as number) },
      now: () => clock.now(),
    });
    const chant = createChant({
      player: beatPlayer,
      link: createRecapRelay(client),
      coach: coachId,
      text: () => recapFlow.view().text,
      bpm: () => recapFlow.view().beatBpm,
      canSpeak: () => voiceOn && client.mode() === 'Voice',
      newId: () => (win.crypto?.randomUUID ? win.crypto.randomUUID() : String(Math.random()).slice(2)),
    });
    const recapPanel = renderRecapPanel(doc, wrap, {
      flow: recapFlow,
      chant: { controller: chant, label: chantLabel(coachId, coachName), coachName },
      live,
      reducedMotion: reduced.current,
      character: coachCharacter(doc, coachId, { size: 96, expression: 'cheering', reducedMotion: reduced.current() }).element,
      ...(ctx.leave ? { onHome: ctx.leave } : {}),
    });
    const ptt = createPushToTalk({
      capture: createBrowserMicCapture(win),
      send: (m) => client.send(m),
      newId: () => String(Math.random()).slice(2),
    });
    const talk = renderTalkControl(doc, controlsHost, ptt, micExplanation(coachName));

    // Practice-test mode (practice-test Req 21): only when the manifest allows it and the address has the hidden query. Otherwise nothing is made.
    const practiceLog = practiceEnabled(m, win.location?.search ?? '') ? createPracticeLog({ now: () => clock.now(), epoch: () => Date.now() }, MAX_PRACTICE_RECORDS) : null;
    const practicePanel: PracticePanel | null = practiceLog
      ? renderPracticePanel(doc, { appId: ctx.app.id, log: practiceLog, download: createBrowserDownloader(win, doc), epoch: () => Date.now() })
      : null;
    if (practicePanel) lean.tray.add('practice', practicePanel.element);

    // The prompt token hears results and skips through a read-only observer. The stage is made later, once the learner's panel exists.
    let promptStage: PromptStage | null = null;
    const promptObserver: AttemptObserver = {
      attemptStarted: () => undefined,
      trackingLoss: () => undefined,
      result: (item, outcome) => promptStage?.onResult(item, outcome.verdict),
      itemAbandoned: (item) => promptStage?.onAbandon(item),
    };

    // The last result, for the Item picture and the readout: a mistake marks the part it names. The session sees the avatar through this wrapper, and nothing
    // here reaches a judgement. A result belongs to the Item it was for, and is forgotten when the Item changes.
    let lastResult: CheckResult | null = null;
    let lastResultItem: string | null = null;
    // The hint of a mistake that names no part of the body (a column, a zone): it is told in the dock card, not drawn on the picture.
    let dockHint: string | null = null;
    let syncDock: () => void = () => undefined; // set where the dock is built, below
    const setDockHint = (text: string | null): void => {
      dockHint = text;
      syncDock();
    };
    // ---- Correct and mistake on a Look bar board (screens-look Req 2.10, 2.15, 2.16). Drawn from the Check_Result only: nothing here judges. ----
    const popper: PopBanner | null = look ? popBanner(doc, after) : null;
    if (popper) lean.work.append(popper.element);
    let offCelebrate: (() => void) | null = null;
    let offPose: (() => void) | null = null;
    const setPose = (pose: 'nod' | 'tilt' | 'none'): void => {
      offPose?.();
      offPose = null;
      lean.teacher.classList.remove('bones-pose--nod', 'bones-pose--tilt');
      if (pose === 'none') return;
      lean.teacher.classList.add(`bones-pose--${pose}`);
      offPose = after(() => lean.teacher.classList.remove(`bones-pose--${pose}`), LOOK_POSE_MS);
    };
    /** After the banner: the same item again from its start, or the next item's demonstration. Never during free practice (its card has its own buttons). */
    const moveOnAfterCorrect = (itemBefore: string | null): void => {
      const v = controller.view();
      if (v.free || v.lesson.complete) {
        refreshBoard();
        return;
      }
      if ((v.currentItem?.id ?? null) === itemBefore) {
        onceMore = true;
        controller.retry();
        controller.context('retry'); // the Interpreter puts the board back at the item's start
        refreshBoard();
        refreshLookBubble();
      } else {
        refreshBoard();
        if (demoPlayer && demoPlayer.autoplay()) onLookDemoChange();
        else refreshLookBubble();
      }
      refreshPrimary();
    };
    const lookFeedback = (r: CheckResult): void => {
      setPose(poseFor(r.status));
      if (r.status === 'correct') {
        // The counters glow mint and the banner pops for 1.2 s with a few sparks; with motion off it simply shows, with no sparks. The board that was
        // right stays on show under the banner. Then the screen moves on by itself (Felina's review after task 7): the same item again, from its start,
        // when it needs another right answer ("Once more: ..."), or the next item, whose demonstration then plays.
        const v = controller.view();
        const sameItem = v.currentItem?.id ?? null;
        heldBoard = readCommitted(controller.committed()).board;
        celebrate = true;
        offCelebrate?.();
        offCelebrate = after(() => {
          celebrate = false;
          heldBoard = null;
          offCelebrate = null;
          moveOnAfterCorrect(sameItem);
        }, LOOK_BANNER_MS);
        popper?.show(LOOK_CORRECT_TEXT, motionOk());
        refreshBoard();
      } else if (r.status === 'mistake') {
        // The column the mistake names shakes once (not with motion off); its outline and "Check here" label come from the board's own drawing.
        const c = readCommitted(controller.committed()).board;
        const column = c === null ? null : mistakeColumnFor(c, r.mistake.bodyPart);
        if (column !== null && motionOk()) board?.shake(column);
      }
    };
    const sessionAvatar: AvatarLike = {
      showResult: (r) => {
        avatar.showResult(r);
        // On a Look bar screen the mistake is said once, in the bubble (Felina's review after task 6); the column keeps its outline and label.
        setDockHint(!look && r.status === 'mistake' && !isDrawablePart(r.mistake.bodyPart) ? r.mistake.hint : null);
        lastResult = r.status === 'uncertain' ? null : r;
        lastResultItem = r.status === 'uncertain' ? null : controller.view().currentItem?.id ?? null;
        if (look) lookFeedback(r);
      },
      clearResult: () => {
        avatar.clearResult();
        setDockHint(null);
        lastResult = null;
        lastResultItem = null;
      },
      onGateEffect: (e, s) => avatar.onGateEffect(e, s),
    };
    const controller: SessionController = createSessionController({
      manifest: m,
      appId: ctx.app.id,
      ...(reg?.promptFor ? { promptFor: reg.promptFor } : {}),
      ...(reg?.noticeFor ? { noticeFor: reg.noticeFor } : {}),
      observer: practiceLog ? [practiceLog, promptObserver] : [promptObserver],
      gateState,
      now: () => clock.now(),
      coach,
      avatar: sessionAvatar,
      ...(reg?.checker ? { checker: bindChecker(ctx.app.id, reg.checker.checker, (item) => reg.checker!.targetFor(item, takesOf(item), loadedTakes(item).paths)) } : {}),
      ...(reg?.interpreter ? { interpreter: bindInterpreter(ctx.app.id, reg.interpreter) } : {}),
      ...(reg?.strokeChecker ? { strokeChecker: { checker: reg.strokeChecker.checker, targetFor: (item: Item, ctx?: StepContext) => (ctx ? reg.strokeChecker!.targetFor(item, ctx) : reg.strokeChecker!.targetFor(item)) } } : {}),
      ...(reg?.transcriptChecker ? { transcriptChecker: { checker: reg.transcriptChecker.checker, targetFor: (item: Item, ctx?: StepContext) => (ctx ? reg.transcriptChecker!.targetFor(item, ctx) : reg.transcriptChecker!.targetFor(item)) } } : {}),
      ...(reg?.onAppEvent ? { onAppEvent: reg.onAppEvent } : {}),
      ...(reg?.freeInput ? { freeInput: reg.freeInput } : {}),
    });
    /** The item on the stage: the free-practice item during a pass, otherwise the lesson's current item. The lesson's own state never changes for a pass. */
    const shownItem = (v: SessionView = controller.view()): Item | null => v.free?.item ?? v.currentItem;
    /** The support level the stage uses: the first (most support) during a pass, so the board is always there to repeat on; otherwise the lesson's. */
    const shownSupport = (v: SessionView = controller.view()): string => m.supportLevels[v.free ? 0 : v.lesson.supportLevel] ?? '';

    // ---- The input slots (task 15.1). Every stroke, Done and Transcript goes through the controller to the slot router. ----
    const gateActive = (): boolean => gateState().phase === 'Active';
    const accent = readColors(win.getComputedStyle ? win.getComputedStyle(canvas) : { getPropertyValue: () => '' }).accent;
    let touch: MountedTouchCanvas | null = null;
    let penControl: PenControl | null = null;
    let strokeControls: StrokeControls | null = null;
    // Ordered steps: the speech language the current transcript step asks for (the learner may change the selector), and the notice line.
    let stepLanguage: SpeechLanguage | null = null;
    const showStepNotice = (text: string): void => {
      stepNotice.textContent = text;
    };
    let typed: TypedAnswer | null = null;
    let freeControl: FreeInputControl | null = null;
    let answerPtt: AnswerPushToTalk | null = null;
    let answerTalk: AnswerTalkControl | null = null;
    let offRelay: (() => void) | null = null;

    // The counter board (tasks.md task 15): drawn when the App's Interpreter commits a `board`. The touch surface is placed over it in the
    // same square, so touch points (width units) and the drawing share one coordinate system.
    let board: BoardView | null = null;
    let hand: HandOverlay | null = null;
    let stopDemo: () => void = () => undefined; // set where the demonstration is loaded, below
    let lastDrawnKey = '';
    // The prompt token (task 16): drawn above the board when the Interpreter commits a `prompt`. Results and skips reach it through an observer.
    if (readCommittedPrompt(startCommitted).prompt !== null) {
      promptStage = createPromptStage({
        doc,
        reducedMotion: () => reduced.current(),
        after: (callback, ms) => {
          if (typeof win.setTimeout !== 'function') {
            callback();
            return () => undefined;
          }
          const handle = win.setTimeout(callback, ms);
          return () => win.clearTimeout(handle);
        },
        onBanished: () => live.announce('Banished!'),
      });
      inputHost.append(promptStage.element);
    }
    if (readCommitted(startCommitted).board !== null) {
      board = renderBoard(doc, look ? { look, frames: { request: (cb) => win.requestAnimationFrame(() => cb()), cancel: (id) => win.cancelAnimationFrame(id) }, now: () => clock.now(), motionOk } : {});
      if (look) {
        hand = createHandOverlay(doc, { color: () => (win.getComputedStyle ? win.getComputedStyle(doc.documentElement).getPropertyValue('--bones-bone').trim() : '') || DEFAULT_LOOK_COLORS.bone });
        board.stack.append(hand.element);
        // A touch on the board while the demonstration plays stops it, and the board is the learner's again.
        board.stack.addEventListener('pointerdown', () => stopDemo());
      }
      inputHost.append(board.element);
    }
    // The App's own work area (`stageArt.mountWork`): it draws what the Interpreter commits and reaches the Interpreter only through the host's key, tick and
    // context inputs. A throw is reported once and the area stays empty.
    let workView: WorkView | null = null;
    if (ownsWork) {
      try {
        const workHost = doc.createElement('div');
        workHost.className = 'bones-work-view';
        inputHost.append(workHost);
        workView = (reg as NonNullable<typeof reg>).stageArt?.mountWork?.({
          element: workHost,
          press: (key) => controller.key(key),
          tick: (dt) => controller.tick(dt),
          context: () => controller.context('start'),
          retry: () => {
            if (pauseStatus(gateState()) !== 'Paused') controller.retry();
          },
        }) ?? null;
      } catch (error) {
        diagnostic('lesson', ctx.app.id, `the work view threw while it was mounted: ${error instanceof Error ? error.message : String(error)}`);
      }
    }
    let workFailed = false;
    const refreshWork = (): void => {
      if (!workView || workFailed) return;
      const item = shownItem();
      try {
        workView.update({
          committed: controller.committed(),
          item: item ? { id: item.id, target: item.target ?? null } : null,
          supportLevel: shownSupport(),
          paused: pauseStatus(gateState()) === 'Paused',
        });
      } catch (error) {
        workFailed = true;
        diagnostic('lesson', ctx.app.id, `the work view threw while it was updated, so it is left as it is: ${error instanceof Error ? error.message : String(error)}`);
      }
    };
    refreshWork();
    const offWork = controller.subscribe(refreshWork);
    if (usesTouch) {
      // The guide canvas sits over the Touch_Canvas in the same box, so the guide and the writing share one place.
      let touchRoot: HTMLElement = board ? board.stack : inputHost;
      let guideStack: HTMLElement | null = null;
      if (hasGuides && !board) {
        guideStack = doc.createElement('div');
        guideStack.className = 'bones-guide-stack';
        inputHost.append(guideStack);
        touchRoot = guideStack;
      }
      touch = mountTouchCanvas(doc, touchRoot, {
        label: 'Write your answer here with your finger',
        store,
        initialActive: gateActive(),
        colors: { line: accent },
        ...(board ? { pixelWidth: 600, pixelHeight: 600 } : {}),
        // On the Look bar board the touch surface covers the whole frame, so a point is mapped to the board's own units (non-finite before the first size: ignored).
        ...(look && board ? { mapPoint: (x: number, y: number) => board?.toBoard(x, y) ?? { x: Number.NaN, y: Number.NaN } } : {}),
        onStroke: (stroke) => {
          guideView?.onLearnerStroke();
          controller.onStroke(stroke);
        },
      });
      guideStack?.append(newGuideCanvas(800, 600));
    }
    let lastLive: string | null = null;
    let invalidBoardReported = false;
    const refreshBoard = (): void => {
      if (!board) return;
      const c = readCommitted(controller.committed());
      if (c.board === null) {
        board.element.hidden = true;
        readoutView?.set(null);
        if (c.hasBoard && !invalidBoardReported) {
          invalidBoardReported = true;
          diagnostic('lesson', ctx.app.id, 'the board the Interpreter committed is not valid, so nothing is drawn');
        }
        return;
      }
      board.element.hidden = false;
      const mode = boardMode(shownSupport());
      // During the demonstration the board draws the step's board; the committed board (what the checker sees) is untouched.
      const shown = look && lookDemo.on && lookDemo.board !== null ? lookDemo.board : look && celebrate && heldBoard !== null ? heldBoard : c.board;
      // A mistake that names a column (its label) outlines that column with the danger colour and a "Check here" label.
      const mistakePart = lastResult?.status === 'mistake' && shown === c.board ? lastResult.mistake.bodyPart : null;
      board.update({ board: shown, mode, liveText: c.liveText, mistakeColumn: mistakeColumnFor(shown, mistakePart), ...(look ? { celebrate } : {}) });
      // The value the board shows, as one number above it, always the board that is drawn. Not when the board is hidden (the learner works it out in their head then).
      readoutView?.set(modeStyle(mode).drawn ? boardValue(shown) : null);
      // A counter that moved: the soft wooden click, in the same turn as the drawing (Look bar: a visible and audible response within 100 ms).
      const drawnKey = JSON.stringify(shown.columns.map((col) => [col.upper, col.lower]));
      if (look && lastDrawnKey !== '' && drawnKey !== lastDrawnKey && soundOn) sound?.play('click');
      lastDrawnKey = drawnKey;
      // Say what the board shows once per change, in every mode but the one where nothing is drawn.
      if (lastLive !== null && lastLive !== c.liveText && c.liveText !== '' && modeStyle(mode).announce) live.announce(c.liveText);
      lastLive = c.liveText;
    };
    refreshBoard();
    const offBoard = controller.subscribe(refreshBoard);
    let invalidPromptReported = false;
    const refreshPrompt = (): void => {
      if (!promptStage) return;
      const c = readCommittedPrompt(controller.committed());
      if (c.hasPrompt && c.prompt === null && !invalidPromptReported) {
        invalidPromptReported = true;
        diagnostic('lesson', ctx.app.id, 'the prompt the Interpreter committed is not valid, so no new ghost is drawn');
      }
      promptStage.sync(c.prompt, shownItem()?.id ?? null);
    };
    refreshPrompt();
    const offPrompt = controller.subscribe(refreshPrompt);
    if (usesAir) {
      airPen = createAirPenController({
        penHand: m.penHand ?? DEFAULT_PEN_HAND,
        store,
        initialActive: gateActive(),
        onStroke: (stroke) => {
          guideView?.onLearnerStroke();
          controller.onStroke(stroke);
        },
      });
      const penHost = doc.createElement('div');
      penControl = renderPenControl(doc, penHost, airPen);
      lean.tray.add('pen', penHost);
    }
    if (hasGuides && guideTargets.length > 0) {
      const colors = readColors(win.getComputedStyle ? win.getComputedStyle(canvas) : { getPropertyValue: () => '' });
      const fontStack = (win.getComputedStyle ? win.getComputedStyle(canvas).getPropertyValue('--bones-font-display').trim() : '') || 'system-ui, sans-serif';
      guideView = createGuideView({
        doc,
        targets: guideTargets,
        colors: { line: colors.bone, number: colors.surface, glow: colors.glow, font: fontStack },
        reducedMotion: reduced.current,
        scheduler: { request: (cb) => win.requestAnimationFrame(() => cb(clock.now())), cancel: (h) => win.cancelAnimationFrame(h) },
        now: () => clock.now(),
      });
      inputHost.append(guideView.element);
    }
    // A Look bar board needs no Done: Check ends the attempt (screens-look Req 2.17).
    if ((usesTouch || usesAir) && !look) {
      const strokeHost = doc.createElement('div');
      lean.tray.add('strokes', strokeHost);
      strokeControls = renderStrokeControls(doc, strokeHost, {
        store,
        showEditing: showsEditing({ hasInterpreter: reg?.interpreter !== undefined, hasStrokeChecker: reg?.strokeChecker !== undefined }),
        onDone: (attempt) => controller.onDone(attempt),
      });
    }
    if (!ownsWork && showsTypedAnswer(m.inputs)) {
      const typedHost = doc.createElement('div');
      lean.tray.add('typed', typedHost);
      typed = renderTypedAnswer(doc, typedHost, { language: typedLanguage(m.speechLanguages), currentLanguage: () => stepLanguage ?? typedLanguage(m.speechLanguages), now: () => clock.now(), deliver: (transcript) => controller.onTranscript(transcript) });
    }
    // The live readout (manifest `readout`): rows fed by the Interpreter's `indicators`.
    const readout: ReadoutView | null = m.readout ? renderReadout(doc, inputHost, m.readout) : null;
    if (readout && reg?.interpreter?.indicators === undefined) diagnostic('lesson', ctx.app.id, 'the manifest has a readout, but the Interpreter has no `indicators`, so every row shows "up"');
    let marksKey = '';
    const refreshMarks = (): void => {
      const v = controller.view();
      const item = v.currentItem;
      if (lastResult !== null && (item?.id ?? null) !== lastResultItem) {
        lastResult = null;
        lastResultItem = null;
      }
      const mistakePart = lastResult?.status === 'mistake' ? lastResult.mistake.bodyPart : null;
      const result = lastResult?.status === 'correct' ? 'correct' : lastResult?.status === 'mistake' ? 'mistake' : null;
      const key = JSON.stringify([item?.id ?? null, mistakePart, result]);
      if (key !== marksKey) {
        marksKey = key;
        illustration?.update({ illustration: item?.illustration ?? null, mistakePart, result });
      }
      readout?.update({ states: controller.indicators(), mistakePart });
    };
    refreshMarks();
    const offMarks = controller.subscribe(refreshMarks);

    // The on-screen pad (manifest `pad`): its buttons are key inputs, so the App needs no pointer code.
    let pad: PadControl | null = null;
    if (m.pad) {
      const narrow = typeof win.matchMedia === 'function' ? win.matchMedia('(max-width: 899px)') : null;
      pad = renderPad(doc, inputHost, {
        spec: m.pad,
        initialActive: gateActive(),
        send: (d) => (d.kind === 'key' ? controller.key(d.key) : controller.keyUp(d.key)),
        viewport: {
          isNarrow: () => narrow?.matches ?? false,
          subscribe: (listener) => {
            narrow?.addEventListener('change', listener);
            return () => narrow?.removeEventListener('change', listener);
          },
        },
      });
    }
    if (usesVoice) {
      answerPtt = createAnswerPushToTalk({
        capture: createBrowserMicCapture(win),
        send: (message) => client.send(message),
        newId: () => (win.crypto?.randomUUID ? win.crypto.randomUUID() : String(Math.random()).slice(2)),
        now: () => clock.now(),
        initialActive: gateActive(),
        deliver: (transcript) => {
          const r = controller.onTranscript(transcript);
          if (r.notice === 'write-first' || r.notice === 'say-now') showStepNotice(STEP_NOTICE_TEXT[r.notice]);
          return r;
        },
        showHearing: (text) => captionPanel.hearing(text),
      });
      const answers = answerPtt;
      offRelay = client.onMessage((message) => answers.onRelayMessage(message));
      const talkHost = doc.createElement('div');
      lean.tray.add('answer-talk', talkHost);
      answerTalk = renderAnswerTalkControl(doc, talkHost, { ptt: answerPtt, languages: m.speechLanguages ?? ['en-US'], explanation: micExplanation(coachName) });
    }
    // The progress line, the step's language, and the live-region text when a step is finished (G1, G4). Text only.
    let shownStepKey = '';
    let lastStepSeq = 0;
    const refreshStep = (): void => {
      const v = controller.view();
      const st = v.step ?? null;
      if (st === null) {
        stepLine.hidden = true;
        stepLine.textContent = '';
        stepLanguage = null;
        shownStepKey = '';
        return;
      }
      stepLine.hidden = false;
      stepLine.textContent = st.progress;
      const key = `${v.currentItem?.id ?? ''}#${st.index}`;
      if (key !== shownStepKey) {
        shownStepKey = key;
        stepNotice.textContent = '';
        stepLanguage = st.language;
        if (st.language !== null) answerTalk?.setLanguage(st.language);
      }
      if (st.seq !== lastStepSeq) {
        lastStepSeq = st.seq;
        if (st.announce.length > 0) live.announce(st.announce);
      }
    };
    const refreshGuide = (): void => {
      if (!guideView) return;
      const v = controller.view();
      const item = v.currentItem;
      const index = v.step?.index ?? 0;
      const step = item?.steps?.[index];
      guideView.setStep(step?.guide, `${item?.id ?? ''}#${index}`, guideModeFor(m.guideModes, m.supportLevels[v.lesson.supportLevel]));
    };
    refreshGuide();
    const offGuide = controller.subscribe(refreshGuide);
    refreshStep();
    const offStep = controller.subscribe(refreshStep);
    const setInputsActive = (active: boolean): void => {
      touch?.controller.setActive(active);
      airPen?.setActive(active);
      answerPtt?.setGateActive(active);
      pad?.setActive(active);
    };

    // The recap is emitted when the lesson completes, or when the learner ends the session (Req 11.1). A recap that is due
    // while the gate is Paused waits for the gate to resume, or for the learner to end the session (Req 11.8).
    let lessonWasComplete = false;
    const watchComplete = (): void => {
      const v = controller.view();
      if (v.lesson.complete && !lessonWasComplete) {
        lessonWasComplete = true;
        recapFlow.lessonComplete(v.lesson, pauseStatus(gateState()) === 'Paused');
      }
    };
    const offComplete = controller.subscribe(watchComplete);
    endButton.addEventListener('click', () => recapFlow.endSession(controller.view().lesson));

    // The demonstration Player follows the current item.
    let player: Player | null = null;
    let demoPlayer: DemoPlayer | null = null; // the player of a generated demonstration, when the item has no recording
    let playerItem: string | null = null;
    let controls: LessonControls | null = null;
    let appliedSupport = controller.view().lesson.supportLevel;
    let offDemoPlayer: (() => void) | null = null;
    // ---- The demonstration on the board (screens-look Req 2.13): the step's board on the learner's board, a bone hand over the counter that moves, the
    // step's words in the bubble, then the learner's board again and "Your turn". It only draws: nothing here reaches the Interpreter or the Checker. ----
    const lookFrame = (): Rect => {
      const l = lookLayout(typeof win.innerWidth === 'number' && win.innerWidth > 0 ? win.innerWidth : 1280, typeof win.innerHeight === 'number' && win.innerHeight > 0 ? win.innerHeight : 720, cameraBlockOn);
      return { x: 0, y: 0, w: l.frame.w, h: l.frame.h };
    };
    const refreshLookBubble = (): void => {
      if (!look) return;
      const text = lookDemo.on ? lookDemo.caption : onceMore && lookText !== '' ? `${LOOK_ONCE_MORE}: ${lookText}` : lookDemo.done && lookText !== '' ? `${LOOK_YOUR_TURN}: ${lookText}` : lookText;
      if (text !== '') bubble.setText(text);
    };
    /** The step on show changed: its board, the counter it moves (from the step before, or the learner's board for the first), and its words. */
    const onLookStep = (): void => {
      if (!look || !demoPlayer || !lookDemo.on) return;
      const step = demoPlayer.current();
      const next = step?.visual?.kind === 'board' ? step.visual.board : null;
      const index = demoPlayer.frameIndex();
      const prevStep = index > 0 ? (createdSteps[index - 1] ?? null) : null;
      const prev = prevStep?.visual?.kind === 'board' ? prevStep.visual.board : readCommitted(controller.committed()).board;
      lookDemo.prev = prev;
      lookDemo.board = next;
      lookDemo.caption = step?.caption ?? '';
      lookDemo.target = next === null ? null : handTarget(lookFrame(), prev, next);
      lookDemo.toBeam = next !== null && lookDemo.target !== null ? towardBeam(next, lookDemo.target) : true;
      lookDemo.stepAt = clock.now();
      refreshBoard();
      refreshLookBubble();
      paintHand();
    };
    let createdSteps: readonly DemoStep[] = [];
    const paintHand = (): void => {
      if (!hand) return;
      if (!lookDemo.on || lookDemo.target === null) {
        hand.show(null, 1, true, true, 1);
        return;
      }
      const scale = lookFrame().h / LOOK_REF_FRAME_H_PX;
      // The finger pushes a counter up to the beam from below (the thumb), or comes from above to take it away or move the upper counter (the index finger).
      const fromBelow = lookDemo.target.counter === 'lower' && lookDemo.toBeam;
      hand.show(lookDemo.target, (clock.now() - lookDemo.stepAt) / LOOK_BEAD_SLIDE_MS, !motionOk(), fromBelow, scale);
    };
    /** The demonstration is over (or was stopped): the board is the learner's again, the hand goes, and the bubble says it is the learner's turn. */
    const finishLookDemo = (): void => {
      if (!lookDemo.on) return;
      lookDemo.on = false;
      lookDemo.done = true;
      lookDemo.board = null;
      lookDemo.target = null;
      paintHand();
      refreshBoard();
      refreshLookBubble();
      refreshPrimary();
    };
    let stoppingDemo = false;
    const onLookDemoChange = (): void => {
      if (!look || !demoPlayer || stoppingDemo) return;
      const st = demoPlayer.state();
      // Playing, or a step the learner chose with the demonstration's own controls: the step is shown on the board.
      if (st === 'Playing' || (st === 'PausedPlayback' && demoPlayer.frameIndex() !== stoppedAt)) {
        if (!lookDemo.on) {
          lookDemo.on = true;
          onLookStep();
          refreshPrimary();
        }
      } else if (st === 'Ended') finishLookDemo();
    };
    let stoppedAt = -1; // the step the demonstration was stopped on: a later notice about that same step does not bring it back
    stopDemo = (): void => {
      if (!lookDemo.on || !demoPlayer) return;
      stoppingDemo = true;
      demoPlayer.pause();
      stoppedAt = demoPlayer.frameIndex();
      stoppingDemo = false;
      finishLookDemo();
    };
    const replayDemo = (): void => {
      if (!demoPlayer) return;
      lookDemo.done = false;
      stoppedAt = -1;
      stoppingDemo = true;
      demoPlayer.restart();
      stoppingDemo = false;
      lookDemo.on = true;
      onLookStep();
      refreshPrimary();
    };
    const loadPlayer = (item: Item | null, pick = 0, changedByLearner = false): void => {
      offDemoPlayer?.();
      offDemoPlayer = null;
      controls?.destroy();
      controlsHost.replaceChildren();
      player = null;
      demoPlayer = null;
      // A new item: its demonstration has not been shown yet, and nothing of the last one stays on the board.
      lookDemo.on = false;
      lookDemo.done = false;
      lookDemo.board = null;
      lookDemo.target = null;
      onceMore = false;
      stoppedAt = -1;
      hand?.show(null, 1, true, true, 1);
      let options: readonly { readonly value: number; readonly label: string }[] = [];
      if (item && demonstrationPaths(item).length > 0) {
        // The first take that loads is shown by default; "Show another signer" picks another by number (K1).
        const loaded = loadedTakes(item);
        options = pickerOptions(loaded.takes, loaded.index);
        const chosen = loaded.takes[pick] ?? loaded.takes[0];
        if (chosen) {
          player = createPlayer(chosen, { clock, reducedMotion: reduced.current(), onFrame: (f) => avatar.setBones(f) });
          // The speed of the demonstration follows the support level (K6). The learner can still change it with the speed control.
          appliedSupport = controller.view().lesson.supportLevel;
          player.setSpeed(demoSpeedFor(m, appliedSupport));
          player.autoplay();
          // If the recording cannot be fully graded, say so now, in words, and point at the demonstration (requirement 2.10).
          const features = reg?.features?.(item);
          if (features && !changedByLearner) {
            const text = ungradableCaption(gradeability(framesOfRecording(chosen), features), coachName);
            if (text) {
              captionPanel.show(text, 'local');
              bubble.setText(text);
            }
          }
        } else {
          diagnostic('lesson', ctx.app.id, `no recording for item "${item.id}" could be loaded`);
        }
      }
      playerItem = item?.id ?? null;
      // No recording that loaded: the App's hook, the item's own data, or the coach with a placeholder (first-run-fixes 2.12, 2.15).
      const demonstration = item === null ? null : demonstrationFor({ item, manifest: m, coachName, coachId, appId: ctx.app.id, recordingLoaded: player !== null, ...(reg?.demonstrate ? { hook: reg.demonstrate } : {}) });
      if (demonstration?.kind === 'generated') {
        createdSteps = demonstration.steps;
        demoPlayer = createDemoPlayer(demonstration.steps, { clock, reducedMotion: reduced.current(), onStep: () => {
          refreshInstruction();
          onLookStep();
        } });
        demoPlayer.setSpeed(demoSpeedFor(m, controller.view().free ? 0 : controller.view().lesson.supportLevel));
        const offFreeUpdate = demoPlayer.subscribe(() => freeControl?.update());
        const offLookDemo = look ? demoPlayer.subscribe(() => onLookDemoChange()) : () => undefined;
        offDemoPlayer = () => {
          offFreeUpdate();
          offLookDemo();
        };
        demoView.showGenerated(demonstration.steps, demoPlayer);
        // While "Correct!" is on show the next item's demonstration waits for it (moveOnAfterCorrect starts it).
        if (!(look && celebrate)) demoPlayer.autoplay();
        onLookDemoChange();
      } else if (demonstration?.kind === 'placeholder') demoView.showPlaceholder(demonstration.text);
      else demoView.clear();
      canvas.hidden = demonstration?.kind === 'generated' || demonstration?.kind === 'placeholder';
      controls = renderLessonControls(doc, controlsHost, {
        controller,
        ...(player ? { player } : demoPlayer ? { player: demoPlayer } : {}),
        coachName,
        toggleVoice: () => {
          voiceOn = !voiceOn;
          coach.setVoiceOn(voiceOn); // off: audio is discarded, captions continue
          if (!voiceOn) audio.flush();
          refreshInstruction(); // with the voice off the instruction shows as a bubble
          return voiceOn;
        },
        initialVoiceOn: voiceOn,
        showVoice: false,
      });
      if (item && options.length > 1) {
        const picker = takePicker(doc, options, Math.min(pick, options.length - 1), (value) => loadPlayer(item, value, true));
        controlsHost.append(picker);
        if (changedByLearner) picker.querySelector('select')?.focus();
      }
    };
    // The instruction bubble: deterministic text from the lesson data, recomputed only when the item, the step, the demonstration step or the support level changes,
    // and shown or hidden by whether the coach is speaking aloud.
    let instructionKey = '';
    /**
     * The Look bar screen's instruction (screens-look review): the step's prompt, the item's prompt or the App's `promptFor` line, else the item's label
     * (for example "Show 1"). Never a demonstration caption: the demonstration's words describe a board the learner does not see yet.
     */
    const lookInstruction = (item: Item, index: number, v: SessionView): string => {
      const ctxStep: StepContext = { step: index, steps: item.steps?.length ?? 1, slot: item.steps?.[index]?.slot ?? 'event', sessionMistakes: sessionMistakes(v.lesson), support: m.supportLevels[v.lesson.supportLevel] ?? '' };
      const clean = (s: string | undefined): string | undefined => (s !== undefined && s.trim() !== '' ? s.trim() : undefined);
      const fallback = clean(item.steps?.[index]?.prompt) ?? clean(item.prompt) ?? clean(item.label) ?? item.id;
      return clean(promptText(reg?.promptFor, ctx.app.id, item, ctxStep, fallback)) ?? fallback;
    };
    let lookText = '';
    const refreshInstruction = (): void => {
      const v = controller.view();
      if (look) {
        const item = shownItem(v);
        const index = v.free ? 0 : v.step?.index ?? 0;
        const key = `${item?.id ?? ''}#${index}#${v.lesson.supportLevel}`;
        if (key === instructionKey) return;
        instructionKey = key;
        lookText = item === null ? '' : lookInstruction(item, index, v);
        if (lookText !== '') captionPanel.show(lookText, 'local');
        refreshLookBubble();
        return;
      }
      const item = shownItem(v);
      const index = v.free ? 0 : v.step?.index ?? 0;
      const demoStep = demoPlayer?.frameIndex() ?? 0;
      const key = `${item?.id ?? ''}#${index}#${demoStep}#${v.lesson.supportLevel}`;
      const speaking = client.mode() === 'Voice' && voiceOn;
      const visible = item !== null && !speaking;
      let changed = false;
      if (key !== instructionKey) {
        instructionKey = key;
        changed = true;
        const text = item === null ? '' : instructionText({ item, coachName, appId: ctx.app.id, demoStep, ctx: { step: index, steps: item.steps?.length ?? 1, slot: item.steps?.[index]?.slot ?? 'event', sessionMistakes: sessionMistakes(v.lesson), support: shownSupport(v) }, ...(reg?.promptFor ? { promptFor: reg.promptFor } : {}) });
        instructionBubble.setText(text);
      }
      instructionBubble.element.hidden = !visible;
      // The bottom bubble carries the same words when the coach is not speaking, so the two always agree.
      if (visible && changed && instructionBubble.text() !== '') {
        captionPanel.show(instructionBubble.text(), 'local'); // a prompt in the bubble is also in the transcript, as for every caption
        bubble.setText(instructionBubble.text());
      }
    };
    const offInstructionView = controller.subscribe(refreshInstruction);
    const offInstructionVoice = client.onMessage(() => refreshInstruction()); // the relay says it is ready, or that voice is unavailable
    const offInstruction = (): void => {
      offInstructionView();
      offInstructionVoice();
    };
    // The free input (an App's `freeInput`): a field to ask for a one-off practice item, and the card of a pass. It only calls the session controller.
    const freeInputReg = reg?.freeInput;
    freeControl = freeInputReg
      ? renderFreeInput(doc, askHost, {
          label: freeInputReg.label,
          hint: freeInputReg.hint,
          idPrefix: `${uid}-free`,
          ask: (text) => controller.askFree(text),
          retry: () => controller.retry(),
          leave: () => controller.leaveFree(),
          view: () => controller.view(),
          demoPlaying: () => demoPlayer?.state() === 'Playing',
          ...(look ? { inline: { detail: freeDetail }, notify: (text: string) => bubble.setText(text) } : {}),
        })
      : null;
    const offFree = freeControl ? controller.subscribe(() => freeControl?.update()) : () => undefined;
    const showItemNotes = (item: Item | null): void => {
      itemNotesHost.replaceChildren();
      const list = noteList(doc, itemNoticeRows(item), 'bones-item-notice-list');
      if (list) itemNotesHost.append(list);
      const cite = citationLine(item);
      if (cite) itemNotesHost.append(citationParagraph(doc, cite));
    };
    // ---- The primary action, the Top_Bar controls and the paused overlay (visual-design Req 9.5, 9.6, 15) ----
    const hasChecker = reg?.checker !== undefined;
    let action: PrimaryAction = primaryActionFor(controller.view(), hasChecker);
    let lookAction: LookAction | null = null;
    const checkReason = doc.createElement('span');
    checkReason.className = 'bones-sr-only bones-check-reason';
    if (look) primary.append(checkReason);
    let recapOpen = false;
    const refreshPrimary = (): void => {
      action = primaryActionFor(controller.view(), hasChecker);
      const label = primary.querySelector('.bones-btn-label');
      if (look) {
        lookAction = lookActionFor(controller.view(), modeStyle(boardMode(shownSupport())).drawn, lookDemo.on);
        if (label) label.textContent = lookAction.label;
        primary.setAttribute('aria-disabled', String(!lookAction.enabled));
        primary.dataset['action'] = lookAction.kind;
        checkReason.textContent = lookAction.reason === null ? '' : ` ${lookAction.reason}`;
        if (lookAction.reason === null) primary.removeAttribute('title');
        else primary.title = lookAction.reason;
        return;
      }
      if (label) label.textContent = action.label;
      primary.setAttribute('aria-disabled', String(!action.enabled));
      primary.dataset['action'] = action.kind;
      // With `minimalChrome` the work area starts and retries its own attempts; the bottom action is only there for the recap at the end.
      if (minimal) primary.hidden = action.kind !== 'recap' || recapOpen;
    };
    primary.addEventListener('click', () => {
      if (look && lookAction) {
        if (!lookAction.enabled) return;
        if (lookAction.kind === 'check') {
          // The end of the attempt: the App's Interpreter judges what the board shows. Not `onDone`: a board answer has no strokes to normalise, and an
          // empty stroke attempt is refused ("write bigger"), which made a mouse click on Check do nothing (Felina's review after task 6).
          controller.endAttempt();
          store.clear();
        } else recapFlow.endSession(controller.view().lesson);
        return;
      }
      if (!action.enabled) return;
      if (action.kind === 'start') controller.startAttempt();
      else if (action.kind === 'retry') controller.retry();
      else recapFlow.endSession(controller.view().lesson);
    });
    const offPrimary = controller.subscribe(refreshPrimary);
    if (minimal) primary.hidden = action.kind !== 'recap';
    // While the recap is open it holds the screen's primary action, so the bottom one steps aside (one primary per screen).
    const offRecapPrimary = recapFlow.subscribe(() => {
      const phase = recapFlow.view().phase;
      recapOpen = phase !== 'Idle' && phase !== 'Closed';
      primary.hidden = recapOpen || (minimal && action.kind !== 'recap');
    });

    const toggleVoice = (): boolean => {
      voiceOn = !voiceOn;
      coach.setVoiceOn(voiceOn); // off: audio is discarded, captions continue
      if (!voiceOn) audio.flush();
      refreshInstruction(); // with the voice off the instruction shows as a bubble
      return voiceOn;
    };
    let captionsOn = true;
    const setCaptions = (on: boolean): void => {
      captionsOn = on;
      // Only the running transcript hides. The active prompt stays in the bubble, which announces it while the log is hidden.
      transcript.hidden = !on;
      bubble.setLive(on ? 'off' : 'polite');
      chrome.topBar.setPressed('captions', on);
    };
    const overlay = pausedOverlay(doc, { reducedMotion: reduced.current, dock: true, onResume: () => resumeManual() });
    statusDock.append(overlay.element, ...(airOpt ? [] : [banner.element]), hintCard.element); // with Air mode the banner joins the dock only while the camera is on
    let lostText: string | null = null; // what the camera lost, in words; the banner shows it
    // Shows the one message the dock has room for (`dockPriority`): the pause card, else the tracking-loss banner, else the hint card.
    syncDock = (): void => {
      const realPaused = pauseStatus(ctx.gateState()) === 'Paused';
      const shownHint = dockHint ?? airNotice;
      const which = dockPriority({ manualPause, trackingLoss: realPaused, hint: shownHint });
      if (which === 'pause-card') overlay.open('manual');
      else overlay.close();
      if (which === 'tracking-banner') banner.show(lostText);
      else banner.hide();
      if (which === 'status-card' && shownHint !== null) hintCard.show(shownHint);
      else hintCard.hide();
      if (look) relayout(); // a message in the side under Bones keeps the ghosts out of it
    };
    const syncOverlay = syncDock;
    const pauseManual = (): void => {
      if (manualPause || pauseStatus(ctx.gateState()) === 'Paused') return;
      manualPause = true;
      chant.stop(); // the beat does not play over a pause
      const state = gateState();
      controller.onGateEffect({ type: 'pause' }, state);
      setInputsActive(false);
      player?.pause();
      live.announce('Paused');
      syncOverlay();
    };
    const resumeManual = (): void => {
      if (!manualPause) return;
      manualPause = false;
      const state = gateState();
      // Only a gate that is really Active resumes the attempt; after tracking loss the gate resumes it by itself.
      if (state.phase === 'Active') {
        controller.onGateEffect({ type: 'resume' }, state);
        setInputsActive(true);
        recapFlow.resume();
        live.announce('Resumed');
      }
      syncOverlay();
    };
    // The Look bar screen's top bar holds four icons: sound, captions, info and the Shell's back. Voice, Pause and Motion are rows in the Tools tray.
    const offBar = look
      ? chrome.topBar.add([
          { id: 'sound', label: 'Sound', icon: 'voice-on', offIcon: 'voice-off', pressed: soundOn, onClick: () => {
            soundOn = !soundOn;
            sound?.setEnabled(soundOn);
            chrome.topBar.setPressed('sound', soundOn);
          } },
          { id: 'captions', label: 'Captions', icon: 'captions-on', offIcon: 'captions-off', pressed: captionsOn, onClick: () => setCaptions(!captionsOn) },
          { id: 'info', label: 'About this lesson', icon: 'info', onClick: () => sheet?.open(chrome.topBar.control('info') ?? null) },
        ])
      : chrome.topBar.add([
          { id: 'voice', label: 'Voice', icon: 'voice-on', offIcon: 'voice-off', pressed: voiceOn, onClick: () => chrome.topBar.setPressed('voice', toggleVoice()) },
          { id: 'captions', label: 'Captions', icon: 'captions-on', offIcon: 'captions-off', pressed: captionsOn, onClick: () => setCaptions(!captionsOn) },
          { id: 'pause', label: 'Pause', icon: 'pause', onClick: () => pauseManual() },
        ]);
    setCaptions(true);
    // The demonstration stops, and the board is the learner's again, on any key, when the tray opens or the tab is hidden (screens-look 6.3).
    // A small replay button on the bubble plays it again.
    const onDemoKey = (): void => stopDemo();
    const onVisibility = (): void => {
      if (doc.visibilityState === 'hidden') stopDemo();
    };
    let offTrayDemo: () => void = () => undefined;
    // Every new bubble text fits the bubble again: a long caption grows it (and moves Bones), a short one gives the room back.
    const bubbleText = look ? (lean.bubble.querySelector('.bones-bubble-text') as HTMLElement | null) : null;
    const bubbleWatch = look && bubbleText && typeof win.MutationObserver === 'function' ? new win.MutationObserver(() => relayout()) : null;
    if (bubbleWatch && bubbleText) bubbleWatch.observe(bubbleText, { childList: true, characterData: true, subtree: true });
    const replay = button(doc, { label: '', ariaLabel: 'Replay the demonstration', variant: 'icon', icon: 'play', onClick: () => replayDemo() });
    replay.classList.add('bones-replay');
    replay.title = 'Replay the demonstration';
    if (look) {
      doc.addEventListener('keydown', onDemoKey, true);
      doc.addEventListener('visibilitychange', onVisibility);
      offTrayDemo = lean.tray.onChange((open) => {
        if (open) stopDemo();
      });
      lean.bubble.append(replay);
    }
    // The tray rows of a Look bar screen that the top bar of other screens holds: voice, pause, keyboard help (and motion, below).
    if (look) {
      const voiceButton = button(doc, { label: 'Voice', variant: 'secondary', icon: voiceOn ? 'voice-on' : 'voice-off', pressed: voiceOn });
      voiceButton.addEventListener('click', () => {
        const on = toggleVoice();
        voiceButton.setAttribute('aria-pressed', String(on));
        voiceButton.querySelector('svg')?.replaceWith(iconSvg(doc, on ? 'voice-on' : 'voice-off'));
      });
      lean.tray.add('voice', voiceButton);
      lean.tray.add('pause', button(doc, { label: 'Pause', variant: 'secondary', icon: 'pause', onClick: () => pauseManual() }));
      if (keyHints) {
        const keysButton = button(doc, { label: 'Keyboard help', variant: 'secondary', icon: 'info' });
        keysButton.addEventListener('click', () => sheet?.open(keysButton));
        lean.tray.add('keys', keysButton);
      }
    }

    // The Motion control in the top bar, and the few ghosts behind the screen (lean-ui Req 5). Both need the page-wide motion setting, which the Shell passes in.
    let layer: AmbientLayer | null = null;
    let removeMotionControl: () => void = () => undefined;
    let offMotion: () => void = () => undefined;
    if (ctx.motion && look) {
      // In the tray on a Look bar screen: the same control, as a row.
      const motion = ctx.motion;
      const motionHost = doc.createElement('div');
      const paintMotion = (): void => {
        const spec = motionBarControl(motion);
        const b = button(doc, { label: spec.label, variant: 'secondary', icon: spec.pressed === false && spec.offIcon ? spec.offIcon : spec.icon, ...(spec.pressed !== undefined ? { pressed: spec.pressed } : {}), onClick: () => spec.onClick() });
        if (spec.hint) b.title = spec.hint;
        motionHost.replaceChildren(b);
      };
      paintMotion();
      lean.tray.add('motion', motionHost);
      offMotion = motion.subscribe(paintMotion);
      if (ctx.frames) {
        layer = ambientLayer(doc, ctx.frames, motion, AMBIENT_STAGE_GHOSTS);
        lean.root.parentElement?.insertBefore(layer.element, lean.root);
      }
    } else if (ctx.motion) {
      const motion = ctx.motion;
      removeMotionControl = chrome.topBar.add([motionBarControl(motion)]);
      offMotion = motion.subscribe(() => {
        removeMotionControl = chrome.topBar.add([motionBarControl(motion)]);
      });
      if (ctx.frames) {
        layer = ambientLayer(doc, ctx.frames, motion, AMBIENT_STAGE_GHOSTS);
        // Behind the screen, so a ghost passes behind opaque controls and never hides one.
        lean.root.parentElement?.insertBefore(layer.element, lean.root);
      }
    }
    // The pure layout of this viewport gives the corner camera its size and the ghosts their keep-out rectangles: the work, Bones, the bubble, the camera,
    // an open tray and the recap while it is open.
    /** Puts a slot at its rectangle of the Look bar layout (absolute px inside the screen). */
    const place = (el: HTMLElement, r: Rect): void => {
      el.style.left = `${r.x}px`;
      el.style.top = `${r.y}px`;
      el.style.width = `${r.w}px`;
      el.style.height = `${r.h}px`;
    };
    const relayoutLook = (vw: number, vh: number): void => {
      const l = lookLayout(vw, vh, cameraBlockOn);
      place(lean.bar, l.bar);
      place(lean.work, { x: l.frame.x, y: l.readout.y, w: l.frame.w, h: l.labels.y + l.labels.h - l.readout.y });
      // The bubble grows so its whole text shows, and Bones moves down under it (Felina's review after task 6).
      const col = lookColumn(l, bubble.text());
      place(lean.teacher, col.teacher);
      place(lean.bubble, col.bubble);
      bubbleText?.style.setProperty('font-size', `${col.fontPx}px`);
      lean.bubble.dataset['fits'] = String(col.fits);
      place(lean.action, l.action);
      lean.action.style.setProperty('--look-margin', `${LOOK_MARGIN_PX}px`);
      place(lean.tray.panel, l.tray);
      place(lookSide, col.dock);
      if (l.camera) place(lean.camera, l.camera);
      board?.resize(l.frame.w, l.frame.h, typeof win.devicePixelRatio === 'number' ? win.devicePixelRatio : 1);
      hand?.resize(l.frame.w, l.frame.h, typeof win.devicePixelRatio === 'number' ? win.devicePixelRatio : 1);
      if (!layer) return;
      const recapOpen = recapFlow.view().phase !== 'Idle' && recapFlow.view().phase !== 'Closed';
      // Ghosts stay off the top bar (the title and the icons), the value, the board with its frame and labels, Bones and his bubble, the bottom controls,
      // the camera, an open tray, the recap, and the status side while it shows a message (screens-look review). At rest the side under Bones is theirs.
      const sideBusy = visibleWords(lookSide) > 0;
      const rects: Rect[] = [l.bar, l.frame, l.readout, l.labels, col.teacher, col.bubble, l.action, ...(sideBusy ? [col.dock] : []), ...(l.camera ? [l.camera] : []), ...(lean.tray.isOpen() ? [l.tray] : []), ...(recapOpen ? [{ x: 0, y: 0, w: vw, h: vh }] : [])];
      layer.setBounds({ x: 0, y: 0, w: vw, h: vh });
      layer.setKeepOut(rects);
    };
    relayout = (): void => {
      const vw = typeof win.innerWidth === 'number' && win.innerWidth > 0 ? win.innerWidth : 1280; // a test's fake window may have no size
      const vh = typeof win.innerHeight === 'number' && win.innerHeight > 0 ? win.innerHeight : 720;
      if (look) {
        relayoutLook(vw, vh);
        return;
      }
      const l = leanLayout({ vw, vh, airOn: cameraBlockOn, minimal });
      if (l.camera) lean.root.style.setProperty('--bones-lean-camera-w', `${l.camera.w}px`);
      else lean.root.style.removeProperty('--bones-lean-camera-w');
      // The App's own work area is told its room from the same layout (a minimal work slot has no padding; a panel keeps its 24 px padding).
      const inset = minimal ? 0 : 2 * LEAN_PANEL_PAD_PX;
      workView?.resize?.(Math.max(1, l.work.w - inset), Math.max(1, l.work.h - inset));
      if (!layer) return;
      const recapOpen = recapFlow.view().phase !== 'Idle' && recapFlow.view().phase !== 'Closed';
      layer.setBounds({ x: 0, y: 0, w: vw, h: vh });
      // Ghosts keep off the title bar, the work, Bones, his bubble and the action row on every screen and in every phase of the work.
      layer.setKeepOut(leanKeepOut(l, { tray: lean.tray.isOpen(), dialog: recapOpen, vw, vh }));
    };
    const offTray = lean.tray.onChange(() => relayout());
    const offRecapLayout = recapFlow.subscribe(() => relayout());
    if (typeof win.addEventListener === 'function') win.addEventListener('resize', relayout);
    relayout();

    // The preview shows the tracker's own stream. It is checked on every frame because the tracker may reopen the
    // camera at a lower resolution (the frame-rate ladder), which gives a new stream.
    const syncPreview = (): void => {
      const stream = ctx.cameraStream?.() ?? null;
      preview?.setStream(stream);
      // The preview shows nothing without a stream, so the guide is hidden with it.
      zoneGuide?.setHidden(stream === null);
    };

    const refreshItem = (): void => {
      const v = controller.view();
      const item = shownItem(v);
      itemLine.textContent = item ? `Now practising: ${item.label}` : v.lesson.complete ? 'All done. Well played!' : '';
      if ((item?.id ?? null) !== playerItem) {
        avatar.clearResult();
        setDockHint(null); // a hint belongs to the item it was for
        store.clear(); // writing for the last item is not the answer to the next one
        loadPlayer(item);
        showItemNotes(item);
        refreshInstruction();
        // Only the hands this item needs can pause the lesson (first-run-fixes). Called once per item change, and for the first item at mount.
        if (v.currentItem) ctx.setRequiredHands?.(v.currentItem.requiredHands ?? m.requiredHands);
      } else if (v.lesson.supportLevel !== appliedSupport) {
        // A change of support level sets the demonstration speed again (K6); a speed the learner chose in between is replaced, as the support changed.
        appliedSupport = v.lesson.supportLevel;
        player?.setSpeed(demoSpeedFor(m, appliedSupport));
        demoPlayer?.setSpeed(demoSpeedFor(m, appliedSupport));
      }
    };
    const offView = controller.subscribe(refreshItem);
    refreshItem();

    refreshPrimary();
    let frameHandle = win.requestAnimationFrame(function loop() {
      syncPreview();
      player?.tick();
      demoPlayer?.tick();
      demoView.tick();
      if (look && lookDemo.on) paintHand(); // the bone hand moves with the counter
      refreshInstruction(); // shows or hides the instruction bubble when the voice becomes available or not
      recapFlow.tick(); // ends a creative request that has waited too long
      answerPtt?.tick(); // stops a recording that is too long, and ends a wait for an answer that never comes
      frameHandle = win.requestAnimationFrame(loop);
    });
    avatar.start();

    // Keys. An App that declares `keys` gets exactly those keys, as key-down (with a repeat mark) and key-up, and a key-up for every held key when the window loses
    // focus. An App that does not keeps the older rule: every key goes to its Interpreter, except while a field or a button has focus.
    let hold: KeyHold = NO_KEYS_HELD;
    const sendKeys = (r: KeyFilterResult): void => {
      hold = r.state;
      for (const d of r.deliver) {
        if (d.kind === 'key') controller.key(d.key, d.repeat === true);
        else controller.keyUp(d.key);
      }
    };
    const onKey = (e: KeyboardEvent): void => {
      if (!reg?.interpreter) return;
      const target = e.target as HTMLElement | null;
      if (m.keys !== undefined) {
        sendKeys(filterKey(m.keys, hold, { type: e.type === 'keyup' ? 'keyup' : 'keydown', key: e.key, repeat: e.repeat, ctrlKey: e.ctrlKey, metaKey: e.metaKey, altKey: e.altKey }, focusKind(target?.tagName, target?.isContentEditable === true)));
        return;
      }
      if (e.type === 'keyup') return;
      const tag = target?.tagName;
      if (e.ctrlKey || e.metaKey || e.altKey || tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT' || tag === 'BUTTON') return;
      // P and T belong to the air pen and the answer microphone when the App declares them.
      const k = e.key.toLowerCase();
      if ((usesAir && k === PEN_KEY) || (usesVoice && k === TALK_KEY)) return;
      controller.key(e.key, e.repeat);
    };
    const onBlur = (): void => sendKeys(releaseAllKeys(hold));
    doc.addEventListener('keydown', onKey);
    if (m.keys !== undefined) {
      doc.addEventListener('keyup', onKey);
      win.addEventListener('blur', onBlur);
    }

    // What the camera lost, in words, and a hint when two hands are too close to tell apart. Output only: the gate, the pause and the lesson are untouched.
    // The hint is only for an App that needs both hands in hand mode, where hands that overlap cannot be told apart.
    const needsTwoHands = m.normalisation === 'hand' && (m.requiredHands ?? ['left', 'right']).length >= 2;
    let overlapState: OverlapNoticeState = NO_OVERLAP;
    const sayHint = (text: string): void => coach.sayPrompt(controller.view().currentItem?.id ?? m.id, text, pauseStatus(gateState()) === 'Paused', 'notice');
    const watchHands = (f: LandmarkFrame): void => {
      lostText = lostPartsText(lostRequiredParts(ctx.gateState().required, f.parts));
      if (banner.isShown()) banner.show(lostText); // the banner says what was lost, and changes only when that changes
      if (!needsTwoHands) return;
      const out = overlapNoticeStep(overlapState, f.handFlags, f.t);
      overlapState = out.state;
      if (out.say && gateState().phase === 'Active') sayHint(OVERLAP_NOTICE_TEXT);
    };

    return {
      sink: {
        onDeliver: (f) => controller.onDeliver(f),
        onGateEffect: (e, s) => {
          const seen = manualPause && s.phase === 'Active' ? { ...s, phase: 'Paused' as const } : s;
          controller.onGateEffect(e, seen);
          if (e.type === 'pause') chant.stop();
          if (e.type === 'pause' && !manualPause) {
            if (lostText !== null) sayHint(lostText); // the banner (shown by syncOverlay below) says what was lost
          }
          setInputsActive(seen.phase === 'Active');
          if (e.type === 'resume' && !manualPause) recapFlow.resume();
          if (e.type === 'pause' || e.type === 'resume' || e.type === 'ready') syncOverlay();
          syncPreview();
          refreshPrimary();
        },
        onRawFrame: (f) => {
          avatar.setLearner(f);
          if (airPen !== null) airPen.onFrame(f, normalise(f, m.normalisation ?? 'body').ok);
          watchHands(f);
        },
      },
      start: () => {
        controller.begin();
        // The coach's welcome line goes to the captions log; on a Look bar screen the bubble starts with the instruction (screens-look review).
        if (look) refreshLookBubble();
      },
      calibrationHost: () => calibrationHost,
      ...(airOpt ? { setAirStatus } : {}),
      unmount() {
        sound?.close();
        for (const cancel of [...pending]) cancel();
        doc.removeEventListener('keydown', onDemoKey, true);
        doc.removeEventListener('visibilitychange', onVisibility);
        offTrayDemo();
        bubbleWatch?.disconnect();
        popper?.destroy();
        hand?.destroy();
        sheet?.destroy();
        readoutView?.destroy();
        lookSide.remove();
        offPrimary();
        offRecapPrimary();
        offBar();
        removeMotionControl();
        offMotion();
        offTray();
        offRecapLayout();
        if (typeof win.removeEventListener === 'function') win.removeEventListener('resize', relayout);
        layer?.destroy();
        lean.destroy();
        overlay.destroy();
        banner.destroy();
        hintCard.destroy();
        preview?.destroy();
        zoneGuide?.destroy();
        airSw?.destroy();
        ownStage?.remove();
        doc.removeEventListener('keydown', onKey);
        if (m.keys !== undefined) {
          doc.removeEventListener('keyup', onKey);
          win.removeEventListener('blur', onBlur);
        }
        pad?.destroy();
        win.cancelAnimationFrame(frameHandle);
        client.stop();
        audio.flush();
        ptt.dispose();
        talk.destroy();
        offRelay?.();
        answerTalk?.destroy();
        answerPtt?.dispose();
        typed?.destroy();
        offFree();
        offDemoPlayer?.();
        freeControl?.destroy();
        strokeControls?.destroy();
        penControl?.destroy();
        airPen?.destroy();
        touch?.controller.destroy();
        avatar.stop();
        offView();
        offInstruction();
        demoView.destroy();
        offMarks();
        illustration?.destroy();
        readout?.destroy();
        offComplete();
        recapPanel.destroy();
        controls?.destroy();
        reduced.stop();
        offPrompt();
        offStep();
        offGuide();
        chant.destroy();
        guideView?.destroy();
        promptStage?.destroy();
        offBoard();
        offWork();
        workView?.destroy();
        board?.destroy();
        practicePanel?.destroy();
        wrap.remove();
      },
    };
  };
}
