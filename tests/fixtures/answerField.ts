// A test-only `extras`: a plain answer field in the Tools tray that sends what is typed to the session as a typed Transcript. The Skeleton has no answer field of its
// own; its lesson-screen tests use this one to reach a transcript Checker the way an App's own field would. Generic: it names no App.
import { PAUSE_MESSAGE } from '../../skeleton/gate/gate';
import type { LessonExtras } from '../../skeleton/shell/extras';

export const answerFieldExtras: LessonExtras = (host) => {
  const { doc } = host;
  const form = doc.createElement('form');
  form.setAttribute('aria-label', 'Type your answer');
  const label = doc.createElement('label');
  label.textContent = 'Type your answer ';
  const input = doc.createElement('input');
  input.type = 'text';
  input.name = 'answer';
  label.append(input);
  const submit = doc.createElement('button');
  submit.type = 'submit';
  submit.textContent = 'Submit answer';
  const note = doc.createElement('p');
  note.setAttribute('role', 'status');
  form.addEventListener('submit', (e) => {
    e.preventDefault();
    const text = input.value.normalize('NFC').trim();
    if (text === '') {
      note.textContent = 'Please type an answer first.';
      return;
    }
    const out = host.session.onTranscript({ text, language: 'en-US', source: 'typed', timestamp: host.clock.now() });
    if (out.ignored === 'gate') {
      note.textContent = PAUSE_MESSAGE;
      return;
    }
    note.textContent = '';
    input.value = '';
  });
  form.append(label, submit, note);
  const row = doc.createElement('div');
  row.append(form);
  host.tray.add('typed', row);
  return () => row.remove();
};
