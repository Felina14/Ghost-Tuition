# Theme

**Precedence:** this file overrides any global or user-level UI/style steering and any style skill (for example industrial-brutalist-ui, minimalist-ui, design-taste-frontend) for this project. If guidance conflicts, the Bones visual language below wins.

## Visual language

- Dark background (near-black with a slight blue or violet tint).
- Bone-white skeletons with a soft glow.
- The learner's skeleton uses one accent colour (mint), used consistently across all apps.
- Bones, the character, is drawn in bone-white.
- Success = the bones glow. Mistakes highlight the specific body part with an outline and a label (see accessibility.md).
- Friendly-spooky, never scary. Users include children. No gore, no jump scares, rounded and playful shapes, a warm voice and tone.
- Each app may adjust accents and decoration in its own theme file, but keeps the dark background, bone-white skeletons and single learner accent colour.
- Target feel: a modern kids' learning app at night. Warm, polished, child-safe. Never a page of default browser controls.

## Design tokens

All tokens are CSS variables defined once in `/skeleton` (`skeleton/ui/tokens.css`; in CSS each name carries the `--bones-` prefix, for example `--bones-bone`). No component or app hard-codes a colour, radius, font or shadow. App themes may override only `--accent-warm` and decoration.

Contrast ratios were computed (WCAG relative luminance) against `--bg-night` and `--bg-panel`.

| Token | Value | Use | Contrast on bg / panel |
|---|---|---|---|
| `--bg-night` | `#0d0b1e` | page base | n/a |
| `--bg-night-2` | `#17123a` | gradient top (violet) | n/a |
| `--bg-panel` | `#1a1633` | panels, cards | n/a |
| `--bone` | `#f4efe4` | body text, Bones, skeleton | 16.9 / 15.2 |
| `--text-muted` | `#b9b3d1` | secondary text | 9.6 / 8.6 |
| `--accent-warm` | `#ffa94d` | pumpkin/amber: primary buttons, highlights, logo | 10.2 / 9.1 |
| `--accent-learner` | `#5eead4` | mint: the learner skeleton only, plus "You" label | 13.1 / 11.8 |
| `--danger` | `#ff8a9b` | mistake outline and label (always with text and shape) | 8.6 / 7.8 |
| `--border-control` | `#8b86b8` | borders of inputs, selects and disabled buttons (3:1 or more) | 5.7 / 5.1 |
| `--focus-ring` | `#ffd166` | focus outline | 13.4 / 12.1 |
| `--on-warm` | `#1a1033` | text on amber button | 9.5 on amber |
| `--on-learner` | `#0d2b27` | text on mint | 10.2 on mint |
| `--glow-success` | `0 0 12px 2px rgb(94 234 212 / .55)` | success glow (small radius, cheap) | n/a |
| `--glow-bone` | `0 0 10px rgb(244 239 228 / .35)` | soft bone glow | n/a |
| `--radius-sm` / `--radius-md` / `--radius-lg` | `16px` / `20px` / `24px` | inputs and chips / cards / panels | n/a |
| `--radius-pill` | `999px` | buttons | n/a |
| `--space-1..6` | `4, 8, 16, 24, 40, 64px` | spacing scale; panel padding at least `--space-4` | n/a |
| `--shadow-soft` | `0 8px 24px rgb(0 0 0 / .35)` | cards, panels | n/a |

- Background: `linear-gradient(180deg, var(--bg-night-2), var(--bg-night))` plus a faint stars layer (static dots, at most 60, opacity at most 0.5) and a low-opacity fog gradient. Stars may twinkle only when motion is allowed.
- Every text/background pair used in the UI must be at least 4.5:1 (3:1 for large text 24px+ or bold 19px+, and for UI component borders). A unit test over the token table enforces this.
- Colour is never the only signal (see accessibility.md): success also shows a check icon and text, mistakes also show an outline and a label.

## Typography

Both families come from Google Fonts and load with one CSS2 request. Verified on the Google Fonts metadata and CSS2 API (Context7 `/websites/developers_google_fonts`, `/google/fonts`; live check of `fonts.googleapis.com/css2`):

