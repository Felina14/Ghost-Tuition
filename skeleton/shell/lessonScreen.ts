import { createLiveRegion } from '../a11y/liveRegion';
import { ambientLayer, type AmbientLayer } from '../ambient/layer';
import type { Rect } from '../stage/rect';
import { leanKeepOut, leanLayout } from '../stage/leanLayout';

/** Padding of a lesson panel in px (`--bones-space-4`), taken off the work slot when the lesson tells a work area its room. */
const LEAN_PANEL_PAD_PX = 24;
import { watchReducedMotion } from '../a11y/reducedMotion';
import { createAvatar, readColors } from '../avatar/renderer';
import { getCoachSkin } from '../coach/skins';
import { demoCanvasLabel, liveRegionLabel } from '../coach/text';
import { AMBIENT_STAGE_GHOSTS, LEAN_PHONE_TEACHER_PX } from '../constants';
import { DEFAULT_COACH } from '../manifest/validate';
import { diagnostic } from '../diagnostic';
import { demonstrationFor } from '../demo/model';
import { instructionText, itemContext } from '../demo/instruction';
import { createDemoPlayer, type DemoPlayer } from '../demo/player';
import { createDemoView } from '../demo/view';
import { bindInterpreter, createSessionController, type SessionController } from '../session/controller';
import { renderLessonControls, type LessonControls } from '../session/controls';
import { pauseStatus } from '../gate/gate';
import { createRecapFlow } from '../recap/flow';
import { renderRecapPanel } from '../recap/panel';
import { keyDelivery } from '../session/keys';
import { createCaptionPanel } from '../captions/captionPanel';
import { createCaptionCoach } from '../captions/coach';
import type { Clock } from '../clock';
import type { CheckResult } from '../types/judging';
import type { WorkHost, WorkView } from '../stage/art';
import type { AvatarLike } from '../session/controller';
import type { Item, StepContext } from '../types/lesson';
import { demoSpeedFor, itemNoticeRows, lessonNoteRows, unavailableRows } from './notes';
import { noteList } from './notesView';
import type { LessonChrome, LessonMount, LessonMountContext } from './shell';
import type { GateState } from '../gate/gate';
import type { SessionView } from '../session/controller';
import { renderSourcesLine } from './sources';
import { coachCharacter, demoPanelTitle } from '../ui/characters/coach';
import { speechBubble } from '../ui/components/bubble';
import { dockPriority } from '../ui/components/dock';
import { statusCard } from '../ui/components/statusCard';
import { pausedOverlay } from '../ui/components/overlay';
import { panel } from '../ui/components/panel';
import { leanFrame, type LeanFrame } from '../ui/components/leanFrame';
import { motionBarControl } from '../ui/components/motionToggle';
import { topBar, type BarControl } from '../ui/components/topbar';
import { button } from '../ui/components/button';
import { iconSvg } from '../ui/icons';
import { poseFor } from '../ui/characters/pose';
import { LOOK_BANNER_MS, LOOK_POSE_MS, TEACHER_RATTLE_MS } from '../constants';
import type { DemoStep } from '../demo/model';
import type { StageChrome, StageLayout, StageTrayRow } from '../stage/art';
import type { InterpreterInput, JsonValue } from '../types/judging';
import type { Stroke } from '../types/stroke';
import { visibleWords } from '../a11y/wordCount';
import { promptText } from '../session/appText';
import { infoSheet, type InfoSheet } from '../ui/components/infoSheet';
import { createSoundOutput, type SoundOutput } from '../sound/output';
import { LOOK_MARGIN_PX, LOOK_TEACHER_PX } from '../constants';
import type { LessonExtrasHost } from './extras';

export interface LessonScreenEnv {
  readonly win: Window & typeof globalThis;
  readonly doc: Document;
  readonly clock: Clock;
  /** Makes the sounds of a screen whose chrome asks for sound (`StageChrome.sound`). Default: Web Audio. Tests pass a fake. */
  readonly makeSound?: () => SoundOutput;
}

/** What the one large button at the bottom of the lesson does now (visual-design Req 9.5). Pure. */
export interface PrimaryAction {
  readonly kind: 'retry' | 'recap';
  readonly label: string;
  readonly enabled: boolean;
}

/**
 * The primary action for a session view. A finished lesson offers its recap. After a result the learner can try
 * again. Before a result the button is "Start over", which restarts the current attempt. Nothing can start while paused.
 */
export function primaryActionFor(view: SessionView): PrimaryAction {
  if (view.lesson.complete) return { kind: 'recap', label: 'See your recap', enabled: true };
  if (view.hasResult) return { kind: 'retry', label: 'Try again', enabled: view.started && !view.paused };
  return { kind: 'retry', label: 'Start over', enabled: view.started && !view.paused };
}

/** The one primary action of a Look bar screen (screens-look Req 2.11): Check, or the recap at the end. Pure. */
export interface LookAction {
  readonly kind: 'check' | 'replay' | 'recap';
  readonly label: string;
  readonly enabled: boolean;
  /** Why Check cannot be pressed now, in words, or null when it can. */
  readonly reason: string | null;
}

/** Said when Check is not available, so a disabled button always has a reason in text (theme.md). */
export const LOOK_CHECK_REASONS = {
  paused: 'Paused. Resume to check your answer.',
  notStarted: 'The lesson is starting.',
  demo: 'Watch Bones first, or press Escape to skip.',
} as const;

/** Said when a replay action is not available because the demonstration is on, or the item has none. */
export const LOOK_REPLAY_REASONS = {
  demo: 'Bones is showing you now. Press Escape to stop.',
  none: 'There is nothing to show for this one.',
} as const;

/** What the bubble says when the demonstration is over and the work is the learner's again (screens-look Req 2.13). */
export const LOOK_YOUR_TURN = 'Your turn';
/** What the bubble says when a right answer was not yet enough and the same item starts again. */
export const LOOK_ONCE_MORE = 'Once more';

/**
 * The App's primary action (`StageChrome.primary`), enabled once the lesson has started, while nothing pauses it, the work view does not block it (`blocked`, a
 * reason in words) and no demonstration plays; the recap once the lesson is complete.
 */
