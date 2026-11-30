# Privacy Policy — Prefilo

_Last updated: 2026-11-30_

Prefilo ("the extension") is a local-first browser extension. This policy describes exactly what
it does with your data. It applies to the Chrome extension published on GitHub Releases.

## What is stored, and where
Everything is stored **only in your browser** (IndexedDB in your browser profile):
- the profile you enter or import (name, contact details, links, experience, education, skills, preferences)
- your uploaded CV file, its extracted text and the structured JSON parsed from it
- answers you have reviewed, and a history of applications you filled (page URL, title, job description excerpt, fields filled)
- settings, including an AI API key if you choose to add one

There is **no developer server, account, analytics, telemetry, advertising or tracking**. The developer never receives your data.

## When data leaves your browser
Only when **you turn on the optional AI feature** and configure an AI provider (Groq, Google Gemini, OpenAI, Anthropic,
OpenCode, OpenRouter or another endpoint you enter). The extension then
sends requests **directly from your browser to the endpoint you configured**. A request can contain:
- your profile, remembered answers and previous application history
- the current job title, company and description, and visible text from the current application page
- your CV text, only if you enabled "AI CV parsing" or clicked "Fix profile with AI PDF"
- your custom AI instructions
- for a cover letter draft, which you start with a button: your name, headline, summary, skills, experience, education and projects, plus that job's title, company and description

The **Test connection** and **Load models** buttons in AI settings also contact that provider: the first sends one short
message with none of your data, the second asks for its model list.

That provider's own privacy policy and terms apply to those requests. With AI off (the default), nothing about you is transmitted.

### Optional update check
Off by default. If you turn on **Check GitHub for new versions** in Dashboard → Privacy, opening the dashboard asks
`api.github.com` for the latest release, at most twice a day. The request contains none of your data. GitHub sees your
IP address, as any website you visit does.

## What the extension never does
- never clicks Submit or submits an application for you
- never fills passwords, one-time codes, CAPTCHAs, signatures, payment, bank or identity-document fields
- never ticks legal consent, terms or newsletter checkboxes
- never sells, rents or shares data with anyone

## Permissions
| Permission | Why it is needed |
|---|---|
| `storage` | Read managed (enterprise) policy. Your own data is kept in IndexedDB, which needs no permission. |
| `activeTab`, `scripting` | Fill the form on the tab you are viewing when you click Fill or press Alt+F. |
| `webNavigation` | Find embedded frames (many applicant tracking systems put the form in an iframe). |
| Access to all sites | Job forms are hosted on thousands of employer and ATS domains (Workday, Greenhouse, Lever, iCIMS, SuccessFactors…). The extension only acts on pages that look like job applications, and automatic filling can be turned off. |

## Your control
Dashboard → **Privacy** lets you export, import or delete all data, and lists the sites where you turned auto-fill off. Uninstalling the extension deletes everything it stored.
Organizations can further restrict the extension with managed browser policy (see docs/ENTERPRISE.md).

## Contact
Open an issue at https://github.com/mustafaansarii/prefilo/issues
