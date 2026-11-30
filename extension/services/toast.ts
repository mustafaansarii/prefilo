/**
 * In-page toast shown while and after a fill. It lives in a shadow root so the
 * host page's CSS cannot hide or restyle it, and it never blocks the form
 * underneath. It is plain DOM on purpose: this code is injected into every
 * page and frame, so it must stay small and free of UI libraries.
 */

export interface FillToastSummary {
  filled: number;
  missing: number;
  uncertain: number;
  skipped: number;
  total: number;
}

export interface FillToastOptions {
  /** The fill is still running: show a spinner and do not auto-hide. */
  pending?: boolean;
  /** What is still happening, shown while pending. */
  note?: string;
}

export type ChipTone = 'ok' | 'warn' | 'muted';

const HOST_ID = 'jaa-fill-toast';
const AUTO_HIDE_MS = 8000;
const AUTO_HIDE_REVIEW_MS = 14000;
/** A pending toast whose final result never arrives must not stay forever. */
const PENDING_LIMIT_MS = 45000;
const EXIT_MS = 160;
const REVIEW_SELECTOR = '[data-jaa-review="missing"], [data-jaa-review="uncertain"]';

/** Pure text builder so the wording is easy to test without a DOM. */
export function fillToastText(summary: FillToastSummary): { title: string; detail: string } {
  const review = summary.missing + summary.uncertain;

  if (summary.total === 0) {
    return {
      title: 'No form fields detected',
      detail: 'Open the job application form and try again.',
    };
  }

  if (summary.filled === 0) {
    return {
      title: 'Nothing filled automatically',
      detail: review
        ? `${review} field${review === 1 ? '' : 's'} need${review === 1 ? 's' : ''} review.`
        : 'Check the form manually.',
    };
  }

  const parts: string[] = [];
  if (review) parts.push(`${review} need${review === 1 ? 's' : ''} review`);
  if (summary.skipped) parts.push(`${summary.skipped} kept manual`);

  return {
    title: `Filled ${summary.filled} field${summary.filled === 1 ? '' : 's'}`,
    detail: parts.length ? `${parts.join(' · ')}.` : 'Everything matched your profile.',
  };
}

/** The counts shown as coloured chips. Zero counts are left out. */
export function fillToastChips(summary: FillToastSummary): Array<{ tone: ChipTone; label: string }> {
  const review = summary.missing + summary.uncertain;
  const chips: Array<{ tone: ChipTone; label: string }> = [];
  if (summary.filled) chips.push({ tone: 'ok', label: `${summary.filled} filled` });
  if (review) chips.push({ tone: 'warn', label: `${review} to review` });
  if (summary.skipped) chips.push({ tone: 'muted', label: `${summary.skipped} left for you` });
  return chips;
}