export function lookActionFor(view: SessionView, blocked: string | null, demoPlaying = false, label = 'Check', primary: 'end-attempt' | 'replay-demo' = 'end-attempt', hasDemo = true): LookAction {
  if (view.lesson.complete) return { kind: 'recap', label: 'See your recap', enabled: true, reason: null };
  const replay = primary === 'replay-demo';
  const playing = replay ? LOOK_REPLAY_REASONS.demo : LOOK_CHECK_REASONS.demo;
  const reason = view.paused ? LOOK_CHECK_REASONS.paused : !view.started ? LOOK_CHECK_REASONS.notStarted : blocked !== null ? blocked : demoPlaying ? playing : replay && !hasDemo ? LOOK_REPLAY_REASONS.none : null;
  return { kind: replay ? 'replay' : 'check', label, enabled: reason === null, reason };
}

/** The first words in the speech bubble, before the coach has said anything. */
export function openingLine(coachName: string): string {
  return `Hi! I'm ${coachName}. Watch me first, then copy me.`;
}


let lessonCounter = 0;

/**
 * The real lesson screen: canvas with the Avatar, caption panel, lesson controls, the demonstration Player, the
 * session controller, the caption coach and the recap, plus the input slots the App declares in `inputs`: the Touch_Canvas,
 * the writing controls and the typed answer. Strokes, Done and Transcripts go to the
 * session controller, which hands them to the slot router, so they reach an App's Checker or Interpreter and nothing
 * else (Req 9.1). Browser-bound; it is exercised in Node with a fake window in `lessonInputs.test.ts`.
 */

