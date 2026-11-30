<p align="center">
  <img src="extension/public/icons/icon-128.png" width="96" height="96" alt="Job Application Assistant logo">
</p>

<h1 align="center">Job Application Assistant</h1>

<p align="center">
  A local-first Chrome extension that fills job applications from your CV and profile.<br>
  <strong>You always review and submit manually.</strong>
</p>

<p align="center">
  <a href="https://github.com/mustafaansarii/job_application_assistant/actions/workflows/ci.yml"><img src="https://github.com/mustafaansarii/job_application_assistant/actions/workflows/ci.yml/badge.svg" alt="CI status"></a>
  <a href="https://github.com/mustafaansarii/job_application_assistant/releases/latest"><img src="https://img.shields.io/github/v/release/mustafaansarii/job_application_assistant?label=release&color=2546d6" alt="Latest release"></a>
  <a href="https://github.com/mustafaansarii/job_application_assistant/releases"><img src="https://img.shields.io/github/downloads/mustafaansarii/job_application_assistant/total?color=16a34a" alt="Downloads"></a>
  <a href="https://github.com/mustafaansarii/job_application_assistant/stargazers"><img src="https://img.shields.io/github/stars/mustafaansarii/job_application_assistant?style=flat" alt="GitHub stars"></a>
</p>

<p align="center">
  <img src="https://img.shields.io/badge/Chrome-Manifest%20V3-4285F4?logo=googlechrome&logoColor=white" alt="Chrome Manifest V3">
  <img src="https://img.shields.io/badge/TypeScript-5-3178C6?logo=typescript&logoColor=white" alt="TypeScript 5">
  <img src="https://img.shields.io/badge/React-19-61DAFB?logo=react&logoColor=black" alt="React 19">
  <img src="https://img.shields.io/badge/Tailwind%20CSS-4-06B6D4?logo=tailwindcss&logoColor=white" alt="Tailwind CSS 4">
  <img src="https://img.shields.io/badge/Vite-8-646CFF?logo=vite&logoColor=white" alt="Vite 8">
  <img src="https://img.shields.io/badge/Vitest-5-6E9F18?logo=vitest&logoColor=white" alt="Vitest 5">
</p>

<p align="center">
  <a href="https://github.com/mustafaansarii/job_application_assistant/releases/latest"><img src="https://img.shields.io/badge/Download-Chrome%20extension-2546d6?style=for-the-badge&logo=googlechrome&logoColor=white" alt="Download the Chrome extension"></a>
</p>

<p align="center">
  <a href="#install">Install</a> ·
  <a href="#features">Features</a> ·
  <a href="#first-use">First use</a> ·
  <a href="#optional-ai-setup">AI setup</a> ·
  <a href="#privacy-and-permissions">Privacy</a> ·
  <a href="#development">Development</a>
</p>

<p align="center">
  <img src="docs/images/dashboard.png" width="860" alt="Dashboard overview showing profile readiness, CV, AI and application history cards">
</p>

## Overview

Job Application Assistant prepares job applications from your CV and profile, reuses answers you have already reviewed, and fills job forms automatically or on demand.

There is no backend, account, cloud sync, analytics or subscription. Profile data, CV bytes, extracted text, remembered answers and application history stay in your browser's IndexedDB.

> [!NOTE]
> The extension ships with a **fictional demo profile** (`Alex Morgan`) so a fresh install has something to show. Replace it with your own details before applying.

## Screenshots

| Autofill with verified fields | Profile editor |
|---|---|
| <img src="docs/images/autofill.png" alt="A job application form filled automatically, with green outlines on verified fields"> | <img src="docs/images/profile.png" alt="Profile editor with personal details from the demo profile"> |

## Features

### Form filling

