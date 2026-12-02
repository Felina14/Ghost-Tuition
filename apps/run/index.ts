// Registration of Photo Run with the Skeleton (design.md "Skeleton fit", Req 5.1). Code only. The run itself is judged by the pure rules in `game/`; the
// Interpreter moves it on with each tick and reports `run_clean` or `run_failed`, and `onAppEvent` turns those into results. The work area (setup, road and
// Bones's demo) is mounted through the Skeleton's `stageArt.mountWork` hook and talks to the Interpreter only through the host it is given.
import { registerApp } from '../../skeleton/index';
import { interpreter } from './checker';
import { mountWork } from './play/work';
import { doorPreview } from './doorPreview';
import { recapGenerator } from './recap';
import { noticeFor, onAppEvent } from './rules';

registerApp('run', {
  interpreter,
  onAppEvent: (event, item) => onAppEvent(event, item),
  noticeFor: (event, item) => noticeFor(event, item),
  // The end-of-lesson recap: the runs finished and the runs to try again, with why (Req 5.6).
  recap: recapGenerator,
  stageArt: { mountWork: (host) => mountWork(host) },
  // The game needs no camera and no microphone: keys and taps are enough (Req 4.3).
  // The live, playable preview inside this App's door on the Hub.
  doorPreview,
  nonCameraPath: true,
});
