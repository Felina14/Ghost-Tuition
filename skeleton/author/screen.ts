import type { Clock } from '../clock';
import type { GateEffect, GateState } from '../gate/gate';
import type { Avatar } from '../avatar/renderer';
import { gradeability } from '../checker/features';
import { renderPlayerControls, type PlayerControls } from '../player/controls';
import { framesOfRecording } from '../recorder/frames';
import { getAppRegistration } from '../shell/appRegistry';
import { createPlayer, type Player } from '../player/player';
import type { AuthorMount, AuthorMountContext, TrackerCallbacks } from '../shell/shell';
import type { TimerHost } from '../tracker/camera';
import { requiredParts } from '../tracker/confidence';
import type { Tracker } from '../tracker/tracker';
import { renderCalibration, renderExplanation, renderUnavailable, unavailableView, type CalibrationPanel } from '../tracker/ui';
import type { LandmarkerName, NormalisationMode } from '../types/frame';
import type { LessonManifest, Recording } from '../types/lesson';
import { button } from '../ui/components/button';
import { panel } from '../ui/components/panel';
import { cameraPreview, type CameraPreview } from '../ui/components/preview';
import { stage } from '../ui/components/stage';
import { topBar } from '../ui/components/topbar';
import { iconSvg } from '../ui/icons';
import { bundledRecordings } from '../shell/discovery';
import { confusionView } from './confusionView';
import { renderConfusionPanel } from './confusionPanel';
import { deleteTake, EMPTY_BOOK, fileOf, nextFree, recordingOf, recordTake, setSigner, type TakeBook } from './takeBook';
import { renderTakesPanel } from './takesPanel';
import { configOfApp, configOfChoice, downloadText, gradeabilityText, type AuthorConfig, type DownloadDocument, type DownloadWindow } from './logic';
import { createAuthorRecording, type AuthorRecording, type CapturedRecording } from './recording';

export type AuthorAvatar = Pick<Avatar, 'setBones' | 'setLearner' | 'onGateEffect' | 'start' | 'stop'>;

export interface AuthorScreenDeps extends AuthorMountContext {
  readonly doc: Document;
  readonly win: Pick<Window, 'requestAnimationFrame' | 'cancelAnimationFrame'> & DownloadWindow;
  readonly clock: Clock;
  readonly timers: TimerHost;
  readonly reducedMotion: () => boolean;
  /** Makes the Avatar for the preview canvas, in the mode being recorded. */
  readonly makeAvatar: (canvas: HTMLCanvasElement, mode: NormalisationMode) => AuthorAvatar;
  /** Defaults to a local file download. Tests replace it. */
  readonly download?: (fileName: string, text: string) => void;
  /** The bundled recordings by full path, for the confusion view. Defaults to the ones found at build time. */
  readonly recordings?: Readonly<Record<string, string>>;
}

const LANDMARKERS: readonly LandmarkerName[] = ['pose', 'hands', 'face'];

function el<K extends keyof HTMLElementTagNameMap>(doc: Document, tag: K, text?: string, className?: string): HTMLElementTagNameMap[K] {
  const e = doc.createElement(tag);
  if (text !== undefined) e.textContent = text;
  if (className) e.className = className;
  return e;
}

/**
 * Author Mode (Req 24): choose an App or no App, go through the camera permission and Calibration,
 * name an item, record, preview with the Player and save the recording as a local file. Every
 * control is a native element in reading order, so it works with the keyboard alone (Req 24.12).
 * Nothing is uploaded: saving builds a Blob and a temporary download link.
 */
