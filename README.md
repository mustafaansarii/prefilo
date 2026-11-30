# Job Application Assistant

A local-first browser extension for Chrome, Edge, Firefox and Opera that prepares job applications from your CV and profile, reuses answers you have already reviewed, and fills job forms automatically or on demand. **You always review and submit manually.**

There is no backend, account, cloud sync, analytics or subscription. Profile data, CV bytes, extracted text, remembered answers and application history stay in your browser's IndexedDB.

> The repository ships with a **fictional demo profile** (`Alex Morgan`) so a fresh install has something to show. Replace it with your own details before applying.

## Features

- **CV upload and parsing** — PDF, DOCX and TXT are parsed locally with PDF.js and local XML/text parsing. The original file, extracted text and structured profile JSON are stored in IndexedDB and can be downloaded separately.
- **Profile editor** — contact details, links, summary, experience, education, skills, projects and job preferences.
- **Automatic + manual autofill** — detected job application forms fill when they load, leaving fields that already contain a value untouched. You can also refill from the toolbar popup or with `Alt + F`, and turn auto-fill off in **Privacy**.
- **Multi-step wizards** — Workday/Greenhouse-style applications that render step by step (or change the URL with `pushState`) are re-filled automatically on every new step, including conditional follow-up questions.
- **"Select all that apply" checkbox groups** — grouped checkboxes are treated as one question. Options that match your profile skills are ticked locally; AI can choose the rest. Consent-style options are never ticked.
- **Human-like typing fallback** — masked or stubborn inputs that ignore programmatic values get real keystroke events.
- **Enterprise policy** — IT can disable AI, pin an internal AI gateway, or block/allow sites through managed browser policy. See [docs/ENTERPRISE.md](docs/ENTERPRISE.md).
- **Broad form support** — native inputs, selects, radio groups, checkboxes, React-controlled fields, ARIA/custom comboboxes, embedded iframes, open shadow roots and hidden resume file inputs behind styled dropzones.
- **Verified writes** — each value is read back after filling. Fields that the page rejects are reported as needing review instead of being counted as filled.
- **Review report** — filled, uncertain, missing and manual-only fields are grouped and explained. A pre-submit check lists required fields that are still empty or rejected by the browser. **Copy debug JSON** exports exact field-level details.
- **In-page toast** — after a fill, a small shadow-DOM toast reports how many fields were filled and how many still need review.
- **Answer memory and history** — safe answers and every filled application are kept locally with page context. Nothing is pruned. Later AI calls can reuse this history as context.
- **Effortless AI completion** — with AI on, every ordinary field the profile cannot answer is sent to AI. It works answers out from your data first (for example years with a skill from your experience dates, city/state from your location). Fields still unanswered get one focused retry. Values it had to estimate are filled but outlined amber and marked *"AI estimated"* so you can check them in seconds.
- **Optional AI** — connect any OpenAI-compatible chat-completions endpoint. A free Groq preset is included. AI can answer ordinary questions, draft open-ended responses and choose valid dropdown options from the local context.
- **Safe assistant** — the popup chat explains blockers using local diagnostics when AI is off or unavailable. It cannot submit, claim submission or fill secrets. Chats are never persisted.

## Safety rules

The extension never clicks Submit and never claims that an application was submitted. Auto-fill only runs on pages that look like job applications, only fills empty fields, and never overwrites a value the page or you already entered. It also never fills:

- passwords, OTPs, CAPTCHAs or login steps
- legal consent, terms, background-check or newsletter checkboxes
- signatures
- identity document, bank account or payment fields
- file uploads other than your stored CV

Fields such as `I Accept`, National Insurance number and Employment Identification number are deliberately left manual. `Middle Name` is taken from your full name, or correctly left blank if you have none.

AI is opt-in and user-configured. When enabled, it may decide ordinary application choices, including work authorization, visa sponsorship, citizenship, veteran/EEO/disability status and salary-history questions, using your local profile, application history, the job description and the options the page exposes. It must never invent credentials or dates, and custom instructions cannot override the safety rules.

