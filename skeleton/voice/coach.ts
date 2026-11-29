import { getCoachSkin } from '../coach/skins';
import { stillAnsweringNote } from '../coach/text';
import type { UnseenFeature } from '../types/judging';
import type { LessonEffect } from '../lesson/engine';
import { eventFromEffect, helloMessage, lessonStartEvent, notVisibleEvent, promptEvent, questionEvent, voiceEventMessage } from './builders';
import { captionFor } from './captions';
import { cooldownStep, EMPTY_COOLDOWN, type CooldownState } from './cooldown';
import type { ClientMessage, CoachSkinId, RelayMessage, VoiceEvent } from './events';
import { acceptsAudio, startVoiceMode, voiceModeStep, type VoiceMode, type VoiceModeInput, type VoiceModeState } from './mode';

export interface CoachDeps {
  /** Which coach is speaking. It goes on every Voice_Event so the Relay picks the matching persona. Defaults to `bones`. */
  readonly coach?: CoachSkinId;
  now(): number;
  /** Sends a message on the socket. Returns false when it could not be sent. */
  send(message: ClientMessage): boolean;
  /** Opens a new connection attempt. */
  connect(): void;
  closeSocket(): void;
  newId(): string;
  /** Shows a caption. `local` captions come from the event fields, `relay` captions from the Relay. */
  showCaption(text: string, source: 'local' | 'relay', meta?: { readonly utteranceId: string; readonly final: boolean }): void;
  /** Short on-screen note, for example when a question is dropped by the cooldown. */
  showNote(text: string): void;
  /** Plays Relay audio. Not called when voice is off or not in Voice mode. */
  playAudio(message: Extract<RelayMessage, { type: 'audio' }>): void;
  /** One generic indication, the same for every event type (Req 20.11). Takes no arguments. */
  onVoiceEventSent(): void;
}

export interface VoiceCoach {
  startLesson(lessonId: string, item: string, paused: boolean): void;
  /** Feeds a lesson engine effect. `paused` is the gate's Pause_Status. */
  handleEffect(effect: LessonEffect, paused: boolean): void;
  /** A question from the text box. Needs no microphone permission. */
  ask(item: string, text: string, paused: boolean): void;
  /**
   * A checker could not see these features during an attempt. The caption is always shown (local, fixed wording); the voice event is
   * sent too when the coach is in Voice mode and the cooldown allows it. Not a mistake and never a judgement.
   */
  notifyUnseen(item: string, unseen: readonly UnseenFeature[], paused: boolean): void;
  /**
   * The lesson's own line for an item (`Item.prompt`), said when the item starts. The caption is always shown (local, the text as given), and the line is
   * spoken too when the coach is in Voice mode and the cooldown allows it. It judges nothing. A `slot` (for example `notice`) gives the line its own cooldown window
   * beside the item's prompt, so a notice and a prompt said close together are both spoken.
   */
  sayPrompt(item: string, text: string, paused: boolean, slot?: string): void;
  onRelayMessage(message: RelayMessage, paused: boolean): void;
  socketOpened(clientId: string): void;
  socketClosed(): void;
  socketError(): void;
  /** Called by the host every few hundred milliseconds. */
  tick(): void;
  setVoiceOn(on: boolean): void;
  mode(): VoiceMode;
}

/**
 * The client side of the voice coach. It only turns lesson effects into Voice_Events and shows
 * what the Relay sends back. It never calls the lesson engine, a Checker or an Interpreter, and
 * nothing from the Relay reaches judgement (Req 20.5).
 */
export function createVoiceCoach(deps: CoachDeps): VoiceCoach {
  const coachId: CoachSkinId = deps.coach ?? 'bones';
  let modeState: VoiceModeState = startVoiceMode(deps.now());
  let cooldown: CooldownState = EMPTY_COOLDOWN;
  let currentItem = '';

  const feed = (input: VoiceModeInput): void => {
    const r = voiceModeStep(modeState, input);
    modeState = r.state;
    for (const e of r.effects) {
      if (e.type === 'connect') deps.connect();
      else deps.closeSocket();
    }
  };

  /** `captionOnFallback` false: the caller has already shown the local caption, so a text-only fallback must not repeat it. */
  function emit(event: VoiceEvent, paused: boolean, captionOnFallback = true, slot = ''): void {
    currentItem = event.item;
    const t = deps.now();
    const decision = cooldownStep(cooldown, event, t, paused, slot);
    if (!decision.send) {
      if (decision.reason === 'cooldown' && event.type === 'question') deps.showNote(stillAnsweringNote(getCoachSkin(coachId).displayName));
      return;
    }
    cooldown = decision.state;
    if (modeState.mode === 'Voice') {
      const id = deps.newId();
      if (deps.send(voiceEventMessage(id, event))) {
        feed({ kind: 'sent', t, id });
        deps.onVoiceEventSent();
        return;
      }
    }
    // Text-only, still connecting, or the send failed: caption from the event fields.
    if (captionOnFallback) deps.showCaption(captionFor(event), 'local');
  }

  return {
    startLesson: (lessonId, item, paused) => emit(lessonStartEvent(lessonId, item, coachId), paused),
    handleEffect(effect, paused) {
      const event = eventFromEffect(effect, coachId);
      if (event) emit(event, paused);
    },
    ask(item, text, paused) {
      const event = questionEvent(item, text, coachId);
      if (event) emit(event, paused);
    },
    notifyUnseen(item, unseen, paused) {
      const event = notVisibleEvent(item, unseen, coachId);
      if (!event) return;
      deps.showCaption(captionFor(event), 'local'); // always, whatever the voice does (every spoken prompt has a caption)
      emit(event, paused, false);
    },
    sayPrompt(item, text, paused, slot) {
      const event = promptEvent(item, text, coachId);
      if (!event) return;
      deps.showCaption(captionFor(event), 'local'); // always, whatever the voice does (every spoken prompt has a caption)
      emit(event, paused, false, slot ?? '');
    },
    onRelayMessage(message, paused) {
      switch (message.type) {
        case 'ready':
          feed({ kind: 'ready' });
          break;
        case 'ack':
          feed({ kind: 'ack', id: message.id });
          break;
        case 'caption':
          deps.showCaption(message.text, 'relay', { utteranceId: message.utteranceId, final: message.final });
          break;
        case 'audio':
          if (acceptsAudio(modeState)) deps.playAudio(message);
          break;
        case 'user_transcript': {
          const event = questionEvent(currentItem, message.text, coachId);
          if (event) emit(event, paused);
          break;
        }
        case 'unavailable':
          // Only a voice outage switches to text-only. A Transcribe or recap failure (scope) is about that
          // feature alone and leaves the coach's voice as it is (Req 7.7, 13.6).
          if (message.scope === undefined || message.scope === 'voice') feed({ kind: 'unavailable', t: deps.now() });
          break;
        default:
          break; // speech_end, error and pong need no client action
      }
    },
    socketOpened(clientId) {
      deps.send(helloMessage(clientId));
    },
    socketClosed: () => feed({ kind: 'socketClosed', t: deps.now() }),
    socketError: () => feed({ kind: 'socketError', t: deps.now() }),
    tick: () => feed({ kind: 'tick', t: deps.now() }),
    setVoiceOn: (on) => feed({ kind: 'toggleVoice', on }),
    mode: () => modeState.mode,
  };
}
