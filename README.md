<p align="center">
  <img src="extension/public/icons/icon-128.png" width="96" height="96" alt="Prefilo logo">
</p>

<h1 align="center">Prefilo</h1>

<p align="center">
  A local-first Chrome extension that fills job applications from your CV and profile.<br>
  <strong>You always review and submit manually.</strong>
</p>

<p align="center">
  <a href="https://github.com/mustafaansarii/prefilo/actions/workflows/ci.yml"><img src="https://github.com/mustafaansarii/prefilo/actions/workflows/ci.yml/badge.svg" alt="CI status"></a>
  <a href="https://github.com/mustafaansarii/prefilo/releases/latest"><img src="https://img.shields.io/github/v/release/mustafaansarii/prefilo?label=release&color=2546d6" alt="Latest release"></a>
  <a href="https://github.com/mustafaansarii/prefilo/releases"><img src="https://img.shields.io/github/downloads/mustafaansarii/prefilo/total?color=16a34a" alt="Downloads"></a>
  <a href="https://github.com/mustafaansarii/prefilo/stargazers"><img src="https://img.shields.io/github/stars/mustafaansarii/prefilo?style=flat" alt="GitHub stars"></a>
  <a href="LICENSE"><img src="https://img.shields.io/badge/license-MIT-blue" alt="MIT license"></a>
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
  <a href="https://github.com/mustafaansarii/prefilo/releases/latest"><img src="https://img.shields.io/badge/Download-Chrome%20extension-2546d6?style=for-the-badge&logo=googlechrome&logoColor=white" alt="Download the Chrome extension"></a>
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

## Features

- **Autofill:** fills detected job forms when they load without overwriting existing values, and refills on demand with `Alt + F`.
- **Multi-step forms:** refills each new step of Workday/Greenhouse-style wizards.
- **Wide form support:** selects, radio groups, checkbox groups, custom comboboxes, iframes, shadow DOM and resume uploads.
- **Verified writes:** every value is read back, and fields the page rejects are flagged for review.
- **CV parsing:** PDF, DOCX and TXT files are parsed locally into an editable profile.
- **Answer memory:** reviewed answers and past applications are reused on later forms.
- **Review report:** lists filled, uncertain and missing fields before you submit.
- **Per-site switch:** turn auto-fill off for one site, or everywhere, from the toolbar popup.
- **Application tracker:** mark each application as applied, interview, offer or rejected, add notes, and export a CSV.
- **Optional AI with your own key:** Groq, Google Gemini, OpenAI, Anthropic Claude, OpenCode, OpenRouter or any compatible endpoint answers questions the profile cannot. Estimated answers are outlined amber.
- **Cover letter drafts:** with AI on, draft a letter for any saved application from your profile and its job description.

| Autofill with verified fields | Application tracker |
|---|---|
| <img src="docs/images/autofill.png" alt="A job application form filled automatically, with green outlines on verified fields"> | <img src="docs/images/tracker.png" alt="Application tracker with status filters, notes and a cover letter button"> |

## Safety

The extension never clicks Submit. Auto-fill only runs on pages that look like job applications and only fills empty fields. Passwords, OTPs, CAPTCHAs, consent or terms checkboxes, signatures, and identity, bank and payment fields are never filled.

## Install

**Microsoft Edge:** install from the [Edge Add-ons store](https://microsoftedge.microsoft.com/addons/detail/jfpclheiipclghbnljdhacdeabfpncen). Store installs update automatically.

**Chrome, Brave and other Chromium browsers:** the extension is not on the Chrome Web Store, so install it from GitHub Releases.

1. Download the `*-chrome.zip` from the [latest release](https://github.com/mustafaansarii/prefilo/releases/latest) and unzip it to a folder you will keep.
2. Open `chrome://extensions` and enable **Developer mode**.
3. Click **Load unpacked** and select the unzipped folder.

Updating is covered in [docs/INSTALL.md](docs/INSTALL.md). Manual installs do not update themselves; turn on **Privacy → Check GitHub for new versions** to be told when a new release is out.

## First use

1. Open the **Dashboard** from the toolbar icon and replace the fictional demo profile (`Alex Morgan`) with your own details.
2. Upload your resume in **CV & JSON**.
3. Open a job application. It fills automatically; press `Alt + F` to refill.
4. Review the outlines and the popup report, fill any gaps, and submit yourself.

Auto-fill can be turned off everywhere, or for a single site, from the popup.

## Optional AI setup

AI is off by default and uses your own API key. Pick any of these providers in Dashboard → **AI settings**:

| Provider | Where to get an API key | Starting model |
|---|---|---|
| Groq | <https://console.groq.com/keys> (free tier, no card) | `openai/gpt-oss-20b` |
| Google Gemini | <https://aistudio.google.com/apikey> | `gemini-3.5-flash-lite` |
| OpenAI | <https://platform.openai.com/api-keys> | `gpt-6-luna` |
| Anthropic Claude | <https://platform.claude.com/settings/keys> | `claude-haiku-5-5` |
| OpenCode | <https://opencode.ai/console> (paid models only) | `deepseek-v4.1-flash` |
| OpenRouter | <https://openrouter.ai/keys> | `openai/gpt-6-luna` |
| Custom | Any OpenAI-compatible URL, or an Anthropic-style URL ending in `/messages` | your choice |

### Connect a provider

1. Create an API key on the provider's page. Copy it when it is shown; most providers show it only once.
2. In the extension, open Dashboard → **AI settings** and select the provider.
3. Paste the key and click **Test connection**.
4. Turn on **Let AI fill unanswered fields**.

Each provider keeps its own key and model, so you can add several and switch between them. Model names change over time: **Load models** fetches the current list from the provider. A ChatGPT or Claude subscription is not an API key; OpenAI and Anthropic bill API use separately.

### What AI sends

Requests go directly from your browser to the provider you selected. They can include your profile, remembered answers, application history and text from the current page. CV text is sent only if you opt in. Keys are stored only in your browser.

## Privacy and permissions

Your profile, CV, answers and history stay in your browser's IndexedDB. There is no server, account or analytics, and you can export or delete everything in Dashboard → **Privacy**.

The extension requests `storage`, `activeTab`, `scripting`, `webNavigation` and `<all_urls>` host access so it can detect and fill job forms, including ones inside embedded frames. Details are in [PRIVACY.md](PRIVACY.md).

## Development

Requires Node.js 22+ and Google Chrome.

```bash
git clone https://github.com/mustafaansarii/prefilo.git
cd prefilo/extension
npm install
npm run dev      # or: npm run build
npm run verify   # typecheck, tests and build
npm run test:e2e # fills the test forms in headless Chrome (needs a build)
```

Load `extension/.output/chrome-mv3` with **Load unpacked**. To try it on local test forms, run `python3 -m http.server 8000 --directory docs` from the repository root and open `test-form.html` or `test-wizard.html`.

More docs: [publishing a release](docs/PUBLISHING.md) · [enterprise policy](docs/ENTERPRISE.md)

## Limitations

- Application sites differ, and some dynamic portals still need manual completion. If a form is not detected, press `Alt + F`.
- Scanned, image-only PDFs have no extractable text.
- Filled values and AI answers still need your review before you submit.

## Contributing

Bug reports and pull requests are welcome. See [docs/CONTRIBUTING.md](docs/CONTRIBUTING.md) for how to report a form that fills wrongly, set up the project and send a change.

## License

[MIT](LICENSE)
