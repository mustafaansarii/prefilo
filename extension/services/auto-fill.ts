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

/**
 * Content-script entry point. Watches for a dynamically rendered form for a
 * short window, then asks the background worker to fill this tab once. It never
 * fills a page itself and never submits anything.
 */
export function installAutoFill(): void {
  if (typeof location === 'undefined' || !/^https?:$/.test(location.protocol)) return;

  let sent = false;
  let attempts = 0;
  let interval = 0;
  const stop = () => {
    if (interval) {
      window.clearInterval(interval);
      interval = 0;
    }
  };
  const tick = () => {
    if (sent) {
      stop();
      return;
    }
    attempts += 1;
    if (looksLikeJobApplication()) {
      sent = true;
      stop();
      try {
        void browser.runtime.sendMessage({ type: 'JAA_AUTO_FILL' }).catch(() => undefined);
      } catch {
        // Extension was reloaded while this page was still open.
      }
      return;
    }
    if (attempts >= 24) stop();
  };

  interval = window.setInterval(tick, 1250);
  // Give client-rendered application forms a moment before the first check.
  window.setTimeout(tick, 750);
}