- **Display: Baloo Thambi 2.** Category Display, subsets `latin`, `latin-ext`, `tamil`, `vietnamese`. Weights 400 to 800. Rounded and friendly, with Tamil glyphs in the same style, so Tamil headings match Latin ones.
- **Body: Noto Sans** (Latin) **+ Noto Sans Tamil** (Tamil script, served as a separate family). Both return 200 from the CSS2 API for weights 400, 600, 700.
- Not verified: Tamil rendering quality at small sizes on low-end Android. Check visually in the styleguide.

Rules:

- `--font-display: "Baloo Thambi 2", "Noto Sans Tamil", system-ui, sans-serif;`
- `--font-body: "Noto Sans", "Noto Sans Tamil", system-ui, sans-serif;` Listing the Tamil family second lets the browser fall back per glyph.
- Load with `<link rel="preconnect">` for `fonts.googleapis.com` and `fonts.gstatic.com`, and one stylesheet: `https://fonts.googleapis.com/css2?family=Baloo+Thambi+2:wght@500;700;800&family=Noto+Sans:wght@400;600;700&family=Noto+Sans+Tamil:wght@400;600;700&display=swap`.
- `font-display: swap` so text is never invisible. The UI must remain usable with the system fallback if the fonts fail to load (offline).
- Display font for the logo, headings, buttons and door titles. Body font for everything else. Body text at least 16px, line-height at least 1.5. Tamil text line-height at least 1.7 (stacked marks). Never use `letter-spacing` on Tamil text.
- Text in Ghost Writer's Tamil lessons uses `lang="ta"`, English uses `lang="en"`.

## Layout

Direction (spec: `.kiro/specs/immersive-ui`): Ghost Tuition is a night scene you walk into, not a form. Product name in all user-facing text is "Ghost Tuition". Each app has its own full-screen hash route (`#/abacus`, `#/sign`, `#/ghostwriter`, `#/braille`, `#/author`); the Hub (`#/`) shows no app UI. Browser back works.

Left and right on the stage follow one convention (see `tech.md`, "One coordinate convention"): the preview is mirrored like a mirror, the learner's right hand is on the right, and zone 0 / rod 0 ("ones") is the learner's right. Video, overlay, zone bands, rod order and hand labels must all agree with what the learner sees.

- Full-height stage (`min-height: 100dvh`), content centred, max width about 1280px, generous padding. No controls stacked in the top-left corner on a bare page.
- **Top bar:** Ghost Tuition logo (small skull SVG) + app name on the left; the candle/pumpkin progress row in the middle of a lesson; small icon-and-label controls on the right: Motion on/off, voice on/off, pause, Tools, Settings, back (on a Look bar screen the right side is icon buttons only, see "Look bar"). Each has an accessible name and a visible label or tooltip, a 44px minimum hit area, and a toggle state shown with `aria-pressed` and an icon change (not colour alone).
- **One interactive stage per lesson** (replaces the old two panels). A single large rounded stage (`--radius-lg`, `--bg-panel`, `--shadow-soft`; the work object itself has no bordered grey panel, see "Look bar"):
  - The work is the centre: the live camera (**mirrored, dimmed to about 25%**, behind the glowing mint learner skeleton), or the drawing canvas, abacus board or Braille cell. Labelled "You" in mint (not on a Look bar screen). Mirroring is visual only and never changes left/right anatomy (correctness.md). If the camera is off or denied, the work area shows a friendly illustrated placeholder and the non-camera path.
  - The teacher character (Bones or the Ghost) lives on the stage beside the work, not above or below it, and demonstrates in place on the same surface: a ghost hand traces the stroke on the same canvas; Bones' bony hand moves beads on the same abacus; dots light on the same Braille cell; the sign demo plays as a translucent bone-white ghost overlay next to the learner. Demo overlays are labelled ("Bones shows you", except on a Look bar screen, where the speech bubble carries the caption), never alter what the checker sees, and are never read by judging code.
  - Below 900px the teacher shrinks into a stage corner and never covers the work area. Nothing overflows horizontally at 320px.
