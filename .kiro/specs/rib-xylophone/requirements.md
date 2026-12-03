# Requirements Document

## Introduction

Rib Xylophone is a third, example app. It exists to show that a new app needs only three things of its own: a lesson file, a work area and a checker. Everything else (Bones, his speech bubble, the demonstration step player, sound output, the lesson engine, the Tools tray, the recap) comes from `/skeleton`.

The example lives in `examples/rib-xylophone`, not in `apps/`, so the repository still shows two application folders: Phantom Abacus and Photo Run. It registers through the same registry as they do. It gets a third door on the Hub only when the URL flag `?examples=1` is on. The flag is off by default, and with no flag the Hub, Phantom Abacus and Photo Run look and behave exactly as they do now.

A first version of `examples/rib-xylophone/lesson.json` already exists. It was written as a developer would write it, before this spec. The scaffold hook (`.kiro/hooks/scaffold-app-on-lesson.json`) did not fire for it, for two reasons: its matcher covers only `apps/<name>/lesson.json`, and headless Kiro CLI does not run the `PostFileCreate` hook. Requirement 3 covers the by-hand run. Requirement 4 covers fixing that lesson file, which also has one defect (the same three tunes are listed in three levels, so the engine would skip levels 2 and 3).

### The brief (Felina, 3 Dec 2026)

Screen first, 1280x720, one screen, no scroll. Bones stands in the middle, large, with eight ribs drawn as xylophone bars across his chest. Each bar is a different warm colour and a different note, made with Web Audio through the skeleton's sound output (no audio files). Bones plays a short tune through the skeleton's demonstration step player: each bar lights and rings in turn, with the caption in his speech bubble. Then the bubble says "Your turn" and the learner plays the tune back by tap, click or keys 1 to 8. A right note lights the bar and rings. A wrong note makes Bones rattle, and the bubble names the bar to try. There is one primary button: Listen again.

Help fades over four levels. Level 1: the bars light as a guide while you play. Level 2: only the first note lights. Level 3: nothing lights. Level 4: longer tunes. There are five short original tunes of 4 to 8 notes, none of them a copyrighted melody.

MUST NOT APPEAR on the screen: grey panels, key lists, disclaimers, more than 25 words outside the bubble.

The app supplies only a lesson file of tunes and levels, the rib board as its own work area (`stageArt.mountWork`), and a checker that compares two note sequences. If the skeleton lacks something generic, it is added generically. Nothing in `/skeleton` may know a xylophone, a rib, a note or a tune.

Steering followed: product.md, structure.md, tech.md, skeleton-boundary.md, correctness.md, accessibility.md, theme.md (including the Look bar rules). No git, no deploy, no AWS resources, no credentials.

## Glossary

- **Skeleton**: the code in `/skeleton`, the template every app runs on.
- **Public_API**: `skeleton/index.ts`, the only import surface for apps and examples.
- **Example**: an app that lives in `examples/<name>/` with the same files as an app (`lesson.json`, `checker.ts`, `theme.css`, `work/index.ts`, `index.ts`, `tests/`). It is not listed in the README app table.
- **Examples_Flag**: the URL query `examples=1` (`?examples=1`). On only for exactly that value.
- **Rib_Xylophone**: the Example in `examples/rib-xylophone`.
- **Bar**: one of the eight xylophone bars on Bones's chest, numbered 1 to 8 from the learner's left to right. Bar 1 is the lowest note and Bar 8 the highest.
- **Tune**: an ordered list of 4 to 8 Bar numbers an item asks the learner to play.
- **Played_Tune**: the Bar numbers the learner has played so far in the current attempt.
- **Verdict**: the pure result of comparing a Played_Tune with a Tune: `correct`, `incomplete`, `wrong` (with the first wrong position and the Bar to try) or `uncertain`.
- **Hint_Level**: 1 to 4, derived from the lesson's support level and the item (see Requirement 6).
- **Guide**: the visible light on the Bar the learner should play next, shown by Hint_Level.
- **Rattle**: Bones's short shake after a wrong note, shown only when motion is allowed.
- **Play_Area**: the bounding rectangle of Bones's head and the rib board on the lesson screen.
- **Look_Bar**: the screen rules in theme.md (the thing you play with fills at least 55% of the screen, at most 25 words outside the speech bubble, no bordered grey panel, a visible and audible response within 100 ms, nothing scrolls at 1280x720 or on a phone).
- **Green**: `npm test` and `npm run build` both pass.
- **Driver**: the person or script that commits with git and takes the screenshots.

