Experimental: hidden from the hub and not part of the current release.

# Bones Sign

Bones Sign is a practice companion, not a replacement for Deaf teachers.

Bones Sign checks single signs: handshape, location, movement and face. It does not understand sentences or grammar.

Bones shows a sign with a recorded skeleton, watches the learner copy it, names the part that differs, and lets them try again. The judging is deterministic code. The voice only phrases what the code found.

## The 12 signs

No dictionary entry has been chosen and no sign has been recorded yet. Until a person does that (tasks 11.1 to 11.3), every sign is `pending-recording` and the release check fails. No sign is `reviewed`.

| Sign | Citation | Variant | Status | Takes | Signers | Deaf signers |
|---|---|---|---|---|---|---|
| hello | placeholder, no entry yet | none chosen | pending-recording | 0 of 3 to 5 | none | 0 |
| thank-you | placeholder, no entry yet | none chosen | pending-recording | 0 of 3 to 5 | none | 0 |
| please | placeholder, no entry yet | none chosen | pending-recording | 0 of 3 to 5 | none | 0 |
| yes | placeholder, no entry yet | none chosen | pending-recording | 0 of 3 to 5 | none | 0 |
| no | placeholder, no entry yet | none chosen | pending-recording | 0 of 3 to 5 | none | 0 |
| eat | placeholder, no entry yet | none chosen | pending-recording | 0 of 3 to 5 | none | 0 |
| drink | placeholder, no entry yet | none chosen | pending-recording | 0 of 3 to 5 | none | 0 |
| more | placeholder, no entry yet | none chosen | pending-recording | 0 of 3 to 5 | none | 0 |
| help | placeholder, no entry yet | none chosen | pending-recording | 0 of 3 to 5 | none | 0 |
| sorry | placeholder, no entry yet | none chosen | pending-recording | 0 of 3 to 5 | none | 0 |
| friend | placeholder, no entry yet | none chosen | pending-recording | 0 of 3 to 5 | none | 0 |
| good | placeholder, no entry yet | none chosen | pending-recording | 0 of 3 to 5 | none | 0 |

## Dictionary variants

None chosen yet. When a sign has regional or dictionary variants, the variant used is named in `lesson.json` and shown to the learner.

## Recording takes

1. Open Author Mode, pick Bones Sign and a sign.
2. Record 3 to 5 takes (take numbers 1 to 5), each with the signer's role label.
3. Download `<item>-take<N>.json` into `apps/sign/recordings/`.
4. List the paths in the item's `recordings` in `lesson.json`, and fill in the dictionary name, entry URL and variant.

## Checks

- Release check: `npm run sign:release-check`. It exits 1 and lists what each pending sign still lacks. Today that is all 12 signs.
- Confusion check: `npm run sign:confusion` (add `--json` for JSON only). It compares the recorded signs with each other and warns about pairs the Checker could mix up. With no takes it prints "Nothing to compare".
- Practice-test session: open the app with `?test=1`, practise, then download the CSV or JSON of the results.

## Limits

- Single signs only. No sentences, no grammar.
- 12 signs.
- Camera and lighting matter. If the hips are out of frame, hand-use detection is less reliable.
- Signer variety is not yet known: no takes exist.
- Left-handed signing is untested.
- Every threshold in `constants.ts` is untuned until measured with real signers (tasks 11.5 to 11.7).
- A signer must review every sign before any release. `reviewed` is set only by a person, with a review record.
- No accuracy number is given until the practice-test session (task 11.7) is done.
