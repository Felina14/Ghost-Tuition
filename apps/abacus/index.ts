// Registration of Phantom Abacus with the Skeleton (design.md "Registration", Req 1.7). Code only: no DOM, no drawing.
// Frame judging goes through the Interpreter's events and `onAppEvent`; a spoken or typed answer goes through the transcript Checker.
// There is no frame Checker and no `features`, because there is no hand recording to grade.
import { registerApp } from '../../skeleton/index';
import './theme.css';
import { checker, targetFor } from './checker';
import { interpreter } from './interpreter';
import { recapGenerator } from './recap';
import { onAppEvent } from './rules';

registerApp('abacus', {
  interpreter,
  onAppEvent: (event, item) => onAppEvent(event, item),
  transcriptChecker: { checker, targetFor },
  recap: recapGenerator,
  // Touch and the keyboard work without the camera (Req 6.5).
  nonCameraPath: true,
});
