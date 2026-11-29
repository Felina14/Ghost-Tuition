// Registration of Ghost Writer with the Skeleton (design.md "Registration", Req 1.8). Code only: no DOM, no drawing, no device.
// The writing of each part of a word is judged by the stroke Checker and the say-back by the transcript Checker, both stateless: the Skeleton's ordered
// steps keep which part the child is on and decide which results reach the Lesson_Engine. So there is no Interpreter, no frame Checker and no `onAppEvent`
// (design Decision 2). Practice-test mode needs no code here: `practiceTest: true` in lesson.json turns it on.
import { registerApp } from '../../skeleton/index';
import type { AppRegistration } from '../../skeleton/index';
import './theme.css';
import { strokeChecker, targetFor as strokeTargetFor } from './checker';
import { recapGenerator } from './recap';
import { sayChecker, targetFor as sayTargetFor } from './say';
import type { SayTarget, WriteTarget } from './types';

const registration: AppRegistration<WriteTarget | SayTarget | null> = {
  strokeChecker: { checker: strokeChecker, targetFor: strokeTargetFor },
  transcriptChecker: { checker: sayChecker, targetFor: sayTargetFor },
  recap: recapGenerator,
  // Touch writing and the typed answer need no camera and no microphone (Req 14.1).
  nonCameraPath: true,
};

registerApp('ghostwriter', registration);