## Requirements

### Requirement 1: The examples switch

**User Story:** As Felina, I want an example app to show on the Hub only when I ask for it, so that the product stays two apps and a reader of the code can still see how a third is made.

#### Acceptance Criteria

1. THE Skeleton SHALL treat the Examples_Flag as on only when the page URL query has the parameter `examples` with the value `1`, and as off for no query, for any other value, and for any other parameter.
2. WHILE the Examples_Flag is off, THE Skeleton SHALL NOT read, load, register or list any Example, and the Hub, Phantom Abacus and Photo Run SHALL look and behave exactly as they did before this spec.
3. WHILE the Examples_Flag is off, THE route of an Example (for example `#/rib-xylophone`) SHALL be an unknown route, which shows the Hub with the existing locked-door line.
4. WHILE the Examples_Flag is on, THE build-time discovery SHALL also read `examples/*/lesson.json` and THE host entry SHALL also load `examples/*/index.ts`, and each Example SHALL register through the same `registerApp` and the same registry as an app.
5. WHILE the Examples_Flag is on, THE Hub SHALL show one door for each valid Example after the doors of the apps, in `(order, id)` order, and THE route of an Example SHALL open it as a full-screen lesson, with the browser back button returning to the Hub.
6. WHILE the Examples_Flag is on, THE flag SHALL stay on while the learner moves between the Hub and a lesson, because those moves change only the URL hash.
7. IF an Example has the same id or route as an app, THEN THE app SHALL stay and THE Example SHALL be left out, with one `diagnostic` that names the id.
8. THE code and the manifest text of the Examples SHALL load only when the Examples_Flag is on, so the main production bundle holds neither.
9. WHILE the Examples_Flag is on, THE Hub SHALL fit three doors at 1280x720 and on a phone without scrolling.
10. THE flag switch SHALL be generic: no file in `/skeleton` or `src` SHALL name an Example or contain a domain word of an Example.

### Requirement 2: Examples are held to the same boundary as apps

**User Story:** As a maintainer, I want the build to check an example as strictly as an app, so that an example cannot become a way around the rules.

#### Acceptance Criteria

1. THE Boundary_Check (`scripts/check-boundaries.mjs`) SHALL apply to `examples/` every rule it applies to `apps/`: only the Public_API, no camera, audio context, socket, pointer listener or deep Skeleton import, and the canvas rule.
2. THE Boundary_Check SHALL report an import from an app into an Example, from an Example into an app, and from one Example into another, and SHALL report an import of `examples/` from `/skeleton`, except in `skeleton/shell/discovery.ts` and the host entry `src/main.ts`.
3. THE Boundary_Check SHALL include the ids and titles found in `examples/*/lesson.json` among the app ids and names that `/skeleton` may not contain.
4. THE Boundary_Check SHALL add `xylophone`, `rib` and `tune` (whole words, any case, with plurals) to the domain words that `/skeleton` may not contain, so that no Example's knowledge can enter the Skeleton. The allow-list SHALL stay empty.
5. THE scaffold script `scripts/scaffold-app.mjs` SHALL accept `apps/<name>` and `examples/<name>` and no other folder, SHALL never overwrite an existing file, and SHALL write the same files for both.
6. THE scaffold hook matcher SHALL cover `apps/<name>/lesson.json` and `examples/<name>/lesson.json`, and its instructions SHALL add a README app-table row for an app and SHALL NOT add one for an Example.
7. THE save hook that runs the Boundary_Check SHALL also match files under `examples/`.
8. THE TypeScript project and the Vitest configuration SHALL include `examples/`, so its code is type-checked and its tests run in `npm test`.
9. THE README app table SHALL NOT change for an Example.

### Requirement 3: The scaffold runs by hand and is recorded

**User Story:** As a maintainer, I want it written down that the scaffold did not run on its own, so that nobody assumes the hook produced the example's files.

