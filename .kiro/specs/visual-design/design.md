# Design Document

> Note (4 Dec 2026): Bones Sign, Ghost Writer and Air Braille (repo-cleanup), and hand tracking, Author Mode, voice and the server (lean-skeleton), described here were removed; the git history keeps them. Ghost Tuition is now touch and keyboard only, with two apps and Bones as the only teacher.

## Overview

This design implements `.kiro/steering/theme.md` (the Theme_Spec) across the existing Skeleton shell. It adds one new module, `skeleton/ui/`, that holds the tokens, the fonts, the stylesheet, the SVG characters, the icon set and a small set of DOM builders. The existing screens (`shell/home.ts`, `shell/lessonScreen.ts`, `shell/shell.ts`, `tracker/ui.ts`, `author/screen.ts`, `recap/panel.ts`) are changed to build their DOM from those builders and to sit in a shared Stage. A new `shell/styleguide.ts` renders everything.

No judging, gate, tracker, voice or recap logic changes. Screens keep their data models (`buildHomeModel`, `calibrationRows`, `unavailableView`, recap flow) and change only how they render. The one data change is two optional manifest fields, `icon` and `audience`.

Design goals, in priority order:

1. **Nothing that judges changes.** Presentation reads state; it never writes it. The Expression of the characters comes from the coach event only (Req 7.4).
2. **Accessible by construction.** Contrast is computed from the tokens in a test; focus, accessible names and reduced motion are asserted by tests, so a later edit cannot quietly break them.
3. **Generic.** The Skeleton ships the icons, characters and wording. An App supplies a title, a description, an `icon` id and an `audience` line, nothing else.
4. **Testable without a screen.** Builders take a `Document` and plain data and run in jsdom. Looks that only a person can judge are marked **(needs human)**.
5. **Lean.** Hand-written CSS and inline SVG, no UI framework, no icon or animation library, no image files, one font request.

