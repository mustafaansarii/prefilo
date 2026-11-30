import { detectFields, readPageText } from './form-detector';

const APPLY_PATH = /\/(?:apply|application|applications)(?:\/|$|\?|#)/i;
const JOB_URL = /(?:^|[/?#._-])(?:job|jobs|career|careers|position|positions|opening|openings|vacancy|vacancies|recruit|recruitment)(?:[/?#._-]|$)/i;
const JOB_PAGE = /\b(?:job application|application form|apply (?:for|to|now)|submit (?:your |an )?application|candidate (?:profile|application)|resume|curriculum vitae|cover letter|work experience|employment history)\b/i;
const JOB_FIELD = /\b(?:resume|cv|curriculum vitae|cover letter|work experience|employment history|current (?:company|employer)|job title|education|school|university|linkedin|portfolio|notice period|salary|authori[sz]ed to work|work authorization|sponsorship)\b/i;

/**
 * Decide whether this page looks like a job application, not just any form.
 * Auto-fill runs without a click, so a false positive would touch unrelated
 * contact, login or search forms. A resume upload or job-specific question is
 * required, together with a job URL or job-page wording.
 */
export function looksLikeJobApplication(url?: string, root: ParentNode = document): boolean {
  if (typeof document === 'undefined') return false;
  const href = url ?? (typeof location !== 'undefined' ? location.href : '');
  const applyUrl = APPLY_PATH.test(href);
  const jobUrl = applyUrl || JOB_URL.test(href);
  const jobPage = JOB_PAGE.test(`${document.title} ${readPageText(20_000)}`);

  // Cheap gate first: do not scan every form on every page the user visits.
  if (!jobUrl && !jobPage) return false;

  const fields = detectFields(root);
  if (!fields.length) return false;

  const labels = fields
    .map((field) => `${field.label} ${field.name} ${field.placeholder} ${field.context}`)
    .join(' ');
  const strongField = fields.some((field) => field.kind === 'file' && field.element.dataset.jaaResumeCandidate === 'true')
    || JOB_FIELD.test(labels);

  if (strongField && (jobUrl || jobPage)) return true;
  // A dedicated /apply page with a few fields is enough even when the wording
  // is generic. Broader job URLs need more evidence to avoid search pages.
  if (applyUrl && fields.length >= 3) return true;
  if (jobPage && fields.length >= 5) return true;
  return false;
}

/** Pure decision helper for the step watcher, exported for tests. */
export function shouldRefill(input: {
  everDetected: boolean;
  looksLikeApplication: boolean;
  newEmptyFields: number;
  /** Informational: the SPA route changed since the last fill. */
  urlChanged?: boolean;
  sends: number;
  msSinceLastSend: number;
}): boolean {
  if (input.sends >= MAX_SENDS) return false;
  if (input.msSinceLastSend < MIN_GAP_MS) return false;
  if (!input.newEmptyFields) return false;
  // First detection uses the strict page heuristic. Once a page has been
  // recognised as an application, later wizard steps on the same tab only
  // need new empty fields (step 3 "Voluntary disclosures" rarely says "resume").
  // Conditional follow-ups ("If yes, please explain") count as a new step too.
  return input.everDetected || input.looksLikeApplication;
}

const MAX_SENDS = 40;
const MIN_GAP_MS = 2_500;
const SETTLE_MS = 900;

/**
 * Content-script entry point. Waits for a client-rendered application form,
 * asks the background worker to fill this tab, and then keeps watching for
 * multi-step wizards: a new step (SPA route change or freshly rendered empty
 * fields) triggers another only-empty fill. It never fills a page itself and
 * never submits anything; the background worker re-checks every setting.
 */
export function installAutoFill(): void {
  if (typeof location === 'undefined' || !/^https?:$/.test(location.protocol)) return;

  let everDetected = false;
  let sends = 0;
  let lastSend = -Infinity;
  let lastUrl = location.href;
  let urlChanged = false;
  let timer = 0;
  let attempts = 0;
  const known = new WeakSet<HTMLElement>();

  const newEmptyFields = (): number => {
    let count = 0;
    for (const field of detectFields()) {
      if (known.has(field.element)) continue;
      const value = field.kind === 'file'
        ? ((field.element as HTMLInputElement).files?.length ? 'x' : '')
        : field.currentValue.trim();
      if (!value || value === 'false') count += 1;
    }
    return count;
  };
  const markKnown = () => {
    for (const field of detectFields()) known.add(field.element);
  };

  const evaluate = () => {
    timer = 0;
    if (location.href !== lastUrl) {
      lastUrl = location.href;
      urlChanged = true;
    }
    const fresh = newEmptyFields();
    const decision = shouldRefill({
      everDetected,
      looksLikeApplication: fresh ? looksLikeJobApplication() : false,
      newEmptyFields: fresh,
      urlChanged,
      sends,
      msSinceLastSend: Date.now() - lastSend,
    });
    if (!decision) {
      // Retry soon if we are only rate-limited by the minimum gap.
      if (fresh && sends < MAX_SENDS && Date.now() - lastSend < MIN_GAP_MS) schedule(MIN_GAP_MS);
      return;
    }
    everDetected = true;
    urlChanged = false;
    sends += 1;
    lastSend = Date.now();
    markKnown();
    try {
      void Promise.resolve(browser.runtime.sendMessage({ type: 'JAA_AUTO_FILL' }))
        .then((reply: unknown) => {
          const reason = (reply as { reason?: string } | undefined)?.reason;
          // Another frame was filling: forget this step so it is retried.
          if (reason === 'busy') {
            for (const field of detectFields()) known.delete(field.element);
            schedule(MIN_GAP_MS);
          }
          if (reason === 'disabled') stopAll();
        })
        .catch(() => undefined);
    } catch {
      // Extension was reloaded while this page was still open.
      stopAll();
    }
  };

  const schedule = (delay = SETTLE_MS) => {
    if (timer) window.clearTimeout(timer);
    timer = window.setTimeout(evaluate, delay);
  };

  // Mutations settle for a moment before we look: SPA steps render in bursts.
  const observer = typeof MutationObserver !== 'undefined'
    ? new MutationObserver(() => schedule())
    : null;
  observer?.observe(document.documentElement, { childList: true, subtree: true });

  // Cheap URL poll catches pushState/replaceState route changes without
  // monkey-patching the page's history object.
  const urlPoll = window.setInterval(() => {
    if (location.href !== lastUrl) schedule(SETTLE_MS);
  }, 1000);

  // Initial detection loop for slow client-rendered forms.
  const boot = window.setInterval(() => {
    attempts += 1;
    if (everDetected || attempts >= 24) window.clearInterval(boot);
    else schedule(0);
  }, 1250);
  window.setTimeout(() => schedule(0), 750);

  function stopAll() {
    observer?.disconnect();
    window.clearInterval(urlPoll);
    window.clearInterval(boot);
    if (timer) window.clearTimeout(timer);
  }
}
