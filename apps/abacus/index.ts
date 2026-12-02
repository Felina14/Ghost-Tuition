// Registration of Phantom Abacus with the Skeleton (design.md "Registration", Req 1.7). Code only: no DOM, no drawing.
// Frame judging goes through the Interpreter's events and `onAppEvent`; a spoken or typed answer goes through the transcript Checker.
// There is no frame Checker and no `features`, because there is no hand recording to grade. `demonstrate` builds the bead board demonstration from the lesson data.
import { registerApp } from '../../skeleton/index';
import './theme.css';
import { checker, targetFor } from './checker';
import { demonstrate } from './demonstration';
import { doorPreview } from './doorPreview';
import { interpreter } from './interpreter';
import { recapGenerator } from './recap';
import { ASK_HINT, ASK_LABEL } from './messages';
import { resolveAsk } from './ask';
import { noticeFor, onAppEvent } from './rules';

registerApp('abacus', {
  interpreter,
  onAppEvent: (event, item) => onAppEvent(event, item),
  // The method note for a right value reached by a different legal path (abacus-solver). Output only.
  noticeFor: (event, item) => noticeFor(event, item),
  // "Ask Bones any sum" (abacus-solver): typed or spoken sums become a one-off practice item; the Skeleton runs the pass and never counts it in the lesson.
  freeInput: { label: ASK_LABEL, hint: ASK_HINT, resolve: resolveAsk },
  transcriptChecker: { checker, targetFor },
  recap: recapGenerator,
  // An animated bead board for every item, from the lesson data, since no hand recording exists (first-run-fixes).
  demonstrate,
  // Touch and the keyboard work without the camera (Req 6.5).
  // The live, playable preview inside this App's door on the Hub.
  doorPreview,
  nonCameraPath: true,
});