const CSS = `
  :host { all: initial; }
  .card {
    --bg: #ffffff; --border: #e2e8f0; --text: #0f172a; --soft: #64748b; --chip: #f1f5f9; --track: #e2e8f0;
    --brand: #2546d6; --ok: #16a34a; --ok-bg: #dcfce7; --warn: #d97706; --warn-bg: #fef3c7; --info-bg: #e0e7ff;
    pointer-events: auto;
    position: relative;
    overflow: hidden;
    display: grid;
    grid-template-columns: 36px 1fr auto;
    column-gap: 12px;
    width: 348px;
    max-width: calc(100vw - 32px);
    box-sizing: border-box;
    padding: 14px 12px 16px 14px;
    border: 1px solid var(--border);
    border-radius: 16px;
    background: var(--bg);
    color: var(--text);
    box-shadow: 0 1px 2px rgba(15, 23, 42, 0.06), 0 16px 40px rgba(15, 23, 42, 0.18);
    font-family: system-ui, -apple-system, "Segoe UI", Roboto, sans-serif;
    text-align: left;
    animation: jaa-in 220ms cubic-bezier(.21, 1.02, .73, 1);
  }
  .card.leaving { animation: jaa-out ${EXIT_MS}ms ease-in forwards; }
  @media (prefers-color-scheme: dark) {
    .card {
      --bg: #111827; --border: #263143; --text: #f8fafc; --soft: #9aa7b8; --chip: #1f2937; --track: #263143;
      --brand: #7c9cff; --ok: #4ade80; --ok-bg: #123524; --warn: #fbbf24; --warn-bg: #3b2a0b; --info-bg: #1e2a4a;
      box-shadow: 0 16px 40px rgba(0, 0, 0, 0.5);
    }
  }
  .icon {
    display: grid;
    place-items: center;
    width: 36px;
    height: 36px;
    border-radius: 11px;
    background: var(--ok-bg);
    color: var(--ok);
  }
  .card.warn .icon { background: var(--warn-bg); color: var(--warn); }
  .card.info .icon, .card.pending .icon { background: var(--info-bg); color: var(--brand); }
  .spinner {
    width: 16px;
    height: 16px;
    box-sizing: border-box;
    border: 2.5px solid currentColor;
    border-right-color: transparent;
    border-radius: 999px;
    animation: jaa-spin 700ms linear infinite;
  }
  .body { min-width: 0; }
  .brand {
    margin: 0 0 1px;
    font-size: 10px;
    font-weight: 700;
    letter-spacing: .08em;
    text-transform: uppercase;
    color: var(--brand);
  }
  .title { margin: 0; font-size: 14px; font-weight: 650; line-height: 1.3; }
  .chips { display: flex; flex-wrap: wrap; gap: 5px; margin: 7px 0 0; }
  .chip {
    display: inline-flex;
    align-items: center;
    gap: 5px;
    padding: 3px 8px;
    border-radius: 999px;
    background: var(--chip);
    font-size: 11px;
    font-weight: 600;
    line-height: 1.3;
  }
  .chip::before { content: ""; width: 6px; height: 6px; border-radius: 999px; background: var(--soft); }
  .chip.ok::before { background: var(--ok); }
  .chip.warn::before { background: var(--warn); }
  .note { margin: 7px 0 0; font-size: 11.5px; line-height: 1.4; color: var(--soft); }
  .actions { display: flex; gap: 6px; margin: 9px 0 0; }
  .review {
    padding: 5px 11px;
    border: 0;
    border-radius: 999px;
    background: var(--brand);
    color: #ffffff;
    font: 600 11.5px/1.3 system-ui, -apple-system, "Segoe UI", Roboto, sans-serif;
    cursor: pointer;
  }
  .review:hover { filter: brightness(1.08); }
  @media (prefers-color-scheme: dark) { .review { color: #0b1220; } }
  .close {
    align-self: start;
    width: 24px;
    height: 24px;
    padding: 0;
    border: 0;
    border-radius: 8px;
    background: transparent;
    color: var(--soft);
    font: 17px/1 system-ui, sans-serif;
    cursor: pointer;
  }
  .close:hover { background: var(--chip); color: var(--text); }
  .review:focus-visible, .close:focus-visible { outline: 2px solid var(--brand); outline-offset: 2px; }
  .bar { position: absolute; left: 0; right: 0; bottom: 0; height: 3px; background: var(--track); }
  .bar i {
    display: block;
    height: 100%;
    background: var(--ok);
    transform-origin: left;
    animation: jaa-shrink var(--life, 8000ms) linear forwards;
  }
  .card.warn .bar i { background: var(--warn); }
  .card.info .bar i { background: var(--brand); }
  .card.pending .bar i { width: 40%; background: var(--brand); animation: jaa-slide 1100ms ease-in-out infinite; }
  .card.paused .bar i { animation-play-state: paused; }
  [hidden] { display: none !important; }
  @keyframes jaa-in { from { opacity: 0; transform: translateY(14px) scale(.97); } to { opacity: 1; transform: none; } }
  @keyframes jaa-out { to { opacity: 0; transform: translateY(8px) scale(.98); } }
  @keyframes jaa-shrink { from { transform: scaleX(1); } to { transform: scaleX(0); } }
  @keyframes jaa-slide { 0% { transform: translateX(-100%); } 100% { transform: translateX(250%); } }
  @keyframes jaa-spin { to { transform: rotate(360deg); } }
  @media (prefers-reduced-motion: reduce) {
    .card, .card.leaving { animation: none; }
    .spinner { animation-duration: 1600ms; }
    .card.pending .bar i { animation: none; width: 100%; opacity: .5; }
  }
`;