Steering inputs followed: theme.md (precedence over style skills), skeleton-boundary.md, structure.md, tech.md (Vite and strict TypeScript, no `any` in the public API, no secrets in the client), accessibility.md, correctness.md (a pause overlay never reads as a mistake, mirroring is visual only), sign-accuracy.md (a Card shows what the App's manifest says; the Skeleton adds no App text).

## Architecture

### Module layout

```
/skeleton
  ui/
    tokens.css            # all Tokens (moved from avatar/tokens.css), gradient, stars, fog, motion token
    components.css        # stage, top bar, panels, buttons, cards, bubble, badge, overlay, checklist (Tokens only)
    fonts.ts              # FONT_STYLESHEET_URL, injectFonts(doc) for tests and non-HTML hosts
    contrast.ts           # luminance, contrast, parseTokens (pure, used by tests and the styleguide)
    icons.ts              # ICON_IDS, iconSvg(doc, id), DEFAULT_ICON
    characters/
      bones.ts            # bonesSvg(doc, {expression, size, waving})
      ghost.ts            # ghostSvg(doc, {expression, size})
      expression.ts       # toExpression(CoachExpression) -> Expression (pure)
    components/
      button.ts           # button(doc, {label, variant, ...})
      panel.ts            # panel(doc, {title, titleId, accent})
      card.ts             # appCard(doc, ...), authorCard(doc, ...)
      bubble.ts           # speechBubble(doc, {character, ...})
      topbar.ts           # topBar(doc, {appName, controls})
      badge.ts            # statusBadge(doc, status)
      stage.ts            # stage(doc, {view}) -> {root, header, main, footer}
      overlay.ts          # pausedOverlay(doc, ...), focus trap
      checklist.ts        # calibrationChecklist(doc, rows)
    index-of-ui.test.ts   # + one test file per builder
  shell/
    home.ts               # restyled: hero, card grid, author card
    lessonScreen.ts       # restyled: stage with two panels and bottom bar
    shell.ts              # restyled messages, back control moves to the top bar
    styleguide.ts         # the /styleguide route
    route.ts              # pure: routeOf(location) -> 'home' | 'styleguide'
  tracker/ui.ts           # calibration and explanation views render through ui/ builders
  avatar/                 # gains a 'panels' layout (two canvases); base.css imports ../ui/tokens.css
  author/screen.ts        # restyled
  recap/panel.ts          # restyled
index.html                # font links, noscript message, dark background before JS runs
```

`avatar/base.css` keeps the document-level rules and imports `../ui/tokens.css` and `../ui/components.css`. `src/main.ts` imports the same stylesheet entry as today, so no new entry is needed.

### Token names

The existing code uses a `--bones-` prefix. The Theme_Spec names tokens without it (`--bone`, `--accent-warm`). The Skeleton keeps the prefix so that existing code keeps working and so that Tokens cannot collide with a host page. The mapping is exact:

| Theme_Spec name | CSS variable | Note |
|---|---|---|
| `--bg-night`, `--bg-night-2`, `--bg-panel` | `--bones-bg`, `--bones-bg-2`, `--bones-surface` | `--bones-bg` and `--bones-surface` already exist; values change |
| `--bone`, `--text-muted` | `--bones-bone`, `--bones-text-muted` | exist; values change; `--bones-text` stays an alias of `--bones-bone` |
| `--accent-warm` | `--bones-accent-warm` | new; overridable by an App theme |
| `--accent-learner` | `--bones-accent` | exists; value changes to `#5eead4` |
| `--danger` | `--bones-danger` | replaces `--bones-label-mistake` (kept as an alias for one release) |
| `--focus-ring` | `--bones-focus-color` | exists; value changes to `#ffd166`; width 3px, offset 3px |
| `--on-warm`, `--on-learner` | `--bones-on-warm`, `--bones-on-learner` | new |
| `--glow-success`, `--glow-bone` | `--bones-glow-success`, `--bones-glow-bone` | new; `--bones-glow` (canvas colour) stays |
| `--radius-sm/md/lg/pill` | `--bones-radius-sm/md/lg/pill` | `--bones-radius` becomes an alias of `-sm`; `--bones-radius-pill` exists |
| `--space-1..6` | `--bones-space-1..6` | scale changes to 4, 8, 16, 24, 40, 64; call sites in `base.css` are updated |
| `--shadow-soft` | `--bones-shadow-soft` | new |
| (not in Theme_Spec) | `--bones-border-control` | new, `#8b86b8`: 5.1:1 on the panel and 5.7:1 on the page, for input, select and disabled-button borders. The existing `--bones-border` (`#3a3a5c`, 1.6:1) stays for decorative dividers only. |
| (not in Theme_Spec) | `--bones-font-display`, `--bones-font-body`, `--bones-motion-ok` | font stacks and the motion switch |

The three label tokens that stay (`--bones-label-success`, `-paused`, `-uncertain`) keep their values, and the tokens test keeps checking them.

### Motion token

`--bones-motion-ok` is `1` by default and `0` inside `@media (prefers-reduced-motion: reduce)`. CSS cannot branch on a custom property in `animation` directly, so every decorative animation is declared under a `@media (prefers-reduced-motion: no-preference)` block and the reduced block sets `animation: none !important; transition: none !important` on `*`, plus a steady-state rule for the success glow. `--bones-motion-ok` is also read by canvas code through `watchReducedMotion`, which already exists. The test asserts the media query rule and that every `@keyframes` is referenced only from inside the `no-preference` block.

### Fonts

`index.html` carries two `preconnect` links and the single stylesheet link from the Theme_Spec. `fonts.ts` exports the same URL as a constant and an `injectFonts(doc)` function used by the Styleguide and tests, so the string cannot drift: a test reads `index.html` and compares the `href` with `FONT_STYLESHEET_URL`. `display=swap` shows fallback text at once. No `@font-face` is self-hosted (decision 4).

Verified on 2026-11-29 (Context7 `/websites/developers_google_fonts` and `/google/fonts`, Google Fonts metadata, live CSS2 request): Baloo Thambi 2 is category Display with subsets `latin`, `latin-ext`, `tamil`, `vietnamese` and weights 400 to 800; Noto Sans and Noto Sans Tamil return 200 for weights 400, 600 and 700. Not verified: Tamil rendering at small sizes on low-end Android (human check).

### Stage and layouts

`stage(doc, {view})` returns three landmarks inside a `div.bones-stage`:

```
div.bones-stage            min-height:100dvh; centred; max-width ~1280px; background = gradient + stars + fog
  header.bones-topbar      logo + app name | voice, captions, pause, back
  main.bones-main          screen content
  footer.bones-bottom      speech bubble + primary action  (lesson-type screens only)
```

**Lesson screen.** `main` is a two-column grid (`grid-template-columns: 1fr 1fr`, `gap: --bones-space-4`) that becomes one column below 900px.

```
main.bones-main
  section.bones-panel  [Demo_Panel]  h2 "Bones shows you"
      canvas.bones-demo-canvas
      demo controls (existing session/controls builder, restyled as secondary pills)
  section.bones-panel  [You_Panel]   h2 "You" (accent)
      div.bones-you-stack
          video.bones-preview        mirrored, opacity .25, aria-hidden
          canvas.bones-learner-canvas  transparent, drawn over the video
      input host, heard line (existing)
footer.bones-bottom
  div.bones-bubble (aria-live=polite)  [coach head] caption text
  button.primary                       "Start" | "Try again" | "Next"
  details/aside                         running transcript (existing caption log) , end-lesson (secondary)
```

The existing `createLessonMount` keeps its dependencies, handlers and tests. Its DOM building moves into the builders. The caption panel keeps `role="log"`, `aria-live="polite"` and `aria-label="Captions"`. The Speech_Bubble shows the active prompt, so it is a second live region. To avoid announcing a prompt twice, the bubble sets `aria-live="off"` while the transcript log is visible (the log announces), and `aria-live="polite"` while the log is hidden (Req 5.4, 20.4). This is covered by a render test.

**Avatar layout.** `createAvatar` gains `layout: 'split' | 'panels'`. `split` is today's single canvas with a divider and two chips, kept for compatibility and tests. `panels` takes `{demoCanvas, learnerCanvas}`, draws the coach into the first and the learner skeleton, overlays, air trail and writing area into the second, and draws no divider or half-title chip (the HTML panel titles replace them). The mistake outline and its label stay on canvas, in the learner canvas, because they follow the body part. Both canvases are sized by CSS and resized with the existing `resize()` call from a `ResizeObserver` (guarded for jsdom). The learner canvas clears to transparent, so the preview shows through. All colours come from the Tokens through the existing `readColors(getComputedStyle(canvas))`.

**Camera preview.** `CameraSource` already exposes `video: HTMLVideoElement` (hidden, appended to `document.body`). A hidden element cannot be styled into a panel without changing the tracker's frame reading. The preview is therefore a second `<video>` that receives the same `MediaStream` (`preview.srcObject = camera.video.srcObject`). A new optional `CameraSource.stream(): MediaStream | null` getter is added, so no second `getUserMedia` call is made and the stream is released by the existing `stop()`. The preview element is created by the lesson screen and the author screen, and is removed on unmount; `srcObject` is set to `null` first so no reference keeps a track alive. Mirroring is `transform: scaleX(-1)` on the `<video>` only; the learner canvas mirrors its own drawing the way the avatar already does, and the two are both visual (the avatar's `mirror` option is kept, and its tests are unchanged).

