// The examples switch: examples (apps that live in `examples/`) are read, loaded and listed only when the page URL asks for them with `?examples=1`.
// Pure and total. It names no example.
import { EXAMPLES_FLAG_PARAM, EXAMPLES_FLAG_VALUE } from '../constants';

/** True only when the query string has the parameter `examples` with the value `1`. The leading `?` is optional. Any other query, value or text is off. */
export function examplesEnabled(search: string): boolean {
  try {
    return new URLSearchParams(search).get(EXAMPLES_FLAG_PARAM) === EXAMPLES_FLAG_VALUE;
  } catch {
    return false;
  }
}
