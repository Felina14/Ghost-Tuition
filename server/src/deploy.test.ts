import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join, relative } from 'node:path';
import { describe, expect, it } from 'vitest';
import { DEFAULT_MODEL_ID, DEFAULT_REGION } from './config';

const root = new URL('..', import.meta.url).pathname;
const SKIP = new Set(['node_modules', 'dist', 'package-lock.json']);

function files(dir: string, out: string[] = []): string[] {
  for (const name of readdirSync(dir)) {
    if (SKIP.has(name)) continue;
    const p = join(dir, name);
    if (statSync(p).isDirectory()) files(p, out);
    else out.push(p);
  }
  return out;
}
const read = (p: string): string => readFileSync(p, 'utf8');

describe('deployment files hold no credentials', () => {
  const all = files(root).filter((f) => !f.endsWith('.test.ts'));
  it('has the expected deployment files', () => {
    const names = all.map((f) => relative(root, f)).sort();
    for (const n of ['Dockerfile', 'README.md', 'example.env', 'iam/relay-instance-policy.json', 'iam/relay-instance-trust-policy.json']) expect(names, n).toContain(n);
  });
  it('no file in /server contains an AWS access key id, a secret key or a session token', () => {
    for (const f of all) {
      const text = read(f);
      expect(text, f).not.toMatch(/\b(AKIA|ASIA)[A-Z0-9]{16}\b/);
      expect(text, f).not.toMatch(/aws_secret_access_key|aws_session_token|AWS_SECRET_ACCESS_KEY\s*=|AWS_ACCESS_KEY_ID\s*=|AWS_SESSION_TOKEN\s*=/i);
      expect(text, f).not.toMatch(/-----BEGIN [A-Z ]*PRIVATE KEY-----/);
    }
  });
  it('the example env file and the Dockerfile set no AWS key variables', () => {
    for (const f of ['example.env', 'Dockerfile']) {
      const lines = read(join(root, f)).split('\n').filter((l) => !l.trim().startsWith('#'));
      expect(lines.join('\n'), f).not.toMatch(/AWS_(ACCESS|SECRET|SESSION)/);
    }
  });
  it('the source code never reads an access key from the environment', () => {
    for (const f of all.filter((x) => x.includes('/src/'))) expect(read(f), f).not.toMatch(/AWS_(ACCESS_KEY_ID|SECRET_ACCESS_KEY|SESSION_TOKEN)/);
  });
});

describe('IAM policy is least privilege', () => {
  const policy = JSON.parse(read(join(root, 'iam/relay-instance-policy.json'))) as { Statement: { Effect: string; Action: string | string[]; Resource: string | string[] }[] };
  it('allows one action on one model ARN with no wildcard', () => {
    expect(policy.Statement).toHaveLength(1);
    const s = policy.Statement[0]!;
    expect(s.Effect).toBe('Allow');
    expect(s.Action).toBe('bedrock:InvokeModel');
    expect(s.Resource).toBe(`arn:aws:bedrock:${DEFAULT_REGION}::foundation-model/${DEFAULT_MODEL_ID}`);
    expect(JSON.stringify(policy)).not.toContain('*');
  });
  it('the trust policy lets only App Runner tasks assume the role', () => {
    const trust = JSON.parse(read(join(root, 'iam/relay-instance-trust-policy.json'))) as { Statement: { Principal: { Service: string }; Action: string }[] };
    expect(trust.Statement).toHaveLength(1);
    expect(trust.Statement[0]).toMatchObject({ Principal: { Service: 'tasks.apprunner.amazonaws.com' }, Action: 'sts:AssumeRole' });
  });
});

describe('the relay imports nothing from /skeleton except types', () => {
  it('every import from ../../skeleton is `import type`', () => {
    for (const f of files(join(root, 'src')).filter((x) => x.endsWith('.ts') && !x.endsWith('.test.ts'))) {
      const lines = read(f).split('\n').filter((l) => /from '\.\.\/\.\.\/skeleton/.test(l) || /require\(.*skeleton/.test(l));
      for (const l of lines) expect(l, `${f}: ${l}`).toMatch(/^import type /);
      expect(read(f), f).not.toMatch(/from '\.\.\/\.\.\/skeleton\/(?!voice\/events')/);
    }
  });
});
