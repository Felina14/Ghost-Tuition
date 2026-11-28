// Registration of Bones Sign with the Skeleton (design.md "Registration", Req 1.7). Code only: no DOM, no drawing, no device.
// The frame Checker judges one isolated sign against its takes and declares itself `occlusionAware`; the transcript Checker judges the spoken or typed answer to
// "What did I say?". There is no Interpreter and no `onAppEvent`. Practice-test mode needs no code here: `practiceTest: true` in lesson.json turns it on.
import { registerApp } from '../../skeleton/index';
import type { AppRegistration, Item } from '../../skeleton/index';
import './theme.css';
import { answerChecker } from './answer';
import { checker } from './checker';
import { CONFUSION_MAX_DISTANCE, MIN_TAKES } from './constants';
import { featureSpecs, movementParts } from './features';
import lesson from './lesson.json';
import { recapGenerator } from './recap';
import { answerTarget, signTarget } from './target';
import type { AnswerTarget, SignTarget } from './types';

/** The items of lesson.json, which the target readers resolve questions against. The Skeleton's parser has already checked the file when the app is listed. */
const items = lesson.items as unknown as readonly Item[];
const targetOfSign = signTarget(items);
const targetOfAnswer = answerTarget(items);

const registration: AppRegistration<SignTarget | AnswerTarget | null> = {
  checker: { checker, targetFor: targetOfSign },
  transcriptChecker: { checker: answerChecker, targetFor: (item) => targetOfAnswer(item) },
  recap: recapGenerator,
  // What the Checker judges for an item, so Author_Mode and the lesson can say which part of a take cannot be graded. An unreadable item has none.
  features: (item) => {
    const target = targetOfSign(item, [], []);
    return target ? featureSpecs(target, 'right') : [];
  },
  // Author_Mode's list of signs whose takes look too alike (Req 14.4): the movement of both arms, at the distance the Checker would accept as a match.
  confusion: { parts: movementParts('two'), threshold: CONFUSION_MAX_DISTANCE, minTakes: MIN_TAKES },
  // Signing practice needs the camera. The demonstration, the citation and the typed answers work without it, but there is no camera-free way to be judged.
  nonCameraPath: false,
};

registerApp('sign', registration);