export function createLessonMount(env: LessonScreenEnv): (ctx: LessonMountContext) => LessonMount {
  const { doc, win, clock } = env;

  return (ctx) => {
    const m = ctx.app.manifest;
    const reg = ctx.registration;
    // The coach comes from the manifest (default `bones`). Its display name replaces "Bones" wherever the coach speaks.
    const coachId = m.coach ?? DEFAULT_COACH;
    const coachName = getCoachSkin(coachId).displayName;
    // The screen's chrome and layout (true-skeleton hooks (a) and (b)): the App's own. `bar` is the chrome of a Look bar screen: Bones and one bubble beside the
    // work, one primary action, and the rest in the Tools tray or the info sheet.
    const art = reg?.stageArt;
    const appChrome: StageChrome | undefined = art?.chrome;
    const appLayout: ((input: { vw: number; vh: number; bubbleText: string }) => StageLayout) | undefined = art?.layout;
    const bar = appChrome !== undefined;
    const trayRows: ReadonlySet<StageTrayRow> = new Set(appChrome?.trayRows ?? []);
    const checkPrimary = appChrome?.primary !== undefined;
    // Look bar motion: allowed only when the device allows it and the Motion toggle is on (theme.md). Otherwise every state changes at once.
    const motionOk = (): boolean => !reducedNow() && (ctx.motion ? ctx.motion.get() === 'on' : true);
    let reducedNow: () => boolean = () => false; // set once the reduced-motion watch exists, below
    // The screen's sounds (`WorkHost.cue`). On by default; the top bar's sound toggle turns them off. The visible response never depends on them.
    const sound: SoundOutput | null = appChrome?.sound === true ? (env.makeSound ? env.makeSound() : createSoundOutput({ makeContext: () => new win.AudioContext() as never })) : null;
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
    // The demonstration on the work (screens-look Req 2.13). `on`: a step is shown on the learner's work; `done`: it is over for this item. `step` is the step on
    // show, for the App's work view (`WorkState.display`, `WorkView.showStep`).
    const lookDemo: { on: boolean; done: boolean; caption: string; step: DemoStep | null } = { on: false, done: false, caption: '', step: null };
    let celebrate = false;
    /** What the Interpreter committed when the answer was right, shown under the result banner while the lesson already holds the next state (`WorkState.display`). */
    let heldCommitted: JsonValue | null = null;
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
    // What the manifest says about the lesson and the current item: lesson notes, the item's notices, and levels that are not available yet.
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
    const demoView = createDemoView({ doc, character: () => coachCharacter(doc, coachId, { size: 96, reducedMotion: reduced.current() }).element });
    // The instruction as a large speech bubble from the coach. Bones speaks only through his bubbles and the captions (lean-skeleton Req 4.6).
    const instructionBubble = speechBubble(doc, { character: coachCharacter(doc, coachId, { size: 56, reducedMotion: reduced.current() }).element, coachName, large: true });
    instructionBubble.setLive('off'); // the bottom bubble and the transcript already announce the same words
    instructionBubble.element.hidden = true;

    // You_Panel: the learner's own inputs.
    const you = panel(doc, { title: 'You', titleId: `${uid}-you`, tone: 'learner' });
    you.element.classList.add('bones-you-panel');
    // The avatar's second canvas. Nothing is drawn on it any more (there is no camera), and it is not on the page.
    const learnerCanvas = doc.createElement('canvas');
    // The status dock sits in the flow, so a message never covers the work. One message at a time: the manual pause card or a hint card.
    const statusDock = doc.createElement('div');
    statusDock.className = 'bones-status-dock';
    const hintCard = statusCard(doc);
    // With `minimalChrome` the App's work area is the whole lesson: none of the generic parts below that it does not use are drawn.
    const minimal = m.minimalChrome === true;
    const inputHost = doc.createElement('div'); // the Touch_Canvas, the writing controls and the typed answer
    inputHost.className = 'bones-input-host';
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
    let relayout: () => void = () => undefined; // set where the ambient layer is made, below
    // ---- Look bar screen parts (screens-look). Made only when `bar` (the App supplies its chrome). ----
    // The status side: the dock (pause card, hint card) and the short status lines, under Bones on a wide screen. Never over the work.
    const lookSide = doc.createElement('div');
    lookSide.className = 'bones-look-side';
    // The free-practice card and the ask messages, under Bones too; the ask field itself is the pill beside Check.
    const freeDetail = doc.createElement('div');
    freeDetail.className = 'bones-look-free';
    let sheet: InfoSheet | null = null;
    if (bar) {
      lean.root.classList.add('bones-lean--look');
      if (appChrome?.iconOnlyBar === true) chrome.topBar.setIconOnly(true);
      lean.work.append(inputHost); // the App's work view goes in here, alone: no panel, no title, no second picture
      // The current item in words for screen readers; the bubble says it aloud and in text.
      itemLine.classList.add('bones-sr-only');
      lean.work.append(itemLine);
      lookSide.append(statusDock, freeDetail);
      lean.root.append(lookSide);
      // Disclaimers, sources and the key list live in the info sheet (theme.md, "Look bar").
      sheet = infoSheet(doc, {
        title: m.title,
        // The manifest's own `infoSheet` text (its limits, its variants, its keys) comes first, as the field's description says. An App with none has the sheet it had.
        sections: [{ heading: 'About this lesson', body: [...(m.infoSheet !== undefined && m.infoSheet.trim() !== '' ? [m.infoSheet.trim()] : []), notesHost] }, ...(keyHints ? [{ heading: 'Keyboard', body: [keyHints] }] : [])],
      });
      lean.root.append(sheet.element);
    } else {
      // With `minimalChrome` the work area says its own keys, so the generic key list is not repeated under it, and the work area may use the whole slot.
      you.body.append(statusDock, inputHost, ...(keyHints && !minimal ? [keyHints] : []));
      if (minimal) lean.root.classList.add('bones-lean--minimal');
    }
    if (!bar) lean.work.append(you.element);

    // Bottom_Bar: the coach's speech bubble with the active prompt, the primary action, the transcript and End.
    // On a Look bar screen Bones stands beside the work, so the bubble carries no second head.
    // A minimal lesson shows Bones once, in his column, with one bubble: the bubble carries no second head either.
    const bubble = speechBubble(doc, { character: bar || m.minimalChrome === true ? doc.createElement('span') : character.element, coachName });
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
    // The Look bar screen: one bubble, Bones about 220 px beside the work, and Check with the ask pill and the Tools button in the bottom row.
    // The demonstration drawing and the coach canvas are not shown: the demonstration plays on the work itself (screens-look Req 2.13).
    const retryButton = button(doc, { label: 'Start over', variant: 'secondary', onClick: () => controller.retry() });
    if (bar) {
      lean.bubble.append(bubble.element);
      lean.teacher.append(coachCharacter(doc, coachId, { size: LOOK_TEACHER_PX, reducedMotion: reduced.current() }).element);
      if (checkPrimary) primary.classList.add('bones-look-check');
      lean.action.replaceChildren(primary, ...(minimal ? [] : [askHost]), lean.tray.toggle);
      // The demonstration controls are a tray row on every screen (unless `minimalChrome`); `retry` is a row the chrome asks for.
      if (!minimal) lean.tray.add('demo-controls', controlsHost);
      if (!minimal && trayRows.has('retry')) lean.tray.add('retry', retryButton);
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

    // A manual pause (the Top_Bar Pause control) makes the lesson see a Paused gate,
    // so nothing can start, be judged or be committed while it lasts (correctness.md). The gate itself is unchanged.
    let manualPause = false;
    const gateState = (): GateState => {
      const real = ctx.gateState();
      return manualPause && real.phase === 'Active' ? { ...real, phase: 'Paused' } : real;
    };
    const live = createLiveRegion(doc);
    live.element.setAttribute('aria-label', liveRegionLabel(coachName));
    wrap.append(live.element as unknown as HTMLElement);
    const avatar = createAvatar({ canvas, layout: 'panels', learnerCanvas, win, now: () => clock.now(), live, reducedMotion: reduced.current, coach: coachId });

    // Bones's words: captions built from the structured event, in the bubble and the captions log (lean-skeleton Req 4.6). No voice.
    const coach = createCaptionCoach({
      coach: coachId,
      showCaption: (text) => {
        captionPanel.show(text);
        bubble.setText(text); // every caption is also in the bubble (Req 9.6)
      },
    });

    // The recap (Req 11.1): built from the lesson at its end and shown at once as plain text. Nothing leaves the browser.
    const recapFlow = createRecapFlow({
      manifest: m,
      appId: ctx.app.id,
      ...(reg?.recap ? { generator: reg.recap } : {}),
      newSession: ctx.newSession,
    });
    const recapPanel = renderRecapPanel(doc, wrap, {
      flow: recapFlow,
      live,
      reducedMotion: reduced.current,
      character: coachCharacter(doc, coachId, { size: 96, expression: 'cheering', reducedMotion: reduced.current() }).element,
      ...(ctx.leave ? { onHome: ctx.leave } : {}),
    });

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
    // ---- Correct and mistake on a Look bar screen (screens-look Req 2.10, 2.15, 2.16). From the Check_Result only: nothing here judges. ----
    let offCelebrate: (() => void) | null = null;
    let offPose: (() => void) | null = null;
    const setPose = (pose: 'nod' | 'tilt' | 'rattle' | 'none'): void => {
      offPose?.();
      offPose = null;
      lean.teacher.classList.remove('bones-pose--nod', 'bones-pose--tilt', 'bones-pose--rattle');
      if (pose === 'none') return;
      lean.teacher.classList.add(`bones-pose--${pose}`);
      offPose = after(() => lean.teacher.classList.remove(`bones-pose--${pose}`), pose === 'rattle' ? TEACHER_RATTLE_MS : LOOK_POSE_MS);
    };
    /** After the banner: the same item again from its start, or the next item's demonstration. Never while a one-off item is on (an App's extras give it its own buttons). */
    const moveOnAfterCorrect = (itemBefore: string | null): void => {
      const v = controller.view();
      if (v.oneOff || v.lesson.complete) {
        refreshWork();
        return;
      }
      if ((v.currentItem?.id ?? null) === itemBefore) {
        onceMore = true;
        controller.retry();
        controller.context('retry'); // the Interpreter puts the work back at the item's start
        refreshLookBubble();
      } else {
        if (demoPlayer && demoPlayer.autoplay()) onLookDemoChange();
        else refreshLookBubble();
      }
      refreshWork();
      refreshPrimary();
    };
    const lookFeedback = (r: CheckResult): void => {
      // A screen may ask for the `rattle` pose after a mistake (`StageChrome.mistakePose`); with motion off the CSS shows it as the still tilt.
      const pose = poseFor(r.status);
      setPose(pose === 'tilt' && appChrome?.mistakePose === 'rattle' ? 'rattle' : pose);
      if (r.status === 'correct') {
        // The work view celebrates (`WorkState.celebrate`) for LOOK_BANNER_MS, with what was right on show under its banner (`display`). Then the screen moves on by itself (Felina's review after task 7): the same item again, from its start,
        // when it needs another right answer ("Once more: ..."), or the next item, whose demonstration then plays.
        const v = controller.view();
        const sameItem = v.currentItem?.id ?? null;
        heldCommitted = controller.committed();
        celebrate = true;
        offCelebrate?.();
        offCelebrate = after(() => {
          celebrate = false;
          heldCommitted = null;
          offCelebrate = null;
          moveOnAfterCorrect(sameItem);
        }, LOOK_BANNER_MS);
        refreshWork();
      } else if (r.status === 'mistake') {
        // The work view shakes the part the mistake names itself (true-skeleton hook (c)), only when motion is allowed.
        if (motionOk()) callWork('nudge', () => workView?.nudge?.(r.mistake.bodyPart));
      }
    };
    const sessionAvatar: AvatarLike = {
      showResult: (r) => {
        avatar.showResult(r);
        // On a Look bar screen the mistake is said once, in the bubble (Felina's review after task 6); the column keeps its outline and label.
        setDockHint(!bar && r.status === 'mistake' ? r.mistake.hint : null);
        lastResult = r.status === 'uncertain' ? null : r;
        lastResultItem = r.status === 'uncertain' ? null : controller.view().currentItem?.id ?? null;
        if (bar) lookFeedback(r);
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
      ...(reg?.noticeFor ? { noticeFor: reg.noticeFor } : {}),
      gateState,
      now: () => clock.now(),
      coach,
      avatar: sessionAvatar,
      ...(reg?.interpreter ? { interpreter: bindInterpreter(ctx.app.id, reg.interpreter) } : {}),
      ...(reg?.strokeChecker ? { strokeChecker: { checker: reg.strokeChecker.checker, targetFor: (item: Item, ctx?: StepContext) => (ctx ? reg.strokeChecker!.targetFor(item, ctx) : reg.strokeChecker!.targetFor(item)) } } : {}),
      ...(reg?.transcriptChecker ? { transcriptChecker: { checker: reg.transcriptChecker.checker, targetFor: (item: Item, ctx?: StepContext) => (ctx ? reg.transcriptChecker!.targetFor(item, ctx) : reg.transcriptChecker!.targetFor(item)) } } : {}),
      ...(reg?.onAppEvent ? { onAppEvent: reg.onAppEvent } : {}),
    });
    /** The item on the stage: the one-off item while one is on, otherwise the lesson's current item. The lesson's own state never changes for a one-off item. */
    const shownItem = (v: SessionView = controller.view()): Item | null => v.oneOff ?? v.currentItem;
    /** The support level the stage uses: the first (most support) while a one-off item is on, so the work always shows the most help; otherwise the lesson's. */
    const shownSupport = (v: SessionView = controller.view()): string => m.supportLevels[v.oneOff ? 0 : v.lesson.supportLevel] ?? '';

    // ---- The input slots (task 15.1). Every stroke, Done and Transcript goes through the controller to the slot router. ----
    const demoListeners = new Set<() => void>(); // the listeners of the App's `extras`, called when the demonstration player changes

    let stopDemo: () => void = () => undefined; // set where the demonstration is loaded, below
    // The App's own work area (`stageArt.mountWork`): it draws what the Interpreter commits and reaches the Interpreter only through the host's key, tick and
    // context inputs. A throw is reported once and the area stays empty.
    let workView: WorkView | null = null;
    /** The element the work view is mounted in. A replay action moves focus here, so the learner's keys still reach the Interpreter. */
    let workElement: HTMLElement | null = null;
    const replayPrimary = appChrome?.primary?.action === 'replay-demo';
    /** Calls an optional part of the work view. A throw is reported once for that part and the lesson goes on. */
    const workFaults = new Set<string>();
    const callWork = (part: string, fn: () => void): void => {
      if (!workView || workFaults.has(part)) return;
      try {
        fn();
      } catch (error) {
        workFaults.add(part);
        diagnostic('lesson', ctx.app.id, `the work view threw in ${part}: ${error instanceof Error ? error.message : String(error)}`);
      }
    };
    /**
     * The display fields of the work state (true-skeleton hook (c)): the visual of the demonstration step on show, else what was right under the result banner; the
     * part a mistake names; and whether a correct result is on show. Display only: none of it reaches the Interpreter or the Checker.
     */
    const workDisplay = (): { display: JsonValue | null; mark: string | null; celebrate: boolean } => ({
      display: bar && lookDemo.on && lookDemo.step !== null ? (lookDemo.step.visual ?? null) : bar && celebrate ? heldCommitted : null,
      // The last result is forgotten when the lesson's item changes (`refreshMarks`), and a one-off item is judged on its own work.
      mark: lastResult?.status === 'mistake' ? lastResult.mistake.bodyPart : null,
      celebrate: bar && celebrate,
    });
    /** The strokes a work view sent since its last end of attempt, for an App that judges strokes with a stroke Checker. */
    let workStrokes: Stroke[] = [];
    /** One input from the work view (`WorkHost.input`), sent where the lesson's own controls would send it. The controller refuses it while not Active. */
    const deliverInput = (input: InterpreterInput): void => {
      switch (input.kind) {
        case 'key':
          controller.key(input.key, input.repeat === true);
          return;
        case 'key-up':
          controller.keyUp(input.key);
          return;
        case 'stroke':
          workStrokes.push(input.stroke);
          controller.onStroke(input.stroke);
          return;
        case 'attempt-end':
          // With a stroke Checker the attempt is the strokes sent since the last end (as the old Done button did); otherwise the Interpreter ends it.
          if (reg?.strokeChecker) controller.onDone(workStrokes);
          else controller.endAttempt();
          workStrokes = [];
          return;
        case 'transcript':
          controller.onTranscript(input.transcript);
          return;
        case 'tick':
          controller.tick(input.dt);
          return;
        case 'context':
          controller.context(input.reason);
          return;
      }
    };
    // An App that mounts its own work area (`stageArt.mountWork`) draws its work and takes its touch input itself.
    const mountWork = art?.mountWork;
    if (mountWork) {
      try {
        const workHost = doc.createElement('div');
        workHost.className = 'bones-work-view';
        workElement = workHost;
        if (replayPrimary) {
          // Focus lands here after the replay action. Not a button, so the lesson's keys are still delivered; named, so a screen reader says where focus is.
          workHost.tabIndex = -1;
          workHost.setAttribute('role', 'group');
          workHost.setAttribute('aria-label', m.title);
        }
        inputHost.append(workHost);
        const host: WorkHost = {
          element: workHost,
          press: (key) => controller.key(key),
          tick: (dt) => controller.tick(dt),
          context: () => controller.context('start'),
          retry: () => {
            if (pauseStatus(gateState()) !== 'Paused') controller.retry();
          },
          input: (input) => deliverInput(input),
          now: () => clock.now(),
          frames: { request: (cb) => win.requestAnimationFrame(() => cb()), cancel: (id) => win.cancelAnimationFrame(id) },
          after: (fn, ms) => after(fn, ms),
          motionOk: () => motionOk(),
          cue: (name) => {
            if (soundOn) sound?.play(name);
          },
          tone: (freqHz, durMs) => {
            if (soundOn) sound?.playTone(freqHz, durMs);
          },
        };
        workView = mountWork(host) ?? null;
        // On a Look bar screen a touch on the work while the demonstration plays stops it, and the work is the learner's again.
        // Capture phase, so a touch anywhere inside the work counts even when its own handlers stop the event there.
        if (bar) workHost.addEventListener('pointerdown', () => stopDemo(), true);
      } catch (error) {
        diagnostic('lesson', ctx.app.id, `the work view threw while it was mounted: ${error instanceof Error ? error.message : String(error)}`);
      }
    }
    let workFailed = false;
    let lastReadout: string | null = null;
    const refreshWork = (): void => {
      if (!workView || workFailed) return;
      const item = shownItem();
      try {
        workView.update({
          committed: controller.committed(),
          item: item ? { id: item.id, target: item.target ?? null } : null,
          supportLevel: shownSupport(),
          paused: pauseStatus(gateState()) === 'Paused',
          ...workDisplay(),
        });
      } catch (error) {
        workFailed = true;
        diagnostic('lesson', ctx.app.id, `the work view threw while it was updated, so it is left as it is: ${error instanceof Error ? error.message : String(error)}`);
        return;
      }
      // The short value the work shows, said politely once per change (true-skeleton hook (c)).
      if (workView.readout) {
        let text: string | null = null;
        callWork('readout', () => {
          const r = workView?.readout?.();
          text = typeof r === 'string' && r.trim() !== '' ? r : null;
        });
        if (text !== null && lastReadout !== null && text !== lastReadout) live.announce(text);
        lastReadout = text;
      }
    };
    refreshWork();
    const offWork = controller.subscribe(refreshWork);
    // The last result belongs to the item it was for: when the item changes it is forgotten.
    const refreshMarks = (): void => {
      const item = controller.view().currentItem;
      if (lastResult !== null && (item?.id ?? null) !== lastResultItem) {
        lastResult = null;
        lastResultItem = null;
      }
    };
    refreshMarks();
    const offMarks = controller.subscribe(refreshMarks);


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
    let demoPlayer: DemoPlayer | null = null; // the player of a generated demonstration
    let playerItem: string | null = null;
    let controls: LessonControls | null = null;
    let appliedSupport = controller.view().lesson.supportLevel;
    let offDemoPlayer: (() => void) | null = null;
    // ---- The demonstration on the work (screens-look Req 2.13): each step on the learner's work (the App's work view draws it, `showStep`), the step's words in
    // the bubble, then the learner's work again and "Your turn". It only shows: nothing here reaches the Interpreter or the Checker. ----
    const refreshLookBubble = (): void => {
      if (!bar) return;
      const text = lookDemo.on ? lookDemo.caption : onceMore && lookText !== '' ? `${LOOK_ONCE_MORE}: ${lookText}` : lookDemo.done && lookText !== '' ? `${LOOK_YOUR_TURN}: ${lookText}` : lookText;
      if (text !== '') bubble.setText(text);
    };
    /** The step on show changed: the work view shows it, and the bubble says its words. */
    const onLookStep = (): void => {
      if (!bar || !demoPlayer || !lookDemo.on) return;
      const step = demoPlayer.current();
      lookDemo.step = step;
      lookDemo.caption = step?.caption ?? '';
      showWorkStep();
      refreshWork();
      refreshLookBubble();
    };
    /** Tells an App's own work view which demonstration step is on show and how far through it is, or null once it is over (true-skeleton hook (c)). */
    const showWorkStep = (): void => {
      if (!workView?.showStep) return;
      const on = lookDemo.on && lookDemo.step !== null;
      callWork('showStep', () => workView?.showStep?.(on ? lookDemo.step : null, on ? (demoPlayer?.progress() ?? 1) : 1));
    };
    /** The demonstration is over (or was stopped): the work is the learner's again, and the bubble says it is the learner's turn. */
    const finishLookDemo = (): void => {
      if (!lookDemo.on) return;
      lookDemo.on = false;
      lookDemo.done = true;
      lookDemo.step = null;
      showWorkStep();
      refreshWork();
      refreshLookBubble();
      refreshPrimary();
    };
    let stoppingDemo = false;
    const onLookDemoChange = (): void => {
      if (!bar || !demoPlayer || stoppingDemo) return;
      const st = demoPlayer.state();
      // Playing, or a step the learner chose with the demonstration's own controls: the step is shown on the work.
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
    const loadPlayer = (item: Item | null): void => {
      offDemoPlayer?.();
      offDemoPlayer = null;
      controls?.destroy();
      controlsHost.replaceChildren();
      demoPlayer = null;
      // A new item: its demonstration has not been shown yet, and nothing of the last one stays on the work.
      lookDemo.on = false;
      lookDemo.done = false;
      const hadStep = lookDemo.step !== null;
      lookDemo.step = null;
      if (hadStep) showWorkStep();
      onceMore = false;
      stoppedAt = -1;
      playerItem = item?.id ?? null;
      // The App's hook, the item's own data, or the coach with a placeholder (first-run-fixes 2.12, 2.15).
      const demonstration = item === null ? null : demonstrationFor({ item, manifest: m, coachName, coachId, appId: ctx.app.id, recordingLoaded: false, ...(reg?.demonstrate ? { hook: reg.demonstrate } : {}) });
      if (demonstration?.kind === 'generated') {
        demoPlayer = createDemoPlayer(demonstration.steps, { clock, reducedMotion: reduced.current(), onStep: () => {
          refreshInstruction();
          onLookStep();
        } });
        demoPlayer.setSpeed(demoSpeedFor(m, controller.view().oneOff ? 0 : controller.view().lesson.supportLevel));
        const offFreeUpdate = demoPlayer.subscribe(() => demoListeners.forEach((l) => l()));
        const offLookDemo = bar ? demoPlayer.subscribe(() => onLookDemoChange()) : () => undefined;
        offDemoPlayer = () => {
          offFreeUpdate();
          offLookDemo();
        };
        demoView.showGenerated(demonstration.steps, demoPlayer);
        // While "Correct!" is on show the next item's demonstration waits for it (moveOnAfterCorrect starts it).
        if (!(bar && celebrate)) demoPlayer.autoplay();
        onLookDemoChange();
      } else if (demonstration?.kind === 'placeholder') demoView.showPlaceholder(demonstration.text);
      else demoView.clear();
      canvas.hidden = demonstration?.kind === 'generated' || demonstration?.kind === 'placeholder';
      controls = renderLessonControls(doc, controlsHost, {
        controller,
        ...(demoPlayer ? { player: demoPlayer } : {}),
      });
    };
    // The instruction bubble: deterministic text from the lesson data, recomputed only when the item, the step, the demonstration step or the support level changes,
    // and shown whenever there is an item.
    let instructionKey = '';
    /**
     * The Look bar screen's instruction (screens-look review): the item's prompt or the App's `promptFor` line, else the item's label
     * (for example "Show 1"). Never a demonstration caption: the demonstration's words describe work the learner does not see yet.
     */
    const lookInstruction = (item: Item, v: SessionView): string => {
      const ctxStep: StepContext = itemContext(v.lesson, m.supportLevels[v.lesson.supportLevel] ?? '');
      const clean = (s: string | undefined): string | undefined => (s !== undefined && s.trim() !== '' ? s.trim() : undefined);
      const fallback = clean(item.prompt) ?? clean(item.label) ?? item.id;
      return clean(promptText(reg?.promptFor, ctx.app.id, item, ctxStep, fallback)) ?? fallback;
    };
    let lookText = '';
    const refreshInstruction = (): void => {
      const v = controller.view();
      if (bar) {
        const item = shownItem(v);
        const key = `${item?.id ?? ''}#${v.lesson.supportLevel}`;
        if (key === instructionKey) return;
        instructionKey = key;
        lookText = item === null ? '' : lookInstruction(item, v);
        if (lookText !== '') captionPanel.show(lookText);
        refreshLookBubble();
        return;
      }
      const item = shownItem(v);
      const demoStep = demoPlayer?.frameIndex() ?? 0;
      const key = `${item?.id ?? ''}#${demoStep}#${v.lesson.supportLevel}`;
      const visible = item !== null;
      let changed = false;
      if (key !== instructionKey) {
        instructionKey = key;
        changed = true;
        const text = item === null ? '' : instructionText({ item, coachName, appId: ctx.app.id, demoStep, ctx: itemContext(v.lesson, shownSupport(v)), ...(reg?.promptFor ? { promptFor: reg.promptFor } : {}) });
        instructionBubble.setText(text);
      }
      instructionBubble.element.hidden = !visible;
      // The bottom bubble carries the same words, so the two always agree.
      if (visible && changed && instructionBubble.text() !== '') {
        captionPanel.show(instructionBubble.text()); // a prompt in the bubble is also in the transcript, as for every caption
        bubble.setText(instructionBubble.text());
      }
    };
    const offInstruction = controller.subscribe(refreshInstruction);
    // The App's extras: its own tray rows, the small input beside the primary action and its observers, through one small generic host.
    const extrasHost: LessonExtrasHost = {
      doc,
      win,
      clock,
      epoch: () => Date.now(),
      appId: ctx.app.id,
      manifest: m,
      idPrefix: uid,
      session: controller,
      tray: lean.tray,
      slot: askHost,
      look: bar ? { detail: freeDetail, say: (text) => bubble.setText(text) } : null,
      demoPlaying: () => demoPlayer?.state() === 'Playing',
      onDemoChange: (listener) => {
        demoListeners.add(listener);
        return () => void demoListeners.delete(listener);
      },
    };
    let disposeExtras: () => void = () => undefined;
    if (reg?.extras) {
      try {
        disposeExtras = reg.extras(extrasHost);
      } catch (error) {
        diagnostic('lesson', ctx.app.id, `extras threw while it was added: ${error instanceof Error ? error.message : String(error)}`);
      }
    }
    const showItemNotes = (item: Item | null): void => {
      itemNotesHost.replaceChildren();
      const list = noteList(doc, itemNoticeRows(item), 'bones-item-notice-list');
      if (list) itemNotesHost.append(list);
    };
    // ---- The primary action, the Top_Bar controls and the paused overlay (visual-design Req 9.5, 9.6, 15) ----
    let action: PrimaryAction = primaryActionFor(controller.view());
    let lookAction: LookAction | null = null;
    const checkReason = doc.createElement('span');
    checkReason.className = 'bones-sr-only bones-check-reason';
    if (checkPrimary) primary.append(checkReason);
    let recapOpen = false;
    const refreshPrimary = (): void => {
      action = primaryActionFor(controller.view());
      const label = primary.querySelector('.bones-btn-label');
      if (checkPrimary) {
        // The work view may say why the action cannot be used now (for example its work is hidden at this support level).
        let blocked: string | null = null;
        callWork('blocked', () => {
          const r = workView?.blocked?.();
          blocked = typeof r === 'string' && r.trim() !== '' ? r : null;
        });
        lookAction = lookActionFor(controller.view(), blocked, lookDemo.on, appChrome?.primary?.label, appChrome?.primary?.action, demoPlayer !== null);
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
      if (checkPrimary && lookAction) {
        if (!lookAction.enabled) return;
        if (lookAction.kind === 'replay') {
          // The demonstration plays again from its first step, and focus moves to the work so the keys still reach the Interpreter.
          replayDemo();
          workElement?.focus();
        } else if (lookAction.kind === 'check') {
          // The end of the attempt: the App's Interpreter judges what the work shows. Not `onDone`: such an answer has no strokes to normalise, and an
          // empty stroke attempt is refused ("write bigger"), which made a mouse click on Check do nothing (Felina's review after task 6).
          controller.endAttempt();
        } else recapFlow.endSession(controller.view().lesson);
        return;
      }
      if (!action.enabled) return;
      if (action.kind === 'retry') controller.retry();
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

    let captionsOn = true;
    const setCaptions = (on: boolean): void => {
      captionsOn = on;
      // Only the running transcript hides. The active prompt stays in the bubble, which announces it while the log is hidden.
      transcript.hidden = !on;
      bubble.setLive(on ? 'off' : 'polite');
      chrome.topBar.setPressed('captions', on);
    };
    const overlay = pausedOverlay(doc, { reducedMotion: reduced.current, dock: true, onResume: () => resumeManual() });
    statusDock.append(overlay.element, hintCard.element);
    // Shows the one message the dock has room for (`dockPriority`): the pause card, else the hint card.
    syncDock = (): void => {
      const shownHint = dockHint;
      const which = dockPriority({ manualPause, hint: shownHint });
      if (which === 'pause-card') overlay.open('manual');
      else overlay.close();
      if (which === 'status-card' && shownHint !== null) hintCard.show(shownHint);
      else hintCard.hide();
      if (bar) relayout(); // a message in the side under Bones keeps the ghosts out of it
    };
    const syncOverlay = syncDock;
    const pauseManual = (): void => {
      if (manualPause || pauseStatus(ctx.gateState()) === 'Paused') return;
      manualPause = true;
      const state = gateState();
      controller.onGateEffect({ type: 'pause' }, state);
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
        recapFlow.resume();
        live.announce('Resumed');
      }
      syncOverlay();
    };
    // The Look bar screen's top bar holds four icons: sound (when the screen makes sounds), captions, info and the Shell's back. Pause is a row in the Tools
    // tray when the chrome asks for it, and stays in the top bar otherwise; Motion likewise, below.
    const offBar = bar
      ? chrome.topBar.add([
          ...(sound
            ? [{ id: 'sound', label: 'Sound', icon: 'voice-on', offIcon: 'voice-off', pressed: soundOn, onClick: () => {
                soundOn = !soundOn;
                sound?.setEnabled(soundOn);
                chrome.topBar.setPressed('sound', soundOn);
              } } satisfies BarControl]
            : []),
          { id: 'captions', label: 'Captions', icon: 'captions-on', offIcon: 'captions-off', pressed: captionsOn, onClick: () => setCaptions(!captionsOn) },
          { id: 'info', label: 'About this lesson', icon: 'info', onClick: () => sheet?.open(chrome.topBar.control('info') ?? null) },
          ...(trayRows.has('pause') ? [] : [{ id: 'pause', label: 'Pause', icon: 'pause', onClick: () => pauseManual() } satisfies BarControl]),
        ])
      : chrome.topBar.add([
          { id: 'captions', label: 'Captions', icon: 'captions-on', offIcon: 'captions-off', pressed: captionsOn, onClick: () => setCaptions(!captionsOn) },
          { id: 'pause', label: 'Pause', icon: 'pause', onClick: () => pauseManual() },
        ]);
    setCaptions(true);
    // The demonstration stops, and the work is the learner's again, on any key, when the tray opens or the tab is hidden (screens-look 6.3).
    // A small replay button on the bubble plays it again.
    const onDemoKey = (): void => stopDemo();
    const onVisibility = (): void => {
      if (doc.visibilityState === 'hidden') stopDemo();
    };
    let offTrayDemo: () => void = () => undefined;
    // Every new bubble text fits the bubble again: a long caption grows it (and moves Bones), a short one gives the room back.
    const bubbleText = bar ? (lean.bubble.querySelector('.bones-bubble-text') as HTMLElement | null) : null;
    const bubbleWatch = bar && bubbleText && typeof win.MutationObserver === 'function' ? new win.MutationObserver(() => relayout()) : null;
    if (bubbleWatch && bubbleText) bubbleWatch.observe(bubbleText, { childList: true, characterData: true, subtree: true });
    const replay = button(doc, { label: '', ariaLabel: 'Replay the demonstration', variant: 'icon', icon: 'play', onClick: () => replayDemo() });
    replay.classList.add('bones-replay');
    replay.title = 'Replay the demonstration';
    if (bar) {
      doc.addEventListener('keydown', onDemoKey, true);
      doc.addEventListener('visibilitychange', onVisibility);
      offTrayDemo = lean.tray.onChange((open) => {
        if (open) stopDemo();
      });
      if (!replayPrimary) lean.bubble.append(replay); // a screen whose primary action replays has no second replay button
    }
    // The tray rows of a Look bar screen that the top bar of other screens holds: pause, keyboard help (and motion, below).
    if (bar) {
      if (trayRows.has('pause')) lean.tray.add('pause', button(doc, { label: 'Pause', variant: 'secondary', icon: 'pause', onClick: () => pauseManual() }));
      if (keyHints && trayRows.has('keys')) {
        const keysButton = button(doc, { label: 'Keyboard help', variant: 'secondary', icon: 'info' });
        keysButton.addEventListener('click', () => sheet?.open(keysButton));
        lean.tray.add('keys', keysButton);
      }
    }

    // The Motion control in the top bar, and the few ghosts behind the screen (lean-ui Req 5). Both need the page-wide motion setting, which the Shell passes in.
    let layer: AmbientLayer | null = null;
    let removeMotionControl: () => void = () => undefined;
    let offMotion: () => void = () => undefined;
    if (ctx.motion && bar && trayRows.has('motion')) {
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
    // The pure layout of this viewport gives the ghosts their keep-out rectangles: the work, Bones, the bubble,
    // an open tray and the recap while it is open.
    /** Puts a slot at its rectangle of the Look bar layout (absolute px inside the screen). */
    const place = (el: HTMLElement, r: Rect): void => {
      el.style.left = `${r.x}px`;
      el.style.top = `${r.y}px`;
      el.style.width = `${r.w}px`;
      el.style.height = `${r.h}px`;
    };
    /** A rectangle with finite numbers, and a size that is not negative. */
    const goodRect = (r: Rect | undefined): boolean => r !== undefined && [r.x, r.y, r.w, r.h].every((n) => typeof n === 'number' && Number.isFinite(n)) && r.w >= 0 && r.h >= 0;
    let layoutFailed = false;
    /** The App's layout (true-skeleton hook (a)) for this viewport, checked; null when there is none, or when it threw or gave a bad rectangle (reported once). */
    const runLayout = (vw: number, vh: number): StageLayout | null => {
      if (!appLayout || layoutFailed) return null;
      let out: StageLayout;
      try {
        out = appLayout({ vw, vh, bubbleText: bubble.text() });
        const slots = out.slots;
        const ok =
          [slots.bar, slots.work, slots.teacher, slots.bubble, slots.action, slots.tray, slots.side].every(goodRect) &&
          Array.isArray(out.keepOut) && out.keepOut.every(goodRect) &&
          typeof out.bubbleFontPx === 'number' && Number.isFinite(out.bubbleFontPx) && out.bubbleFontPx > 0 &&
          Number.isFinite(out.workSize.w) && Number.isFinite(out.workSize.h);
        if (!ok) throw new Error('a rectangle, the font size or the work size is not a finite number');
      } catch (error) {
        layoutFailed = true;
        diagnostic('lesson', ctx.app.id, `the screen layout could not be used, so the lean layout is used: ${error instanceof Error ? error.message : String(error)}`);
        return null;
      }
      return out;
    };
    /** Places every slot at its rectangle of the App's layout, sizes the work and gives the ghosts their keep-out rectangles. */
    const applyLayout = (out: StageLayout, vw: number, vh: number): void => {
      const { slots } = out;
      place(lean.bar, slots.bar);
      place(lean.work, slots.work);
      // The bubble grows so its whole text shows, and Bones moves down under it (Felina's review after task 6).
      place(lean.teacher, slots.teacher);
      place(lean.bubble, slots.bubble);
      bubbleText?.style.setProperty('font-size', `${out.bubbleFontPx}px`);
      if (out.bubbleFits !== undefined) lean.bubble.dataset['fits'] = String(out.bubbleFits);
      place(lean.action, slots.action);
      if (bar) lean.action.style.setProperty('--look-margin', `${LOOK_MARGIN_PX}px`);
      place(lean.tray.panel, slots.tray);
      place(lookSide, slots.side);
      const dpr = typeof win.devicePixelRatio === 'number' ? win.devicePixelRatio : 1;
      if (workView?.resize) callWork('resize', () => workView?.resize?.(Math.max(1, out.workSize.w), Math.max(1, out.workSize.h)));
      if (!layer) return;
      const recapOpen = recapFlow.view().phase !== 'Idle' && recapFlow.view().phase !== 'Closed';
      // Ghosts stay out of the App's rectangles, an open tray, the recap, and the status side while it shows a message (screens-look review). At rest the side
      // under Bones is theirs.
      const sideBusy = visibleWords(lookSide) > 0;
      const rects: Rect[] = [...out.keepOut, ...(sideBusy ? [slots.side] : []), ...(lean.tray.isOpen() ? [slots.tray] : []), ...(recapOpen ? [{ x: 0, y: 0, w: vw, h: vh }] : [])];
      layer.setBounds({ x: 0, y: 0, w: vw, h: vh });
      layer.setKeepOut(rects);
    };
    relayout = (): void => {
      const vw = typeof win.innerWidth === 'number' && win.innerWidth > 0 ? win.innerWidth : 1280; // a test's fake window may have no size
      const vh = typeof win.innerHeight === 'number' && win.innerHeight > 0 ? win.innerHeight : 720;
      const own = runLayout(vw, vh);
      if (own) {
        applyLayout(own, vw, vh);
        return;
      }
      const l = leanLayout({ vw, vh, airOn: false, minimal });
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

    const refreshItem = (): void => {
      const v = controller.view();
      const item = shownItem(v);
      itemLine.textContent = item ? `Now practising: ${item.label}` : v.lesson.complete ? 'All done. Well played!' : '';
      if ((item?.id ?? null) !== playerItem) {
        avatar.clearResult();
        setDockHint(null); // a hint belongs to the item it was for
        loadPlayer(item);
        showItemNotes(item);
        refreshInstruction();
      } else if (v.lesson.supportLevel !== appliedSupport) {
        // A change of support level sets the demonstration speed again (K6); a speed the learner chose in between is replaced, as the support changed.
        appliedSupport = v.lesson.supportLevel;
        demoPlayer?.setSpeed(demoSpeedFor(m, appliedSupport));
      }
    };
    const offView = controller.subscribe(refreshItem);
    refreshItem();

    refreshPrimary();
    let frameHandle = win.requestAnimationFrame(function loop() {
      demoPlayer?.tick();
      if (bar && lookDemo.on) showWorkStep(); // an App's own work view follows the step's progress
      refreshInstruction(); // follows the demonstration step
      frameHandle = win.requestAnimationFrame(loop);
    });
    avatar.start();

    // Keys. Every key goes to the App's Interpreter, except with Ctrl, Meta or Alt held and while a field or a button has focus (see `keyDelivery`).
    const onKey = (e: KeyboardEvent): void => {
      if (!reg?.interpreter) return;
      const d = keyDelivery(e, (e.target as HTMLElement | null)?.tagName);
      if (d !== null) controller.key(d.key, d.repeat);
    };
    doc.addEventListener('keydown', onKey);

    return {
      start: () => {
        controller.begin();
        // The coach's welcome line goes to the captions log; on a Look bar screen the bubble starts with the instruction (screens-look review).
        if (bar) refreshLookBubble();
      },
      unmount() {
        sound?.close();
        for (const cancel of [...pending]) cancel();
        doc.removeEventListener('keydown', onDemoKey, true);
        doc.removeEventListener('visibilitychange', onVisibility);
        offTrayDemo();
        bubbleWatch?.disconnect();
        sheet?.destroy();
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
        hintCard.destroy();
        ownStage?.remove();
        doc.removeEventListener('keydown', onKey);
        win.cancelAnimationFrame(frameHandle);
        disposeExtras();
        offDemoPlayer?.();
        avatar.stop();
        offView();
        offInstruction();
        demoView.destroy();
        offMarks();
        offComplete();
        recapPanel.destroy();
        controls?.destroy();
        reduced.stop();
        offWork();
        workView?.destroy();
        wrap.remove();
      },
    };
  };
}
