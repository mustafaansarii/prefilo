# Install Prefilo

The extension is built for Google Chrome and is distributed for free through GitHub Releases. It is not on the
Chrome Web Store, so it is installed by hand in a few clicks. The same steps work in other Chromium browsers
(Brave, Vivaldi, Arc).

## Install in Chrome
1. Open the [latest release](https://github.com/mustafaansarii/prefilo/releases/latest) and download `prefilo-<version>-chrome.zip`.
2. Unzip it to a folder you will keep (Chrome loads the extension from that folder).
3. Open `chrome://extensions`.
4. Turn on **Developer mode**.
5. Click **Load unpacked** and choose the unzipped folder.
6. Pin the extension and open its **Dashboard** to set up your profile.

## Update
Manual installs do not auto-update. Download the new release, replace the folder contents and click the reload
icon on the extension card in `chrome://extensions`. Your profile, CV and history are kept.

To be told when a new version is out, turn on Dashboard → **Privacy** → **Check GitHub for new versions**. It is off by
default because it contacts `api.github.com`.

## Build from source
```bash
git clone https://github.com/mustafaansarii/prefilo.git
cd prefilo/extension
npm install          # also runs "wxt prepare"
npm run verify       # typecheck + tests + build
npm run zip          # the same Chrome zip the release attaches
```
Load `extension/.output/chrome-mv3` with **Load unpacked**.