#### Acceptance Criteria

1. AFTER Requirement 2.5 is met, THE work SHALL run `node scripts/scaffold-app.mjs examples/rib-xylophone` by hand, once.
2. THE work SHALL record in `tasks.md`, in a line that starts with `DECISION:`, that the hook did not fire and the scaffold had to be run by hand, with the files it created and the files it kept.
3. THE scaffold SHALL keep the existing `lesson.json`.
4. THE example counting checker and its tests that the scaffold writes SHALL be replaced by the real ones (Requirements 5 to 7), and no file SHALL keep the template's placeholder example.

### Requirement 4: The lesson file

**User Story:** As a learner, I want five short tunes that get a little longer, so that I can practise listening and remembering.

#### Acceptance Criteria

1. THE lesson file SHALL define exactly five items, each with a `target` of `{ "kind": "tune", "notes": [...] }`, where `notes` has 4 to 8 integers in the range 1 to 8, and the five tunes SHALL be different from each other.
2. THE tunes SHALL be composed for this lesson and SHALL NOT be, or begin with, a known melody. The lesson file SHALL say so in its info sheet text.
3. THE lesson file SHALL declare three support levels, from most to least help: `all-lit`, `first-lit` and `none`, and SHALL start at `all-lit`.
4. THE lesson file SHALL declare two engine levels, `short-tunes` and `longer-tunes`, and each item SHALL appear in exactly one of them, because the lesson engine skips an item it has already passed. The tunes of 4 to 6 notes SHALL be in `short-tunes` and the tunes of 7 and 8 notes SHALL be in `longer-tunes`, and each item of `longer-tunes` SHALL be marked `"longer": true` in its target.
5. THE lesson file SHALL NOT use `keyHints` or `lessonNotes`, because the Skeleton shows both as visible text. The keys and the practice-companion line SHALL be in the manifest's `infoSheet` text, which the Skeleton shows in the info sheet only.
6. THE lesson file SHALL NOT carry a `demo` text on its items, because the demonstration is built from the notes by the app's `demonstrate` hook (Requirement 10).
7. THE lesson file SHALL be valid for the Skeleton's manifest parser and SHALL keep `inputs`, `icon`, `audience`, `order` and `coach` valid, with `audience` at most 80 characters.

### Requirement 5: The checker compares two note sequences

**User Story:** As a learner, I want to be told exactly which bar to try, so that I can fix one note and not start from nothing.

#### Acceptance Criteria

1. THE checker SHALL be pure: the same two sequences always give the same Verdict, and it SHALL read no clock, no DOM and no random source.
2. WHEN the Played_Tune equals the Tune, THE checker SHALL return `correct`.
3. WHEN the Played_Tune is a shorter prefix of the Tune, THE checker SHALL return `incomplete` and the position of the next note.
4. WHEN a played note differs from the Tune at the same position, THE checker SHALL return `wrong` with the first such position and the Bar the Tune has there (the Bar to try), and SHALL return that Verdict as soon as the wrong note is played, not at the end of the tune.
5. WHEN the Played_Tune is longer than the Tune and matches it up to the Tune's end, THE checker SHALL return `wrong` at the position after the last note, with no Bar to try.
6. IF the Tune is not a list of 1 to 8 integers in the range 1 to 8, or the Played_Tune holds a value that is not such an integer, THEN THE checker SHALL return `uncertain`, never `wrong`.
7. THE app's `onAppEvent` SHALL turn a Verdict into a Check_Result: `correct` gives `correct`; `incomplete` gives no result; `uncertain` gives `uncertain`; `wrong` gives a `mistake` with the code `wrong-note`, the `bodyPart` `bar-<n>` for the Bar to try, `expected` and `actual` as text, and a hint that names the Bar ("Try bar 3.").
8. THE bubble's words for a mistake SHALL come from that hint, built from the structured event, and never from a model.

### Requirement 6: Help fades over four levels

**User Story:** As a learner, I want less light each time I do well, so that I learn to remember the tune.

#### Acceptance Criteria

