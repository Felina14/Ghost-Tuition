import '../skeleton/avatar/base.css';
import '../skeleton/ui/lean.css';
import '../skeleton/ui/look.css';
import '../skeleton/ui/home.css';
import { systemClock } from '../skeleton/clock';
import { discoverRegistry, loadExampleManifests } from '../skeleton/shell/discovery';
import { examplesEnabled } from '../skeleton/shell/examples';
import { diagnostic } from '../skeleton/diagnostic';
import { createLessonMount } from '../skeleton/shell/lessonScreen';
import { createShell } from '../skeleton/shell/shell';
import { watchReducedMotion } from '../skeleton/a11y/reducedMotion';
import { createMotionStore, type StorageLike } from '../skeleton/ambient/motion';
import { watchMotion } from '../skeleton/ui/motion';
import { HOME_SUBLINE } from '../brand';

// Host entry. Each App's index.ts registers its code with the Skeleton. Reading the manifests is
// done by the Skeleton's build-time discovery, and this glob only runs the registrations.
import.meta.glob('/apps/*/index.ts', { eager: true });

// The examples are lazy: they load only with `?examples=1`, so with no flag their code is in separate chunks that are never fetched.
const exampleModules = import.meta.glob('/examples/*/index.ts');

/** Loads the examples' manifests and registrations. A module that fails is reported once and left out; the Hub still works with the others. */
async function loadExamples(): Promise<Record<string, string>> {
  const [texts] = await Promise.all([
    loadExampleManifests(),
    ...Object.entries(exampleModules).map(async ([path, load]) => {
      try {
        await load();
      } catch (error) {
        diagnostic('examples', path, `could not load: ${error instanceof Error ? error.message : String(error)}`);
      }
    }),
  ]);
  return texts;
}

const root = document.getElementById('app');

/** The app: the Shell with its home screen and lessons. Returns how to take it down. */
function showApp(root: HTMLElement, examples: Readonly<Record<string, string>> = {}): () => void {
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
    registry: discoverRegistry(examples),
    homeSubline: HOME_SUBLINE,
    mountLesson: createLessonMount({ win: window, doc: document, clock: systemClock }),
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
  } else if (examplesEnabled(window.location.search)) {
    void loadExamples().then((texts) => showApp(root, texts));
  } else {
    showApp(root);
  }
}
