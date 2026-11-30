---
name: Fix form filling
description: Use when a job application form or site fills wrongly in Prefilo - a field is missed, gets the wrong value, has the wrong label, or the page rejects the value. Covers reproducing with a fixture, finding the right layer, and adding the test.
---

# Fix a form that fills wrongly

Run commands from `extension/`.

## 1. Find the layer

A fill passes through three layers. Fix the first one that is wrong.

| Symptom | Layer | File |
|---|---|---|
| Field is not in the report, or its label or options are wrong | Detection | `services/form-detector.ts` (`detectFields`, `findLabel`) |
| Field is detected but gets no value or the wrong profile value | Matching | `services/field-matcher.ts` (`matchField`, the `rules` array, `chooseOption`) |
| Right value, but the page does not keep it | Writing | `services/autofill.ts` (`applyValue`, `setAndVerify`, `verify`, `typeLikeUser`) |
| Page is never auto-filled, or is filled when it should not be | Trigger | `services/auto-fill.ts` (`looksLikeJobApplication`, the watcher) |
| A grouped "select all that apply" question | Checkbox groups | `services/checkbox-group.ts` |

If the report is available, the **Copy debug JSON** output shows each field's `label`, `kind`, `status` and `reason`.
The `reason` text usually names the layer.

## 2. Reproduce with a fixture

Do not test against a live site. Copy the smallest HTML that shows the problem:

- For a unit test, put the HTML inline in the test, as `tests/regressions.test.ts` does with `fieldsFrom(...)`.
- For browser behaviour, add a page under `e2e/fixtures/` or extend `docs/test-form.html`.

Remove real names, emails and tokens from copied markup.

## 3. Write the failing test first

- Detection and matching: `tests/regressions.test.ts`, `tests/field-matcher.test.ts`, `tests/accuracy.test.ts`.
- The unit-test DOM (linkedom) does not implement `element.labels`, so a label read through `labels` cannot be
  tested there. Test that case in `e2e/run.mjs` instead (see the `e2e-test` skill).

Confirm the test fails, then fix.

## 4. Matching rules

`rules` in `field-matcher.ts` is an ordered list of `{ name, test, value }`. The first rule whose `test` matches the
normalised label wins, so order matters.

- Make a rule's pattern specific. "state" must not match "please state your salary"; "country" must not match
  nationality or citizenship. Existing rules show the style.
- A value the profile does not contain must return `uncertain` or `missing`, never a guess. Guessing is the AI
  path's job, and it marks its estimates.
- Add both a positive case and a "must not match" case to the tests.

## 5. Safety checks before you finish

- A field matching `isNeverFill` in `services/sensitive.ts` must stay `skipped`. Never route around it.
- Auto-fill must still leave existing values alone (`hasExistingValue`).
- Never add a click on a submit, next or continue button.

## 6. Verify

```bash
npm run verify
npm run test:e2e
```

Both must pass. Say in the pull request which site or applicant tracking system the fix is for.