| Feature | What it does |
|---|---|
| **Automatic and manual autofill** | Detected job application forms fill when they load, leaving fields that already contain a value untouched. Refill from the toolbar popup or with `Alt + F`, and turn auto-fill off in **Privacy**. |
| **Multi-step wizards** | Workday/Greenhouse-style applications that render step by step (or change the URL with `pushState`) are re-filled on every new step, including conditional follow-up questions. |
| **Checkbox groups** | "Select all that apply" checkboxes are treated as one question. Options that match your profile skills are ticked locally; AI can choose the rest. Consent-style options are never ticked. |
| **Broad form support** | Native inputs, selects, radio groups, checkboxes, React-controlled fields, ARIA/custom comboboxes, embedded iframes, open shadow roots and hidden resume file inputs behind styled dropzones. |
| **Human-like typing fallback** | Masked or stubborn inputs that ignore programmatic values get real keystroke events. |
| **Verified writes** | Each value is read back after filling. Fields the page rejects are reported as needing review instead of being counted as filled. |

### Profile and CV

| Feature | What it does |
|---|---|
| **CV upload and parsing** | PDF, DOCX and TXT are parsed locally with PDF.js and local XML/text parsing. The original file, extracted text and structured profile JSON are stored in IndexedDB and can be downloaded separately. |
| **Profile editor** | Contact details, links, summary, experience, education, skills, projects and job preferences. |
| **Answer memory and history** | Safe answers and every filled application are kept locally with page context. Nothing is pruned. Later AI calls can reuse this history as context. |

### Review

| Feature | What it does |
|---|---|
| **Review report** | Filled, uncertain, missing and manual-only fields are grouped and explained. A pre-submit check lists required fields that are still empty or rejected by the browser. **Copy debug JSON** exports exact field-level details. |
| **In-page toast** | After a fill, a small shadow-DOM toast reports how many fields were filled and how many still need review. |
| **Safe assistant** | The popup chat explains blockers using local diagnostics when AI is off or unavailable. It cannot submit, claim submission or fill secrets. Chats are never persisted. |

### Optional AI

| Feature | What it does |
|---|---|
| **Bring your own provider** | Connect any OpenAI-compatible chat-completions endpoint. A free Groq preset is included. AI can answer ordinary questions, draft open-ended responses and choose valid dropdown options from the local context. |
| **Effortless completion** | With AI on, every ordinary field the profile cannot answer is sent to AI. It works answers out from your data first (for example years with a skill from your experience dates, city/state from your location). Fields still unanswered get one focused retry. Values it had to estimate are filled but outlined amber and marked *"AI estimated"* so you can check them in seconds. |
| **Enterprise policy** | IT can disable AI, pin an internal AI gateway, or block/allow sites through managed browser policy. See [docs/ENTERPRISE.md](docs/ENTERPRISE.md). |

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

The extension is free and is distributed through GitHub Releases, not the Chrome Web Store.