- **Speech bubble:** a large bubble (body text 20px or more) that comes from the teacher character, tail pointing at them, always shows the active prompt. With voice off it shows deterministic text built from the structured event. `aria-live="polite"`.
- **Touch first, camera optional:** an app whose camera is an extra (`airOptIn`) opens with its board first and biggest, its key hints as visible text, and a labelled switch "Air mode (beta)", off by default and with one sentence on why the camera is needed. The camera picture, zones, calibration and tracking messages exist only while the switch is on.
- **Progressive disclosure:** the stage shows only the current step's primary action (a Look bar screen shows one primary button): at most two large buttons (for example "Show me" and "I'm done"), one of them the single primary. Retry, Undo, Redo, Clear, typing, language, Ask, the captions log and per-finger settings live in a collapsible **Tools tray** (toggle with `aria-expanded` and `aria-controls`, collapsed by default, Esc closes and returns focus) or a **Settings sheet** (modal dialog for voice, captions, motion, sound and app settings). Unavailable tools stay in place, disabled, with a text reason. App keyboard shortcuts work with the tray closed.
- Tab order: top bar, work area, bubble, step actions, Tools toggle.

## Home (the haunted hub)

- **Scene:** a moonlit night in inline SVG: moon, slowly drifting fog, silhouetted hills and a small graveyard, all from tokens, behind everything. Text always sits on a `--bg-panel` surface or a verified scrim, never straight on the scene.
- **Hero (Look bar: title and one line only, no paragraph):** "Ghost Tuition", the tagline "Free after-school lessons from a skeleton who never goes home." and the sub-line "Abacus, sign, writing and Braille, taught by Bones, for anyone your hands can learn.", with illustrated Bones waving (SVG: rounded skull, friendly eyes, a waving bony hand).
- **Doors (Look bar: two doors, Phantom Abacus and Photo Run, side by side; Bones Sign, Ghost Writer and Air Braille are hidden):** glowing doors or tombstones, one per app, in a responsive arrangement (2 across at wide, 1 on mobile). Each is one focusable link to its route with an SVG icon, the app name, one short line and one "who it's for" line. Hover and focus lift it slightly and show the focus ring. The **"Make your own lesson"** door is removed from the Hub (the `#/author` route still works by direct link). No app UI, camera controls, checklists or load errors on the Hub.
- **One disclaimer, in the info sheet (Look bar: not on the Hub screen):** a single short line, opened by a small "About" link, "Ghost Tuition is a practice companion, not a replacement for teachers." Not on the doors or the screen. The fuller disclaimer lives in each app's info sheet (Bones Sign's also covers single isolated signs, the dictionary variant and Deaf teachers, see sign-accuracy.md).
- **App intro** (first screen of each route): title, audience line, one Start button, an info sheet link, and, where the app has a non-camera path, a small labelled switch "Practise without the camera" (`role="switch"`, off by default). One sentence says why the camera is needed before any permission request.
- **Load errors** appear only in a dev-only panel, never on the Hub; failed apps are omitted from production.

## Look bar

Felina's rule set for every screen. It wins over older lines in this file that conflict: the four-door Hub and the "Make your own lesson" door, the Hub hero paragraph and its sub-line, the one-footer-disclaimer line, the "at most two large buttons" stage rule, the "You" and "Bones shows you" stage labels, the grey `--bg-panel` stage around the work object, and the full set of top-bar controls on a board screen. Specs: `.kiro/specs/screens-look`.

- The thing you play with fills at least 55% of the screen.
- At rest a screen shows at most 25 words outside Bones's speech bubble.
- No bordered grey panel around the work object.
- Every touch gets a visible and audible response within 100 ms. With sound off, the visible response still shows.
- An inactive part is a dimmer shade of its colour, never grey.
- Disclaimers, key lists and sources live in the info sheet, not on the screen.
- Nothing scrolls at 1280x720 or on a phone.

