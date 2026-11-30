# Publishing

The extension targets Chrome and is published for free on **GitHub Releases**. Users download the zip and load it
unpacked ([install guide](INSTALL.md)). The Chrome Web Store is optional and needs a one-time US$5 developer
registration.

## Release on GitHub (free)

1. Bump `version` in `extension/package.json` and commit.
2. Tag and push: `git tag v1.0.0 && git push origin v1.0.0`.

`.github/workflows/release.yml` then runs typecheck and tests, builds
`job-application-assistant-extension-<version>-chrome.zip` and attaches it to a GitHub Release with install
instructions. The workflow fails if the tag and the `package.json` version differ.

To build the same zip locally: `cd extension && npm run zip` (output in `extension/.output/`).

Limits of this route: users must turn on Developer mode, and updates are manual. Chrome does not allow
one-click installs or auto-updates for extensions outside the Web Store on Windows and macOS.

## Chrome Web Store (optional, US$5 one-time)

If you later want one-click install and automatic updates:

1. Register at the [Chrome Web Store Developer Dashboard](https://chrome.google.com/webstore/devconsole) and pay the one-time fee.
2. Upload the `*-chrome.zip` from the GitHub Release.
3. Fill in the listing and the **Privacy practices** tab with the text below, then submit for review.

### Listing copy

**Name:** Job Application Assistant
**Short description (≤132 chars):** AI job application autofill that works on any form: CV parsing, smart answers, checkboxes, dropdowns. You always submit.
**Category:** Productivity
**Long description:**
> Fill job applications in seconds, on any site: Workday, Greenhouse, Lever, iCIMS, SuccessFactors, Ashby and custom forms.
>
> • Upload your CV once. It is parsed locally into an editable profile.
> • Text fields, dropdowns, radio buttons, checkboxes and "select all that apply" groups are filled automatically, including multi-step wizards.
> • Optional AI (bring your own key; free Groq preset) drafts open-ended answers and picks valid options.
> • Every value is verified after it is written, and a review report shows what still needs you.
> • Local-first: no account, no server, no tracking. You review and submit every application yourself.
> • Never fills passwords, CAPTCHAs, signatures, payment or identity fields, and never ticks consent boxes.

**Privacy policy URL:** `https://github.com/mustafaansarii/job_application_assistant/blob/main/PRIVACY.md`
**Support URL:** `https://github.com/mustafaansarii/job_application_assistant/issues`
**Screenshots:** 1280×800 PNGs of the Dashboard, a filled form with outlines, and the popup review report.

### Permission justifications
- **Single purpose:** Fill job application forms from the user's locally stored profile and CV.
- **storage:** Saves the user's profile, CV and settings locally in the browser.
- **activeTab / scripting:** Inject the form-filling script into the current tab when the user clicks Fill or presses Alt+F.
- **webNavigation:** Enumerate frames in the current tab, because many applicant tracking systems render the form in an iframe.
- **Host permission (all URLs):** Job forms live on thousands of employer and ATS domains that can't be listed ahead of time. The content script only acts on pages that look like job applications, only fills empty fields, and automatic filling can be turned off.
- **Remote code:** No. All code ships in the package. The optional AI feature sends data to a user-configured API and executes no returned code.
- **Data usage disclosures:** Personally identifiable information and website content are handled. They are stored locally and sent only to the AI provider the user configures, if the user enables AI. Not sold, not used for ads or credit decisions.

## Pre-release checklist
- [ ] `npm run verify` passes
- [ ] Demo profile is fictional (no real personal data in `data/seed-profile.ts`)
- [ ] Version bumped in `extension/package.json`
- [ ] Manually tested with `docs/test-form.html` and `docs/test-wizard.html`