1. THE Hint_Level of an item SHALL be 4 when its target is marked `"longer": true`, and otherwise 1, 2 or 3 for the support levels `all-lit`, `first-lit` and `none`. A support level the app does not know SHALL give Hint_Level 3.
2. AT Hint_Level 1, THE Guide SHALL light the Bar the Tune has at the next position, at every position.
3. AT Hint_Level 2, THE Guide SHALL light only the first Bar of the Tune, at position 0.
4. AT Hint_Level 3 and Hint_Level 4, THE Guide SHALL light nothing.
5. FOR any Tune length from 1 to 8, THE number of positions that have a Guide SHALL NOT increase from one Hint_Level to the next, and the positions guided at a level SHALL all be guided at every lower level.
6. THE Guide SHALL be shown by a ring and a small dot on the Bar as well as by brightness, so colour is never the only signal.

### Requirement 7: The interpreter

**User Story:** As a learner, I want the same result whether I tap, click or press a key, so that I can use whatever I have.

#### Acceptance Criteria

1. WHEN the Interpreter is given the key `1` to `8` that is not an auto-repeat, THE Interpreter SHALL add that Bar number to the Played_Tune and SHALL report one `note` event whose payload holds the Bar and the whole Played_Tune.
2. THE Interpreter SHALL ignore every other key, every auto-repeat, and every note after the Played_Tune has reached 8 notes.
3. WHEN the Interpreter is given a `context` input, THE Interpreter SHALL clear the Played_Tune.
4. THE Interpreter SHALL commit the Played_Tune as `{ "played": [...] }`, which the work view reads to draw the Guide.
5. AFTER a result, THE next attempt SHALL start from an empty Played_Tune, through the lesson's own reset of the Interpreter where it exists, and otherwise through the work view calling `host.context()` once the Rattle or the celebration has finished.
6. THE Interpreter SHALL judge nothing: the pass or fail decision is the checker's alone.

### Requirement 8: The rib board

**User Story:** As a learner, I want to see Bones with a xylophone on his chest, so that the screen looks like a game and not a form.

#### Acceptance Criteria

1. THE rib board SHALL be the app's own work area, mounted through `stageArt.mountWork`, and SHALL draw Bones's ribcage and eight Bars across his chest as inline SVG using the Skeleton's tokens, with Bones's head provided by the Skeleton's teacher character above it.
2. THE eight Bars SHALL be side by side, numbered 1 to 8 from the learner's left, each a different warm colour, with the number shown on the Bar, and Bar 1 SHALL be the longest and Bar 8 the shortest, like a xylophone.
3. A Bar that is not lit SHALL be a dimmer shade of its own colour and SHALL NOT be grey.
4. WHEN a Bar is lit, THE Bar SHALL show a brighter fill and a soft glow (`--glow-bone` or a glow of its own colour at a small radius), and WHILE motion is off, THE lit Bar SHALL stay lit as a steady glow without a pulse.
5. THE number on every Bar SHALL have a contrast of at least 4.5:1 with the Bar's fill, lit and unlit, and every Bar SHALL have a contrast of at least 3:1 with the background.
6. WHEN the checker names a Bar to try, THE rib board SHALL outline that Bar in `--danger` and label it ("Try bar 3"), using the `mark` the lesson gives it, and SHALL do so with motion on or off.
7. THE rib board SHALL be drawn with no bordered grey panel and no `--bg-panel` background behind it, and no hard-coded grey.
8. THE rib board SHALL draw only what the lesson tells it (`WorkState`) and the learner's own taps. It SHALL NOT judge anything.
9. WHEN the lesson gives a `celebrate` state, THE rib board SHALL show all eight Bars lit as a steady glow with a check icon, and with motion on MAY sweep the light from Bar 1 to Bar 8 in under 2 seconds.

### Requirement 9: Sound

**User Story:** As a learner, I want each bar to ring with its own note, and I want the game to work if I have the sound off.

#### Acceptance Criteria

1. EACH Bar SHALL ring with its own pitch, strictly higher than the Bar before it, made with Web Audio through the Skeleton's sound output, and the app SHALL NOT use an audio file or touch an audio context itself.
2. THE sound SHALL be off until the learner or the page's sound setting turns it on, and every lit Bar SHALL show its response when the sound is off.
3. IF the audio context cannot be made or is blocked, THEN THE Bar SHALL still light and the screen SHALL still work, without an error shown.
4. THE Skeleton SHALL offer the pitch through a generic call (a tone of a given frequency and length), and SHALL limit the frequency and length to named ranges, so that no app can make a harsh or endless sound.

