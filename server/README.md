# Ghost Tuition voice relay

A small Node WebSocket service between the Ghost Tuition browser app and Amazon Nova Sonic. It is the only place AWS access exists. The browser sends structured events (`lesson-start`, `mistake`, `success`, `question`) and push-to-talk audio. The relay phrases a spoken reply from the event's own fields and streams captions and speech back. It decides nothing about whether a move was right.

The message types are defined once, as types only, in `skeleton/voice/events.ts`. The relay imports them with `import type`, so nothing from `/skeleton` is in the bundle. Each side validates incoming messages with its own code.

## How a turn works

- Each spoken turn uses its own short Nova 2 Sonic stream: session start, the fixed system prompt, one user text turn, then the streamed reply. The stream is closed when the reply ends, so the 8-minute connection limit never applies and no stream idles. (Text input that makes the model speak is a Nova 2 Sonic feature, so the default model is `amazon.nova-2-sonic-v1:0`.)
- `ack` is sent as soon as an event is accepted, before Sonic has said anything.
- Push-to-talk audio goes to a listen-only stream. The relay returns the transcript as `user_transcript` and closes the stream. Sonic's own reply to that audio is never forwarded.
- A Sonic failure is sent to the browser as `unavailable` with a generic reason (`voice_not_permitted`, `voice_busy`, `voice_timeout`, `voice_unavailable`) and a `retryable` flag. No SDK text and no AWS values leave the relay. The browser then switches to text-only captions.
- Captions are cumulative: each `caption` message carries the whole caption so far for that `utteranceId`, and `final: true` marks the finished text.
- Logs hold event types and ids only. Question text and audio are never logged.

## Settings

All settings are environment variables. None is a secret. See `example.env`.

| Variable | Default | Meaning |
|---|---|---|
| `PORT` | `8080` | Listening port. |
| `ALLOWED_ORIGINS` | none | Exact browser origins that may connect, comma separated. With none set, every connection is refused. |
| `AWS_REGION` | `us-east-1` | A Region where Nova 2 Sonic is available (`us-east-1`, `us-west-2`, `ap-northeast-1`, `eu-north-1`). |
| `NOVA_SONIC_MODEL_ID` | `amazon.nova-2-sonic-v1:0` | Model id. |
| `NOVA_SONIC_VOICE_ID` | `tiffany` | Voice name. |
| `TRANSCRIBE_REGION` | `AWS_REGION` | Region for Amazon Transcribe streaming (spoken answers). `ta-IN` is not offered in `af-south-1`, `ap-northeast-1`, `ap-southeast-5`, `ap-southeast-7` and `cn-northwest-1`; the relay logs a warning at start-up if you pick one. |
| `BEDROCK_REGION` | `AWS_REGION` | Region for the creative recap. |
| `BEDROCK_MODEL_ID` | none | Bedrock model or inference profile for the creative recap. Without it the recap is unavailable and the browser keeps its plain recap. |

The limits (message size, field length, event rate, session length, connection cap, stream cap and the timeouts) are named constants with comments in `src/limits.ts`.

## AWS credentials

There are no static AWS keys anywhere in this directory, in `example.env` or in the image.

- In the cloud: the App Runner **instance role** supplies credentials through the AWS SDK's default chain.
- On a developer machine: run the relay in a shell where your own AWS profile is active (for example `AWS_PROFILE=my-profile npm start`). Do not write keys to files.

## IAM (least privilege)

`iam/relay-instance-policy.json` allows one action on one model and nothing else:

- Action `bedrock:InvokeModel`. AWS documents this as the permission that `InvokeModelWithBidirectionalStream` requires.
- Resource `arn:aws:bedrock:<region>::foundation-model/amazon.nova-2-sonic-v1:0`. Change the Region to match `AWS_REGION`. No wildcards.

`iam/relay-instance-trust-policy.json` lets App Runner assume the role (`tasks.apprunner.amazonaws.com`). Review both before creating anything. If the first real run is refused with an access error, check the model access setting in Amazon Bedrock for your account and Region, then confirm the action list against the current AWS documentation. Do not widen the resource.

Two more policy documents cover the optional features. Attach them to the same role only if you use the feature:

- `iam/relay-transcribe-policy.json`: `transcribe:StartStreamTranscription` for spoken answers (the action has no resource type, so the resource is `*`).
- A `recap_speak` message asks the relay to read the recap text aloud (cut to 400 characters) through the same Sonic turn queue as a voice event, once per connection. A failed reading is an `unavailable` message with `scope: "recap"` and the request id, so the coach's voice stays on. It needs no IAM change.
- `iam/relay-bedrock-recap-policy.json`: `bedrock:InvokeModel` on the suggested recap model. It is written for the `us.amazon.nova-2-lite-v1:0` inference profile: replace `ACCOUNT_ID`, and confirm the destination Regions of the profile in the current AWS documentation before use, because an inference profile can route to any Region listed for it. If you pick another `BEDROCK_MODEL_ID`, change the resources to match. Nothing here creates anything in AWS.

## Run it locally

```
cd server
npm install
npm run build
ALLOWED_ORIGINS=http://localhost:5173 AWS_REGION=us-east-1 npm start
```

Then set `VITE_VOICE_RELAY_URL=ws://localhost:8080` for the browser app. `GET /health` returns `ok` for health checks.

## Container and App Runner notes

Build from the repository root, because the image needs the shared type file:

```
docker build -f server/Dockerfile -t bones-relay .
```

When the service is created (this repository does not create it):

- Source: the container image. Port `8080`.
- Instance role: the role from `iam/`, not access keys.
- Health check: HTTP, path `/health`.
- Environment variables: `ALLOWED_ORIGINS` (the CloudFront or Amplify origin of the frontend, `https://...`), `AWS_REGION`, optionally the model and voice.
- Concurrency and scaling: each connection can open at most one stream at a time, and the relay keeps at most 15 streams open (the Nova 2 Sonic quota is 20 per account and Region). Set the maximum instance count with that in mind.
- The relay is public and has no user accounts, so it protects the AWS bill with the origin allow-list, message size and rate limits, a connection cap and a 30 minute session limit.

Nothing here has been deployed. Deploying needs explicit approval.

## Tests

`npm test` runs the relay tests with a fake Sonic client: no AWS access, no network. The Bedrock adapter in `src/sonic.ts` is covered for event construction, output parsing and error mapping. Its live behaviour is checked by hand against Nova Sonic (task 22.10).
