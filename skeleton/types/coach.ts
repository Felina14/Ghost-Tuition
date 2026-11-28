export type { CoachSkinId } from '../voice/events';

/** How the coach looks. There is no sad, angry, shocked or mocking value, so a skin cannot draw one (Req 10.11). */
export type CoachExpression = 'friendly' | 'encouraging' | 'cheering';
