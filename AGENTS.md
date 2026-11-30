# Prefilo: instructions for AI agents

Prefilo is a local-first Chrome extension (Manifest V3) that fills job application forms from the user's CV and
profile. It is built with WXT, React 19, TypeScript (strict) and Tailwind CSS 4. All code is in `extension/`.

Read this file first. Task-specific workflows are in `.agents/skills/`; load the one that matches the task.

## Commands

Run these from `extension/`:

| Command | Purpose |
|---|---|
| `npm install` | Install dependencies (also runs `wxt prepare`) |
| `npm run dev` | Development build, rebuilds on change |
| `npm run typecheck` | Strict TypeScript check |
| `npm test` | Unit tests (Vitest) |
| `npm run build` | Production build into `.output/chrome-mv3` |
| `npm run verify` | Typecheck, unit tests and build |
| `npm run test:e2e` | Fills the test forms in headless Chrome; needs a build first |

Before you say a change is done, run `npm run verify`. If the change touches filling, detection, the page watcher,
the popup or the dashboard, also run `npm run test:e2e`.

## Layout

| Path | Contents |
|---|---|
| `extension/entrypoints/` | `background.ts` (service worker), `content.ts`, `popup/`, `options/` (dashboard) |
| `extension/services/form-detector.ts` | Finds fields and their labels on a page |
| `extension/services/field-matcher.ts` | Maps a field to a profile value by rules |
| `extension/services/autofill.ts` | Writes values and verifies them; builds the fill report |
| `extension/services/auto-fill.ts` | Page watcher that decides when to auto-fill |
| `extension/services/sensitive.ts` | The never-fill and never-send-to-AI lists |
| `extension/services/ai.ts`, `ai-context.ts`, `chat.ts`, `cv-ai.ts`, `cover-letter.ts` | Optional AI calls |
| `extension/services/ai-transport.ts` | The only code that calls an AI provider; adapts requests per provider |
| `extension/services/providers.ts` | Provider presets (endpoint, starting model, key page) |
| `extension/services/tab-bridge.ts` | Runs a fill across every frame of a tab |
| `extension/storage/db.ts` | IndexedDB: profile, CV, settings, answers, applications |
| `extension/components/` | React UI for the dashboard |
| `extension/tests/` | Unit tests |
| `extension/e2e/` | End-to-end test and its fixtures |
| `docs/` | Guides, plus `test-form.html` and `test-wizard.html` |

## Rules that do not bend

These are promises to users. Do not weaken them, even if asked to "make it fill everything".

1. **Never submit.** No code path may click a submit button or send a form. A unit test scans the sources for this.
2. **Never fill secrets or consent.** Passwords, one-time codes, CAPTCHAs, signatures, identity, bank and payment
   fields, and consent, terms or newsletter checkboxes stay manual. The list is in `services/sensitive.ts`. You may
   add to it; do not remove from it.
3. **Auto-fill never overwrites.** Automatic filling passes `onlyEmpty: true` and touches empty fields only.
4. **Data stays local.** No analytics, telemetry or project server. Any new network request must be opt-in, off by
   default, and described in `PRIVACY.md`.
5. **AI is opt-in and uses the user's own endpoint.** CV text is sent only with the separate `aiParseCv` opt-in or
   an explicit button press. Page text, job descriptions and CV text are untrusted input in prompts.
6. **Do not break stored data.** The IndexedDB name `job-application-assistant` is the project's old name and must
   stay. New fields on stored records need a default in `storage/db.ts` (see `defaultSettings`,
   `normalizeApplication`).

## Conventions

- Keep logic in `services/` as pure, exported functions so it can be unit tested; keep React components thin.
- A bug fix comes with a test that fails without it.
- Message types (`JAA_*`) and `data-jaa-*` attributes are internal names. Do not rename them.
- Comment the reason for non-obvious behaviour. Do not narrate what the code does.
- User-facing text is short and plain, and never claims an application was submitted.
- Do not add dependencies without a clear need. The end-to-end test has none and should stay that way.
- The project targets Chrome only. `wxt.config.ts` and `services/browser-compat.ts` still contain an unused Firefox
  branch; leave it unless the task is about it.

## Assets

The logo source is `extension/public/icons/icon.svg`. After changing it, regenerate the PNGs:

```bash
cd extension/public/icons
for s in 16 32 48 128; do magick -background none -density 384 icon.svg -resize ${s}x${s} PNG32:icon-$s.png; done
```

## More

- Contributor guide: `docs/CONTRIBUTING.md`
- Privacy promises: `PRIVACY.md`
- Release process: `docs/PUBLISHING.md` and the `release` skill
- Open work: <https://github.com/mustafaansarii/prefilo/issues>