**Home.**

```
main
  section.bones-hero      [bonesSvg happy, waving]   h1 "Free after-school lessons from a skeleton who never goes home."
                          p.bones-notice (PRACTICE_NOTICE)
  section aria-labelledby  h2 "Pick something to practise"
      ul.bones-card-grid   li > appCard ... , li > authorCard
  section (failed apps)    unchanged content, panel style
```

`renderHome` keeps its signature `(doc, root, model, handlers)` and its handlers, so `shell.ts` and its tests keep working. The title "Bones" `h1` becomes the tagline; a visually hidden "Bones" is kept in the logo of the Top_Bar. `HomeApp` gains `icon: IconId` and `audience: string | null`, filled by `buildHomeModel` from the manifest (`icon` defaults to `DEFAULT_ICON`). Each Card is one `button` that contains, in order: the icon (decorative, `aria-hidden`), the `h3` title, the description and the audience line. Its accessible name is the title plus the audience. An App with a non-camera path keeps a separate secondary button in the same list item, after the card (decision 8).

**Calibration.** `renderCalibration` keeps its signature and `update()` contract. It builds a `ul.bones-checklist`; each `li` has an icon for the part (from the part name: `body`, `hands`, `face`), a label, a `statusBadge` and, when needed, a hint. `calibrationRows` is not changed; its `icon`/`text` fields are mapped to the SVG icon and the badge text. The screen is placed in the Stage with the You_Panel and the preview so the learner sees themselves.

