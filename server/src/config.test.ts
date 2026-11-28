import { describe, expect, it } from 'vitest';
import { ConfigError, DEFAULT_MODEL_ID, DEFAULT_REGION, DEFAULT_VOICE_ID, isOriginAllowed, loadConfig } from './config';

describe('loadConfig', () => {
  it('has safe defaults: the documented Nova 2 Sonic model, an allowed Region, and no allowed origins', () => {
    expect(loadConfig({})).toEqual({
      port: 8080, allowedOrigins: [], region: DEFAULT_REGION, modelId: DEFAULT_MODEL_ID, voiceId: DEFAULT_VOICE_ID,
      transcribeRegion: DEFAULT_REGION, bedrockRegion: DEFAULT_REGION, bedrockModelId: null,
    });
    expect(DEFAULT_MODEL_ID).toBe('amazon.nova-2-sonic-v1:0');
  });
  it('reads values from the environment', () => {
    const c = loadConfig({ PORT: '9000', ALLOWED_ORIGINS: 'https://a.example.org, http://localhost:5173', AWS_REGION: 'eu-north-1', NOVA_SONIC_MODEL_ID: 'amazon.nova-2-sonic-v1:0', NOVA_SONIC_VOICE_ID: 'matthew' });
    expect(c).toMatchObject({ port: 9000, allowedOrigins: ['https://a.example.org', 'http://localhost:5173'], region: 'eu-north-1', voiceId: 'matthew' });
  });
  it('rejects bad values with a clear error', () => {
    for (const env of [{ PORT: 'abc' }, { PORT: '70000' }, { ALLOWED_ORIGINS: '*' }, { ALLOWED_ORIGINS: 'https://a.example.org/path' }, { ALLOWED_ORIGINS: 'a.example.org' }, { NOVA_SONIC_VOICE_ID: 'Bad Voice!' }, { AWS_REGION: 'moon' }, { NOVA_SONIC_MODEL_ID: 'a b' }, { TRANSCRIBE_REGION: 'moon' }, { BEDROCK_REGION: 'moon' }, { BEDROCK_MODEL_ID: 'a b' }]) {
      expect(() => loadConfig(env), JSON.stringify(env)).toThrow(ConfigError);
    }
  });
  it('holds no secret setting: it has no field for an access key', () => {
    expect(Object.keys(loadConfig({}))).toEqual(['port', 'allowedOrigins', 'region', 'modelId', 'voiceId', 'transcribeRegion', 'bedrockRegion', 'bedrockModelId']);
  });
  it('Transcribe and Bedrock Regions fall back to AWS_REGION and can be set separately', () => {
    expect(loadConfig({ AWS_REGION: 'eu-north-1' })).toMatchObject({ transcribeRegion: 'eu-north-1', bedrockRegion: 'eu-north-1' });
    expect(loadConfig({ TRANSCRIBE_REGION: 'us-west-2', BEDROCK_REGION: 'us-east-2' })).toMatchObject({ transcribeRegion: 'us-west-2', bedrockRegion: 'us-east-2', region: DEFAULT_REGION });
  });
  it('BEDROCK_MODEL_ID is optional and accepts model and inference profile ids', () => {
    expect(loadConfig({ BEDROCK_MODEL_ID: '  ' }).bedrockModelId).toBeNull();
    expect(loadConfig({ BEDROCK_MODEL_ID: 'us.amazon.nova-lite-v1:0' }).bedrockModelId).toBe('us.amazon.nova-lite-v1:0');
    expect(loadConfig({ BEDROCK_MODEL_ID: 'arn:aws:bedrock:us-east-1:1:inference-profile/x' }).bedrockModelId).toContain('inference-profile');
  });
});

describe('Origin allow-list', () => {
  const allowed = ['https://bones.example.org', 'http://localhost:5173'];
  it('accepts an exact match only', () => {
    expect(isOriginAllowed('https://bones.example.org', allowed)).toBe(true);
    for (const o of ['https://bones.example.org.evil.test', 'http://bones.example.org', 'https://evil.test', 'null', '', undefined]) expect(isOriginAllowed(o, allowed), String(o)).toBe(false);
  });
  it('an empty allow-list refuses everyone', () => {
    expect(isOriginAllowed('https://bones.example.org', [])).toBe(false);
  });
});
