# Contributing to Prefilo

Bug reports, fixes for sites that fill badly, and new features are all welcome. This page explains how to report a
problem and how to send a change.

## Report a bug

Open an [issue](https://github.com/mustafaansarii/prefilo/issues) and include:

- the URL of the job application page, or the name of the applicant tracking system if the page is private
- what you expected and what happened
- the output of **Copy debug JSON** from the popup's Review panel
- your Chrome version and the Prefilo version (Dashboard → Privacy → Updates)

The debug JSON contains the values that were filled. Remove anything personal before you post it.

## Pick an issue

Browse the [open issues](https://github.com/mustafaansarii/prefilo/issues). Issues labelled `good first issue` are
small and well described.

To take one, comment `/assign` on it. A bot assigns the issue to you, so others can see it is taken. Comment
`/unassign` if you can no longer work on it. If an issue is already assigned, ask in a comment before starting.

## Set up

You need Node.js 22 or newer, npm and Google Chrome.

```bash
git clone https://github.com/<your-username>/prefilo.git   # your fork
cd prefilo/extension
npm install
npm run dev
```

Open `chrome://extensions`, enable **Developer mode**, click **Load unpacked** and select
`extension/.output/chrome-mv3`. WXT rebuilds the extension when you save a file.

To try your change on a form, serve the test pages from the repository root and open `test-form.html` or
`test-wizard.html`:

```bash
python3 -m http.server 8000 --directory docs
```

## Send a change

1. Fork the repository and create a branch from `main` in your fork. You cannot push branches to this repository
   directly, and you do not need to.
2. Make the change. Keep it focused: one fix or feature per pull request.
3. Add or update a test (see below).
4. Run the checks:
   ```bash
   npm run verify     # typecheck, unit tests and build
   npm run test:e2e   # fills the test forms in headless Chrome; needs the build from the line above
   ```
5. Push to your fork and open a pull request against `main`. Say what the change does and how you tested it. For a
   site-specific fix, name the site.

CI runs the same checks on every pull request. For a first-time contributor, the maintainer has to approve the CI run
before it starts.

Only the maintainer ([@mustafaansarii](https://github.com/mustafaansarii)) reviews, approves and merges pull requests.
Nobody else can push to `main`. Expect review comments; push more commits to the same branch to address them.

## Using an AI coding agent

The repository carries instructions for AI agents, so the agent starts with the project's rules and commands:

- [`AGENTS.md`](../AGENTS.md) at the repository root is read first by tools that follow the AGENTS.md convention
  (OpenCode, Codex, Cursor and others). `CLAUDE.md` points Claude Code at the same file.
- [`.agents/skills/`](../.agents/skills) holds step-by-step workflows the agent loads when the task matches: fixing a
  form that fills wrongly, extending the end-to-end test, working on AI features, and releasing.

You are still responsible for the change. Read the diff, run the checks, and make sure the rules below hold.

## Where things live

| Path | Contents |
|---|---|
| `extension/entrypoints/` | Background worker, content script, popup and dashboard entry points |
| `extension/services/` | Form detection, field matching, filling, AI calls, policy and the other logic |
| `extension/components/` | React UI for the dashboard |
| `extension/storage/db.ts` | IndexedDB storage |
| `extension/types/` | Shared data models |
| `extension/tests/` | Unit tests (Vitest) |
| `extension/e2e/` | End-to-end test that drives headless Chrome |
| `docs/` | Guides and the local test forms |

## Tests

- Logic in `services/` gets a unit test in `extension/tests/`. Most services expose pure functions for this reason.
- Behaviour that needs a real browser (filling, frames, the page watcher) gets a check in `extension/e2e/run.mjs`, with
  a fixture in `docs/` or `extension/e2e/fixtures/` if it needs a new page.
- A fix for a form that filled wrongly should come with a test that fails without the fix.

## Rules that do not bend

These are the promises Prefilo makes to its users. A pull request that breaks one will not be merged.

- **Never submit.** No code path may click a submit button or send a form.
- **Never fill secrets or consent.** Passwords, one-time codes, CAPTCHAs, signatures, identity, bank and payment fields,
  and consent, terms or newsletter checkboxes stay manual. The list is in `extension/services/sensitive.ts`; additions
  are welcome, removals are not.
- **Never overwrite on auto-fill.** Automatic filling only touches empty fields.
- **Keep data local.** No analytics, telemetry or project-owned server. Nothing leaves the browser unless the user
  turned that feature on, and any new network request must be opt-in and described in `PRIVACY.md`.
- **Do not rename the IndexedDB database or change stored records without a migration.** Existing users keep their
  data across updates.

## Style

- TypeScript in strict mode. Match the naming and structure of the file you are editing.
- Comment the reason for behaviour that is not obvious from the code, not what the code does.
- User-facing text is plain and short, and never claims an application was submitted.

## License

By contributing you agree that your contribution is released under the project's [MIT license](../LICENSE).