interface ToastView {
  host: HTMLElement;
  update: (summary: FillToastSummary, options: FillToastOptions) => void;
}

let view: ToastView | null = null;

/**
 * Show the toast, or update the one already on screen. A fill first shows a
 * pending toast from the page itself and later the final counts for every
 * frame; updating in place avoids a second pop-in.
 */
export function showFillToast(summary: FillToastSummary, options: FillToastOptions = {}): void {
  if (typeof document === 'undefined' || !document.documentElement) return;
  if (!view?.host.isConnected) {
    document.getElementById(HOST_ID)?.remove();
    view = createToast();
  }
  view.update(summary, options);
}

function createToast(): ToastView {
  const host = document.createElement('div');
  host.id = HOST_ID;
  host.style.cssText = 'position:fixed;right:16px;bottom:16px;z-index:2147483647;pointer-events:none';
  const shadow = host.attachShadow({ mode: 'open' });

  // Constructable stylesheets bypass page CSP; a <style> node is the fallback.
  if (typeof CSSStyleSheet !== 'undefined' && typeof CSSStyleSheet.prototype.replaceSync === 'function') {
    const sheet = new CSSStyleSheet();
    sheet.replaceSync(CSS);
    shadow.adoptedStyleSheets = [sheet];
  } else {
    const style = document.createElement('style');
    style.textContent = CSS;
    shadow.append(style);
  }

  const element = <K extends keyof HTMLElementTagNameMap>(tag: K, className: string): HTMLElementTagNameMap[K] => {
    const node = document.createElement(tag);
    node.className = className;
    return node;
  };

  const card = element('div', 'card');
  card.setAttribute('role', 'status');
  card.setAttribute('aria-live', 'polite');
  const icon = element('div', 'icon');
  const body = element('div', 'body');
  const brand = element('p', 'brand');
  brand.textContent = 'Prefilo';
  const title = element('p', 'title');
  const chips = element('div', 'chips');
  const note = element('p', 'note');
  const actions = element('div', 'actions');
  const review = element('button', 'review');
  review.type = 'button';
  const close = element('button', 'close');
  close.type = 'button';
  close.textContent = '×';
  close.setAttribute('aria-label', 'Dismiss notification');
  const bar = element('div', 'bar');
  const barFill = document.createElement('i');
  bar.append(barFill);
  actions.append(review);
  body.append(brand, title, chips, note, actions);
  card.append(icon, body, close, bar);
  shadow.append(card);
  document.documentElement.append(host);

  let timer = 0;
  let life = AUTO_HIDE_MS;
  let pending = false;
  let reviewIndex = -1;

  const dismiss = () => {
    window.clearTimeout(timer);
    // A later result must open a fresh toast instead of updating one that is leaving.
    if (view?.host === host) view = null;
    card.classList.add('leaving');
    window.setTimeout(() => host.remove(), EXIT_MS);
  };
  const arm = (ms: number) => {
    window.clearTimeout(timer);
    timer = window.setTimeout(dismiss, ms);
  };
  const restartBar = () => {
    // Replacing the node restarts the CSS animation from the beginning.
    const fresh = document.createElement('i');
    bar.replaceChildren(fresh);
  };

  close.addEventListener('click', dismiss);
  card.addEventListener('pointerenter', () => {
    if (pending) return;
    window.clearTimeout(timer);
    card.classList.add('paused');
  });
  card.addEventListener('pointerleave', () => {
    if (pending) return;
    card.classList.remove('paused');
    restartBar();
    arm(life);
  });
  review.addEventListener('click', () => {
    const targets = reviewTargets();
    if (!targets.length) return;
    reviewIndex = (reviewIndex + 1) % targets.length;
    const target = targets[reviewIndex]!;
    target.scrollIntoView({ block: 'center', behavior: 'smooth' });
    target.focus({ preventScroll: true });
    // Keep the toast up while the user works through the list.
    restartBar();
    arm(life);
  });

  const update = (summary: FillToastSummary, options: FillToastOptions) => {
    const wasPending = pending && card.classList.contains('pending');
    pending = Boolean(options.pending);
    const tone = pending ? 'pending' : summary.total === 0 ? 'info' : summary.filled > 0 ? 'ok' : 'warn';
    card.className = `card ${tone}`;

    icon.replaceChildren(pending ? element('div', 'spinner') : toneIcon(tone === 'ok' ? 'ok' : tone === 'warn' ? 'warn' : 'info'));
    const text = fillToastText(summary);
    title.textContent = text.title;

    const chipList = fillToastChips(summary);
    chips.replaceChildren(...chipList.map((chip) => {
      const node = element('span', `chip ${chip.tone}`);
      node.textContent = chip.label;
      return node;
    }));
    chips.hidden = chipList.length === 0;

    note.textContent = pending
      ? options.note ?? 'Still checking the page…'
      : chipList.length ? 'Nothing was submitted. Review, then submit yourself.' : text.detail;

    // Scanning the page for flagged fields is only worth it once the counts are final.
    const reviewable = pending ? 0 : reviewTargets().length;
    review.textContent = reviewable > 1 ? 'Review next field' : 'Review field';
    actions.hidden = reviewable === 0;

    life = summary.missing + summary.uncertain > 0 ? AUTO_HIDE_REVIEW_MS : AUTO_HIDE_MS;
    card.style.setProperty('--life', `${life}ms`);
    card.classList.remove('paused');
    // Progress updates arrive per field; restarting the bar each time would make it stutter.
    if (!(pending && wasPending)) restartBar();
    arm(pending ? PENDING_LIMIT_MS : life);
  };

  return { host, update };
}