**Paused overlay.** `pausedOverlay(doc, {title, reason, resumeLabel, ghost, onResume, restoreFocus})` returns `{element, open(), close()}`. It renders a backdrop (`rgb(0 0 0 / .7)`) and a `role="dialog" aria-modal="true"` card with `aria-labelledby` and `aria-describedby`, the ghost peeking over the top edge (`position:absolute`, clipped), and the Resume primary button. `open()` records `document.activeElement`, moves focus to Resume and installs a keydown handler that cycles Tab inside the card and, for manual pause only, resumes on Esc. `close()` removes the handler, removes the element and restores focus. The lesson screen calls `open` when `pauseStatus(gate)` becomes `Paused` and `close` when it leaves it; the reason text comes from the existing pause cause (manual or tracking loss). Nothing here calls into the gate except the Resume action, which calls the same handler the Pause bar control uses today.

**Recap and Author Mode.** Both build their panels with `panel()` and `button()`. The recap shows `bonesSvg` or `ghostSvg` (by coach) with `cheering`. Author Mode renders in the Stage, with the preview, and a text-and-icon recording indicator ("Recording" with a filled dot icon and "Stopped" with a square icon).

### Characters

`bonesSvg(doc, {expression, size, waving})` and `ghostSvg(doc, {expression, size})` build inline SVG with `createElementNS`, fills from `var(--bones-bone)` and strokes from `currentColor`, a `filter` replaced by layered translucent strokes for the glow (cheap, no SVG `feGaussianBlur`). A `viewBox` makes them scale. Expression is drawn by shape:

| Expression | Eyes | Mouth | Pose |
|---|---|---|---|
| `happy` | large round with a shine | wide smile | one hand waving |
| `thinking` | one eye slightly narrowed, looking up and to the side | small flat curve | hand at the chin |
| `cheering` | upturned arcs (happy closed eyes) | open smile | both hands up |

Animation is CSS classes (`bones-bob`, `bones-blink`, `bones-wave`) declared only inside the `no-preference` media block, with periods of 3s or longer. `aria-hidden="true"` is set unless the caller passes `label`, in which case it gets `role="img"` and an `aria-label`.

`toExpression(e: CoachExpression): Expression` is `friendly -> happy`, `encouraging -> thinking`, `cheering -> cheering`. It is total over the union, so adding a Coach_Expression is a compile error here.

### Icon set

A fixed set drawn once in `icons.ts`, selected by `IconId` (a string-literal union exported from the Public_API so `manifest/validate.ts` can check it): `beads`, `hands`, `pencil`, `dots`, `body`, `mic`, `star`, `spark` (the default). The ids name shapes, not Apps. The same file draws the UI icons that are not App-selectable (camera, check, warning, hourglass, plus, back, pause, play, voice on and off, captions, record, stop). `iconSvg(doc, id)` returns an SVG using `currentColor`.

