import '../skeleton/avatar/base.css';
import { createBrowserCameraSource, createVideoFrameScheduler } from '../skeleton/tracker/camera';
import { createMediaPipeFactory } from '../skeleton/tracker/landmarkers';
import { resolveModelUrls } from '../skeleton/tracker/config';
import { createTracker } from '../skeleton/tracker/tracker';
import { createBenchRecorder, formatBenchReport, isBenchMode } from '../skeleton/tracker/bench';
import { systemClock } from '../skeleton/clock';
import { discoverRegistry } from '../skeleton/shell/discovery';
import { createLessonMount } from '../skeleton/shell/lessonScreen';
import { createShell } from '../skeleton/shell/shell';

// Host entry. Each App's index.ts registers its code with the Skeleton. Reading the manifests is
// done by the Skeleton's build-time discovery, and this glob only runs the registrations.
import.meta.glob('/apps/*/index.ts', { eager: true });

const root = document.getElementById('app');
if (root) {
  const bench = isBenchMode(window.location.search) ? createBenchRecorder() : null;
  const shell = createShell({
    doc: document,
    root,
    registry: discoverRegistry(),
    mountLesson: createLessonMount({ win: window, doc: document, clock: systemClock }),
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
  shell.showHome();
}
