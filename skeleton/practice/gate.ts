import { PRACTICE_QUERY } from '../constants';

/**
 * Practice-test mode is on only when the App's manifest allows it (`practiceTest` is exactly `true`) AND the page address has the
 * query `test=1` exactly (Req 21.1). Anything else is off: `test=0`, `test=`, `Test=1`, `x=test=1`. Pure.
 * `search` is the part of the address after the host, with or without the leading `?`.
 */
export function practiceEnabled(manifest: { readonly practiceTest?: boolean }, search: string): boolean {
  if (manifest.practiceTest !== true) return false;
  const [key, value] = PRACTICE_QUERY.split('=') as [string, string];
  return new URLSearchParams(search).get(key) === value;
}
