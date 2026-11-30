---
name: End-to-end test
description: Use when running, debugging or extending Prefilo's end-to-end test (extension/e2e/run.mjs), which loads the built extension in headless Chrome and fills local test pages. Also use when a change needs a real-browser check.
---

# End-to-end test

`extension/e2e/run.mjs` is a dependency-free Node script. It starts a local server, launches headless Chrome through
the DevTools pipe, loads `.output/chrome-mv3` with `Extensions.loadUnpacked`, and checks real behaviour.

## Run

```bash
cd extension
npm run build      # the test loads the build, so rebuild after every source change
npm run test:e2e
```

It takes about 80 seconds, because one check waits for the page watcher to go to sleep. Set `CHROME_BIN` if Chrome is
not on the `PATH`. Exit code 1 means a check failed; each failed line prints ` FAIL ` and a detail.

## What it serves

- `docs/` at `/` (`/test-form.html`, `/test-wizard.html`)
- `e2e/fixtures/` at `/fixtures/`

The same server is reachable as `localhost` and `127.0.0.1`. The test uses the second host as a separate "site" for
the per-site switch.

## Add a check

Inside `main()`:

```js
const page = await browser.open(`${site}/fixtures/my-case.html`);
const value = await page.until(VALUE('#email'));            // polls up to 20 s, returns the last value
check('fills the email field', value === 'alex.morgan@example.com', `Email was "${value}"`);
```

- `page.evaluate(expression)` runs JavaScript in the page and returns the value.
- `page.until(expression, timeoutMs)` polls until the expression is truthy. Use it for anything the extension does
  asynchronously. Do not use fixed sleeps to wait for a fill.
- Use a fixed `wait(ms)` only to prove that something does **not** happen (a field stays empty).
- `VALUE(selector)` and `CHECKED(selector)` build the page expressions.
- `putSettings(patch)` writes extension settings; evaluate it in a dashboard page (`chrome-extension://<id>/options.html`).

The profile is the fictional demo profile from `data/seed-profile.ts` (`Alex Morgan`). Assert against its values.

## Timing facts

- Fields fill within a few seconds of page load, but the fill report and the tracker entry are saved only after
  every frame finishes, which can take about 20 seconds on a page with an iframe.
- A page that is not a job application is watched for about 30 seconds, then left alone until a click or URL change.

## Rules for new checks

- Prove the check can fail: break the behaviour locally (or point it at a wrong value) and see ` FAIL ` once.
- Keep the script free of npm dependencies. A mock server can be a few lines of `node:http`.
- Never call a real AI provider or any external site from the test.
- CI runs this test on every push and pull request (`.github/workflows/ci.yml`).
