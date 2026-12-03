# Requirements Document

> Note: Bones Sign, Ghost Writer and Air Braille were removed on 2 Dec 2026. Mentions of them below are historical.

> Note: hand tracking, Author Mode, voice and the server were removed on 3 Dec 2026 (lean-skeleton). Mentions of them below are historical.

## Introduction

This spec gives the Skeleton shell a real visual design, implementing `.kiro/steering/theme.md` (the single source of truth for colours, type, layout and components). It restyles and re-lays-out screens that already exist under `skeleton-core` and `skeleton-extensions`: the home screen, the camera explanation and unavailable screens, calibration, the lesson screen, the paused state, the recap, Author Mode and the coach skins. It adds shared UI components, two SVG characters (Bones and the Ghost), a font loader, and a `/styleguide` route.

Today the shell is native, unstyled controls stacked at the top-left, a single canvas with no panels, no camera context and no characters. After this spec the shell looks like a modern kids' learning app at night, friendly-spooky and child-safe, without changing any judging, tracking, voice or recap behaviour.

Scope limits:

- No change to judging, gates, checkers, interpreters, lesson engine, relay protocol or recap logic. Only presentation, layout and the generic data the presentation needs (an icon and an audience line per App).
- No App names or App ids in `/skeleton`. Apps supply only text (title, description) and two optional manifest fields (`icon`, `audience`). Apps do not draw, style the shell or load fonts.
- `/apps/*` are not edited by this spec. Each App adds its own `icon` and `audience` in its own work.
- No deployment and no AWS resources.

Terms from skeleton-core and skeleton-extensions keep their meaning here.

## Glossary

