import '../skeleton/avatar/base.css';
import '../skeleton/ui/lean.css';
import '../skeleton/ui/look.css';
import '../skeleton/ui/home.css';
import { createBrowserCameraSource, createVideoFrameScheduler } from '../skeleton/tracker/camera';
import { createMediaPipeFactory } from '../skeleton/tracker/landmarkers';
import { resolveModelUrls } from '../skeleton/tracker/config';
import { createTracker } from '../skeleton/tracker/tracker';
import { createBenchRecorder, formatBenchReport, isBenchMode } from '../skeleton/tracker/bench';
import { systemClock } from '../skeleton/clock';
import { discoverRegistry } from '../skeleton/shell/discovery';
import { createLessonMount } from '../skeleton/shell/lessonScreen';
import { createShell } from '../skeleton/shell/shell';
import { resolveRelayUrl } from '../skeleton/voice/client';
import { mountAuthorScreen } from '../skeleton/author/screen';
import { createAvatar } from '../skeleton/avatar/renderer';
import { createLiveRegion } from '../skeleton/a11y/liveRegion';
import { watchReducedMotion } from '../skeleton/a11y/reducedMotion';
import { createMotionStore, type StorageLike } from '../skeleton/ambient/motion';
import { startRouter } from '../skeleton/shell/route';
import { watchMotion } from '../skeleton/ui/motion';
import { HOME_SUBLINE } from '../brand';
import { renderStyleguide } from '../skeleton/shell/styleguide';

// Host entry. Each App's index.ts registers its code with the Skeleton. Reading the manifests is
// done by the Skeleton's build-time discovery, and this glob only runs the registrations.
import.meta.glob('/apps/*/index.ts', { eager: true });

const root = document.getElementById('app');

/** The app: the Shell with its home screen, lessons and Author Mode. Returns how to take it down. */
function showApp(root: HTMLElement): () => void {
  const bench = isBenchMode(window.location.search) ? createBenchRecorder() : null;
  // The one Motion setting: the device's reduced-motion choice plus the learner's own on/off, saved on this device only.
  let storage: StorageLike | undefined;
  try {
    storage = window.localStorage;
  } catch {
    storage = undefined; // storage blocked: the choice stays in memory
  }
  const reducedWatch = watchReducedMotion(window, (r) => motion.setReduced(r));
  const motion = createMotionStore({ reduced: reducedWatch.current(), ...(storage ? { storage } : {}), doc: document });
  const shell = createShell({
    doc: document,
    root,
    host: window,
    motion,
    frames: window,
    registry: discoverRegistry(),
    homeSubline: HOME_SUBLINE,
    mountLesson: createLessonMount({ win: window, doc: document, clock: systemClock, relayUrl: resolveRelayUrl(import.meta.env as Record<string, unknown>) }),
    mountAuthor: (ctx) => {
      const reduced = watchReducedMotion(window, () => undefined);
      const screen = mountAuthorScreen({
        ...ctx,
        doc: document,
        win: window,
        clock: systemClock,
        timers: { setInterval: (f, ms) => window.setInterval(f, ms), clearInterval: (h) => window.clearInterval(h) },
        reducedMotion: reduced.current,
        makeAvatar: (canvas, mode) => {
          const live = createLiveRegion(document);
          canvas.parentElement?.append(live.element as unknown as HTMLElement);
          return createAvatar({ canvas, win: window, now: () => performance.now(), live, reducedMotion: reduced.current, mode });
        },
      });
      return { unmount: () => (reduced.stop(), screen.unmount()) };
    },
    createTracker: (config, callbacks) =>
      createTracker(config, {
        camera: createBrowserCameraSource(document, navigator),
        factory: createMediaPipeFactory(resolveModelUrls(import.meta.env as Record<string, unknown>)),
        makeScheduler: (video) => createVideoFrameScheduler(video, window),
        timers: { setInterval: (f, ms) => window.setInterval(f, ms), clearInterval: (h) => window.clearInterval(h) },
        now: () => performance.now(),
        ...callbacks,
        onRawFrame: (frame) => {
          callbacks.onRawFrame?.(frame);
          if (bench && !bench.done()) {
            bench.record(frame.t);
            if (bench.done()) {
              const report = document.createElement('pre');
              report.setAttribute('role', 'status');
              report.textContent = formatBenchReport(bench.report());
              document.body.append(report);
              console.info(report.textContent);
            }
          }
        },
      }),
  });
  // The Shell shows the page for the hash on its own (`host` above), so there is no showHome call here.
  return () => {
    reducedWatch.stop();
    shell.destroy();
  };
}

if (root) {
  // Loop animations follow prefers-reduced-motion for the whole page, live, with no reload (visual-design Req 6.6).
  watchMotion(document, window);
  if (import.meta.env.DEV && window.location.hash === '#/dev/cutout') {
    // Dev-only cut-out check page (photo-run Req 1.11): not linked from the hub, and dropped from production builds.
    void import('../apps/run/cutout/devCheck').then((m) => m.mountCutoutCheck(document, root));
  } else if (import.meta.env.DEV && window.location.hash === '#/dev/run-setup') {
    // Dev-only Photo Run setup (photo-run task 2): try the picker and the three taps before the hub registration. Same guard.
    void import('../apps/run/setup/devPage').then((m) => m.mountRunSetupDev(document, root));
  } else if (import.meta.env.DEV && window.location.hash === '#/dev/run-play') {
    // Dev-only Photo Run play page (photo-run task 5): try the controls and the road before the lesson wiring. Same guard.
    void import('../apps/run/play/devPage').then((m) => m.mountRunPlayDev(document, root));
  } else {
    // `/styleguide` or `#/styleguide` shows the styleguide only: no Shell, Tracker, voice client or Relay is created.
    startRouter(window, {
      home: () => showApp(root),
      styleguide: () => {
        const page = renderStyleguide(document, root);
        return () => page.destroy();
      },
    });
  }
}
