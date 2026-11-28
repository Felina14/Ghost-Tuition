import { describe, expect, it } from 'vitest';
import { audioInput, audioStart, contentEnd, createOutputParser, mapSonicError, promptEnd, promptStart, sessionEnd, sessionStart, textBlock } from './sonic';

const ev = (name: string, body: Record<string, unknown>): string => JSON.stringify({ event: { [name]: body } });
const start = (contentId: string, type: string, role: string, stage?: string): string =>
  ev('contentStart', { contentId, type, role, ...(stage ? { additionalModelFields: JSON.stringify({ generationStage: stage }) } : {}) });
const text = (contentId: string, content: string): string => ev('textOutput', { contentId, content });
const end = (contentId: string, type = 'TEXT'): string => ev('contentEnd', { contentId, type, stopReason: 'END_TURN' });

describe('input events follow the documented Nova Sonic shapes', () => {
  it('session and prompt start', () => {
    expect(sessionStart()).toEqual({ event: { sessionStart: { inferenceConfiguration: { maxTokens: 1024, topP: 0.9, temperature: 0.7 } } } });
    expect(promptStart({ promptName: 'p', voiceId: 'tiffany' })).toEqual({
      event: {
        promptStart: {
          promptName: 'p',
          textOutputConfiguration: { mediaType: 'text/plain' },
          audioOutputConfiguration: { mediaType: 'audio/lpcm', sampleRateHertz: 24000, sampleSizeBits: 16, channelCount: 1, voiceId: 'tiffany', encoding: 'base64', audioType: 'SPEECH' },
        },
      },
    });
  });
  it('a text block is contentStart, textInput and contentEnd with one content name, interactive only for the user turn', () => {
    const sys = textBlock('p', 'SYSTEM', 'be kind', false);
    const user = textBlock('p', 'USER', 'hello', true);
    for (const b of [sys, user]) {
      const names = b.map((e) => Object.values((e as { event: Record<string, { contentName: string }> }).event)[0]?.contentName);
      expect(new Set(names).size).toBe(1);
      expect(b.map((e) => Object.keys((e as { event: object }).event)[0])).toEqual(['contentStart', 'textInput', 'contentEnd']);
    }
    expect((sys[0] as { event: { contentStart: Record<string, unknown> } }).event.contentStart).toMatchObject({ type: 'TEXT', role: 'SYSTEM', interactive: false });
    expect((user[0] as { event: { contentStart: Record<string, unknown> } }).event.contentStart).toMatchObject({ type: 'TEXT', role: 'USER', interactive: true });
    expect((user[1] as { event: { textInput: { content: string } } }).event.textInput.content).toBe('hello');
    expect(new Set([...sys, ...user].map((e) => JSON.stringify(e)).filter((s) => s.includes('contentName')).map((s) => (JSON.parse(s) as { event: Record<string, { contentName: string }> }).event).map((e) => Object.values(e)[0]?.contentName)).size).toBe(2);
  });
  it('audio input uses 16 kHz mono PCM and the closing events reference the prompt', () => {
    expect(audioStart('p', 'a')).toMatchObject({ event: { contentStart: { type: 'AUDIO', role: 'USER', interactive: true, audioInputConfiguration: { sampleRateHertz: 16000, sampleSizeBits: 16, channelCount: 1, encoding: 'base64' } } } });
    expect(audioInput('p', 'a', 'QUJD')).toEqual({ event: { audioInput: { promptName: 'p', contentName: 'a', content: 'QUJD' } } });
    expect(contentEnd('p', 'a')).toEqual({ event: { contentEnd: { promptName: 'p', contentName: 'a' } } });
    expect(promptEnd('p')).toEqual({ event: { promptEnd: { promptName: 'p' } } });
    expect(sessionEnd()).toEqual({ event: { sessionEnd: {} } });
  });
});