### Manifest change

`LessonManifest` gains `icon?: IconId` and `audience?: string`. `ROOT_KEYS` gains both. Validation: `icon` must be one of `ICON_IDS` (error names the path `icon` and the value); `audience` must be a non-empty string of at most `MAX_AUDIENCE_CHARS = 80` after trimming. `printManifest` prints both when present, in a stable position after `description`. Existing manifests are unaffected. The home model passes them through.

### Styleguide route

`route.ts` exports `routeOf(loc: {pathname: string; hash: string}): 'home' | 'styleguide'` (pure). `src/main.ts` calls it before creating the shell: for `styleguide` it calls `renderStyleguide(document, root)` and does not create the shell, tracker, voice client or relay. It also listens for `hashchange` to switch. `renderStyleguide` builds sections with the same builders as the real screens, using generic sample text ("Sample lesson", "For anyone who wants to try"), and reads Token values from `getComputedStyle(documentElement)` to print the value and the contrast ratio (via `contrast.ts`). The paused card is shown inline by building the card without the backdrop or trap. For production hosting on CloudFront, `/styleguide` needs a custom error response that returns `index.html`; `#/styleguide` works without it. That rule is noted in the task list as a documentation item and is not deployed.

### Correctness properties

Visual design has few judging invariants. These are the testable ones, each one test, written with fast-check where there is a real input space:

- **P1 (token contrast).** For every declared text/background and control/background pair in `tokens.css`, `contrast(a, b) >= threshold` (4.5 text, 3 large text, borders and focus).
- **P2 (contrast helper).** `contrast` is symmetric, at least 1, equals 21 for black on white, and equals 1 for equal colours (property test over random `#rrggbb`).
- **P3 (Theme_Spec table).** Every ratio printed in the Theme_Spec Token_Table equals the computed ratio to one decimal.
- **P4 (expression mapping).** `toExpression` is total, and only the three values come out.
- **P5 (no hard-coded colours).** No `#rrggbb`, `rgb(`, `hsl(` literal in `components.css` or in `skeleton/ui/**/*.ts` DOM code outside the allowed list (SVG character sources reference tokens; the backdrop `rgb(0 0 0 / .7)` is a named Token).
- **P6 (focus never removed).** Every `outline: none` or `outline: 0` in any stylesheet has a `box-shadow` or `border` replacement in the same rule, and a `:focus-visible` rule with a 3px outline exists.
- **P7 (accessible names).** Every `button`, `a`, `[role=button]` produced by any builder or screen in jsdom has a non-empty accessible name (text, `aria-label` or `aria-labelledby`).
- **P8 (manifest round trip).** For random valid manifests with and without `icon` and `audience`, `parse(print(m))` equals `m`; an invalid `icon` or an over-long `audience` is rejected with a path.
- **P9 (no App names).** No file under `skeleton/ui/` or `skeleton/shell/styleguide.ts` contains an App id found under `apps/` or the four product app names.
- **P10 (overlay focus).** After `open()` focus is inside the dialog; Tab and Shift+Tab never leave it; after `close()` focus is on the element that had it.

### Testing strategy

- Pure: `contrast.ts`, `toExpression`, `routeOf`, `tokens.css` parsing, manifest parse and print.
- jsdom (`// @vitest-environment jsdom`, as the existing shell tests do): every builder, `renderHome`, the lesson stage (with the existing fake avatar and tracker doubles), calibration, paused overlay, recap, author screen, unavailable screens, the Styleguide. Assert structure, names, `aria-*`, focus, tab order, headings, `lang`, the 900px stacking class hooks and the absence of App names. jsdom has no layout, so widths are checked on CSS text with a small parser (the `@media (max-width: 899px)` rule exists and sets one column), not on pixels.
- Reduced motion: parse `components.css` and `tokens.css` for the media query and keyframes placement; render the characters with `reducedMotion: true` and assert the animation classes are absent; toggle a fake `matchMedia` and assert the screen updates without a reload.
- Not automated: the look. Every such check is a **(needs human)** task.

