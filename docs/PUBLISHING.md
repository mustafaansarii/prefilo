# Publishing to every store

`npm run zip:all` (or pushing a `v*` tag, which runs `.github/workflows/release.yml`) produces:

| File | Upload to | Cost |
|---|---|---|
| `*-edge.zip` | [Microsoft Partner Center → Edge](https://partner.microsoft.com/dashboard/microsoftedge/overview) | Free |
| `*-firefox.zip` + `*-sources.zip` | [Firefox Add-on Developer Hub](https://addons.mozilla.org/developers/) | Free |
| `*-opera.zip` | [Opera Add-ons developer portal](https://addons.opera.com/developer/) | Free |
| `*-chrome.zip` | [Chrome Web Store Developer Dashboard](https://chrome.google.com/webstore/devconsole) | One-time US$5 registration |
| all zips | GitHub Releases (automatic on tag) | Free |

Before the first release: bump `version` in `extension/package.json`, then `git tag v1.0.0 && git push --tags`.
The release workflow fails if the tag and `package.json` version differ.

## Listing copy (reuse in every store)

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

**Privacy policy URL:** `https://github.com/mustafaansari12/job_application_assistant/blob/main/PRIVACY.md`
**Support URL:** `https://github.com/mustafaansari12/job_application_assistant/issues`
**Screenshots:** 1280×800 PNGs of the Dashboard, a filled form with outlines, and the popup review report (Chrome/Edge accept 1280×800 or 640×400).

## Permission justifications (Chrome & Edge ask for these)
- **Single purpose:** Fill job application forms from the user's locally stored profile and CV.
- **storage:** Saves the user's profile, CV and settings locally in the browser.
- **activeTab / scripting:** Inject the form-filling script into the current tab when the user clicks Fill or presses Alt+F.
- **webNavigation:** Enumerate frames in the current tab, because many applicant tracking systems render the form in an iframe.
- **Host permission (all URLs):** Job forms live on thousands of employer and ATS domains that can't be listed ahead of time. The content script only acts on pages that look like job applications, only fills empty fields, and automatic filling can be turned off.
- **Remote code:** No. All code ships in the package. The optional AI feature sends data to a user-configured API and executes no returned code.
- **Data usage disclosures:** Personally identifiable information and website content are handled. They are stored locally and sent only to the AI provider the user configures, if the user enables AI. Not sold, not used for ads or credit decisions.

## Store-by-store

### Microsoft Edge Add-ons (free)
1. Register at Partner Center with a Microsoft account (no fee).
2. **Create new extension** → upload `*-edge.zip` → fill in the listing, privacy URL and permission notes above.
3. Submit for review. After approval, copy the listing URL into the README.
4. Automate updates: Partner Center → Publish API → create credentials, then add repo secrets
   `EDGE_PRODUCT_ID`, `EDGE_CLIENT_ID`, `EDGE_API_KEY`.

### Firefox Add-ons (free)
1. Sign in at addons.mozilla.org/developers → **Submit a New Add-on** → "On this site" (listed).
2. Upload `*-firefox.zip`. When asked about source code, answer **Yes** and upload `*-sources.zip`.
   Build instructions for reviewers: `cd extension && npm ci && npx wxt zip -b firefox --mv3` (Node 22).
3. The add-on ID `job-application-assistant@mustafaansari12.github.io` is set in `wxt.config.ts`. **Never change it** after the first upload.
4. The manifest declares `data_collection_permissions` (required: none; optional: personallyIdentifyingInfo, websiteContent), which AMO has required for new add-ons since Nov 3, 2025.
5. Automate updates: AMO → Tools → Manage API Keys → add secrets `FIREFOX_JWT_ISSUER`, `FIREFOX_JWT_SECRET`.

### Opera Add-ons (free)
1. Sign in at addons.opera.com/developer → **Upload package** → `*-opera.zip`.
2. Fill in the same listing text. Opera reviews are manual and can be slow, so keep the GitHub build as the fallback.
3. Updates are uploaded by hand: Opera's API needs a short-lived session cookie, so CI doesn't automate it.

### Chrome Web Store (US$5 one-time, optional)
GitHub Releases and manual install keep Chrome users covered for free. If you later pay the one-time fee:
1. Register, upload `*-chrome.zip`, complete the **Privacy practices** tab with the justifications above.
2. Automate updates (API v2 with a service account): add secrets `CHROME_EXTENSION_ID`, `CHROME_PUBLISHER_ID`,
   `CHROME_SA_CLIENT_EMAIL`, `CHROME_SA_PRIVATE_KEY`.

### GitHub Releases (free, automatic)
Every `v*` tag creates a Release with all zips attached and install instructions in the notes.

## Pre-submission checklist
- [ ] `npm run verify` passes and `npm run lint:firefox` shows 0 errors
- [ ] Demo profile is fictional (no real personal data in `data/seed-profile.ts`)
- [ ] Version bumped in `extension/package.json`
- [ ] Screenshots and a 128×128 icon ready (`extension/public/icons/icon-128.png`)
- [ ] Privacy policy URL loads publicly
- [ ] Manually tested with `docs/test-form.html` and `docs/test-wizard.html`