describe('output parser', () => {
  function run(lines: string[]) {
    const out = { captions: [] as { text: string; final: boolean }[], audio: [] as string[], transcripts: [] as string[], ends: 0 };
    const p = createOutputParser({
      onCaption: (t, f) => void out.captions.push({ text: t, final: f }),
      onAudio: (a) => void out.audio.push(a),
      onTranscript: (t) => void out.transcripts.push(t),
      onTurnEnd: () => void out.ends++,
    });
    for (const l of lines) p.feed(l);
    return out;
  }

  it('speculative text grows the caption, audio is passed on, the final text replaces it, and completionEnd ends the turn', () => {
    const out = run([
      ev('completionStart', { completionId: 'c' }),
      start('t1', 'TEXT', 'ASSISTANT', 'SPECULATIVE'),
      text('t1', 'Nice work.'),
      text('t1', 'Try the next one.'),
      end('t1'),
      start('a1', 'AUDIO', 'ASSISTANT'),
      ev('audioOutput', { contentId: 'a1', content: 'AAAA' }),
      ev('audioOutput', { contentId: 'a1', content: 'BBBB' }),
      end('a1', 'AUDIO'),
      start('t2', 'TEXT', 'ASSISTANT', 'FINAL'),
      text('t2', 'Nice work.'),
      text('t2', 'Try the next one!'),
      end('t2'),
      ev('completionEnd', { completionId: 'c', stopReason: 'END_TURN' }),
    ]);
    expect(out.captions).toEqual([
      { text: 'Nice work.', final: false },
      { text: 'Nice work. Try the next one.', final: false },
      { text: 'Nice work. Try the next one!', final: true },
    ]);
    expect(out.audio).toEqual(['AAAA', 'BBBB']);
    expect(out.ends).toBe(1);
    expect(out.transcripts).toEqual([]);
  });

  it('without a final transcript the planned text is sent as final when the turn ends', () => {
    const out = run([start('t1', 'TEXT', 'ASSISTANT', 'SPECULATIVE'), text('t1', 'Hello there.'), end('t1'), ev('completionEnd', { stopReason: 'END_TURN' })]);
    expect(out.captions.at(-1)).toEqual({ text: 'Hello there.', final: true });
  });

  it('the learner transcript (role USER) is reported once its block ends, and is not a caption', () => {
    const out = run([start('u1', 'TEXT', 'USER', 'FINAL'), text('u1', 'what is'), text('u1', 'next'), end('u1')]);
    expect(out.transcripts).toEqual(['what is next']);
    expect(out.captions).toEqual([]);
  });

  it('punctuation joins without a space, and state resets between turns', () => {
    const out = run([
      start('t1', 'TEXT', 'ASSISTANT', 'SPECULATIVE'), text('t1', 'Wow'), text('t1', '!'), end('t1'), ev('completionEnd', {}),
      start('t2', 'TEXT', 'ASSISTANT', 'SPECULATIVE'), text('t2', 'Again'), end('t2'), ev('completionEnd', {}),
    ]);
    expect(out.captions.map((c) => c.text)).toEqual(['Wow', 'Wow!', 'Wow!', 'Again', 'Again']);
    expect(out.ends).toBe(2);
  });

  it('ignores junk: invalid JSON, unknown events, usage events, empty content and unknown content ids', () => {
    const out = run(['{', '[]', '"x"', ev('usageEvent', { totalTokens: 5 }), ev('toolUse', {}), text('missing', 'x'), start('a', 'AUDIO', 'ASSISTANT'), ev('audioOutput', { contentId: 'a', content: '' })]);
    expect(out).toEqual({ captions: [], audio: [], transcripts: [], ends: 0 });
  });
});

describe('error mapping (names only, never messages)', () => {
  it('maps SDK error names to kinds', () => {
    const named = (name: string, message = 'User arn:aws:iam::123456789012:role/x is not authorized'): unknown => Object.assign(new Error(message), { name });
    expect(mapSonicError(named('AccessDeniedException'))).toBe('access_denied');
    expect(mapSonicError(named('CredentialsProviderError'))).toBe('access_denied');
    expect(mapSonicError(named('ThrottlingException'))).toBe('throttled');
    expect(mapSonicError(named('ServiceQuotaExceededException'))).toBe('throttled');
    expect(mapSonicError(named('ModelTimeoutException'))).toBe('timeout');
    expect(mapSonicError(named('ServiceUnavailableException'))).toBe('unavailable');
    expect(mapSonicError(named('InternalServerException'))).toBe('unavailable');
    expect(mapSonicError(named('ValidationException'))).toBe('stream_error');
    expect(mapSonicError(named('SomethingNew'))).toBe('stream_error');
    expect(mapSonicError(null)).toBe('stream_error');
    expect(mapSonicError('boom')).toBe('stream_error');
  });
  it('the result is only a short kind string, so no message can leak through it', () => {
    const k = mapSonicError(Object.assign(new Error('arn:aws:iam::123456789012:role/secret'), { name: 'AccessDeniedException' }));
    expect(k).toBe('access_denied');
    expect(k).not.toContain('arn');
  });
});
