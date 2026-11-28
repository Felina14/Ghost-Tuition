export const REDUCED_MOTION_QUERY = '(prefers-reduced-motion: reduce)';

export interface MediaQueryListLike {
  readonly matches: boolean;
  addEventListener(type: 'change', listener: (event: { readonly matches: boolean }) => void): void;
  removeEventListener(type: 'change', listener: (event: { readonly matches: boolean }) => void): void;
}

export interface MatchMediaHost {
  matchMedia?(query: string): MediaQueryListLike;
}

export interface ReducedMotionWatch {
  /** The current setting. */
  current(): boolean;
  stop(): void;
}

/**
 * Reads `prefers-reduced-motion` and reports changes (Req 10.5, 19.5, 27.3). `onChange` is called
 * only when the setting changes, never for the initial value. Without `matchMedia` the setting is
 * false and never changes.
 */
export function watchReducedMotion(host: MatchMediaHost, onChange: (reduced: boolean) => void): ReducedMotionWatch {
  const query = host.matchMedia?.(REDUCED_MOTION_QUERY);
  if (!query) return { current: () => false, stop: () => undefined };
  let value = query.matches;
  const listener = (event: { readonly matches: boolean }): void => {
    if (event.matches === value) return;
    value = event.matches;
    onChange(value);
  };
  query.addEventListener('change', listener);
  return {
    current: () => value,
    stop: () => query.removeEventListener('change', listener),
  };
}