### Requirement 10: The demonstration

**User Story:** As a learner, I want Bones to play the tune first, so that I know what to copy.

#### Acceptance Criteria

1. THE app's `demonstrate` hook SHALL build one step per note, in order, from the item's Tune, with a short caption that names the Bar ("Bar 3") and a visual that holds the Bar number. A Tune of 1 to 8 notes SHALL give 1 to 8 steps, within the Skeleton's `MAX_DEMO_STEPS`, and a target that is not a valid Tune SHALL give `null`.
2. THE demonstration SHALL be played by the Skeleton's step player, on the same rib board: for each step the Bar lights and rings, and the caption is in Bones's speech bubble.
3. WHEN the demonstration ends, THE bubble SHALL say "Your turn", by the Skeleton's existing prompt.
4. THE speed of the demonstration SHALL follow the manifest's `demoSpeeds`, with a faster speed at the levels with less help, within the Skeleton's range.
5. WHEN the learner touches the rib board during the demonstration, THE demonstration SHALL stop, as it does on the other Look bar screens, and the note touched SHALL be played.
6. THE demonstration and its captions SHALL be output only: they SHALL NOT be read by the checker or the Interpreter.

### Requirement 11: Playing the tune back

**User Story:** As a learner, I want to play by tap, click or the keys 1 to 8, and to be told kindly which bar to try.

#### Acceptance Criteria

1. WHEN the learner taps or clicks a Bar, or presses a key from 1 to 8, THE app SHALL send that Bar to the Interpreter through the same single path, so each gives the same result.
2. WHEN a Bar is tapped, clicked or pressed, THE Bar SHALL light and its pitch SHALL be requested within `LOOK_RESPONSE_MS` (100 ms), without waiting for the lesson.
3. THE Bars SHALL NOT be `<button>` elements, because the Skeleton gives no key to an Interpreter while a button has focus. Each Bar SHALL be a focusable element with `role="button"` and an accessible name ("Bar 3"), and Enter and Space on a focused Bar SHALL play it.
4. WHEN the learner presses Listen again with the mouse or touch, THE keys 1 to 8 SHALL still play, so focus SHALL be moved to the work area after the action runs (Requirement 14.4).
5. WHEN a note is right, THE Bar SHALL light and ring, and the learner SHALL hear and see nothing else.
6. WHEN a note is wrong, THE Skeleton's teacher SHALL Rattle when motion is allowed, THE rib board SHALL outline and label the Bar to try (Requirement 8.6), and THE bubble SHALL name the Bar ("Try bar 3.").
7. WHILE motion is off or reduced, THE Rattle SHALL be replaced by a still pose, and the outline, the label and the bubble SHALL carry the whole message.
8. THE wrong note SHALL NOT end the lesson, lock the learner out or count as anything but a mistake of this item, and the next attempt SHALL start from the first note.
9. WHEN the whole Tune is played right, THE bubble SHALL say it was correct, the item's progress SHALL count it, and the help SHALL fade by the lesson engine's own rule (a streak raises the level, a run of mistakes lowers it).

### Requirement 12: Listen again is the one primary action

**User Story:** As a learner, I want a single obvious button, so that I never wonder what to press.

#### Acceptance Criteria

1. THE screen SHALL show exactly one primary button, labelled "Listen again", and no other button of the lesson's step actions.
2. WHEN the learner activates Listen again, THE Skeleton's step player SHALL play the demonstration of the current item again, from the first step.
3. WHILE the demonstration is playing, or the lesson is paused, THE Listen again button SHALL stay in place and be disabled with a reason in words, as the other primary actions are.
4. AT the end of the lesson, THE primary action SHALL open the recap, as it does for the other apps.
5. THE other controls (pause, motion, sound, settings, info, back, Tools) SHALL be icon buttons with accessible names, 44 px or more, in the top bar, and the Tools tray SHALL be closed.