A UI task is done only when the screen matches its brief at 1280x720 (what fills the screen, sizes, colours, motion, and what must NOT appear), not merely when tests pass.

## Characters

- **Bones:** bone-white rounded SVG skeleton, soft `--glow-bone`, large expressive eyes. Required expressions: `happy`, `thinking`, `cheering`. Expression is shown by eye and mouth shape and a small icon-free pose change, not colour alone. The expression is chosen from a coach event type, never from a judgement made by the model.
- **Ghost:** soft floating ghost (SVG) for Ghost Writer, with a gentle bob. Also used in the paused overlay and, in small versions, as the ambient ghosts.
- Both animate gently (bob, blink, small wave) using CSS or canvas, with periods of 3s or longer and no flashing. Under `prefers-reduced-motion: reduce` they render as a static pose with no loops.
- Characters are decorative: `aria-hidden="true"` unless they convey state not available as text.

## Calibration

- Shown as a friendly illustrated checklist, not a bullet list. Each step is a row with an icon (for example: camera, hand, full body in frame, light), a short label, and a status badge with an icon and text: `done` (check), `needs attention` (warning shape + hint text), `waiting` (hourglass). Colour reinforces but never carries the status.
- Hints name the fix in plain words ("Step back so I can see your elbows").
- The list is a real `<ul>` or `role="list"` with each row's status readable by screen readers, and calibration is fully completable by keyboard. A "Skip, use the keyboard" path is available where one exists.

## Paused state

- Both pause messages sit in the **status dock**, a strip in the page flow directly below the work area (the camera and skeleton box and the board), never over the video, the board or the face (camera-mirror-fix). One message shows at a time: a manual pause over a tracking loss over a hint. A message about something that is not a body part (a wrong column or zone) uses a small status card in the same dock (`role="status"`, 16px or larger text, at most about 15% of the viewport height).
- A **manual pause** (the learner pressed Pause) shows a compact card in the dock (`--radius-md`, no backdrop) with a small Ghost, the title "Paused", one sentence explaining why, and a primary "Resume" button (48px). It is a labelled `role="region"` and not a modal dialog, because it covers nothing. Focus moves to Resume and returns to the Pause control on close. Esc resumes. The gate still stops all judging while it is open. No slide under reduced motion.
- A **tracking loss** (the camera cannot see a required part) shows a compact, non-modal banner in the dock, at most about one fifth of the viewport height, so the learner can still see themselves above it. It has a small Ghost, the title "I can't see you" and one line naming the lost required part ("I lost your right hand. Hold it up in front of the camera.") plus "Nothing counts while I cannot see you." It is `role="status"` with `aria-live="polite"`, takes no focus, has no backdrop, no focus trap and no button (it closes by itself when tracking returns), and never takes the pointer. It slides in only when motion is allowed. Only parts the current item needs can cause it.
- Neither ever reads as a mistake: no `--danger` colour, no outline on body parts (see correctness.md).

## Buttons and focus

- Large pill buttons (`--radius-pill`), at least 48px tall (56px for the primary action), horizontal padding at least `--space-4`, display font.
- **Primary:** `--accent-warm` fill, `--on-warm` text. **Secondary:** transparent fill, 2px `--bone` border, `--bone` text. **Ghost/icon (top bar):** panel-coloured fill, bone text. One primary button per screen.
- Disabled buttons keep 3:1 contrast on the border and show a text reason where it is not obvious. Never remove a control to disable it.
- Focus: `:focus-visible` shows a 3px `--focus-ring` outline with 3px offset on every interactive element, never `outline: none` without a replacement. The ring is visible on both the dark background and the panels.
- Hover and press states change shape or lift (translate and shadow), not only colour.

## Motion

- All loops, glows that pulse, flashes, twinkling stars, drifting fog and parallax sit behind a single token, `--motion-ok`, resolved from `prefers-reduced-motion` and the visible **Motion on/off toggle** (in the top bar and on the Hub). When reduced or off, replace them with static indicators: a success shows a steady glow plus a check icon, not a pulse. The toggle can turn motion off but never on against the OS setting.
- No flashes faster than 3 per second anywhere.

