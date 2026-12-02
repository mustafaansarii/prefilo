// End-to-end smoke test: loads the built extension in headless Chrome and
// fills the local test forms. Run `npm run build` first, then `npm run test:e2e`.
// No dependencies: it drives Chrome through the DevTools pipe.
import { spawn, spawnSync } from 'node:child_process';
import { createReadStream, existsSync, mkdtempSync, rmSync, statSync } from 'node:fs';
import { createServer } from 'node:http';
import { tmpdir } from 'node:os';
import { dirname, extname, join, normalize, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const here = dirname(fileURLToPath(import.meta.url));
const EXTENSION = resolve(here, '../.output/chrome-mv3');
const DOCS = resolve(here, '../../docs');
const FIXTURES = resolve(here, 'fixtures');

function findChrome() {
  const candidates = [
    process.env.CHROME_BIN, 'google-chrome', 'google-chrome-stable', 'chromium', 'chromium-browser',
    '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',
  ].filter(Boolean);
  for (const candidate of candidates) {
    if (candidate.includes('/') ? existsSync(candidate) : spawnSync('which', [candidate]).status === 0) return candidate;
  }
  return null;
}

const TYPES = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript', '.css': 'text/css' };

/** Requests received by the mock AI provider, newest last. */
const aiRequests = [];

/**
 * A stand-in AI provider that speaks both wire formats. It answers every
 * field in the prompt, so the test never needs a real key or network access.
 */
function mockAi(request, response, style) {
  let raw = '';
  request.on('data', (chunk) => { raw += chunk; });
  request.on('end', () => {
    const body = JSON.parse(raw);
    const prompt = body.messages.map((message) => message.content).join('\n');
    const start = prompt.lastIndexOf('FIELDS:\n');
    const end = prompt.lastIndexOf('\n\nJSON:');
    const fields = start >= 0 && end > start ? JSON.parse(prompt.slice(start + 8, end)) : [];
    aiRequests.push({ style, headers: request.headers, body, fields });
    const answers = Object.fromEntries(fields.map((field) => [
      field.id, field.options.length ? field.options[0].value : `Mock answer (${style})`,
    ]));
    const text = fields.length ? JSON.stringify({ ...answers, _estimated: [] }) : 'OK';
    const payload = style === 'anthropic'
      ? { type: 'message', role: 'assistant', content: [{ type: 'text', text }], stop_reason: 'end_turn' }
      : { choices: [{ message: { role: 'assistant', content: text } }] };
    response.writeHead(200, { 'Content-Type': 'application/json' }).end(JSON.stringify(payload));
  });
}

/** Serves docs/ at /, e2e/fixtures/ at /fixtures/ and the mock AI at /mock/ on an OS-chosen port. */
function startServer() {
  const server = createServer((request, response) => {
    const path = decodeURIComponent(new URL(request.url, 'http://x').pathname);
    if (request.method === 'POST' && path === '/mock/openai/v1/chat/completions') return mockAi(request, response, 'openai');
    if (request.method === 'POST' && path === '/mock/anthropic/v1/messages') return mockAi(request, response, 'anthropic');
    const [root, relative] = path.startsWith('/fixtures/') ? [FIXTURES, path.slice('/fixtures'.length)] : [DOCS, path];
    const file = normalize(join(root, relative));
    if (!file.startsWith(root) || !existsSync(file) || !statSync(file).isFile()) {
      response.writeHead(404).end('Not found');
      return;
    }
    response.writeHead(200, { 'Content-Type': TYPES[extname(file)] ?? 'application/octet-stream' });
    createReadStream(file).pipe(response);
  });
  return new Promise((done) => server.listen(0, '127.0.0.1', () => done(server)));
}

const wait = (ms) => new Promise((done) => setTimeout(done, ms));

function launch(chromePath, profileDir) {
  const chrome = spawn(chromePath, [
    '--headless=new', '--remote-debugging-pipe', '--enable-unsafe-extension-debugging',
    `--user-data-dir=${profileDir}`, '--no-first-run', '--no-default-browser-check', '--disable-gpu',
    '--window-size=1280,900',
    // CI containers cannot use Chrome's sandbox.
    ...(process.env.CI ? ['--no-sandbox'] : []),
  ], { stdio: ['ignore', 'ignore', 'ignore', 'pipe', 'pipe'] });

  let nextId = 1;
  let buffer = '';
  const pending = new Map();
  chrome.stdio[4].on('data', (chunk) => {
    buffer += chunk.toString('utf8');
    let end;
    while ((end = buffer.indexOf('\0')) >= 0) {
      const message = JSON.parse(buffer.slice(0, end));
      buffer = buffer.slice(end + 1);
      const waiter = message.id && pending.get(message.id);
      if (!waiter) continue;
      pending.delete(message.id);
      if (message.error) waiter.reject(new Error(`${waiter.method}: ${message.error.message}`));
      else waiter.resolve(message.result);
    }
  });
  const send = (method, params = {}, sessionId) => new Promise((resolvePromise, reject) => {
    const id = nextId++;
    pending.set(id, { resolve: resolvePromise, reject, method });
    chrome.stdio[3].write(`${JSON.stringify({ id, method, params, ...(sessionId ? { sessionId } : {}) })}\0`);
  });

  async function open(url) {
    const { targetId } = await send('Target.createTarget', { url: 'about:blank' });
    const { sessionId } = await send('Target.attachToTarget', { targetId, flatten: true });
    await send('Page.enable', {}, sessionId);
    await send('Runtime.enable', {}, sessionId);
    await send('Page.navigate', { url }, sessionId);
    const evaluate = async (expression) => {
      const { result, exceptionDetails } = await send('Runtime.evaluate', { expression, awaitPromise: true, returnByValue: true }, sessionId);
      if (exceptionDetails) throw new Error(exceptionDetails.exception?.description ?? exceptionDetails.text);
      return result.value;
    };
    /** Poll until the page expression is truthy; returns its last value either way. */
    const until = async (expression, timeoutMs = 20_000) => {
      const deadline = Date.now() + timeoutMs;
      let value;
      while (Date.now() < deadline) {
        value = await evaluate(expression).catch(() => undefined);
        if (value) return value;
        await wait(250);
      }
      return value;
    };
    return {
      evaluate,
      until,
      reload: () => send('Page.reload', {}, sessionId),
      close: () => send('Target.closeTarget', { targetId }),
    };
  }

  return { chrome, send, open };
}

const results = [];
function check(name, passed, detail = '') {
  results.push({ name, passed });
  console.log(`${passed ? '  ok  ' : ' FAIL '} ${name}${passed || !detail ? '' : `\n        ${detail}`}`);
}

const VALUE = (selector) => `document.querySelector(${JSON.stringify(selector)})?.value ?? ''`;
const CHECKED = (selector) => `Boolean(document.querySelector(${JSON.stringify(selector)})?.checked)`;

/** Runs inside the dashboard page: writes settings the same way the extension stores them. */
const putSettings = (patch) => `new Promise((resolve, reject) => {
  const open = indexedDB.open('job-application-assistant');
  open.onerror = () => reject(open.error);
  open.onsuccess = () => {
    const tx = open.result.transaction('settings', 'readwrite');
    const store = tx.objectStore('settings');
    const get = store.get('main');
    get.onsuccess = () => store.put({ ...(get.result ?? { key: 'main' }), ...${JSON.stringify(patch)}, key: 'main' });
    tx.oncomplete = () => resolve(true);
    tx.onerror = () => reject(tx.error);
  };
})`;

/** Runs inside the dashboard page: empties stores so an earlier answer is not reused. */
const clearStores = (names) => `new Promise((resolve, reject) => {
  const open = indexedDB.open('job-application-assistant');
  open.onerror = () => reject(open.error);
  open.onsuccess = () => {
    const tx = open.result.transaction(${JSON.stringify(names)}, 'readwrite');
    for (const name of ${JSON.stringify(names)}) tx.objectStore(name).clear();
    tx.oncomplete = () => resolve(true);
    tx.onerror = () => reject(tx.error);
  };
})`;

const countStore = (name) => `new Promise((resolve, reject) => {
  const open = indexedDB.open('job-application-assistant');
  open.onerror = () => reject(open.error);
  open.onsuccess = () => {
    const count = open.result.transaction(${JSON.stringify(name)}).objectStore(${JSON.stringify(name)}).count();
    count.onsuccess = () => resolve(count.result);
    count.onerror = () => reject(count.error);
  };
})`;

async function main() {
  const chromePath = findChrome();
  if (!chromePath) throw new Error('Chrome was not found. Set CHROME_BIN to its path.');
  if (!existsSync(join(EXTENSION, 'manifest.json'))) throw new Error('Build the extension first: npm run build');

  const server = await startServer();
  const { port } = server.address();
  const site = `http://localhost:${port}`;
  const blockedSite = `http://127.0.0.1:${port}`;
  const profileDir = mkdtempSync(join(tmpdir(), 'jaa-e2e-'));
  const browser = launch(chromePath, profileDir);

  try {
    const { id } = await browser.send('Extensions.loadUnpacked', { path: EXTENSION });
    const dashboardUrl = `chrome-extension://${id}/options.html`;

    console.log('Dashboard');
    const dashboard = await browser.open(`${dashboardUrl}#profile`);
    // The dashboard reads the profile once when it opens. Right after install it can
    // open before the background worker has seeded the profile, so look again after a reload.
    let seeded = false;
    for (let attempt = 0; attempt < 6 && !seeded; attempt += 1) {
      if (attempt) await dashboard.reload();
      seeded = Boolean(await dashboard.until(`[...document.querySelectorAll('input')].some((input) => input.value === 'Alex Morgan')`, 4000));
    }
    check('seeds the fictional demo profile on install', Boolean(seeded));

    console.log('Single-page form');
    const form = await browser.open(`${site}/test-form.html`);
    const formOpened = Date.now();
    const name = await form.until(VALUE('#name'));
    check('fills the form without a click', name === 'Alex Morgan', `Full name was "${name}"`);
    const TOAST = `document.getElementById('jaa-fill-toast')?.shadowRoot`;
    const startText = await form.until(`${TOAST}?.querySelector('.card.pending .title')?.textContent`, 8000);
    check('shows a short "filling" notice when the fill starts', startText === 'Filling this form…' && Date.now() - formOpened < 9000, `Toast said "${startText}"`);
    const startGone = await form.until(`!document.getElementById('jaa-fill-toast')`, 4000);
    check('closes that notice by itself instead of covering the form', startGone === true);
    check('fills email from the profile', await form.until(VALUE('#email')) === 'alex.morgan@example.com');
    check('chooses a dropdown option', Boolean(await form.until(VALUE('#experience'))));
    const selectLabel = await form.evaluate(`document.querySelector('#experience').dataset.jaaLabel`);
    check('reads the question, not the option text, as a dropdown label', selectLabel === 'Years of experience', `Label was "${selectLabel}"`);
    check('fills a field inside an open shadow root', Boolean(await form.until(`document.querySelector('#shadow-host').shadowRoot.querySelector('input').value`)));
    check('fills a field inside an iframe', Boolean(await form.until(`document.querySelector('iframe').contentDocument.querySelector('#embedded-email').value`)));
    check('never ticks the terms checkbox', await form.evaluate(CHECKED('input[name="terms"]')) === false);
    check('marks filled fields for review', Boolean(await form.until(`document.querySelector('#name').dataset.jaaFieldId`)));
    const finalToast = await form.until(`${TOAST}?.querySelector('.card:not(.pending) .review:not([hidden])') && ${TOAST}.querySelector('.note').textContent`, 40_000);
    check('shows the result when the fill is finished and says nothing was submitted', /Nothing was submitted/.test(finalToast ?? ''), `Note was "${finalToast}"`);
    await form.evaluate(`${TOAST}.querySelector('.review').click()`);
    const focused = await form.until(`document.activeElement?.dataset?.jaaReview`, 3000);
    check('jumps to a field that needs review from the toast', focused === 'missing' || focused === 'uncertain', `Focused field was "${focused}"`);
    check('closes the result by itself after a few seconds', await form.until(`!document.getElementById('jaa-fill-toast')`, 8000) === true);

    console.log('Multi-step wizard');
    const wizard = await browser.open(`${site}/test-wizard.html`);
    const first = await wizard.until(VALUE('input[name="firstName"]'));
    check('fills step 1', first === 'Alex', `First name was "${first}"`);
    check('fills last name from the full name', await wizard.until(VALUE('input[name="lastName"]')) === 'Morgan');
    await wizard.evaluate(`document.getElementById('next').click()`);
    check('fills step 2 after Next', Boolean(await wizard.until(CHECKED('input[name="tech"][value="typescript"]'))));
    check('ticks only skills from the profile', await wizard.evaluate(CHECKED('input[name="tech"][value="kubernetes"]')) === false);
    await wizard.evaluate(`document.getElementById('next').click()`);
    await wizard.until(`document.querySelector('input[name="terms"]')`);
    await wait(5000);
    check('never ticks terms on the last step', await wizard.evaluate(CHECKED('input[name="terms"]')) === false);
    check('never submits: the wizard is still on its last step', await wizard.evaluate(`document.getElementById('steps').textContent`) === 'Step 3 of 3');

    console.log('Pages that are not job applications');
    const contact = await browser.open(`${site}/fixtures/not-a-job.html`);
    const openedAt = Date.now();
    await wait(6000);
    check('leaves an ordinary contact form empty', await contact.evaluate(`${VALUE('#name')} + ${VALUE('#email')} + ${VALUE('#phone')}`) === '');

    const admission = await browser.open(`${site}/fixtures/admission-form.html`);
    await wait(6000);
    check('leaves a university admission form empty',
      await admission.evaluate(`${VALUE('#name')} + ${VALUE('#email')} + ${VALUE('#college')}`) === '');

    console.log('Repeated work experience');
    const history = await browser.open(`${site}/fixtures/work-history.html`);
    const [t1, t2, t3, c1, c2, c3] = await Promise.all(['#t1', '#t2', '#t3', '#c1', '#c2', '#c3'].map((id) => history.until(VALUE(id), 40_000)));
    check('fills each repeated job block from its own profile entry',
      [t1, c1, t2, c2, t3, c3].join('|') === 'Senior Software Engineer|Acme Corp|Software Engineer|Beta Labs|Software Engineering Intern|Gamma Systems',
      `Got ${[t1, c1, t2, c2, t3, c3].join(' | ')}`);

    console.log('Dropdowns');
    const dropdowns = await browser.open(`${site}/fixtures/dropdowns.html`);
    const [education, country, dial, years] = await Promise.all(['#education', '#country', '#dial', '#years'].map((id) => dropdowns.until(VALUE(id), 40_000)));
    check('chooses the education option that matches the profile', education === "Bachelor's degree", `Education was "${education}"`);
    check('chooses the country option for USA', country === 'United States of America', `Country was "${country}"`);
    check('chooses the phone code for +1', dial === 'United States (+1)', `Phone code was "${dial}"`);
    check('chooses the years option for 5+ years', years === '5+ years', `Years was "${years}"`);
    const custom = await dropdowns.until(VALUE('#custom-years'), 20_000);
    check('chooses an option from a custom dropdown that opens on click', custom === '5+ years', `Custom dropdown was "${custom}"`);

    console.log('Application tracker');
    const tracker = await browser.open(`${dashboardUrl}#history`);
    const saved = await tracker.until(`document.body.innerText.includes('localhost') && document.querySelectorAll('select').length`);
    check('saves filled applications in the tracker', Boolean(saved));
    await tracker.evaluate(`(() => {
      const select = document.querySelector('select');
      const setter = Object.getOwnPropertyDescriptor(HTMLSelectElement.prototype, 'value').set;
      setter.call(select, 'applied');
      select.dispatchEvent(new Event('change', { bubbles: true }));
    })()`);
    check('records the date when an application is marked applied', Boolean(await tracker.until(`/applied \\d/.test(document.body.innerText)`)));

    console.log('Page watcher');
    // An unrecognised page is watched for about 30 seconds, then left alone.
    await wait(Math.max(0, 36_000 - (Date.now() - openedAt)));
    await contact.evaluate(`(() => {
      document.title = 'Job application';
      document.body.innerHTML = '<h1>Job application</h1><form>'
        + '<label>Full name <input id="late-name" type="text"></label>'
        + '<label>Email address <input type="email"></label>'
        + '<label>LinkedIn <input type="url"></label>'
        + '<label>Current company <input type="text"></label></form>';
    })()`);
    await wait(5000);
    check('stops watching a page that is not a job application', await contact.evaluate(VALUE('#late-name')) === '');
    await contact.evaluate(`document.querySelector('h1').click()`);
    check('looks again after a click, so an in-page Apply form still fills', await contact.until(VALUE('#late-name')) === 'Alex Morgan');

    console.log('Per-site switch');
    await tracker.evaluate(putSettings({ autoFillBlockedSites: ['127.0.0.1'] }));
    const blocked = await browser.open(`${blockedSite}/test-form.html`);
    await wait(7000);
    check('does not auto-fill a site the user switched off', await blocked.evaluate(VALUE('#name')) === '');
    const allowed = await browser.open(`${site}/test-form.html`);
    check('still auto-fills other sites', await allowed.until(VALUE('#name')) === 'Alex Morgan');

    console.log('AI providers (mock server)');
    const ai = { aiEnabled: true, aiProvider: 'openai-compatible', aiProviderId: 'custom', aiModel: 'mock-model', aiApiKey: 'test-key' };
    await tracker.evaluate(clearStores(['answers', 'applications']));
    await tracker.evaluate(putSettings({ ...ai, aiEndpoint: `${site}/mock/openai/v1/chat/completions` }));
    const openAiForm = await browser.open(`${site}/test-form.html`);
    const openAiAnswer = await openAiForm.until(`document.querySelector('#why').value`, 40_000);
    check('fills an open question through an OpenAI-style endpoint', openAiAnswer === 'Mock answer (openai)', `Answer was "${openAiAnswer}"`);
    const openAiRequest = aiRequests.find((request) => request.style === 'openai');
    check('sends the key as a bearer token', openAiRequest?.headers.authorization === 'Bearer test-key');
    const sentLabels = aiRequests.flatMap((request) => request.fields.map((field) => `${field.kind} ${field.label}`));
    check('never sends consent checkboxes or file uploads to AI', sentLabels.length > 0 && !sentLabels.some((label) => /terms|^file /i.test(label)), sentLabels.join(' | '));

    // The first run's answers are saved when its fill finishes; clear them so the second run must ask again.
    await tracker.until(`${countStore('applications')}.then((count) => count > 0)`, 60_000);
    await openAiForm.close();
    await tracker.evaluate(clearStores(['answers', 'applications']));
    await tracker.evaluate(putSettings({ ...ai, aiEndpoint: `${site}/mock/anthropic/v1/messages` }));
    const claudeForm = await browser.open(`${site}/test-form.html`);
    const claudeAnswer = await claudeForm.until(`document.querySelector('#why').value`, 40_000);
    check('fills an open question through an Anthropic-style endpoint', claudeAnswer === 'Mock answer (anthropic)', `Answer was "${claudeAnswer}"`);
    const claudeRequest = aiRequests.find((request) => request.style === 'anthropic');
    check('sends Anthropic-style requests in the Messages format', Boolean(claudeRequest)
      && 'anthropic-version' in claudeRequest.headers && claudeRequest.body.max_tokens >= 4096 && !('temperature' in claudeRequest.body));
  } finally {
    browser.chrome.kill();
    server.close();
    await wait(300);
    rmSync(profileDir, { recursive: true, force: true });
  }

  const failed = results.filter((result) => !result.passed);
  console.log(`\n${results.length - failed.length}/${results.length} checks passed`);
  if (failed.length) process.exitCode = 1;
}

main().catch((error) => {
  console.error(error.message);
  process.exitCode = 1;
});
