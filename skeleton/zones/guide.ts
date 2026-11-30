// The zone guide model (task 17.2): pure maths and text, no DOM. A manifest lists its bands in camera-image order, the image's left first.
// The learner sees a mirrored preview, so a band is drawn at the mirror of its raw range. The raw index and label never change.
import { displayBand } from '../tracker/convention';
import type { ZoneGuideSpec } from '../types/lesson';

export interface ZoneBandView {
  /** Position in the manifest list, which is the position in the camera image counted from the image's left. Mirroring never changes it. */
  readonly index: number;
  readonly label: string;
  /** Where the band is in the camera image, as fractions of its width: `[index / n, (index + 1) / n]`. */
  readonly raw: readonly [number, number];
  /** Where the band is drawn: the same as `raw`, or its mirror image when the preview is mirrored (`displayBand`, the one flip). */
  readonly drawn: readonly [number, number];
}

export interface ZoneGuideView {
  readonly bands: readonly ZoneBandView[];
  /** `at` is the fraction of the way down from the top of the image. Mirroring left and right never moves it. */
  readonly line?: { readonly at: number; readonly label: string };
  /** The part of the frame height the bands cover, as fractions from the top: the whole height unless the manifest gives `from` and `to`. */
  readonly range: { readonly from: number; readonly to: number };
}

/** Builds what to draw for `zones`. `mirrored` is true when the preview is flipped left to right. */
export function zoneGuide(zones: ZoneGuideSpec, mirrored: boolean): ZoneGuideView {
  const n = zones.bands.length;
  const bands = zones.bands.map((label, index): ZoneBandView => {
    const lo = index / n;
    const hi = (index + 1) / n;
    return { index, label, raw: [lo, hi], drawn: displayBand(index, n, mirrored) };
  });
  return { bands, range: { from: zones.from ?? 0, to: zones.to ?? 1 }, ...(zones.line ? { line: { at: zones.line.at, label: zones.line.label } } : {}) };
}

/** "half way down" for a line at 0.5, otherwise "N percent down" with N rounded to a whole number. */
export function describeDepth(at: number): string {
  return at === 0.5 ? 'half way down' : `${Math.round(at * 100)} percent down`;
}

/** The text for assistive technology: "Zone 1 of 3: Ones. Zone 2 of 3: Tens. Line: Beam, half way down." Zones are named in manifest order. */
export function describeZones(zones: ZoneGuideSpec): string {
  const n = zones.bands.length;
  const parts = zones.bands.map((label, i) => `Zone ${i + 1} of ${n}: ${label}.`);
  if (zones.line) parts.push(`Line: ${zones.line.label}, ${describeDepth(zones.line.at)}.`);
  return parts.join(' ');
}