### Ambient Halloween motion

- 2 to 4 small, cute ghosts float and drift across the hub and the lesson stage (SVG moved with CSS transforms, or one small canvas). A bat flits across at most once every 20 seconds, one at a time. Candles and pumpkins glow-pulse. Fog drifts slowly.
- Ambient elements are decorative: `aria-hidden="true"`, `pointer-events: none`, never focusable, never the only carrier of meaning.
- **Keep-out rule:** an ambient sprite never overlaps the work area, the tracked-hand overlay, the speech bubble or an open dialog. The stage passes keep-out rectangles to the ambient layer, which clamps or reroutes sprites.
- **Performance:** a small sprite budget, no per-frame layout reads, pause when the tab is hidden. An FPS governor turns ambient motion off when the camera loop stays below the target FPS (20), and back on only after a longer recovery streak.
- Under `prefers-reduced-motion: reduce` (or Motion off) ghosts, candles and pumpkins are static in fixed positions outside the keep-out rectangles, and fog is a static gradient.
- Friendly-spooky: rounded shapes, smiling faces, slow speeds, no sudden appearances.

## Progress, feedback and reward

- **Progress row:** at the top of a lesson, one candle or pumpkin per item (default pumpkin; an app theme may choose candle). Lit when the item is passed, shown by shape (flame or carved glow versus plain) as well as colour. It is a list with an accessible name ("Progress: 3 of 8 lit"), each icon reads "Item 3, lit" or "Item 3, not yet", and the current item has an outline and `aria-current="step"`.
- **Correct:** ghosts swirl around the edge of the work area, the item's pumpkin lights, a short celebration (2 seconds at most) and an optional quiet chime. Sound is off by default when voice is off. Static glow plus check icon plus text when motion is off.
- **Near miss (`mistake`):** the teacher points at the exact part or element to fix on the stage. The part also gets a `--danger` outline and a text label. Pointing comes from the structured mistake event, never from model output.
- **Uncertain or tracking loss:** a gentle "I can't see your hand" bubble from the teacher. Never `--danger`, never counted as a mistake or as correct, never commits anything (see Paused state).
- Every meaningful animation has a text equivalent in the bubble or a live region.
- **Spell-book recap:** at the end of a lesson an open-book page shows one entry per item with stars (shapes plus "3 of 3 stars" text), a total ("You earned 14 of 18 stars."), items to revisit, and one primary button. Not a text log. Stars come from a pure function of recorded attempts. With motion off all stars show at once, statically.

## Styleguide route

- `/styleguide` renders live: every colour token with name, value and contrast ratio; the type scale in Latin and Tamil samples; spacing and radius samples; shadows and glow; buttons (primary, secondary, icon, disabled, focus state); top bar with the Motion toggle; the hub scene, hero with waving Bones, doors (including "Make your own lesson") and footer line; the ambient layer; a lesson stage with placeholder content, the teacher with a speech bubble and a demo overlay sample; progress row (unlit, partly lit, all lit); Tools tray closed and open; settings and info sheets; reward, near-miss pointer and uncertain bubble; the spell book; Bones in all three expressions; the Ghost; calibration checklist with all three statuses; the paused overlay card.
- It needs no camera, voice or network (fonts fall back). It is keyboard-navigable and passes the same contrast rules. It lives in `/skeleton/shell` and names no app in code.

## Implementation notes

- Define colours, glow, radii, fonts, shadows and spacing as shared design tokens (CSS variables) in `/skeleton`; app themes override only the allowed accents.
- 2D canvas rendering. Keep glow cheap (layered strokes or `shadowBlur` at a small radius, at most 12px) to hold 20+ fps.
- Characters and icons are inline SVG with `currentColor` or token fills, so they scale without blur and need no extra network requests.
- Testable rules: unit test the token contrast table (AA), assert a `:focus-visible` rule exists, assert every top bar control has an accessible name, and assert the reduced-motion media query disables animations.
