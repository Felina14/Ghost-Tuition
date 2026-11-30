import { requiredParts } from '../tracker/confidence';
import type { RequiredPartName, Side } from '../types/frame';
import type { Item, LessonManifest } from '../types/lesson';

/**
 * The Required_Parts while an item is being practised: the shoulders or head the App declares, plus the hands this item needs (`item.requiredHands`, else the
 * manifest's `requiredHands`, else both), plus the pen hand of an App with the `air` input. An item without a list of its own gives exactly the same parts as
 * `requiredParts` does for the manifest. Pure.
 */
export function requiredPartsForItem(manifest: Pick<LessonManifest, 'landmarkers' | 'requiredHands' | 'normalisation'>, item: Pick<Item, 'requiredHands'> | null | undefined, penHand?: Side): readonly RequiredPartName[] {
  return requiredParts(manifest.landmarkers, item?.requiredHands ?? manifest.requiredHands, manifest.normalisation ?? 'body', penHand);
}
