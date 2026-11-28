export interface RelayConfig {
  readonly port: number;
  /** Exact origins that may open a connection. Empty means nobody may. */
  readonly allowedOrigins: readonly string[];
  readonly region: string;
  readonly modelId: string;
  readonly voiceId: string;
  /** Region for Amazon Transcribe streaming. Defaults to `region`. */
  readonly transcribeRegion: string;
  /** Region for the Bedrock recap call. Defaults to `region`. */
  readonly bedrockRegion: string;
  /** Bedrock model for the recap. null means the recap is unavailable (no default is assumed). */
  readonly bedrockModelId: string | null;
}

/** Nova 2 Sonic. Text input that makes the model speak (cross-modal input) is a Nova 2 Sonic feature. */
export const DEFAULT_MODEL_ID = 'amazon.nova-2-sonic-v1:0';
/** Tiffany is a warm en-US voice available in Nova 2 Sonic. */
export const DEFAULT_VOICE_ID = 'tiffany';
/** One of the Regions where Nova 2 Sonic is generally available. */
export const DEFAULT_REGION = 'us-east-1';

const pick = (v: string | undefined, fallback: string): string => (v !== undefined && v.trim().length > 0 ? v.trim() : fallback);

export class ConfigError extends Error {}

/**
 * Reads the relay settings from environment variables. None of them is a secret: AWS access comes
 * from the default credential chain (the App Runner instance role in the cloud, the developer's own
 * profile locally), never from this config.
 */
export function loadConfig(env: Readonly<Record<string, string | undefined>>): RelayConfig {
  const port = Number(pick(env['PORT'], '8080'));
  if (!Number.isInteger(port) || port < 1 || port > 65535) throw new ConfigError('PORT must be a whole number from 1 to 65535');
  const allowedOrigins = pick(env['ALLOWED_ORIGINS'], '')
    .split(',')
    .map((o) => o.trim())
    .filter((o) => o.length > 0);
  for (const o of allowedOrigins) {
    if (!/^https?:\/\/[^\s/*]+(:\d+)?$/.test(o)) throw new ConfigError(`ALLOWED_ORIGINS entry "${o}" must look like https://example.org (no path, no wildcard)`);
  }
  const voiceId = pick(env['NOVA_SONIC_VOICE_ID'], DEFAULT_VOICE_ID);
  if (!/^[a-z][a-z0-9_-]{1,30}$/.test(voiceId)) throw new ConfigError('NOVA_SONIC_VOICE_ID must be a lowercase voice name such as "tiffany"');
  const modelId = pick(env['NOVA_SONIC_MODEL_ID'], DEFAULT_MODEL_ID);
  if (!/^[A-Za-z0-9.:_-]+$/.test(modelId)) throw new ConfigError('NOVA_SONIC_MODEL_ID has characters a model id cannot have');
  const region = pick(env['AWS_REGION'], DEFAULT_REGION);
  if (!/^[a-z]{2}(-[a-z]+)+-\d$/.test(region)) throw new ConfigError('AWS_REGION must look like us-east-1');
  const regionRe = /^[a-z]{2}(-[a-z]+)+-\d$/;
  const transcribeRegion = pick(env['TRANSCRIBE_REGION'], region);
  if (!regionRe.test(transcribeRegion)) throw new ConfigError('TRANSCRIBE_REGION must look like us-east-1');
  const bedrockRegion = pick(env['BEDROCK_REGION'], region);
  if (!regionRe.test(bedrockRegion)) throw new ConfigError('BEDROCK_REGION must look like us-east-1');
  const rawBedrock = pick(env['BEDROCK_MODEL_ID'], '');
  if (rawBedrock !== '' && !/^[A-Za-z0-9.:/_-]+$/.test(rawBedrock)) throw new ConfigError('BEDROCK_MODEL_ID has characters a model id or inference profile id cannot have');
  const bedrockModelId = rawBedrock === '' ? null : rawBedrock;
  return { port, allowedOrigins, region, modelId, voiceId, transcribeRegion, bedrockRegion, bedrockModelId };
}

/** Exact match against the allow-list. A request without an Origin header (not a browser) is refused. */
export function isOriginAllowed(origin: string | undefined, allowed: readonly string[]): boolean {
  return origin !== undefined && allowed.includes(origin);
}
