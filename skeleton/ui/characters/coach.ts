import { getCoachSkin } from '../../coach/skins';
import { DEFAULT_COACH } from '../../manifest/validate';
import type { CoachExpression, CoachSkinId } from '../../types/coach';
import { bonesSvg } from './bones';
import { toExpression } from './expression';
import { ghostSvg } from './ghost';

export interface CoachCharacterOptions {
  /** The Coach_Expression from the latest coach event. Absent: `friendly`. */
  readonly expression?: CoachExpression;
  readonly size: number;
  readonly reducedMotion?: boolean;
  readonly waving?: boolean;
  readonly label?: string;
}

export interface CoachCharacter {
  readonly element: SVGSVGElement;
  /** The coach's display name from the skin lookup: "Bones" or "Ghost". */
  readonly name: string;
}

/**
 * The SVG character and the name for a coach skin. The speech bubble, the paused overlay, the recap and the panel
 * title all call this, so a ghost App never shows Bones or says "Bones" (Req 8.3). `coach` is the manifest value,
 * `undefined` meaning the default.
 */
export function coachCharacter(doc: Document, coach: CoachSkinId | undefined, opts: CoachCharacterOptions): CoachCharacter {
  const id = coach ?? DEFAULT_COACH;
  const skin = getCoachSkin(id);
  const expression = toExpression(opts.expression ?? 'friendly');
  const base = { expression, size: opts.size, ...(opts.reducedMotion !== undefined ? { reducedMotion: opts.reducedMotion } : {}), ...(opts.label !== undefined ? { label: opts.label } : {}) };
  const element = id === 'ghost' ? ghostSvg(doc, base) : bonesSvg(doc, { ...base, ...(opts.waving !== undefined ? { waving: opts.waving } : {}) });
  return { element, name: skin.displayName };
}

/** The title of the left panel: "Bones shows you" for Bones, "<name> shows you" for another coach (Req 9.3). */
export function demoPanelTitle(coachName: string): string {
  return `${coachName} shows you`;
}
