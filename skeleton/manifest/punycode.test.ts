import fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import { decodePunycode, hasValidALabels } from './punycode';

// The manifest's own Punycode check, so a source url gets the same verdict on every JavaScript runtime.

describe('decodePunycode (RFC 3492)', () => {
  it('decodes the reference A-labels', () => {
    // Known A-labels and their Unicode names (RFC 3492 section 7.1 and common IDNs).
    expect(decodePunycode('mnchen-3ya')).toBe('münchen');
    expect(decodePunycode('bcher-kva')).toBe('bücher');
    expect(decodePunycode('fiqs8s')).toBe('中国');
    expect(decodePunycode('egbpdaj6bu4bxfgehfvwxn')).toBe('ليهمابتكلموشعربي؟');
    expect(decodePunycode('ihqwcrb4cv8a8dqg056pqjye')).toBe('他们为什么不说中文');
  });

  it('rejects text that is not Punycode', () => {
    for (const bad of ['99999999999', 'zz!', 'a b', 'mnchen-3y']) expect(decodePunycode(bad), bad).toBeNull();
  });

  it('never throws, for any string', () => {
    fc.assert(fc.property(fc.string({ maxLength: 30 }), (s) => void decodePunycode(s)));
  });
});

describe('hasValidALabels', () => {
  it('rejects an empty or ASCII-only A-label and accepts a real one and plain labels', () => {
    expect(hasValidALabels('xn--.net')).toBe(false);
    expect(hasValidALabels('xn--abc-.org')).toBe(false); // decodes to plain ASCII
    expect(hasValidALabels('xn--mnchen-3ya.de')).toBe(true);
    expect(hasValidALabels('example.org')).toBe(true);
  });

  it('accepts every host made only of plain letters, digits and hyphens that does not use the xn-- prefix', () => {
    fc.assert(fc.property(fc.stringMatching(/^[a-z][a-z0-9-]{0,10}\.(org|com|net)$/).filter((h) => !h.startsWith('xn--')), (h) => hasValidALabels(h)));
  });
});
