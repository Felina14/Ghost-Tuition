import { createSoundOutput } from '../../../skeleton/index';
import { mountSetup } from '../setup/screen';
import type { SetupResult } from '../setup/screen';
import { mountRun } from './run';
import type { RunScreen } from './run';
import { RUN_LEVELS } from '../game/levels';
import type { RunLevel } from '../game/types';

/**
 * Dev-only page at `#/dev/run-play`: choose a scene or photo, cut the three stickers, then play the road with the keyboard
 * or by tapping. It exists so the controls and the drawing can be tried before the lesson wiring and the hub registration.
 * `src/main.ts` loads it only when `import.meta.env.DEV` is true.
 */
export function mountRunPlayDev(doc: Document, root: HTMLElement): { destroy(): void } {
  const wrap = doc.createElement('main');
  const note = doc.createElement('p');
  note.textContent = 'Dev only. Nothing here is uploaded. Photo Run: set up, then play.';
  const setupHost = doc.createElement('div');
  const playHost = doc.createElement('div');
  const controls = doc.createElement('p');
  const label = doc.createElement('label');
  label.textContent = 'Level ';
  const select = doc.createElement('select');
  for (const l of RUN_LEVELS) select.append(new Option(`Level ${RUN_LEVELS.indexOf(l) + 1}`, l));
  label.append(select);
  const again = doc.createElement('button');
  again.type = 'button';
  again.textContent = 'Play again';
  const sound = createSoundOutput();
  const soundButton = doc.createElement('button');
  soundButton.type = 'button';
  const paintSound = (): void => {
    soundButton.setAttribute('aria-pressed', String(sound.enabled()));
    soundButton.textContent = sound.enabled() ? 'Sound: on' : 'Sound: off';
  };
  paintSound();
  soundButton.addEventListener('click', () => {
    sound.setEnabled(!sound.enabled());
    paintSound();
  });
  controls.append(label, doc.createTextNode(' '), again, doc.createTextNode(' '), soundButton);
  controls.hidden = true;
  const status = doc.createElement('p');
  status.setAttribute('role', 'status');
  wrap.append(note, setupHost, controls, status, playHost);
  root.replaceChildren(wrap);

  let result: SetupResult | null = null;
  let run: RunScreen | null = null;
  const play = (): void => {
    if (!result) return;
    run?.destroy();
    status.textContent = '';
    // A dev page may use the clock for a fresh seed; the game rules themselves never do.
    run = mountRun(doc, playHost, {
      assets: { photo: result.photo, hero: (result.stickers[0] as SetupResult['stickers'][number]).sticker, monster: (result.stickers[1] as SetupResult['stickers'][number]).sticker, treasure: (result.stickers[2] as SetupResult['stickers'][number]).sticker },
      level: select.value as RunLevel,
      sound,
      seed: Date.now(),
      onEnd: (s) => (status.textContent = `The run is over. Your score is ${s.score}.`),
    });
  };
  const screen = mountSetup(doc, setupHost, {
    onComplete: (r) => {
      result = r;
      controls.hidden = false;
      play();
    },
  });
  again.addEventListener('click', play);
  select.addEventListener('change', play);
  return {
    destroy: () => {
      run?.destroy();
      sound.close();
      screen.destroy();
      root.replaceChildren();
    },
  };
}