### Error handling

- IF the fonts fail to load, the fallback stacks apply (no code path).
- IF `getComputedStyle` returns empty Token values (jsdom, or a missing stylesheet), `readColors` falls back to the named default constants it already has.
- IF the camera stream is absent, the You_Panel shows the placeholder (Req 10.4).
- IF a manifest names an unknown `icon`, the registry reports it like any other manifest error, and the App is listed under "Apps that could not be loaded".

## Decisions made without the user

These choices were made to keep moving. Each is reversible and listed so Felina can overrule them.

1. **Keep the `--bones-` prefix** on every Token (Theme_Spec names are unprefixed). Reason: existing code and tests use it and it avoids collisions.
2. **Move `tokens.css` to `skeleton/ui/`** and change the spacing scale to the Theme_Spec's 4, 8, 16, 24, 40, 64 (old: 4, 8, 12, 16, 24, 32). Existing call sites change.
3. **Add `--bones-border-control` (`#8b86b8`)** to meet 3:1 on control borders, since the old border (`#3a3a5c`) is 1.6:1. The Theme_Spec does not list it; a task adds it there.
4. **Google Fonts via the hosted stylesheet**, not self-hosted. Offline use falls back to system fonts. Self-hosting would help a children's-home with poor internet, but adds font files and a licence note. Not done now.
5. **Expression mapping:** `friendly -> happy`, `encouraging -> thinking`, `cheering -> cheering`. The Coach_Expression type is not renamed, to avoid churn in checkers and skins.
6. **Manifest gets `icon` and `audience`** (both optional). The icon is chosen from a Skeleton-owned list of generic shape names (`beads`, `hands`, `pencil`, `dots`, `body`, `mic`, `star`, `spark`) rather than letting Apps supply SVG. The Theme_Spec asks for an icon, a title, a line and "who it is for" on each card, and the manifest had no field for the last two.
7. **Avatar `panels` layout** with two canvases, and the existing single-canvas `split` layout kept so the avatar tests and the author screen can migrate step by step. The half-title chips are dropped in `panels` because HTML panel titles replace them.
8. **App card = the Start button.** A card that must be "a single focusable element" cannot also hold two buttons, so the non-camera path stays as a separate secondary button right after the card in the same list item.
9. **Camera preview is a second `<video>`** fed from the tracker's existing `MediaStream` through a new optional `CameraSource.stream()` getter, instead of un-hiding and moving the tracker's own video (which would risk the frame reading).
10. **Caption announcement** (a small departure from the Theme_Spec's "bubble is always polite"): when the transcript log is visible, the Speech_Bubble is `aria-live="off"` and the log announces; when the log is hidden, the bubble announces. This avoids reading every prompt twice.
11. **Styleguide route** works at `/styleguide` and `#/styleguide`. The hash form is what works on S3 and CloudFront without a rewrite rule. No router library.
12. **Bones logo and characters are original simple SVG shapes** drawn in code, with no external artwork or fonts for icons.
13. **Paused overlay for tracking loss** closes by itself when tracking returns, and Esc resumes only for manual pause, so the learner cannot dismiss a tracking-loss pause into a state where tracking is still missing.
14. **Existing tests** that assert old strings (for example the home title "Bones", the "Open Author Mode" button text) are updated in the same task as the change. Behaviour assertions are not weakened.
15. **Home section heading** reads "Pick something to practise" (the Theme_Spec fixes the hero tagline, the cards and the author card, but not this heading).
16. **No change to `/apps/*`.** Apps add `icon` and `audience` in their own work, and a Card without them still renders (default icon, no audience line).
17. **No dark/light switch and no per-user theme.** One dark theme only, as the Theme_Spec says.