export function mountAuthorScreen(deps: AuthorScreenDeps): AuthorMount {
  const { doc, container } = deps;
  // The Stage (visual-design Req 17.1): the Shell's, whose Top_Bar already has the back control, or our own.
  let host: HTMLElement = container;
  if (!deps.topBar) {
    const st = stage(doc, { view: 'author' });
    st.header.append(topBar(doc, { appName: 'Make your own lesson', controls: [{ id: 'back', label: 'Back to home', icon: 'back', onClick: () => deps.leave() }] }).element);
    st.main.setAttribute('aria-label', 'Make your own lesson');
    container.append(st.root);
    host = st.main;
  }
  let preview: CameraPreview | null = null;
  let generation = 0;
  let tracker: Tracker | null = null;
  let avatar: AuthorAvatar | null = null;
  let player: Player | null = null;
  let playerControls: PlayerControls | null = null;
  let frameHandle: number | null = null;
  let view: 'setup' | 'explanation' | 'unavailable' | 'calibrating' | 'recording' = 'setup';

  const backToSetup = (): HTMLButtonElement => button(doc, { label: 'Back to Author Mode set-up', variant: 'secondary', icon: 'back', onClick: () => showSetup() });

  function cleanup(): void {
    generation++;
    tracker?.leave();
    tracker = null;
    playerControls?.destroy();
    playerControls = null;
    player = null;
    if (frameHandle !== null) deps.win.cancelAnimationFrame(frameHandle);
    frameHandle = null;
    avatar?.stop();
    avatar = null;
    preview?.destroy();
    preview = null;
  }

  // ---- 1. Set-up: an App or no App (Req 24.1 to 24.3) ----------------------------------------
  function showSetup(): void {
    cleanup();
    view = 'setup';
    host.replaceChildren();
    const form = el(doc, 'form', undefined, 'bones-author-form');
    form.noValidate = true;
    const h = el(doc, 'h2', 'Author Mode');
    h.tabIndex = -1;
    form.append(h, el(doc, 'p', 'Record a reference movement with your camera, preview it, and save it as a recording file on your computer. Nothing is uploaded.'));

    const appLabel = el(doc, 'label', 'Which App is this recording for? ');
    const select = el(doc, 'select');
    select.name = 'app';
    select.append(Object.assign(el(doc, 'option', 'No App: I will choose the body parts and mode myself'), { value: '' }));
    for (const a of deps.registry.apps) select.append(Object.assign(el(doc, 'option', a.title), { value: a.id }));
    appLabel.append(select);

    const free = el(doc, 'div');
    const lm = el(doc, 'fieldset');
    lm.append(el(doc, 'legend', 'Body parts to track'));
    const boxes = LANDMARKERS.map((name) => {
      const label = el(doc, 'label', `${name === 'pose' ? 'Body (pose)' : name === 'hands' ? 'Hands' : 'Face'} `);
      const box = el(doc, 'input');
      box.type = 'checkbox';
      box.name = 'landmarker';
      box.value = name;
      label.append(box);
      lm.append(label);
      return box;
    });
    const modes = el(doc, 'fieldset');
    modes.append(el(doc, 'legend', 'How to measure positions'));
    const radios = (['body', 'hand'] as const).map((m) => {
      const label = el(doc, 'label', m === 'body' ? 'Relative to the shoulders (body) ' : 'Relative to each hand (hand) ');
      const r = el(doc, 'input');
      r.type = 'radio';
      r.name = 'mode';
      r.value = m;
      label.append(r);
      modes.append(label);
      return r;
    });
    free.append(lm, modes);

    const errors = el(doc, 'ul');
    errors.setAttribute('role', 'alert');
    const go = el(doc, 'button', 'Continue', 'bones-btn bones-btn--primary');
    go.type = 'submit';

    const syncFree = (): void => void (free.hidden = select.value !== '');
    select.addEventListener('change', syncFree);
    syncFree();

    form.addEventListener('submit', (e) => {
      e.preventDefault();
      errors.replaceChildren();
      const app = deps.registry.apps.find((a) => a.id === select.value);
      if (app) {
        start(configOfApp(app.manifest), app.manifest);
        return;
      }
      const chosen = boxes.filter((b) => b.checked).map((b) => b.value);
      const mode = radios.find((r) => r.checked)?.value;
      const result = configOfChoice(chosen, mode);
      if (!result.ok) {
        for (const err of result.errors) errors.append(el(doc, 'li', err.message));
        return;
      }
      start(result.config, null);
    });
    form.append(appLabel, free, errors, go);
    const p = panel(doc, { title: 'Make your own lesson', titleId: 'bones-author-setup-title' });
    p.heading.classList.add('bones-sr-only'); // the form's own heading names the step
    p.body.append(form);
    host.append(p.element);
    h.focus();
  }

  // ---- 2. Permission, Calibration, recording ---------------------------------------------------
  function start(config: AuthorConfig, manifest: LessonManifest | null): void {
    cleanup();
    const mine = generation;
    const required = requiredParts(config.declared, config.requiredHands, config.mode);
    let calPanel: CalibrationPanel | null = null;
    let rec: AuthorRecording | null = null;
    let ui: RecordingUi | null = null;
    const guard = <A extends unknown[]>(fn: (...a: A) => void) => (...a: A): void => {
      if (mine === generation) fn(...a);
    };
    const message = (title: string, text: string): void => {
      view = 'unavailable';
      renderUnavailable(doc, host, { title, message: text }, { retry: () => start(config, manifest) });
      host.append(backToSetup());
    };
    const callbacks: TrackerCallbacks = {
      onDeliver: guard((f) => rec?.onDeliver(f)),
      onRawFrame: guard((f) => {
        calPanel?.update(f.parts);
        avatar?.setLearner(f);
        preview?.setStream(tracker?.stream?.() ?? null);
      }),
      onError: guard((_k, m) => message('Tracking could not start', `The tracking models could not be loaded (${m}). Check your connection and try again.`)),
      onGateEffect: guard((effect: GateEffect, state: GateState) => {
        switch (effect.type) {
          case 'showExplanation':
            view = 'explanation';
            renderExplanation(doc, host, { confirm: () => void tracker?.confirmCamera() });
            host.append(backToSetup());
            return;
          case 'showUnavailable': {
            const v = unavailableView(effect.reason, false);
            message(v.title, v.message);
            return;
          }
          case 'startTracker': {
            view = 'calibrating';
            host.replaceChildren();
            host.append(backToSetup());
            const cal = el(doc, 'div', undefined, 'bones-calibration-host');
            const body = el(doc, 'div', undefined, 'bones-author-body');
            host.append(cal, body);
            calPanel = renderCalibration(doc, cal, required);
            const canvas = el(doc, 'canvas', undefined, 'bones-canvas bones-author-canvas');
            canvas.width = 960;
            canvas.height = 420;
            canvas.setAttribute('role', 'img');
            canvas.setAttribute('aria-label', 'Your skeleton as the camera sees it, and the recording preview');
            preview?.destroy();
            preview = cameraPreview(doc);
            preview.setStream(tracker?.stream?.() ?? null);
            avatar = deps.makeAvatar(canvas, config.mode);
            avatar.start();
            rec = createAuthorRecording({ clock: deps.clock, timers: deps.timers, mode: config.mode, manifest, gateActive: () => tracker?.state().phase === 'Active' });
            ui = buildRecordingUi(body, canvas, rec, manifest);
            break;
          }
          case 'ready':
            view = 'recording';
            cal_remove();
            ui?.setReady(true);
            break;
          default:
            break;
        }
        rec?.onGateEffect(effect);
        avatar?.onGateEffect(effect, state);
      }),
    };
    const cal_remove = (): void => {
      calPanel?.destroy();
      calPanel = null;
      host.querySelector('.bones-calibration-host')?.remove();
    };
    tracker = deps.createTracker({ declared: config.declared, mode: config.mode, ...(config.requiredHands ? { requiredHands: config.requiredHands } : {}), nonCameraPath: false }, callbacks);
    tracker.launch();
  }

  // ---- 3. The recording panel (Req 24.4 to 24.10) --------------------------------------------
  interface RecordingUi {
    setReady(ready: boolean): void;
  }

  function buildRecordingUi(body: HTMLElement, canvas: HTMLCanvasElement, rec: AuthorRecording, manifest: LessonManifest | null): RecordingUi {
    const nameLabel = el(doc, 'label', 'Item name ');
    const name = el(doc, 'input');
    name.type = 'text';
    name.name = 'item';
    name.autocomplete = 'off';
    if (manifest) {
      const list = el(doc, 'datalist');
      list.id = 'bones-author-items';
      for (const item of manifest.items) list.append(Object.assign(el(doc, 'option'), { value: item.id }));
      name.setAttribute('list', list.id);
      nameLabel.append(name, list);
    } else nameLabel.append(name);

    const startButton = el(doc, 'button', 'Start recording', 'bones-btn bones-btn--primary');
    startButton.type = 'button';
    const stopButton = el(doc, 'button', 'Stop recording', 'bones-btn bones-btn--secondary');
    stopButton.type = 'button';
    // The recording state in words and a shape (a filled dot or a square), never colour alone (Req 17.2).
    const indicator = el(doc, 'p', undefined, 'bones-rec-indicator');
    indicator.setAttribute('role', 'status');
    const showIndicator = (on: boolean): void => {
      indicator.dataset['recording'] = String(on);
      indicator.replaceChildren(iconSvg(doc, on ? 'record' : 'stop'), doc.createTextNode(on ? 'Recording' : 'Not recording'));
    };
    showIndicator(false);
    const error = el(doc, 'p');
    error.setAttribute('role', 'alert');
    const status = el(doc, 'p');
    status.setAttribute('role', 'status');
    const gap = el(doc, 'p', undefined, 'bones-gap-warning bones-note');
    gap.hidden = true;

    const preview_ = el(doc, 'section', undefined, 'bones-panel bones-author-preview');
    preview_.setAttribute('aria-label', 'Preview');
    preview_.hidden = true;
    const previewHeading = el(doc, 'h3', 'Preview');
    previewHeading.tabIndex = -1;
    const playerHost = el(doc, 'div');
    const grading = el(doc, 'p', undefined, 'bones-grading bones-note');
    grading.setAttribute('role', 'status');
    grading.hidden = true;
    const save = el(doc, 'button', 'Save recording', 'bones-btn bones-btn--secondary');
    save.type = 'button';
    const again = el(doc, 'button', 'Record again', 'bones-btn bones-btn--secondary');
    again.type = 'button';
    preview_.append(previewHeading, playerHost, grading, save, again);

    const stack = el(doc, 'div', undefined, 'bones-you-stack bones-author-stack');
    if (preview) stack.append(preview.element);
    stack.append(canvas);
    const view_ = panel(doc, { title: 'You and your recording', titleId: 'bones-author-preview-title', tone: 'learner' });
    view_.body.append(stack);
    const controlsBox = el(doc, 'div', undefined, 'bones-actions');
    controlsBox.append(startButton, stopButton);
    body.append(nameLabel, controlsBox, indicator, error, status, gap, view_.element, preview_);

    // ---- Several takes of one item (K3). Only for an item whose manifest entry has `recordings`; other items keep the single-recording flow above. ----
    let book: TakeBook = EMPTY_BOOK;
    let recordInto: number | null = null;
    const multiItem = (itemName: string) => {
      const found = manifest?.items.find((i) => i.id === itemName.trim());
      return found && found.recordings !== undefined ? found : null;
    };
    const gradingFor = (recording: Recording, itemName: string): string | null => {
      const item = manifest?.items.find((i) => i.id === itemName);
      if (!manifest || !item) return null;
      const features = getAppRegistration(manifest.id)?.features?.(item);
      return gradeabilityText(features ? gradeability(framesOfRecording(recording), features) : null);
    };
    const showPreview = (recording: Recording, itemName: string): void => {
      player = createPlayer(recording, { clock: deps.clock, reducedMotion: deps.reducedMotion(), onFrame: (f) => avatar?.setBones(f) });
      playerControls?.destroy();
      playerHost.replaceChildren();
      playerControls = renderPlayerControls(doc, playerHost, player);
      const text = gradingFor(recording, itemName);
      grading.textContent = text ?? '';
      grading.hidden = text === null;
      preview_.hidden = false;
      if (frameHandle === null) {
        const loop = (): void => {
          player?.tick();
          frameHandle = deps.win.requestAnimationFrame(loop);
        };
        frameHandle = deps.win.requestAnimationFrame(loop);
      }
      previewHeading.focus();
    };
    const takesHost = el(doc, 'div');
    let shown: string | null = null;
    const takesUi = renderTakesPanel(doc, takesHost, {
      onPreview: (n) => {
        const r = shown ? recordingOf(book, shown, n) : null;
        if (r && shown) showPreview(r, shown);
      },
      onDownload: (n) => {
        const f = shown ? fileOf(book, shown, n) : null;
        if (!f) return;
        (deps.download ?? ((fileName, text) => downloadText(doc as unknown as DownloadDocument, deps.win, fileName, text)))(f.fileName, f.text);
        status.textContent = `Saved take ${n} as ${f.fileName} in your downloads.`;
      },
      onRecordOver: (n) => {
        recordInto = n;
        refreshTakes();
        startButton.focus();
      },
      onDelete: (n) => {
        if (!shown) return;
        const r = deleteTake(book, shown, n);
        if (!r.ok) {
          error.textContent = r.error;
          return;
        }
        book = r.book;
        if (recordInto === n) recordInto = null;
        error.textContent = '';
        status.textContent = `Deleted take ${n} of "${shown}".`;
        refreshTakes();
        takesUi.focus();
      },
      onSigner: (n, label) => {
        if (!shown) return null;
        const r = setSigner(book, shown, n, label);
        if (!r.ok) return r.error;
        book = r.book;
        status.textContent = `Signer role saved for take ${n}.`;
        return null;
      },
      gradingText: (n) => {
        const r = shown ? recordingOf(book, shown, n) : null;
        return r && shown ? gradingFor(r, shown) : null;
      },
    });
    const refreshTakes = (): void => {
      const item = multiItem(name.value);
      shown = item ? item.id : null;
      if (item) takesUi.show(item.id, book, recordInto);
      else takesUi.hide();
    };
    name.addEventListener('input', () => {
      // "Record over take n" belongs to the item that was shown: another item name starts again at its next free take.
      if ((multiItem(name.value)?.id ?? null) !== shown) recordInto = null;
      refreshTakes();
    });

    // ---- Which items look too alike (K4), for an App that says how to compare its items. ----
    const confusionHost = el(doc, 'div');
    const confusionConfig = manifest ? getAppRegistration(manifest.id)?.confusion : undefined;
    let confusionButton: HTMLButtonElement | null = null;
    if (manifest && confusionConfig) {
      const appPath = deps.registry.apps.find((a) => a.id === manifest.id)?.path ?? '';
      confusionButton = button(doc, {
        label: 'Check which items look too alike',
        variant: 'secondary',
        onClick: () => renderConfusionPanel(doc, confusionHost, confusionView(manifest.id, appPath, manifest, deps.recordings ?? bundledRecordings, confusionConfig)).focus(),
      });
    }

    body.append(takesHost, ...(confusionButton ? [confusionButton] : []), confusionHost);

    let ready = false;
    let captured: CapturedRecording | null = null;
    const refresh = (): void => {
      startButton.setAttribute('aria-disabled', String(!ready || rec.recording()));
      stopButton.setAttribute('aria-disabled', String(!rec.recording()));
      if (indicator.dataset['recording'] !== String(rec.recording())) showIndicator(rec.recording());
    };
    const guarded = (b: HTMLButtonElement, fn: () => void): void =>
      b.addEventListener('click', () => {
        if (b.getAttribute('aria-disabled') === 'true') return;
        fn();
      });

    guarded(startButton, () => {
      error.textContent = '';
      const multi = multiItem(name.value);
      if (multi && recordInto === null && nextFree(book, multi.id) === null) {
        error.textContent = `All takes of "${multi.id}" are used. Delete one, or choose "Record over" on one.`;
        name.focus();
        return;
      }
      const r = rec.begin(name.value);
      if (!r.ok) {
        error.textContent = r.error;
        name.focus();
        return;
      }
      captured = null;
      preview_.hidden = true;
      gap.hidden = true;
      playerControls?.destroy();
      playerControls = null;
      player = null;
      avatar?.setBones(null);
      status.textContent = `Recording "${r.itemName}"…`;
      refresh();
    });

    guarded(stopButton, () => {
      const r = rec.finish();
      refresh();
      if (!r.ok) {
        error.textContent = r.error;
        status.textContent = '';
        return;
      }
      captured = r.captured;
      error.textContent = '';
      status.textContent = `Captured ${r.captured.frameCount} frames, ${(r.captured.durationMs / 1000).toFixed(1)} seconds, for "${r.captured.itemName}".`;
      if (r.captured.hasGap) {
        gap.hidden = false;
        gap.replaceChildren(el(doc, 'span', '⚠', 'bones-gap-icon'), doc.createTextNode(' This recording contains a gap: tracking was lost while recording, so part of the movement is missing.'));
        gap.firstElementChild?.setAttribute('aria-hidden', 'true');
      } else gap.hidden = true;
      const multi = multiItem(r.captured.itemName);
      if (multi) {
        // One of several takes: it goes into the book (the next free number, or the one being recorded over), and the single-file buttons stay out of the way.
        const put = recordTake(book, multi.id, r.captured.recording, recordInto ?? undefined);
        if (!put.ok) {
          error.textContent = put.error;
          status.textContent = '';
          return;
        }
        book = put.book;
        recordInto = null;
        captured = null;
        save.hidden = true;
        again.hidden = true;
        status.textContent = `Captured ${r.captured.frameCount} frames as take ${put.take} of "${multi.id}".`;
        refreshTakes();
        const saved = recordingOf(book, multi.id, put.take);
        if (saved) showPreview(saved, multi.id);
        return;
      }
      save.hidden = false;
      again.hidden = false;
      showPreview(r.captured.recording, r.captured.itemName);
    });

    save.addEventListener('click', () => {
      if (!captured) return;
      (deps.download ?? ((f, t) => downloadText(doc as unknown as DownloadDocument, deps.win, f, t)))(captured.fileName, captured.text);
      status.textContent = `Saved as ${captured.fileName} in your downloads.`;
    });
    again.addEventListener('click', () => {
      captured = null;
      preview_.hidden = true;
      gap.hidden = true;
      status.textContent = '';
      avatar?.setBones(null);
      name.focus();
    });

    refresh();
    return {
      setReady(r) {
        ready = r;
        status.textContent = r ? 'Ready. Type the item name, then start recording.' : '';
        refresh();
      },
    };
  }

  const onKey = (e: KeyboardEvent): void => {
    if (e.key === 'Escape' && view === 'explanation') {
      e.preventDefault();
      showSetup();
    }
  };
  doc.addEventListener('keydown', onKey);
  showSetup();

  return {
    unmount() {
      doc.removeEventListener('keydown', onKey);
      cleanup();
      container.replaceChildren();
    },
  };
}