### Requirement 13: The screen at 1280x720

**User Story:** As Felina, I want the screen to match the brief, not just pass tests.

#### Acceptance Criteria

1. AT 1280x720, THE Play_Area SHALL cover at least 55% of the viewport, THE screen SHALL NOT scroll, and every Bar SHALL be at least 44 by 44 px.
2. ON a phone (360x640), THE screen SHALL NOT scroll, THE Bars SHALL be in two rows of four with each Bar at least 44 by 44 px, and nothing SHALL overflow horizontally at 320 px.
3. AT rest, THE screen SHALL show at most 25 words outside Bones's speech bubble. A Bar number counts as a word.
4. THE screen SHALL NOT show a grey panel or any panel with a bordered background around the rib board.
5. THE screen SHALL NOT show a key list, a line about keys, or the text of a disclaimer ("practice companion", "not a replacement for teachers"). Both live in the info sheet.
6. THE screen SHALL use the Skeleton's tokens only, a dark background, bone-white Bones, warm Bar colours and the mint accent for the learner only, and an app decoration that overrides only `--accent-warm`.
7. EVERY animation (the demonstration's light, the Rattle, the celebration sweep) SHALL be behind the Skeleton's motion setting and SHALL have a text equivalent in the bubble or a live region. No flash faster than 3 per second.
8. EVERY control SHALL work with the keyboard and show a visible focus ring. THE Bars SHALL be reachable by Tab.
9. THE Hub with the flag on, Phantom Abacus and Photo Run SHALL be unchanged by this screen.

### Requirement 14: What the Skeleton gains, generically

**User Story:** As a maintainer, I want any gap in the Skeleton filled for every app, so that the template stays a template.

#### Acceptance Criteria

1. THE Skeleton SHALL gain a primary action `replay-demo` in `StageChrome.primary` that replays the current item's demonstration, named by the app.
2. THE Skeleton SHALL gain a generic tone call on its sound output and on `WorkHost` (frequency and length, with named limits), next to the five fixed cues.
3. THE Skeleton SHALL gain an optional `StageChrome.mistakePose` of `'tilt'` or `'rattle'`, with `'tilt'` as today's behaviour, so a screen may ask the teacher to shake after a mistake. THE shake SHALL run only when motion is allowed and SHALL be a still pose otherwise.
4. THE Skeleton SHALL move focus to the work area after the `replay-demo` action runs, so the learner's keys still reach the Interpreter. The work area SHALL have an accessible name.
5. THE Skeleton SHALL gain the generic flag, extra manifest source and lazy loading of Requirement 1, and the registry SHALL read the folder name of an app or an Example from its path.
6. NO addition to `/skeleton` SHALL contain the app's id, a domain word (`xylophone`, `rib`, `tune`, or one of the earlier domain words) or a Bar, note or tune concept. THE words `note` and `notes` in `/skeleton` already mean a lesson note and are not new.
7. EVERY new Public_API export SHALL have a user (an app, an Example or the Skeleton itself), and the Public_API test SHALL list it.
8. A screen that supplies none of the new options SHALL look and behave as it does now: Phantom Abacus and Photo Run are unchanged.

### Requirement 15: Docs and the final check

**User Story:** As a reader, I want to find the example and how to switch it on, without it changing the README's story of two apps.

#### Acceptance Criteria

1. THE repository SHALL have `examples/README.md` that says what an Example is, how to switch examples on (`?examples=1`), how Rib_Xylophone is built (its three own parts), and what the Skeleton gained for it.
2. THE main `README.md` SHALL have one line about `?examples=1` and SHALL NOT add a row to the app table.
3. THE steering sentences that say "two apps" or list the folders SHALL stay true, and `structure.md` SHALL mention `examples/` in one line, as a folder that is not an app.
4. WHEN the work ends, THE repository SHALL be Green, the Boundary_Check SHALL pass, and the screens SHALL match the brief: with the flag off, the Hub, Phantom Abacus and Photo Run as in the baseline; with the flag on, the Hub with three doors and Rib_Xylophone at 1280x720.
5. THE work SHALL NOT run git, deploy anything to AWS, create AWS resources or put a credential in any file.
