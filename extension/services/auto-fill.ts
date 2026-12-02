import { detectFields } from './form-detector';
import type { DetectedField } from '../types/form';

const APPLY_PATH = /\/(?:apply|application|applications)(?:\/|$|\?|#)/i;
const JOB_URL = /(?:^|[/?#._-])(?:job|jobs|career|careers|position|positions|opening|openings|vacancy|vacancies|recruit|recruitment)(?:[/?#._-]|$)/i;

/** Hosts that only exist to take job applications: any form there is one. */
const ATS_HOST = /(?:^|\.)(?:greenhouse\.io|lever\.co|ashbyhq\.com|workday\.com|myworkdayjobs\.com|smartrecruiters\.com|jobvite\.com|icims\.com|taleo\.net|successfactors\.com|bamboohr\.com|breezy\.hr|recruitee\.com|teamtailor\.com|personio\.[a-z]+|workable\.com|applytojob\.com|join\.com|zohorecruit\.com|freshteam\.com|keka\.com|darwinbox\.in|rippling\.com|jobscore\.com|recruiterbox\.com)$/i;
/** Job boards host many other forms, so they still need job-specific fields. */
const JOB_BOARD = /(?:^|\.)(?:linkedin\.com|indeed\.[a-z.]+|glassdoor\.[a-z.]+|naukri\.com|internshala\.com|unstop\.com|foundit\.in|shine\.com|timesjobs\.com|instahyre\.com|wellfound\.com|angel\.co)$/i;

/**
 * Wording only a job application uses. A bare "application form" or "apply now"
 * is not enough: admission, scholarship, visa and insurance forms use those too.
 */
const JOB_PAGE = /\b(?:job application|application for (?:the |this )?(?:job|position|role|opening|vacancy)|apply (?:for|to) (?:this |the )?(?:job|position|role|opening|vacancy)|submit (?:your|an) application|candidate (?:profile|application)|work experience|employment history|curriculum vitae|cover letter)\b/i;

/** Questions that are asked on job applications and almost nowhere else. */
const CORE_FIELD = /\b(?:resume|curriculum vitae|cover letter|work experience|employment history|previous employer|current (?:company|employer|organi[sz]ation)|present employer|job title|designation|notice period|work authori[sz]ation|authori[sz]ed to work|require (?:visa )?sponsorship|visa status|willing to relocate|relocation|expected (?:salary|ctc|compensation)|current (?:salary|ctc|compensation)|years? of (?:work |professional )?experience|total experience|immediate joiner|reason for leaving|why (?:do you want|are you interested|this role)|position applied|role applied)\b/i;
/** Professional links: job-typical, but also used on ordinary profile forms. */
const LINK_FIELD = /\b(?:linked ?in|portfolio|github|personal (?:website|site)|dribbble|behance)\b/i;
/** Shared with education, contact and feedback forms; never enough on their own. */
const WEAK_FIELD = /\b(?:education|qualification|school|college|university|degree|graduation|course|speciali[sz]ation|cgpa|gpa|skills?|projects?|certifications?|availability|available (?:from|to start)|start date)\b/i;

/** Login and payment forms are never auto-filled, even mid-application. */
const HARD_NEVER = /\b(?:password|passcode|otp|one[ -]?time (?:code|password)|card number|credit card|debit card|cvv|cvc|expiry date|billing address|pay now|checkout)\b/i;
/** Forms that are never a job application on their own. */
const SOFT_NEVER = /\b(?:search|feedback|survey|questionnaire|quiz|poll|newsletter|subscribe|unsubscribe|contact us|get in touch|enquiry|inquiry|customer support|help ?desk|complaint|book (?:a )?(?:demo|call|appointment)|reservation|waitlist)\b/i;
/** A split application's first step can be just contact details. */
const CONTACT_STEP = /\b(?:full name|first name|last name|name|e-?mail|phone|mobile|contact number)\b/i;
/** ...but it moves the user to the next step rather than signing them up. */
const FLOW_BUTTON = /\b(?:continue|next|apply|save and continue|start application|proceed)\b/i;
/** Distinguishes a contact or search form from an applicant's contact step. */
const NOT_APPLICANT = /\b(?:message|comments?|subject|enquiry|inquiry|question|keyword)\b/i;

function countMatches(pattern: RegExp, text: string): number {
  const flags = pattern.flags.includes('g') ? pattern.flags : `${pattern.flags}g`;
  return [...text.matchAll(new RegExp(pattern.source, flags))].length;
}

function fieldText(field: DetectedField): string {
  return `${field.label} ${field.name} ${field.placeholder} ${field.context}`;
}

function isResumeUpload(field: DetectedField): boolean {
  return field.kind === 'file' && field.element.dataset.jaaResumeCandidate === 'true';
}

interface FormGroup {
  fields: DetectedField[];
  /** Labels and attributes only, so surrounding page copy cannot leak in. */
  labels: string;
  /** Visible text inside the form container, for headings such as "Apply now". */
  text: string;
}

/**
 * Score each form separately. A job page often has a footer newsletter or a
 * header login form; those must not qualify, and must not veto the real form.
 */
function formGroups(fields: DetectedField[]): FormGroup[] {
  const byContainer = new Map<Element | null, DetectedField[]>();
  for (const field of fields) {
    const container = field.element.closest('form, [role="form"]');
    const list = byContainer.get(container) ?? [];
    list.push(field);
    byContainer.set(container, list);
  }
  return [...byContainer.values()].map((groupFields) => ({
    fields: groupFields,
    labels: groupFields.map(fieldText).join(' '),
    text: (groupFields[0]?.element.closest('form, [role="form"]')?.textContent ?? '')
      .replace(/\s+/g, ' ').trim().slice(0, 1500),
  }));
}

/** Page title and headings: body copy mentions "resume" on too many articles. */
function readHeadingText(limit = 2_000): string {
  if (typeof document === 'undefined') return '';
  const parts = [document.title];
  for (const node of document.querySelectorAll('h1, h2, h3, [role="heading"]')) {
    const text = node.textContent?.replace(/\s+/g, ' ').trim();
    if (text) parts.push(text);
    if (parts.join(' ').length >= limit) break;
  }
  return parts.join(' · ').slice(0, limit);
}

function hostOf(href: string): string {
  try {
    return new URL(href).hostname.toLowerCase().replace(/\.$/, '');
  } catch {
    return '';
  }
}

/**
 * Stable id for one application flow. Applications are split across pages, so
 * a later step must still be recognised after a full page navigation. An ATS
 * tenant is one flow; elsewhere the first few path segments are ("/careers/apply").
 */
export function applicationFlowKey(href: string): string {
  try {
    const parsed = new URL(href);
    const host = parsed.hostname.toLowerCase().replace(/^www\./, '').replace(/\.$/, '');
    if (ATS_HOST.test(host)) return host;
    const segments = parsed.pathname.split('/').filter(Boolean).slice(0, 3);
    return `${host}/${segments.join('/')}`;
  } catch {
    return '';
  }
}

/**
 * A later step is often just one question, so it cannot prove on its own that
 * it is a job form. It is trusted only because the tab already completed an
 * earlier step; a login, payment, search or newsletter form still opts out.
 */
export function continuesApplicationStep(root: ParentNode = document): boolean {
  const fields = detectFields(root);
  if (!fields.length) return false;
  return formGroups(fields).some((group) => {
    const text = `${group.labels} ${group.text}`;
    return !HARD_NEVER.test(text) && !SOFT_NEVER.test(text);
  });
}

interface PageSignals {
  jobUrl: boolean;
  applyUrl: boolean;
  ats: boolean;
  board: boolean;
  heading: string;
}

/**
 * Decide whether this page looks like a job application, not just any form.
 * Auto-fill runs without a click, so this is precision-first: a form needs a
 * job-only question (or a resume upload), and generic words such as education,
 * school or portfolio never count. When in doubt, it stays manual.
 */
export function looksLikeJobApplication(url?: string, root: ParentNode = document): boolean {
  if (typeof document === 'undefined') return false;
  const href = url ?? (typeof location !== 'undefined' ? location.href : '');
  const host = hostOf(href);
  const page: PageSignals = {
    jobUrl: JOB_URL.test(href),
    applyUrl: APPLY_PATH.test(href),
    ats: ATS_HOST.test(host),
    board: JOB_BOARD.test(host),
    heading: readHeadingText(),
  };

  const fields = detectFields(root);
  if (!fields.length) return false;
  return formGroups(fields).some((group) => isJobGroup(group, page));
}

function isJobGroup(group: FormGroup, page: PageSignals): boolean {
  const text = `${group.labels} ${group.text}`;
  const resume = group.fields.some(isResumeUpload);
  const core = countMatches(CORE_FIELD, group.labels);
  const links = countMatches(LINK_FIELD, group.labels);
  const weak = countMatches(WEAK_FIELD, group.labels);
  const pageSaysJob = JOB_PAGE.test(`${page.heading} ${group.text}`);

  // A login or payment form stays untouched even on an application page.
  if (HARD_NEVER.test(text) && !resume && core === 0) return false;
  // Feedback, newsletter and search forms never qualify on their own.
  if (SOFT_NEVER.test(text) && core === 0 && !resume && !pageSaysJob) return false;

  if (resume) return true;
  if (core >= 2) return true;
  if (core >= 1 && (page.jobUrl || page.applyUrl || page.ats || page.board || pageSaysJob)) return true;
  // "Notice period" plus a LinkedIn or portfolio field is job-specific.
  if (core >= 1 && links >= 1) return true;
  // A form titled as a job application that asks for a LinkedIn profile and
  // education is still a job form (common on Google Forms).
  if (links >= 1 && weak >= 1 && pageSaysJob) return true;
  // Applications are split across pages, so step 1 may ask only for contact
  // details. The job URL decides; a contact form (textarea) or a search form
  // still opts out.
  const contactStep = group.fields.length >= 3
    && !group.fields.some((field) => field.kind === 'textarea')
    && CONTACT_STEP.test(group.labels)
    && !NOT_APPLICANT.test(group.labels)
    && FLOW_BUTTON.test(group.text)
    && !SOFT_NEVER.test(text);
  if (contactStep && (page.jobUrl || (page.applyUrl && pageSaysJob))) return true;
  if (page.ats) return true;
  if (page.board && (core >= 1 || links >= 2 || weak >= 2)) return true;
  return false;
}

/**
 * Hard gate for later wizard steps. A page already recognised as an
 * application may show a login or payment step; that step stays manual.
 */
export function blocksAutoFillStep(root: ParentNode = document): boolean {
  const fields = detectFields(root);
  if (!fields.length) return false;
  return formGroups(fields).some((group) => {
    const text = `${group.labels} ${group.text}`;
    return !group.fields.some(isResumeUpload)
      && countMatches(CORE_FIELD, group.labels) === 0
      && HARD_NEVER.test(text);
  });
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
/** How long a recognised application keeps its later steps trusted. */
const FLOW_TTL_MS = 30 * 60_000;
const FLOW_STORAGE_KEY = 'jaa.application-flow';

/**
 * Remember the application on this tab across full page navigations.
 * sessionStorage is per tab and origin, so it does not leak between sites and
 * is cleared when the tab closes. It holds a host/path key and a timestamp only.
 */
function rememberedFlow(): { key: string; at: number } | null {
  try {
    const raw = sessionStorage.getItem(FLOW_STORAGE_KEY);
    return raw ? JSON.parse(raw) as { key: string; at: number } : null;
  } catch {
    return null;
  }
}

function flowStillActive(key: string): boolean {
  const flow = rememberedFlow();
  return Boolean(flow && flow.key === key && Date.now() - flow.at < FLOW_TTL_MS);
}

function rememberFlow(key: string): void {
  try {
    sessionStorage.setItem(FLOW_STORAGE_KEY, JSON.stringify({ key, at: Date.now() }));
  } catch {
    // Storage can be disabled; the in-memory latch still covers SPA steps.
  }
}
/** Checks made after a page load before an unrecognised page is left alone (~30s). */
const BOOT_ATTEMPTS = 24;
/** Shorter look after a click or route change on a page that was asleep (~10s). */
const WAKE_ATTEMPTS = 8;

/**
 * Pure helper, exported for tests. Watching DOM changes costs work on every
 * page the user opens, so it continues only on pages already recognised as a
 * job application, or while a bounded look at a new page is still running.
 */
export function shouldKeepWatching(everDetected: boolean, attempts: number, limit: number): boolean {
  return everDetected || attempts < limit;
}

/**
 * Content-script entry point. Waits for a client-rendered application form,
 * asks the background worker to fill this tab, and then keeps watching for
 * multi-step wizards: a new step (SPA route change or freshly rendered empty
 * fields) triggers another only-empty fill. Pages that never look like a job
 * application stop being watched after a short window and are only looked at
 * again when the user clicks or the URL changes. It never fills a page itself
 * and never submits anything; the background worker re-checks every setting.
 */
export function installAutoFill(): void {
  if (typeof location === 'undefined' || !/^https?:$/.test(location.protocol)) return;

  let everDetected = false;
  let sends = 0;
  let lastSend = -Infinity;
  let lastUrl = location.href;
  let urlChanged = false;
  let timer = 0;
  let boot = 0;
  let attempts = 0;
  let watching = false;
  let stopped = false;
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
    if (stopped) return;
    if (location.href !== lastUrl) {
      lastUrl = location.href;
      urlChanged = true;
    }
    const fresh = newEmptyFields();
    // Never fill a login or payment step, even on a tab already recognised as
    // an application; the rest of the wizard keeps working.
    const blocked = fresh ? blocksAutoFillStep() : false;
    // A later step can ask a single question ("LinkedIn profile") and show no
    // job wording, so trust it only because an earlier step of this flow was
    // recognised in this tab.
    const flowKey = applicationFlowKey(location.href);
    const continued = fresh > 0 && !blocked && flowStillActive(flowKey) && continuesApplicationStep();
    const decision = shouldRefill({
      everDetected: everDetected && !blocked,
      looksLikeApplication: fresh && !blocked ? continued || looksLikeJobApplication() : false,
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
    rememberFlow(flowKey);
    urlChanged = false;
    sends += 1;
    lastSend = Date.now();
    markKnown();
    watch();
    try {
      void Promise.resolve(browser.runtime.sendMessage({ type: 'JAA_AUTO_FILL' }))
        .then((reply: unknown) => {
          const reason = (reply as { reason?: string } | undefined)?.reason;
          // Another frame was filling: forget this step so it is retried.
          if (reason === 'busy') {
            for (const field of detectFields()) known.delete(field.element);
            schedule(MIN_GAP_MS);
          }
          // Auto-fill is off globally, for this site, or by policy.
          if (reason === 'disabled') stopAll();
        })
        .catch(() => undefined);
    } catch {
      // Extension was reloaded while this page was still open.
      stopAll();
    }
  };

  const schedule = (delay = SETTLE_MS) => {
    if (stopped) return;
    if (timer) window.clearTimeout(timer);
    timer = window.setTimeout(evaluate, delay);
  };

  // Mutations settle for a moment before we look: SPA steps render in bursts.
  const observer = typeof MutationObserver !== 'undefined'
    ? new MutationObserver(() => schedule())
    : null;
  const watch = () => {
    if (watching || stopped) return;
    watching = true;
    observer?.observe(document.documentElement, { childList: true, subtree: true });
  };
  const sleep = () => {
    watching = false;
    observer?.disconnect();
    if (timer) window.clearTimeout(timer);
    timer = 0;
  };

  /** Look at the page for a bounded time, then leave it alone unless it is a job form. */
  const look = (limit: number) => {
    if (stopped) return;
    attempts = 0;
    watch();
    if (boot) window.clearInterval(boot);
    boot = window.setInterval(() => {
      attempts += 1;
      const keep = shouldKeepWatching(everDetected, attempts, limit);
      if (keep && !everDetected) {
        schedule(0);
        return;
      }
      // Recognised pages keep the observer and no longer need this timer.
      window.clearInterval(boot);
      boot = 0;
      if (!keep) sleep();
    }, 1250);
  };

  // Cheap URL poll catches pushState/replaceState route changes without
  // monkey-patching the page's history object.
  const urlPoll = window.setInterval(() => {
    if (location.href === lastUrl) return;
    if (watching) schedule(SETTLE_MS);
    else look(WAKE_ATTEMPTS);
  }, 1000);

  // "Apply" buttons often open the form in place without changing the URL.
  const onClick = () => {
    if (!watching && !boot) look(WAKE_ATTEMPTS);
  };
  document.addEventListener('click', onClick, { capture: true, passive: true });

  look(BOOT_ATTEMPTS);
  window.setTimeout(() => schedule(0), 750);

  function stopAll() {
    stopped = true;
    sleep();
    window.clearInterval(urlPoll);
    if (boot) window.clearInterval(boot);
    document.removeEventListener('click', onClick, { capture: true });
  }
}
