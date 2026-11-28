export function checkSignManifest(
  manifest: unknown,
  recordingExists: (path: string) => boolean,
): { errors: string[]; warnings: string[] };
export function recordingResolver(lessonPath: string, root?: string): (recording: string) => boolean;
