import { randomUUID } from 'node:crypto';
import { createServer } from 'node:http';
import { WebSocketServer, type WebSocket } from 'ws';
import type { RelayMessage } from '../../skeleton/voice/events';
import { isOriginAllowed, loadConfig } from './config';
import { createConnection, createStreamGate, type Logger } from './connection';
import { HEARTBEAT_MS, MAX_CONCURRENT_RECAPS, MAX_CONCURRENT_SONIC_STREAMS, MAX_CONCURRENT_TRANSCRIBE_STREAMS, MAX_CONNECTIONS, SHUTDOWN_GRACE_MS, WS_MAX_PAYLOAD_BYTES } from './limits';
import { createBedrockSonicClient } from './sonic';
import { createAwsBedrockClient } from './recap';
import { createAwsTranscribeClient, languageUnsupportedInRegion } from './transcribe';

// The relay service. It is the only place AWS access exists. Credentials come from the SDK's default
// chain (the App Runner instance role in the cloud, the developer's own profile locally). Nothing
// here reads, stores or sends an access key.

const config = loadConfig(process.env);
const sonic = createBedrockSonicClient({ region: config.region, modelId: config.modelId, voiceId: config.voiceId });
const gate = createStreamGate(MAX_CONCURRENT_SONIC_STREAMS);
const transcribe = createAwsTranscribeClient({ region: config.transcribeRegion });
const transcribeGate = createStreamGate(MAX_CONCURRENT_TRANSCRIBE_STREAMS);
/** Without BEDROCK_MODEL_ID there is no recap client: the plain recap still works in the browser. */
const bedrock = config.bedrockModelId === null ? undefined : createAwsBedrockClient({ region: config.bedrockRegion, modelId: config.bedrockModelId });
const recapGate = createStreamGate(MAX_CONCURRENT_RECAPS);

/** JSON lines with primitive fields only. */
const log: Logger = { info: (fields) => console.log(JSON.stringify({ t: new Date().toISOString(), ...fields })) };

const http = createServer((req, res) => {
  if (req.url === '/health') {
    res.writeHead(200, { 'content-type': 'text/plain' }).end('ok');
    return;
  }
  res.writeHead(404).end();
});

const wss = new WebSocketServer({ noServer: true, maxPayload: WS_MAX_PAYLOAD_BYTES });
let open = 0;

http.on('upgrade', (req, socket, head) => {
  // Origin allow-list, then the connection cap. Both refuse before any WebSocket exists.
  if (!isOriginAllowed(req.headers.origin, config.allowedOrigins)) {
    log.info({ event: 'refused', why: 'origin' });
    socket.write('HTTP/1.1 403 Forbidden\r\nConnection: close\r\n\r\n');
    socket.destroy();
    return;
  }
  if (open >= MAX_CONNECTIONS) {
    log.info({ event: 'refused', why: 'capacity' });
    socket.write('HTTP/1.1 503 Service Unavailable\r\nConnection: close\r\n\r\n');
    socket.destroy();
    return;
  }
  wss.handleUpgrade(req, socket, head, (ws) => wss.emit('connection', ws));
});

wss.on('connection', (ws: WebSocket) => {
  open++;
  let alive = true;
  const conn = createConnection({
    send: (m: RelayMessage) => {
      if (ws.readyState === ws.OPEN) ws.send(JSON.stringify(m));
    },
    close: (code, reason) => ws.close(code, reason),
    sonic,
    gate,
    transcribe,
    transcribeGate,
    transcribeRegion: config.transcribeRegion,
    ...(bedrock ? { bedrock } : {}),
    recapGate,
    timers: { setTimeout: (fn, ms) => setTimeout(fn, ms), clearTimeout: (h) => clearTimeout(h as NodeJS.Timeout) },
    now: () => Date.now(),
    log,
    newId: randomUUID,
  });
  ws.on('message', (data, isBinary) => {
    alive = true;
    if (isBinary) conn.onBinary();
    else conn.onMessage(data.toString('utf8'));
  });
  ws.on('pong', () => void (alive = true));
  const heartbeat = setInterval(() => {
    if (!alive) return ws.terminate();
    alive = false;
    ws.ping();
  }, HEARTBEAT_MS);
  ws.on('close', () => {
    clearInterval(heartbeat);
    open--;
    conn.onClose();
  });
  ws.on('error', () => ws.terminate());
});

if (languageUnsupportedInRegion('ta-IN', config.transcribeRegion)) log.info({ event: 'warning', why: 'transcribe_no_tamil_region', region: config.transcribeRegion });

http.listen(config.port, () => log.info({ event: 'listening', port: config.port, origins: config.allowedOrigins.length, model: config.modelId, region: config.region }));

function shutdown(): void {
  log.info({ event: 'shutdown' });
  for (const client of wss.clients) client.close(1001, 'service restarting');
  http.close();
  setTimeout(() => process.exit(0), SHUTDOWN_GRACE_MS).unref();
}
process.on('SIGTERM', shutdown);
process.on('SIGINT', shutdown);
