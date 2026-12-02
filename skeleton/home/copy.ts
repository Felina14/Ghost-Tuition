// Every new string the Home shows or says, in one place (home-alive Req 12.2, 12.6). None names an App, so it lives in the Skeleton; the product's own
// copy that does name Apps is in the root `brand.ts`. The words below are the whole of what the Home adds to the screen: the control names (heard, and
// shown as a tooltip), the two words that answer a sound with something to see, and Bones' lines. The title, the one line, the door names and About are
// not new: they come from `PRODUCT_NAME`, `brand.ts`, the manifests and `home.ts`.
import { HOME_BOO_TEXT, HOME_DING_TEXT, HOME_TRICK_LINE_MAX_WORDS } from '../constants';

/** The accessible names of the Home's controls. */
export const HOME_CONTROL_NAMES = {
  /** Bones, the one button that does a trick (Req 3.8). */
  bones: 'Bones, activate for a trick',
  /** The bell on the schoolhouse tower (Req 8.4). */
  bell: 'Ring the bell',
  /** The sound toggle (Req 7.3). */
  sound: 'Sound',
} as const;

/** The two words that show a sound: a ghost's pop, and the bell when motion is off (Req 4.3, 8.5). */
export const HOME_SHOWN_WORDS = { boo: HOME_BOO_TEXT, ding: HOME_DING_TEXT } as const;

/** Bones' lines after a trick, three for each. Each has at most `HOME_TRICK_LINE_MAX_WORDS` words (tested). Decoration only. */
export const TRICK_LINES = {
  spin: ['Whee! Head over heels!', 'Dizzy bones, happy bones!', 'Round and round I go!'],
  collapse: ['Oops, I fell apart!', 'Give me a moment to rebuild.', 'Bones everywhere! Ta-da, fixed!'],
  juggle: ['Catch my skull if you can!', 'Watch me juggle my head!', 'Do not drop it!'],
  hat: ['Good evening, friend!', 'A tip of the hat to you!', 'Nice night for learning!'],
} as const satisfies Record<'spin' | 'collapse' | 'juggle' | 'hat', readonly string[]>;

/** The most words a line may have. */
export const TRICK_LINE_WORD_LIMIT = HOME_TRICK_LINE_MAX_WORDS;
