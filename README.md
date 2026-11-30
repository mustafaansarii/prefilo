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

## Features

- **Autofill:** fills detected job forms when they load without overwriting existing values, and refills on demand with `Alt + F`.
- **Multi-step forms:** refills each new step of Workday/Greenhouse-style wizards.
- **Wide form support:** selects, radio groups, checkbox groups, custom comboboxes, iframes, shadow DOM and resume uploads.
- **Verified writes:** every value is read back, and fields the page rejects are flagged for review.
- **CV parsing:** PDF, DOCX and TXT files are parsed locally into an editable profile.
- **Answer memory:** reviewed answers and past applications are reused on later forms.
- **Review report:** lists filled, uncertain and missing fields before you submit.
- **Optional AI:** connect any OpenAI-compatible endpoint (free Groq preset included) for questions the profile cannot answer. Estimated answers are outlined amber.

| Autofill with verified fields | Profile editor |
|---|---|
| <img src="docs/images/autofill.png" alt="A job application form filled automatically, with green outlines on verified fields"> | <img src="docs/images/profile.png" alt="Profile editor with personal details from the demo profile"> |

## Safety

The extension never clicks Submit. Auto-fill only runs on pages that look like job applications and only fills empty fields. Passwords, OTPs, CAPTCHAs, consent or terms checkboxes, signatures, and identity, bank and payment fields are never filled.

## Install

The extension is free and is distributed through GitHub Releases, not the Chrome Web Store.

1. Download the `*-chrome.zip` from the [latest release](https://github.com/mustafaansarii/job_application_assistant/releases/latest) and unzip it to a folder you will keep.
2. Open `chrome://extensions` and enable **Developer mode**.
3. Click **Load unpacked** and select the unzipped folder.

Updating is covered in [docs/INSTALL.md](docs/INSTALL.md).

## First use

1. Open the **Dashboard** from the toolbar icon and replace the fictional demo profile (`Alex Morgan`) with your own details.
2. Upload your resume in **CV & JSON**.
3. Open a job application. It fills automatically; press `Alt + F` to refill.
4. Review the outlines and the popup report, fill any gaps, and submit yourself.

Auto-fill can be turned off in **Privacy → Automatic filling**.

## Optional AI setup

AI is off by default. To enable it, open Dashboard → **AI settings**, click **Use Groq free** (or enter another OpenAI-compatible endpoint and model) and paste your API key.

Requests go directly from your browser to that endpoint. They can include your profile, remembered answers, application history and text from the current page. CV text is sent only if you opt in.

## Privacy and permissions

Your profile, CV, answers and history stay in your browser's IndexedDB. There is no server, account or analytics, and you can export or delete everything in Dashboard → **Privacy**.

The extension requests `storage`, `activeTab`, `scripting`, `webNavigation` and `<all_urls>` host access so it can detect and fill job forms, including ones inside embedded frames. Details are in [PRIVACY.md](PRIVACY.md).

## Development

Requires Node.js 22+ and Google Chrome.

```bash
git clone https://github.com/mustafaansarii/job_application_assistant.git
cd job_application_assistant/extension
npm install
npm run dev      # or: npm run build
npm run verify   # typecheck, tests and build
```

Load `extension/.output/chrome-mv3` with **Load unpacked**. To try it on local test forms, run `python3 -m http.server 8000 --directory docs` from the repository root and open `test-form.html` or `test-wizard.html`.

More docs: [publishing a release](docs/PUBLISHING.md) · [enterprise policy](docs/ENTERPRISE.md)

## Limitations

- Application sites differ, and some dynamic portals still need manual completion. If a form is not detected, press `Alt + F`.
- Scanned, image-only PDFs have no extractable text.
- Filled values and AI answers still need your review before you submit.

## Contributing

Bug reports and pull requests are welcome. For a form that does not fill correctly, open an [issue](https://github.com/mustafaansarii/job_application_assistant/issues) with the site and the **Copy debug JSON** output.
