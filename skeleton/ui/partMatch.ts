// Which shapes of an illustration, or rows of a readout, a Mistake_Event points at. The match is exact on the `part` text (ignoring case and the spaces at the
// ends), never a guess: "left index" does not match "left index finger". Pure, and it never throws. Generic: it names no App.

/** Anything with an id and the `part` text it stands for. */
export interface PartRef {
  readonly id: string;
  readonly part: string;
}

const norm = (s: string): string => s.trim().toLowerCase();

/** The ids of the parts whose `part` equals `bodyPart`, in the order given. No match, or a `bodyPart` that is not text, gives none. */
export function highlightFor(bodyPart: unknown, parts: readonly PartRef[]): string[] {
  if (typeof bodyPart !== 'string') return [];
  const wanted = norm(bodyPart);
  if (wanted.length === 0) return [];
  return parts.filter((p) => typeof p.part === 'string' && norm(p.part) === wanted).map((p) => p.id);
}