/** Fields on this page that still need the user, in page order. Open shadow roots included. */
function reviewTargets(): HTMLElement[] {
  const found = [...document.querySelectorAll<HTMLElement>(REVIEW_SELECTOR)];
  for (const element of document.querySelectorAll('*')) {
    if (element.shadowRoot && element.id !== HOST_ID) {
      found.push(...element.shadowRoot.querySelectorAll<HTMLElement>(REVIEW_SELECTOR));
    }
  }
  return found.filter((element) => element.isConnected);
}

const SVG_NS = 'http://www.w3.org/2000/svg';

/** Build the toast icon with DOM APIs (no innerHTML, so store linters stay clean). */
function toneIcon(tone: 'ok' | 'warn' | 'info'): SVGSVGElement {
  const svg = document.createElementNS(SVG_NS, 'svg');
  const attrs: Record<string, string> = {
    width: '18', height: '18', viewBox: '0 0 24 24', fill: 'none', stroke: 'currentColor',
    'stroke-width': tone === 'ok' ? '2.6' : '2.2', 'stroke-linecap': 'round', 'stroke-linejoin': 'round', 'aria-hidden': 'true',
  };
  for (const [key, value] of Object.entries(attrs)) svg.setAttribute(key, value);
  const shapes: Array<[string, Record<string, string>]> = tone === 'ok'
    ? [['path', { d: 'M20 6 9 17l-5-5' }]]
    : tone === 'warn'
      ? [['path', { d: 'M12 9v4' }], ['path', { d: 'M12 17h.01' }],
        ['path', { d: 'M10.3 3.9 1.8 18a2 2 0 0 0 1.7 3h17a2 2 0 0 0 1.7-3L13.7 3.9a2 2 0 0 0-3.4 0Z' }]]
      : [['circle', { cx: '11', cy: '11', r: '7' }], ['path', { d: 'm20 20-3.5-3.5' }]];
  for (const [tag, shapeAttrs] of shapes) {
    const node = document.createElementNS(SVG_NS, tag);
    for (const [key, value] of Object.entries(shapeAttrs)) node.setAttribute(key, value);
    svg.append(node);
  }
  return svg;
}
