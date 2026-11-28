export interface ManifestError {
  /** Field path such as `items[2].recording`. The empty string is the document root. */
  readonly path: string;
  readonly message: string;
}

export const LANDMARKER_NAMES = ['pose', 'hands', 'face'] as const;
export const MODE_NAMES = ['body', 'hand'] as const;

const show = (v: unknown): string => {
  try {
    return JSON.stringify(v) ?? String(v);
  } catch {
    return String(v);
  }
};

/**
 * Validates the Declared_Landmarkers list and the Normalisation_Mode together (Req 15.7 to 15.11).
 * Shared by the manifest parser and by Author Mode when no App is selected (Req 24.3).
 * `landmarkers` and `normalisation` are the raw values; paths are `landmarkers` and `normalisation`.
 */
export function validateLandmarkerMode(landmarkers: unknown, normalisation: unknown): ManifestError[] {
  const errors: ManifestError[] = [];
  let names: string[] | null = null;
  if (landmarkers === undefined || (Array.isArray(landmarkers) && landmarkers.length === 0)) {
    errors.push({ path: 'landmarkers', message: 'landmarkers is required and must list at least one of pose, hands, face' });
  } else if (!Array.isArray(landmarkers)) {
    errors.push({ path: 'landmarkers', message: 'landmarkers must be a list of pose, hands, face' });
  } else {
    names = [];
    landmarkers.forEach((name: unknown, i) => {
      if (typeof name === 'string' && (LANDMARKER_NAMES as readonly string[]).includes(name)) names?.push(name);
      else errors.push({ path: `landmarkers[${i}]`, message: `Unknown landmarker ${show(name)}. Use pose, hands or face` });
    });
  }

  const modeOk = normalisation === 'body' || normalisation === 'hand';
  if (!modeOk) {
    errors.push({
      path: 'normalisation',
      message: normalisation === undefined ? 'normalisation is required and must be "body" or "hand"' : `Invalid normalisation ${show(normalisation)}. Use "body" or "hand"`,
    });
  } else if (names) {
    if (normalisation === 'hand' && !names.includes('hands')) {
      errors.push({ path: 'normalisation', message: 'Mode "hand" requires the `hands` landmarker' });
    }
    if (normalisation === 'body' && !names.includes('pose')) {
      errors.push({ path: 'normalisation', message: 'Mode "body" requires the `pose` landmarker' });
    }
  }
  return errors;
}
