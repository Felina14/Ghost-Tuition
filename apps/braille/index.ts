// Registration of Air Braille with the Skeleton (design.md "Registration", Req 1.8). Code only: no DOM, no drawing, no device.
// Frames and keys go through the chord Interpreter, whose events `onAppEvent` turns into results. A spoken or typed letter goes through the transcript Checker.
// The App's own lines (`promptFor`, `noticeFor`) are output only. There is no frame Checker, because there is no hand recording to grade, and practice-test
// mode needs no code here: `practiceTest: true` in lesson.json turns it on.
import { registerApp } from '../../skeleton/index';
import './theme.css';
import { onAppEvent, readChecker, targetFor, type ReadTarget } from './checker';
import { demonstrate } from './demonstration';
import { interpreter, type BrailleState } from './interpreter';
import { recapGenerator } from './recap';
import { noticeFor, promptFor } from './wording';

registerApp<ReadTarget, BrailleState>('braille', {
  interpreter,
  onAppEvent: (event, item, ctx) => onAppEvent(event, item, ctx),
  transcriptChecker: { checker: readChecker, targetFor },
  promptFor,
  noticeFor,
  // The six-dot cell and the fingers for every letter, from the lesson data (first-run-fixes).
  demonstrate,
  recap: recapGenerator,
  // Keys, the on-screen dots and a typed letter need no camera and no microphone (Req 4.4).
  nonCameraPath: true,
});
