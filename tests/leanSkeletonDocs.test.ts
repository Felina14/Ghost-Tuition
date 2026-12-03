// lean-skeleton P78 (Req 7.1 to 7.3, 7.9) and P75, source part (Req 4.8, 4.9): the docs say plainly what the product does not touch, no steering file
// names a removed module as present, and no source file holds a relay address, an AWS endpoint, the old relay setting or a credential.
import { existsSync, readdirSync, readFileSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';

const root = join(import.meta.dirname, '..');
const read = (p: string): string => readFileSync(join(root, p), 'utf8');
function walk(dir: string, out: string[] = []): string[] {
  if (!existsSync(join(root, dir))) return out;
  for (const name of readdirSync(join(root, dir))) {
    if (name === 'node_modules' || name === 'dist') continue;
    const rel = `${dir}/${name}`;
    if (statSync(join(root, rel)).isDirectory()) walk(rel, out);
    else out.push(rel);
  }
  return out;
}

/** README and the steering files Requirement 7.1 rewrites. */
const PLAIN_DOCS = ['README.md', '.kiro/steering/product.md', '.kiro/steering/structure.md', '.kiro/steering/tech.md'];
/** Module paths lean-skeleton removed. A steering file may still forbid importing them, but never describes one as part of the product. */
const REMOVED = ['skeleton/tracker', 'skeleton/zones', 'skeleton/author', 'skeleton/recorder', 'skeleton/voice', 'skeleton/cutout', 'tracker/', 'recorder/', 'voice/', 'zones/', 'server/', 'power/', 'convention.ts', 'airGesture', 'pushToTalk', 'talkControl', 'Nova Sonic', 'App Runner'];

describe('P78: the docs say what Ghost Tuition does not touch', () => {
  it('P78: README, product.md, structure.md and tech.md each say "no camera", "no microphone" and "no server"', () => {
    for (const p of PLAIN_DOCS) {
      const text = read(p).toLowerCase();
      for (const phrase of ['no camera', 'no microphone', 'no server']) expect(text, `${p}: ${phrase}`).toContain(phrase);
    }
  });

  it('P78: README and product.md say that photos never leave the device', () => {
    for (const p of ['README.md', '.kiro/steering/product.md']) expect(read(p).toLowerCase(), p).toContain('never leave the device');
  });

  it('P78: product.md keeps the shared sentence and drops the camera and Nova Sonic "How it works" text', () => {
    const product = read('.kiro/steering/product.md');
    expect(product).toContain('Bones shows it, you try it, code checks it, the help fades.');
    expect(product).not.toMatch(/webcam|MediaPipe Holistic|Nova Sonic/);
  });

  it('P78: no steering file names a removed module as present, and tech.md keeps the stack that stays', () => {
    const steering = readdirSync(join(root, '.kiro/steering')).filter((f) => f.endsWith('.md'));
    expect(steering.length).toBeGreaterThanOrEqual(7);
    for (const f of steering) {
      const text = read(`.kiro/steering/${f}`);
      for (const r of REMOVED) expect(text, `${f}: ${r}`).not.toContain(r);
    }
    const tech = read('.kiro/steering/tech.md');
    for (const keep of ['Vite', 'TypeScript (strict)', 'Vitest', 'fast-check', 'S3 + CloudFront', 'Amplify Hosting', 'MIT', 'Interactive Segmenter']) expect(tech, keep).toContain(keep);
    expect(tech).not.toMatch(/landmarker|20 fps|coordinate convention|relay|degrade to text-only/i);
  });

  it('P78: structure.md shows the skeleton without the camera and voice modules, and no server or power folder', () => {
    const structure = read('.kiro/steering/structure.md');
    expect(structure).toContain('skeleton/');
    expect(structure).not.toMatch(/\bserver\/|\bpower\/|tracker|recorder|voice coach/i);
  });

  it('P78: accessibility.md and correctness.md keep their kept rules and lose the camera and voice lines', () => {
    const a = read('.kiro/steering/accessibility.md');
    expect(a).toMatch(/works with the keyboard/);
    expect(a).toMatch(/caption/);
    expect(a).toMatch(/Colour is never the only signal/);
    expect(a).toMatch(/prefers-reduced-motion/);
    expect(a).toMatch(/WCAG AA/);
    expect(a).not.toMatch(/camera|Air Braille|microphone|by voice/i);
    const c = read('.kiro/steering/correctness.md');
    expect(c).toMatch(/deterministic/);
    expect(c).toMatch(/`correct`, `mistake`, `uncertain`/);
    expect(c).not.toMatch(/Tracking loss|Mirroring|Nova Sonic/i);
  });
});

describe('P75 (source part): no relay address, AWS endpoint, relay setting or credential in the sources', () => {
  const sources = [...['skeleton', 'apps', 'src'].flatMap((d) => walk(d)), 'index.html']
    // Test files may hold such text as data, to assert that it is rejected (for example a boundary test's forbidden `wss://` line).
    .filter((p) => /\.(ts|mjs|js|json|html|css)$/.test(p) && !/\.test\.ts$/.test(p));

  it('P75: scans the skeleton, both apps, src and index.html', () => {
    expect(sources.filter((p) => p.startsWith('skeleton/')).length).toBeGreaterThan(100);
    expect(sources).toContain('index.html');
    expect(sources).toContain('src/main.ts');
  });

  it('P75: no source names ws://, wss://, amazonaws.com, VITE_VOICE_RELAY_URL or a credential pattern', () => {
    const BAD = /wss?:\/\/|amazonaws\.com|VITE_VOICE_RELAY_URL|\b(AKIA|ASIA)[A-Z0-9]{16}\b|aws_secret_access_key|aws_session_token|-----BEGIN [A-Z ]*PRIVATE KEY-----/i;
    expect(sources.filter((p) => BAD.test(read(p)))).toEqual([]);
  });
});
