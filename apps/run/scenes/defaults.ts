import type { TapPoint } from '../../../skeleton/index';
import type { Role } from '../setup/steps';

/**
 * The default Tap_Point for each Role in each sample scene (Req 2.5), as shares of the 640 by 480 drawing. Each point is the
 * middle of the subject's `data-box` in its SVG file, nudged where the middle is not on the drawn shape. A test checks that
 * every point lies inside its subject's box.
 */
export const DEFAULT_TAPS: Readonly<Record<string, Readonly<Record<Role, TapPoint>>>> = {
  'haunted-house-hill': {
    hero: { x: 0.5234, y: 0.6771 },
    monster: { x: 0.75, y: 0.3458 },
    treasure: { x: 0.25, y: 0.8125 },
  },
  'graveyard-gate': {
    hero: { x: 0.25, y: 0.724 },
    monster: { x: 0.7344, y: 0.3729 },
    treasure: { x: 0.8125, y: 0.7917 },
  },
  'moonlit-pumpkin-patch': {
    hero: { x: 0.2031, y: 0.599 },
    monster: { x: 0.75, y: 0.4198 },
    treasure: { x: 0.5156, y: 0.8229 },
  },
};
