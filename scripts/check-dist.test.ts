// lean-skeleton P75, build part (Req 4.5, 4.9): the build output check. `npm run build` runs it on the real dist/ after `vite build`; here it is tested
// on synthetic output, and on the real dist/ too when a build has left one.
import { existsSync } from 'node:fs';
import { join } from 'node:path';
import fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import { checkDist, checkOutput } from './check-dist.mjs';

const dist = join(import.meta.dirname, '..', 'dist');
// Built from pieces, so this file itself never holds a credential-shaped string (the workspace credential scan reads it). None is a real key.
const BAD = ['ws://localhost:8080', 'wss://relay.example', 'https://bedrock-runtime.us-east-1.amazonaws.com', 'VITE_VOICE_RELAY_URL', 'AK' + 'IA' + 'X'.repeat(16), 'aws_secret' + '_access_key', '-----BEGIN RSA PRI' + 'VATE KEY-----'];

describe('P75 (build part): the build output holds no relay, AWS endpoint, relay setting, credential or server file', () => {
  it('P75: any file with one forbidden text in it is reported, with its path; plain text is not', () => {
    const plain = fc.string({ maxLength: 60 }).filter((t) => checkOutput([{ path: 'a.js', text: t }]).length === 0);
    fc.assert(
      fc.property(plain, plain, fc.constantFrom(...BAD), fc.boolean(), (before, after, bad, place) => {
        const files = [{ path: 'assets/ok.js', text: before + after }, { path: 'assets/x.js', text: place ? `${before} ${bad} ${after}` : before + after }];
        const problems = checkOutput(files);
        if (place) expect(problems.length === 1 && problems[0]!.startsWith('assets/x.js')).toBe(true);
        else expect(problems).toEqual([]);
      }),
    );
  });

  it('P75: a server file in the output is reported', () => {
    for (const path of ['server/index.js', 'relay.mjs', 'Dockerfile', 'keys/site.pem']) expect(checkOutput([{ path, text: '' }]), path).toHaveLength(1);
    expect(checkOutput([{ path: 'assets/index-abc.js', text: 'const a = 1;' }, { path: 'index.html', text: '<p>hi</p>' }])).toEqual([]);
  });

  it('P75: the real dist/, when a build has left one, passes and has files', () => {
    if (!existsSync(dist)) return; // `npm run build` runs the same check on the output it makes
    const r = checkDist(dist);
    expect(r.problems).toEqual([]);
    expect(r.files).toBeGreaterThan(0);
    expect(r.bytes).toBeGreaterThan(0);
  });
});
