# Examples

An **example** is an app that lives in `examples/<name>/` instead of `apps/<name>/`. It has the same files as an app and uses the Skeleton the same way, but it is not part of the product: the repository still shows two application folders, Phantom Abacus and Photo Run, and the README app table lists only those two. Examples exist to show that a new app needs very little of its own.

## Switching examples on

Examples are **off by default**. With no flag, the Hub, Phantom Abacus and Photo Run look and behave exactly as they always do, and an example's route (for example `#/rib-xylophone`) is an unknown route that shows the Hub with the locked-door line. Nothing of an example is loaded: its code and its lesson file are separate chunks that the page fetches only when asked.

To switch them on, add `?examples=1` to the address, for example `http://localhost:5173/?examples=1`. Only the value `1` works. The flag stays on while you move between the Hub and a lesson, because those moves change only the part of the address after `#`. Every example then gets a door on the Hub, after the doors of the apps. If an example uses the id or route of an app, the app wins and the example is left out.

## Rib Xylophone (`examples/rib-xylophone/`)

Bones stands in the middle with eight ribs drawn as xylophone bars across his chest. Each bar has its own warm colour and its own note, made with Web Audio through the Skeleton's sound output (no audio files). Bones plays a short tune through the Skeleton's demonstration step player: each bar lights and rings in turn, with its name in his speech bubble. Then the bubble says "Your turn" and you play the tune back by tapping, clicking or pressing the keys 1 to 8. A right note lights its bar and rings. A wrong note makes Bones rattle, outlines and labels the bar to try, and the bubble names it. The one primary button is "Listen again". The keys and the practice-companion line are in the info sheet, not on the screen.

The help fades over four levels: every note lit as a guide, only the first note lit, nothing lit, and then longer tunes. There are five short original tunes of 4 to 8 notes.

The app supplies only three things of its own, plus a little decoration:

| Part | File | What it is |
|---|---|---|
| The lesson file | `lesson.json` | The five tunes, the two engine levels, the three support levels, the demonstration speeds and the info sheet text. |
| The checker | `checker.ts` | Pure code that compares the notes played with the tune, says which bar to try, and gives the help level. It also holds the small Interpreter that turns the keys 1 to 8 into notes. Property tests cover it. |
| The work area | `work/` | The rib board, drawn as one SVG and mounted through `stageArt.mountWork`, with its own layout. It draws what the lesson tells it and judges nothing. |
| Decoration | `theme.css`, `work/board.css` | The eight bar colours and the board's styling, with the Skeleton's tokens for everything else. |

`index.ts` registers these with `registerApp`. Everything else on the screen comes from the Skeleton: Bones and his bubble, the demonstration player, the lesson engine and its fading help, the Tools tray, the info sheet, the recap and the sound toggle.

## What the Skeleton gained for it

Each addition is generic, used by this example, and holds no word of its own domain. Phantom Abacus and Photo Run ask for none of them, so their screens are unchanged.

- **The examples switch:** reading `?examples=1`, loading the examples' lesson files and code lazily, and listing them after the apps.
- **A primary action that replays the demonstration** (`StageChrome.primary.action: 'replay-demo'`), which also moves focus to the work area so the keys still reach the app.
- **A pitched tone** (`WorkHost.tone` and `SoundOutput.playTone`), held inside named pitch and length limits.
- **A rattle pose** for a mistake (`StageChrome.mistakePose: 'rattle'`), a still pose when motion is off.
- **The manifest's `infoSheet` text** shown in the info sheet of a screen with chrome.
- **Tooling:** the boundary check, the scaffold script (`node scripts/scaffold-app.mjs examples/<name>`) and its hook, the TypeScript project and the test runner all treat `examples/` like `apps/`. An example may not import an app or another example, and `/skeleton` may not name one.

## Adding an example

Write `examples/<name>/lesson.json`, then run `node scripts/scaffold-app.mjs examples/<name>`. It writes the checker, theme, work area, registration and tests from the template and never overwrites a file. (The scaffold hook does this when `lesson.json` is created in an editor that runs hooks.) Replace the template's counting example with the real checker and work area.