- **Theme_Spec**: `.kiro/steering/theme.md`. Where this document and the Theme_Spec differ, the Theme_Spec wins.
- **Token**: A CSS custom property defined once in `skeleton/ui/tokens.css`. The Token names keep the existing `--bones-` prefix (design.md, "Token names").
- **Token_Table**: The table of Tokens, values and contrast ratios in the Theme_Spec.
- **Stage**: The full-height centred page frame that holds the Top_Bar, the main area and the Bottom_Bar of the lesson screen and of every shell screen.
- **Top_Bar**: The header with the Bones logo, the app name and the Bar_Controls.
- **Bar_Control**: A small icon-and-label control in the Top_Bar: voice, captions, pause, back.
- **Demo_Panel**: The left panel, titled "Bones shows you" (or the coach's display name, Req 9.3), showing the coach replaying the recorded skeleton.
- **You_Panel**: The right panel, titled "You", showing the Camera_Preview behind the learner skeleton.
- **Camera_Preview**: The live camera image in the You_Panel, mirrored and dimmed.
- **Bottom_Bar**: The coach Speech_Bubble and the Primary_Action.
- **Speech_Bubble**: The bubble with the coach's head and the caption text.
- **Primary_Action**: The one large primary button of a screen.
- **Character_Bones**: The inline SVG Bones character (hero, bubble avatar, styleguide). It is separate from the canvas Coach_Skin that replays the Recording.
- **Character_Ghost**: The inline SVG ghost (Ghost Writer coach, paused overlay, styleguide).
- **Expression**: One of `happy`, `thinking`, `cheering`. Mapped from the existing Coach_Expression (design.md, "Expression mapping").
- **Icon_Id**: A value from the fixed Skeleton icon set that an App may name in its manifest (design.md, "Icon set").
- **Card**: A single focusable link or button on the home screen with an icon, title, one line and an audience line.
- **Calibration_Checklist**: The list of calibration rows with an icon, a label and a status badge.
- **Paused_Overlay**: The modal card shown on pause or tracking loss.
- **Motion_Token**: The `--bones-motion-ok` Token, resolved from `prefers-reduced-motion`, behind which every loop, pulse and twinkle sits.
- **Styleguide**: The `/styleguide` route that renders every Token and component.
- **Reduced_Motion**: `prefers-reduced-motion: reduce`.

## Requirements

### Requirement 1: Design tokens

**User Story:** As a designer and a developer, I want every colour, radius, font, shadow and spacing value defined once, so that the whole shell and every App theme look consistent and can be checked by tests.

#### Acceptance Criteria

1. THE Skeleton SHALL define every Token of the Token_Table once, in `skeleton/ui/tokens.css`, with the values of the Token_Table.
2. THE Skeleton SHALL define the gradient background, the star layer and the fog layer as Tokens or shared classes in the same stylesheet, with at most 60 star dots and a star opacity of at most 0.5.
3. THE Skeleton SHALL NOT use a literal colour, radius, font family or shadow in any component stylesheet or in any DOM-building code, except inside `tokens.css` and inside the SVG character sources that use `currentColor` or Tokens.
4. WHEN an App theme overrides a Token, THE Skeleton SHALL honour the override only for `--bones-accent-warm` and the decoration Tokens. The background, panel, bone, learner accent, text, danger and focus Tokens SHALL stay fixed.
5. THE canvas code that reads colours (avatar, coach skins) SHALL read them from the Tokens through computed style, with no hard-coded colour.
6. THE glow SHALL use layered strokes or a blur radius of at most 12px.
7. THE old Tokens that the Token_Table replaces SHALL be removed or kept as aliases of the new Tokens, and no component SHALL read a removed Token.

### Requirement 2: Fonts

**User Story:** As a learner who reads English or Tamil, I want a friendly rounded display font and a readable body font that both cover my language, so that headings and lesson text look right.

#### Acceptance Criteria

1. THE Skeleton SHALL load the display font Baloo Thambi 2 and the body fonts Noto Sans and Noto Sans Tamil from Google Fonts with one CSS2 stylesheet request, using the URL in the Theme_Spec, with `display=swap`, and with `preconnect` links for `fonts.googleapis.com` and `fonts.gstatic.com`.
2. THE Tokens `--bones-font-display` and `--bones-font-body` SHALL list the font stacks of the Theme_Spec, with the Tamil family second and `system-ui, sans-serif` last.
3. IF the fonts fail to load, THEN THE Skeleton SHALL stay fully usable with the fallback fonts and SHALL NOT hide text while loading.
4. THE Skeleton SHALL set body text to at least 16px with a line height of at least 1.5, and Tamil text (`:lang(ta)`) to a line height of at least 1.7 and `letter-spacing: normal`.
5. THE Skeleton SHALL use the display font for the logo, headings, buttons and card titles, and the body font for all other text.
6. WHEN text is in a known language, THE Skeleton SHALL carry a `lang` attribute (`en` or `ta`) on the element that holds it. The Skeleton SHALL set `lang` from the lesson's declared language where one exists.
7. THE font choices SHALL be re-verified against the Google Fonts metadata before release (Theme_Spec "Typography"), and Tamil rendering at small sizes on a low-end Android phone SHALL be marked as a human check.

### Requirement 3: Contrast and accessibility of the token table

**User Story:** As a learner with low vision, I want every text and control to meet WCAG AA on the dark background, so that I can read and use everything.

#### Acceptance Criteria

1. THE Skeleton SHALL meet a contrast ratio of at least 4.5:1 for every text Token over every background Token it is used on, and at least 3:1 for large text, for button and control borders, and for the focus ring.
2. THE test suite SHALL parse `tokens.css`, compute the WCAG contrast of every declared text, accent, danger and on-colour pair, and fail the build when a pair is below its threshold.
3. THE test suite SHALL check that the contrast ratios printed in the Theme_Spec Token_Table equal the computed ratios to one decimal place.
4. THE Skeleton SHALL NOT use colour as the only signal for any state: success also shows a check icon and text, a mistake also shows an outline and a label, a toggle also changes its icon and `aria-pressed`, a calibration status also shows an icon and text.

### Requirement 4: Buttons and focus

**User Story:** As a learner, I want large friendly buttons with a clear main action and a visible focus ring, so that I know what to press and where I am by keyboard.

#### Acceptance Criteria

1. THE Skeleton SHALL style every `button` and link-button as a pill (`--bones-radius-pill`) at least 48px tall, with horizontal padding of at least `--bones-space-4` and the display font.
2. THE Skeleton SHALL provide three variants: primary (amber fill, `--bones-on-warm` text), secondary (transparent, 2px bone border, bone text) and icon (panel fill, bone text, 44px minimum hit area). THE Primary_Action SHALL be at least 56px tall.
3. THE Skeleton SHALL show at most one primary button on any screen.
4. THE Skeleton SHALL show a `:focus-visible` outline of `--bones-focus-width` (3px) in `--bones-focus-color` with an offset of 3px on every interactive element, on the page background and on the panels.
5. THE Skeleton SHALL NOT set `outline: none` or `outline: 0` without a replacement focus indicator.
6. WHEN a button is hovered or pressed, THE Skeleton SHALL change its shape or position (a lift or a press by translate and shadow), not only its colour. WHERE Reduced_Motion applies, THE change SHALL be a shadow or border change with no transform transition.
7. WHEN a button is disabled, THE Skeleton SHALL keep its border at 3:1 contrast and show a text reason where the reason is not obvious. THE Skeleton SHALL NOT remove a control to disable it.
8. THE button builder SHALL require an accessible name, and SHALL throw in development when a button has neither visible text nor an `aria-label`.

### Requirement 5: Base components

**User Story:** As a developer, I want a small set of shared UI components, so that every screen is built from the same parts and the styleguide shows the real thing.

#### Acceptance Criteria

1. THE Skeleton SHALL provide, in `skeleton/ui/`, builders for: button (three variants), panel (titled, with a heading, `--bones-radius-lg`, panel fill, soft shadow, padding of at least `--bones-space-4`), card, speech bubble, top bar with Bar_Controls, status badge, and stage.
2. EACH builder SHALL take a `Document` and plain data, return an element, and attach no global state, so that it renders in jsdom.
3. THE panel builder SHALL render its title as a heading and SHALL associate the panel with it by `aria-labelledby`.
4. THE Speech_Bubble SHALL carry `aria-live="polite"` (and `aria-live="off"` only while the running transcript log is visible and announces the same text), SHALL contain the Character_Bones head (or the Character_Ghost head for a ghost coach) with its tail pointing at the character, and SHALL always show the caption text of the active prompt.
5. THE Top_Bar SHALL show the Bones logo (a small skull SVG) and the app name on the left, and the Bar_Controls on the right, each with an accessible name, a visible label or tooltip, a 44px minimum hit area, and a toggle state shown by `aria-pressed` and a change of icon.
6. THE Top_Bar order in the DOM SHALL be the tab order: logo and name, voice, captions, pause, back.
7. THE status badge SHALL show an icon and a text for each of `done`, `needs attention` and `waiting`, with colour as reinforcement only.

### Requirement 6: Background and motion

**User Story:** As a learner who is sensitive to motion, I want the decoration to stay still when my system asks for less motion, so that the app is comfortable.

#### Acceptance Criteria

1. THE Stage background SHALL be the gradient of the Theme_Spec with the static star layer and the fog layer.
2. WHERE Reduced_Motion does not apply, THE stars MAY twinkle with a period of at least 3 seconds and no flash faster than 3 per second.
3. THE Skeleton SHALL put every loop, pulse, twinkle, parallax and bob behind the Motion_Token. WHERE Reduced_Motion applies, THE Motion_Token SHALL turn all of them off and every animated element SHALL show a static pose.
4. WHERE Reduced_Motion applies, THE success glow SHALL be a steady glow plus a check icon and text, not a pulse.
5. THE stylesheet SHALL contain a `@media (prefers-reduced-motion: reduce)` rule that sets `animation: none` and `transition: none` for every decorative animation, and a test SHALL assert it.
6. WHEN the `prefers-reduced-motion` setting changes while a screen is open, THE Skeleton SHALL apply the new setting without a reload, using the existing `watchReducedMotion` for canvas drawing.

### Requirement 7: Character_Bones

**User Story:** As a child, I want Bones to be a friendly skeleton friend with a face that shows how he feels, so that I want to practise with him.

#### Acceptance Criteria

1. THE Skeleton SHALL provide Character_Bones as an inline SVG builder: a rounded bone-white skull, large friendly eyes, a smile or calm mouth, and a waving bony hand, with the soft `--bones-glow-bone` glow and fills from Tokens or `currentColor`.
2. THE builder SHALL accept an Expression of `happy`, `thinking` or `cheering` and a size, and SHALL draw each Expression with a different eye and mouth shape and a small pose change (hand up, hand at chin, both hands up), not by colour.
3. THE Character_Bones SHALL NOT have hollow, empty, angry, sad, bleeding, cracked or frightening features, and no Expression SHALL exist for them.
4. THE Skeleton SHALL choose the Expression from the coach event only, through a pure function from the existing Coach_Expression (`friendly`, `encouraging`, `cheering`) to Expression, and never from text produced by a language model.
5. THE Character_Bones SHALL animate gently (a bob, a blink, a small wave) with periods of at least 3 seconds. WHERE Reduced_Motion applies, THE Character_Bones SHALL render as a static pose with no loop.
6. THE Character_Bones SHALL carry `aria-hidden="true"` unless it conveys a state that is not available as text.

### Requirement 8: Character_Ghost and coach skins

**User Story:** As a child learning to write, I want a soft floating ghost as my coach, so that Ghost Writer feels different from the skeleton apps.

#### Acceptance Criteria

1. THE Skeleton SHALL provide Character_Ghost as an inline SVG builder: a soft translucent ghost with round shining eyes, a smile or calm mouth and a scalloped hem, with a gentle bob.
2. THE Character_Ghost SHALL support the same three Expressions as Character_Bones and the same accessibility rules (Req 7.2 to 7.6).
3. WHEN the active Coach_Skin is `ghost`, THE Speech_Bubble avatar, the Paused_Overlay peek and the coach name in panel titles and labels SHALL use the Character_Ghost and the ghost's display name. WHEN it is `bones`, THEY SHALL use the Character_Bones and "Bones".
4. THE canvas Coach_Skins (`bones`, `ghost`) SHALL keep drawing the demonstration from the Recording, and their palette SHALL come from the Tokens (Req 1.5).
5. THE SVG characters SHALL need no network request and SHALL scale without blur.

### Requirement 9: Stage layout (lesson screen)

**User Story:** As a learner, I want to see Bones on one side and myself on the other, with the coach's words and one big button below, so that the screen explains itself.

#### Acceptance Criteria

1. THE lesson screen SHALL render in the Stage (`min-height: 100dvh`, content centred, maximum width about 1280px, generous padding) with the Top_Bar, the main area and the Bottom_Bar in that order.
2. THE main area SHALL hold two panels side by side: the Demo_Panel on the left and the You_Panel on the right. BELOW 900px width THE panels SHALL stack with the Demo_Panel first.
3. THE Demo_Panel title SHALL be "Bones shows you" for the `bones` coach. For another coach THE title SHALL use that coach's display name from the existing coach name mechanism. The text SHALL come from the Skeleton, never from an App.
4. THE You_Panel title SHALL be "You", in the learner accent.
5. THE Bottom_Bar SHALL show the Speech_Bubble with the active caption and the Primary_Action with the label of the current step ("Start", "Try again", "Next" or the existing equivalent).
6. EVERY spoken prompt SHALL have its caption in the Speech_Bubble. THE captions control SHALL hide only the running transcript and SHALL NOT hide the active prompt.
7. THE existing controls of the lesson (demo controls, input host, caption panel, heard line, end-lesson button) SHALL keep their behaviour and SHALL move into the layout: demo controls in or under the Demo_Panel, the input host and heard line in or under the You_Panel, the running transcript beside or under the Bottom_Bar, the end-lesson button as a secondary button.
8. THE tab order SHALL be Top_Bar, panels, Speech_Bubble, Primary_Action, and nothing SHALL overflow horizontally at 320px width.
9. THE avatar SHALL draw the demonstration into the Demo_Panel canvas and the learner skeleton and overlays into a canvas in the You_Panel, each with the panel's size, with no divider or chip that the panel title replaces. THE mistake outline and its text label SHALL remain drawn on the part that is wrong.
10. THE avatar's mirroring SHALL stay a visual preview only and SHALL NOT change anatomical left and right (correctness.md).
11. THE avatar frame rate SHALL stay at or above 20 fps on the reference device, with the glow cost bounded by Req 1.6 (needs human).

### Requirement 10: Camera preview

**User Story:** As a learner, I want to see myself softly behind my skeleton, so that I know the camera sees me and where I am in the frame.

#### Acceptance Criteria

1. WHILE the camera is on, THE You_Panel SHALL show the Camera_Preview mirrored (`scaleX(-1)`) at about 25% opacity behind the learner skeleton canvas, using the stream the tracker already holds. THE Skeleton SHALL NOT open a second camera request.
2. THE Camera_Preview SHALL be decorative (`aria-hidden="true"`, `muted`, `playsInline`) and SHALL NOT receive focus.
3. THE mirroring SHALL be CSS only on the preview element and SHALL NOT change any landmark, any checker input or any left or right label.
4. IF the camera is off, denied or not used by the App (an App with no landmarkers or a non-camera path), THEN THE You_Panel SHALL show an illustrated friendly placeholder with a text line that names the non-camera path where one exists.
5. WHEN the lesson ends or the learner leaves, THE Skeleton SHALL stop and remove the preview element along with the camera, and no preview track SHALL stay live.
6. THE camera and microphone permission screens SHALL keep explaining why they ask (accessibility.md) in the new style.

### Requirement 11: Home hero

**User Story:** As a first-time visitor, I want to meet Bones and understand what the app is in one glance, so that I want to try it.

#### Acceptance Criteria

1. THE home screen SHALL show a hero with Character_Bones (happy, waving) beside the tagline "Free after-school lessons from a skeleton who never goes home." in the display font, as the page's `h1` or as text associated with it.
2. THE home screen SHALL show the one-line practice-companion notice ("Bones is a practice companion, not a replacement for human teachers.", the existing `PRACTICE_NOTICE`).
3. THE hero SHALL stack vertically on narrow screens with nothing overflowing at 320px.
4. THE hero SHALL carry no App name.

### Requirement 12: App cards and manifest fields

**User Story:** As a learner or a parent, I want each app shown as a clear card with an icon, a title, a short line and who it is for, so that I can choose.

#### Acceptance Criteria

1. THE home screen SHALL show one Card per registered App in a responsive grid: 4 across at wide widths, 2 across at medium widths, 1 across on narrow screens.
2. EACH Card SHALL be one focusable element (a button or a link) that contains: an SVG icon, the title, the description as the one line, and the audience line. THE Card's accessible name SHALL include the title and the audience.
3. THE Lesson_Manifest SHALL accept two optional fields: `icon`, whose value is an Icon_Id, and `audience`, a non-empty string of at most 80 characters.
4. IF `icon` is not an Icon_Id, THEN THE Manifest_Parser SHALL return an error naming the field path and the value. IF `audience` is empty or longer than 80 characters, THEN THE Manifest_Parser SHALL return an error naming the field path.
5. WHEN `icon` is absent, THE Card SHALL use the default icon. WHEN `audience` is absent, THE Card SHALL show no audience line.
6. THE manifest printer SHALL print `icon` and `audience` when present, and parse then print then parse SHALL give an equal manifest.
7. THE Skeleton SHALL own the icon drawings. An App SHALL NOT supply SVG, an image or a URL.
8. WHEN a Card is hovered or focused, THE Skeleton SHALL lift it slightly (no lift under Reduced_Motion, a border change instead) and show the focus ring.
9. THE existing behaviour SHALL stay: an App with no landmarkers shows one plain start path, an App with a non-camera path offers it, and Apps that failed to load are listed in their own section with their errors.
10. THE Card SHALL show the description and the audience exactly as the manifest gives them, so that an App can state its own notice (for example that it is a practice companion) in its manifest text, and THE Skeleton SHALL contain no App-specific text for it.

### Requirement 13: "Make your own lesson" card

**User Story:** As a volunteer or a teacher, I want an obvious way to make my own lesson, so that I can teach something new.

#### Acceptance Criteria

1. THE home screen SHALL show a "Make your own lesson" card after the App cards, with a dashed `--bones-accent-warm` border, a plus icon and one line of text, visually distinct from the App cards.
2. THE card SHALL open Author Mode and SHALL be one focusable element reachable by keyboard.
3. THE card SHALL replace the existing "Open Author Mode" section, and Author Mode SHALL stay reachable from the home screen.

### Requirement 14: Calibration checklist

**User Story:** As a learner, I want to see which parts the camera can and cannot see and what to do about it, so that I can fix my position quickly.

#### Acceptance Criteria

1. THE calibration screen SHALL show the Calibration_Checklist as a real list (`ul`) of rows, each with an icon for the part (for example camera, hand, full body, light), a short label, and a status badge.
2. EACH status SHALL be one of `done` (check icon), `needs attention` (warning shape and hint text) and `waiting` (hourglass icon), each with a text, so colour is not the only signal.
3. EACH `needs attention` row SHALL show a hint in plain words that names the fix (for example "Step back so I can see your elbows"), from the existing calibration text where it exists.
4. EACH row's status SHALL be readable by a screen reader as text, and THE list SHALL update the status without moving focus.
5. CALIBRATION SHALL be fully completable by keyboard, and WHERE a keyboard path exists THE screen SHALL offer "Skip, use the keyboard".
6. THE calibration rows SHALL still come from the existing `calibrationRows` function, and this spec SHALL NOT change which parts are required or detected.
7. THE calibration screen SHALL be shown in the Stage with the You_Panel and the Camera_Preview so that the learner sees themselves while adjusting.

### Requirement 15: Paused overlay

**User Story:** As a learner whose tracking dropped or who paused, I want a calm card that tells me why and lets me resume, so that I never feel I did something wrong.

#### Acceptance Criteria

1. WHEN the gate is Paused (manual pause or tracking loss), THE Skeleton SHALL show the Paused_Overlay: a large centred card (`--bones-radius-lg`, soft shadow) over a dimmed backdrop of at most 70% black, with the Character_Ghost peeking over one edge, a title ("Paused" or "I can't see you"), one sentence of reason, and a primary "Resume" button.
2. THE overlay SHALL have `role="dialog"`, `aria-modal="true"` and an accessible name, and SHALL trap focus inside while open.
3. WHEN the overlay opens, THE Skeleton SHALL move focus into the card. WHEN it closes, THE Skeleton SHALL return focus to the control that had it before.
4. WHERE the pause was manual, THE Esc key SHALL resume. WHEN the pause is a tracking loss, THE overlay SHALL close when tracking returns, and SHALL NOT claim the learner paused.
5. THE overlay SHALL NOT use the danger colour or an outline on a body part, and SHALL NOT count as or read as a mistake (correctness.md).
6. THE overlay SHALL appear and disappear without a loop animation. WHERE Reduced_Motion applies, THE Ghost SHALL be static.
7. THE existing pause and resume behaviour of the gate and the voice SHALL be unchanged.

### Requirement 16: Recap screen

**User Story:** As a learner, I want the end of a lesson to feel like a small celebration, so that I feel proud and want to come back.

#### Acceptance Criteria

1. THE recap SHALL render in the Stage as a panel with the coach character with the `cheering` Expression, the heading "Lesson recap", the plain recap text, and a Primary_Action to go home.
2. THE "Made by AI" badge for a creative recap SHALL keep its text and gain an icon, and the "Making a creative recap…" waiting state SHALL show an icon and text.
3. WHERE Reduced_Motion does not apply, THE recap MAY show a steady glow fade. NO flash faster than 3 per second SHALL be used.
4. THE recap text, badge and flow (the plain-text fallback, the creative text, the language) SHALL be unchanged.

### Requirement 17: Author Mode

**User Story:** As a volunteer who makes lessons, I want Author Mode to look and feel like the rest of the app, so that I trust it.

#### Acceptance Criteria

1. THE Author Mode screen SHALL render in the Stage with the Top_Bar (back control), the preview in a panel with the Camera_Preview, the recording controls as pill buttons with one primary, and the gradeability text and notes in the shared panel style.
2. THE Author Mode screen SHALL show a recording state by text and icon, not by colour alone.
3. ALL existing Author Mode behaviour (recording, saving, gradeability check, manifest output) SHALL be unchanged.

### Requirement 18: Other shell screens

**User Story:** As a learner, I want the camera explanation, the "camera unavailable" screen and the error screens to look like the rest of the app.

#### Acceptance Criteria

1. THE explanation screen, the unavailable screen and the no-apps and failed-apps messages SHALL be rendered with the shared Stage, panels and buttons, with the Character_Bones (thinking for explanation, happy for success) and one primary action each.
2. THE `role="alert"`, the focus moves and the modal flags of these screens SHALL be kept.
3. THE "Back to home" control SHALL be a Bar_Control in the Top_Bar.

### Requirement 19: Styleguide route

**User Story:** As a designer, a judge or a developer, I want one page that shows every token and component, so that I can review the design without a camera or a network.

#### Acceptance Criteria

1. THE Skeleton SHALL serve the Styleguide at `/styleguide`, and SHALL also open it for `#/styleguide`, so that it works on static hosting without a rewrite.
2. THE Styleguide SHALL render live: every colour Token with its name, value and contrast ratio (computed from the Token); the type scale with Latin and Tamil samples; the spacing and radius samples; the shadows and glow; the buttons (primary, secondary, icon, disabled, focus state); the Top_Bar; the two panels with placeholder content; the Speech_Bubble; Character_Bones in the three Expressions; Character_Ghost; the Calibration_Checklist with all three statuses; the Paused_Overlay card; an App card and the "Make your own lesson" card.
3. THE Styleguide SHALL need no camera, microphone, voice relay or network (the fonts may fall back), and SHALL use only generic sample text with no App names.
4. THE Styleguide SHALL be keyboard-navigable and SHALL meet the same contrast and focus rules.
5. THE Styleguide SHALL live in `skeleton/shell/` and SHALL import the same builders the real screens use, not copies.
6. THE Paused_Overlay in the Styleguide SHALL be shown as an inline sample (not modal) so that it does not trap focus on the page.
7. THE route SHALL NOT start the tracker, the voice client or the shell's lesson flow.

### Requirement 20: Accessibility across screens

**User Story:** As a learner who uses a keyboard, a screen reader or captions, I want every redesigned screen to work for me.

#### Acceptance Criteria

1. EVERY control on every redesigned screen SHALL be reachable and operable by keyboard with a visible focus ring, in a logical order.
2. EVERY spoken prompt SHALL keep its on-screen caption, and every screen SHALL keep a non-camera or non-voice path where one exists.
3. EVERY screen SHALL have one `h1` or an equivalent labelled `main`, a sensible heading order, and landmark regions for the Top_Bar (`header`), the main area (`main`) and the Bottom_Bar.
4. THE live regions (Speech_Bubble, caption log, calibration status) SHALL stay `polite` and SHALL NOT repeat the same text twice.
5. THE Skeleton SHALL keep text contrast at WCAG AA or better on every surface (Req 3).
6. THE Skeleton SHALL keep a `<noscript>` or load-failure message in `index.html` that is readable on the dark background.

### Requirement 21: Skeleton boundary

**User Story:** As the maintainer of the template, I want the design to stay in the Skeleton and stay generic, so that Apps remain only a manifest, a checker and a theme.

#### Acceptance Criteria

1. THE Skeleton SHALL contain no App name, App id or App-specific branch for any part of this spec.
2. THE Public_API SHALL expose to Apps only the Icon_Id type and the allowed theme override Tokens. IT SHALL expose no DOM builder, font loader or character drawing.
3. THE `check-boundaries` script SHALL keep passing.
4. THE new `icon` and `audience` fields SHALL be the only manifest change, and both SHALL be optional so that existing manifests stay valid.

### Requirement 22: Tests and human checks

**User Story:** As the maintainer, I want automated tests where they are meaningful and a clear list of what needs human eyes, so that I know what is verified.

#### Acceptance Criteria

1. THE test suite SHALL include: the token contrast test (Req 3), a test that a `:focus-visible` rule exists and that no stylesheet uses `outline: none` without a replacement (Req 4), a test that every Bar_Control has an accessible name (Req 5.5), jsdom render tests for every builder and screen (stage, home, cards, calibration, paused, recap, author, unavailable), a reduced-motion test (Req 6.5, 6.6), an Expression-mapping test (Req 7.4), a manifest `icon` and `audience` parse and print round-trip test (Req 12), and a Styleguide route test (Req 19).
2. THE render tests SHALL assert structure, accessible names, `aria-*` state, focus movement, tab order, and the absence of App names, and SHALL NOT assert pixel values.
3. THE existing tests SHALL keep passing. WHERE a test asserts old text or structure that this spec changes on purpose, THE test SHALL be updated in the same task and the change SHALL be noted in that task.
4. THE tasks that need a person looking at a real screen, a real camera or a real device SHALL be marked **(needs human)**: overall look and feel, spooky-but-not-scary review by an adult and a child, Tamil rendering at small sizes, the 20 fps check with the glow, the 320px layout on a real phone, and the camera preview alignment.
5. THE build (`tsc`, boundary check, `vite build`) SHALL pass.
