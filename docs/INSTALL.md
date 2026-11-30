# Install Job Application Assistant

| Browser | How |
|---|---|
| **Microsoft Edge** | Install from Microsoft Edge Add-ons (link appears in the README once the listing is approved). |
| **Firefox** | Install from Firefox Add-ons (link appears in the README once approved). |
| **Chrome** | Chrome Web Store listing if published, otherwise the manual install below. |
| **Opera** | Opera Add-ons listing, or the manual install below. |
| **Brave, Vivaldi, Arc and other Chromium browsers** | Manual install below (or install the Chrome Web Store version). |

## Manual install (any Chromium browser)
1. Open the [latest release](https://github.com/mustafaansari12/job_application_assistant/releases/latest) and download `job-application-assistant-extension-<version>-chrome.zip`.
2. Unzip it to a folder you will keep (the browser loads the extension from that folder).
3. Open `chrome://extensions` (Edge: `edge://extensions`, Opera: `opera://extensions`, Brave: `brave://extensions`).
4. Turn on **Developer mode**.
5. Click **Load unpacked** and choose the unzipped folder.
6. Pin the extension and open its **Dashboard** to set up your profile.

Manual installs do not auto-update. To update, download the new release, replace the folder contents and click the reload icon on the extension card.

## Build from source
```bash
git clone https://github.com/mustafaansari12/job_application_assistant.git
cd job_application_assistant/extension
npm install          # also runs "wxt prepare"
npm run verify       # typecheck + tests + build
npm run zip:all      # store zips for chrome, edge, firefox, opera + sources zip
```