1. Download the `*-chrome.zip` from the [latest GitHub release](https://github.com/mustafaansarii/job_application_assistant/releases/latest) and unzip it to a folder you will keep.
2. Open `chrome://extensions` and enable **Developer mode**.
3. Click **Load unpacked** and select the unzipped folder.
4. Pin the extension to the toolbar.

Full steps and updating: [docs/INSTALL.md](docs/INSTALL.md).

## First use

1. Click the toolbar icon and open the **Dashboard**.
2. Replace the fictional demo profile with your own details and click **Save profile**.
3. In **CV & JSON**, upload your resume. The extension extracts the text locally and merges recognized details into the profile. Only one active CV is kept; a new upload replaces the previous one. **Download PDF** and **Download JSON** give you both local copies.
4. In **Profile**, **Fix profile with AI PDF** rebuilds the profile from the already-stored CV text and autosaves it. This requires AI to be enabled and is an explicit action; only the extracted text is sent, never the PDF bytes.
5. Open a job application page. Auto-fill runs when a job form is detected; press **Fill this form now** or `Alt + F` to refill at any time.
6. Review the colored outlines, the toast and the popup report. Fill any gaps yourself and **submit manually**.
7. Open **Applications** to review or delete saved applications, their page context and the answers reused on later forms.

Auto-fill is on by default. Turn it off in **Privacy → Automatic filling** if you prefer to fill only from the popup or shortcut.

### Keyboard shortcut

Press `Alt + F` to refill the current page without opening the popup. Change or disable the shortcut at `chrome://extensions/shortcuts` → **Job Application Assistant**. The toolbar badge briefly shows how many fields were filled, or `!` if the page could not be filled.

## Optional AI setup

AI is disabled by default. To enable it:

1. Open the Dashboard → **AI settings**.
2. Click **Use Groq free (recommended)** or enter another OpenAI-compatible endpoint and model.
3. Paste an API key from your provider and enable AI.
4. Optionally enable **AI CV parsing** if you want newly uploaded CV text sent to the same endpoint for structured extraction. This is a separate opt-in.
5. Optionally add **AI system instructions** (up to 2,000 characters) to guide tone, length or option preferences.

| Groq preset | Value |
|---|---|
| Endpoint | `https://api.groq.com/openai/v1/chat/completions` |
| Model | `openai/gpt-oss-20b` |
| API key | Create one at <https://console.groq.com/keys> |

Free-tier limits and terms can change; check the provider console if a request is rate-limited. The extension surfaces provider errors and does not retry a rate-limited request indefinitely.

### How AI uses your data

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

The full policy is in [PRIVACY.md](PRIVACY.md).

| Permission | Why it is needed |
|---|---|
| `storage` | Reads managed (enterprise) policy. Your own data is kept in IndexedDB, which needs no permission. |
| `activeTab`, `scripting` | Fill the current tab when you click **Fill this form now** or press `Alt + F`. |
| `webNavigation` | Used only to discover embedded frames on the current tab. |
| `<all_urls>` host access | Lets the content script detect job application pages and fill them, including embedded frames. |

- Auto-fill checks whether the page looks like a job application, then reads and fills it only if **Privacy → Automatic filling** is on. It leaves existing values alone and never submits. Every frame's result is merged into one review report.
- Profile, CV bytes, extracted text, remembered answers, settings and application history live in this browser profile's IndexedDB. There is no project server or analytics.
- AI API keys are stored locally in IndexedDB and sent only to the endpoint you configure.
- Chats are not saved. The assistant falls back to local diagnostics when AI is off or unavailable.
- Dashboard → **Privacy** can export or import your profile, answers and application history, forget remembered answers or history, restore the demo profile, or delete all local data.
- OS disk encryption is still recommended: Chrome's sandbox is not encryption at rest.

## Development

Requirements: Node.js 22+, npm and Google Chrome.

```bash
git clone https://github.com/mustafaansarii/job_application_assistant.git
cd job_application_assistant/extension
npm install        # also runs "wxt prepare"
npm run build
```

Load `extension/.output/chrome-mv3` with **Load unpacked** at `chrome://extensions`. For live development, run `npm run dev`; WXT rebuilds on file changes.

### Scripts

| Command | Purpose |
|---|---|
| `npm run dev` | Development build with rebuild on change |
| `npm run build` | Production MV3 build |
| `npm test` | Unit tests |
| `npm run typecheck` | Strict TypeScript check |
| `npm run verify` | Typecheck, tests and build |
| `npm run zip` | Chrome zip for a release |

CI (`.github/workflows/ci.yml`) runs typecheck, tests and the build on every push. Pushing a `v*` tag runs `release.yml`, which attaches the Chrome zip to a GitHub Release. See [docs/PUBLISHING.md](docs/PUBLISHING.md).

### Manual smoke test

```bash
# from the repository root
python3 -m http.server 8000 --directory docs
```

- <http://localhost:8000/test-form.html>: auto-fill should fill it after a moment; press **Fill this form now** or `Alt + F` to refill. Confirm the values, dropdown, radio group, relocation checkbox and resume file input are filled. The terms checkbox must stay unchecked.
- <http://localhost:8000/test-wizard.html>: the multi-step case. Each step should fill on its own after you press **Next**, the technology checkboxes should match your profile skills, and the terms checkbox must stay unchecked.

### Project structure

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
docs/                   # install, publishing and enterprise guides, README images
docs/test-form.html     # local generic form for manual testing
docs/test-wizard.html   # local multi-step form for manual testing
.github/workflows/      # CI and release pipelines
PRIVACY.md              # privacy policy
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

## Contributing

Bug reports and pull requests are welcome. Open an [issue](https://github.com/mustafaansarii/job_application_assistant/issues) with the site and the **Copy debug JSON** output when a form does not fill correctly, and run `npm run verify` before sending a pull request.