## Install

| Browser | Get it |
|---|---|
| Microsoft Edge | Edge Add-ons _(link added once the listing is approved)_ |
| Firefox | Firefox Add-ons _(link added once approved)_ |
| Opera | Opera Add-ons _(link added once approved)_ |
| Chrome, Brave, Vivaldi, Arc | [Latest GitHub release](https://github.com/mustafaansarii/job_application_assistant/releases/latest) → manual install ([guide](docs/INSTALL.md)) |

Maintainers: see [docs/PUBLISHING.md](docs/PUBLISHING.md) for store submission and the automated release pipeline.

## Install from source (local development)

Requirements: Node.js 22+, npm and a Chromium browser or Firefox.

```bash
git clone https://github.com/mustafaansarii/job_application_assistant.git
cd job_application_assistant/extension
npm install        # also runs "wxt prepare"
npm run build      # Chrome; also build:edge, build:opera, build:firefox
```

Then in Chrome:

1. Open `chrome://extensions`.
2. Enable **Developer mode**.
3. Click **Load unpacked** and select the `extension/.output/chrome-mv3` directory.
4. Pin the extension to the toolbar.

For live development, run `npm run dev` and load `extension/.output/chrome-mv3`; WXT rebuilds on file changes.

## First use

1. Click the toolbar icon and open the **Dashboard**.
2. Replace the fictional demo profile with your own details and click **Save profile**.
3. In **CV & JSON**, upload your resume. The extension extracts the text locally and merges recognized details into the profile. Only one active CV is kept; a new upload replaces the previous one. **Download PDF** and **Download JSON** give you both local copies.
4. In **Profile**, **Fix profile with AI PDF** rebuilds the profile from the already-stored CV text and autosaves it. This requires AI to be enabled and is an explicit action; only the extracted text is sent, never the PDF bytes.
5. Open a job application page. Auto-fill runs when a job form is detected; press **Fill this form now** or `Alt + F` to refill at any time.
6. Review the colored outlines, the toast and the popup report. Fill any gaps yourself and **submit manually**.
7. Open **History** to review or delete saved applications, their page context and the answers reused on later forms.

Auto-fill is on by default. Turn it off in **Privacy → Automatic filling** if you prefer to fill only from the popup or shortcut.

### Keyboard shortcut

Auto-fill runs on its own when a job application form is detected. Press `Alt + F` to refill the current page without opening the popup. Change or disable the shortcut at `chrome://extensions/shortcuts` → **Job Application Assistant**. The toolbar badge briefly shows how many fields were filled, or `!` if the page could not be filled.

## Optional AI setup

AI is disabled by default. To enable it:

1. Open the Dashboard → **AI settings**.
2. Click **Use Groq free (recommended)** or enter another OpenAI-compatible endpoint and model.
3. Paste an API key from your provider and enable AI.
4. Optionally enable **AI CV parsing** if you want newly uploaded CV text sent to the same endpoint for structured extraction. This is a separate opt-in.
5. Optionally add **AI system instructions** (up to 2,000 characters) to guide tone, length or option preferences.

Groq preset:

- Endpoint: `https://api.groq.com/openai/v1/chat/completions`
- Model: `openai/gpt-oss-20b`
- Key: create one at <https://console.groq.com/keys>

Free-tier limits and terms can change; check the provider console if a request is rate-limited. The extension surfaces provider errors and does not retry a rate-limited request indefinitely.

## How AI uses your data

When AI is enabled, the extension sends a request **directly to the endpoint you configured**. No project-owned server is involved. The request can include:

- your full local profile
- every remembered answer
- every saved application and its page context
- the current job title, company and description
- visible text from the current application page
- your custom AI instructions
- extracted CV text **only** when the separate CV-text opt-in is enabled, or when you explicitly click **Fix profile with AI PDF**

Prompts are budgeted before sending. If a provider rejects a request as too large, the extension retries once with a smaller, ranked subset of the local context. If a strict JSON schema is rejected, it retries once without structured output so one bad field cannot discard every answer.

## Privacy and permissions

- Permissions requested: `storage`, `activeTab`, `scripting`, `webNavigation` and `<all_urls>` host access.
- Host access lets the content script detect job application pages and fill them, including embedded frames. Auto-fill only runs on pages that look like job applications, only fills empty fields, and can be turned off. `webNavigation` is used only to discover those frames on the current tab.
- Auto-fill checks whether the page looks like a job application, then reads and fills it only if **Privacy → Automatic filling** is on. It leaves existing values alone and never submits. Every frame's result is merged into one review report.
- Profile, CV bytes, extracted text, remembered answers, settings and application history live in this browser profile's IndexedDB. There is no project server or analytics.
- AI API keys are stored locally in IndexedDB and sent only to the endpoint you configure.
- Chats are not saved. The assistant falls back to local diagnostics when AI is off or unavailable.
- Dashboard → **Privacy** can export or import your profile, answers and application history, forget remembered answers or history, restore the demo profile, or delete all local data.
- OS disk encryption is still recommended: Chrome's sandbox is not encryption at rest.

## Testing

```bash
cd extension
npm test          # unit tests
npm run typecheck # strict TypeScript check
npm run build     # production MV3 build
npm run verify    # all three
npm run zip:all   # chrome/edge/firefox/opera zips + sources zip
npm run lint:firefox  # Mozilla add-on linter
```

CI (`.github/workflows/ci.yml`) runs these on every push. Pushing a `v*` tag runs `release.yml`, which attaches all store zips to a GitHub Release and submits to each store whose secrets are configured.

Manual smoke test against the included generic form:

```bash
# from the repository root
python3 -m http.server 8000 --directory docs
```

Open <http://localhost:8000/test-wizard.html> for the multi-step case. Each step should fill on its own after you press **Next**, the technology checkboxes should match your profile skills, and the terms checkbox must stay unchecked.

Open <http://localhost:8000/test-form.html>. Auto-fill should fill it after a moment; press **Fill this form now** or `Alt + F` to refill. Confirm the values, dropdown, radio group, relocation checkbox and resume file input are filled. The terms checkbox must stay unchecked.

## Project structure

```text
extension/
├── entrypoints/        # background worker, content script, popup, options dashboard
├── components/         # React dashboard and review UI
├── data/               # fictional demo profile
├── services/           # CV parsing, form detection, matching, autofill, AI, chat, toast, enterprise policy
├── storage/db.ts       # IndexedDB profile, CV, settings, answers and applications
├── types/              # shared data models
├── tests/              # Vitest unit tests
└── wxt.config.ts       # WXT + MV3 manifest configuration
docs/                   # install, publishing and enterprise guides
docs/test-form.html     # local generic form for manual testing
docs/test-wizard.html   # local multi-step form for manual testing
.github/workflows/      # CI and store release pipelines
PRIVACY.md              # privacy policy linked from store listings
```

## Known limitations

- Every application site is different. Workday, SuccessFactors and iCIMS get specific handling, but dynamic portals can still change their markup and require manual completion.
- Auto-fill uses page and field heuristics. If a job form is not detected, press **Fill this form now** or `Alt + F`.
- Image-only/scanned PDFs have no extractable text.
- Open-ended questions without usable profile context stay for manual review unless optional AI is enabled. AI answers still need review.
- Verification means the field kept the value in the DOM. A website can still discard it internally, so always review before submitting.
- `http(s)` pages are supported out of the box. `file://` pages require Chrome's "Allow access to file URLs" setting and are not a supported workflow.
- CAPTCHA, OTP, passwords, legal consent and login steps are never filled, even with AI enabled.

## Deliberately not built

Backend services, user accounts, cloud sync, analytics, subscriptions, multiple CV versions, automatic job search and a project-owned AI service. The optional AI feature talks directly to the endpoint you configure.
