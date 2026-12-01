/**
 * In-page toast shown briefly when a fill starts and again when it finishes.
 * It lives in a shadow root so the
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

export type ChipTone = 'ok' | 'warn' | 'muted';

const HOST_ID = 'jaa-fill-toast';
/** The "started" notice is a quick acknowledgement; it must not sit over the form while it fills. */
const STARTED_MS = 1200;
/** The result stays just long enough to read. Hovering pauses it. */
const DONE_MS = 3000;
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
  if (summary.skipped) chips.push({ tone: 'muted', label: `${summary.skipped} manual` });
  return chips;
}

const CSS = `
  :host { all: initial; }
  .card {
    --bg: rgba(255, 255, 255, 0.94); --border: #e9defc; --text: #1a1033; --soft: #6b6480; --chip: #f3edff; --track: #ece4fb;
    --brand: #7c3aed; --ok: #16a34a; --ok-bg: #dcfce7; --warn: #d97706; --warn-bg: #fef3c7;
    --aurora: linear-gradient(100deg, #7c3aed 0%, #a046ec 55%, #c93fd6 100%);
    --orb: linear-gradient(135deg, #f0509b 0%, #a046ec 60%, #6d4df2 100%);
    pointer-events: auto;
    position: relative;
    overflow: hidden;
    display: grid;
    grid-template-columns: 38px 1fr auto;
    column-gap: 12px;
    width: 364px;
    max-width: calc(100vw - 32px);
    box-sizing: border-box;
    padding: 15px 12px 17px 15px;
    border: 1px solid var(--border);
    border-radius: 22px;
    background: var(--bg);
    -webkit-backdrop-filter: blur(16px) saturate(140%);
    backdrop-filter: blur(16px) saturate(140%);
    color: var(--text);
    box-shadow: 0 1px 2px rgba(76, 29, 149, 0.06), 0 18px 44px -8px rgba(109, 40, 217, 0.34);
    font-family: system-ui, -apple-system, "Segoe UI", Roboto, sans-serif;
    text-align: left;
    animation: jaa-in 220ms cubic-bezier(.21, 1.02, .73, 1);
  }
  .card.leaving { animation: jaa-out ${EXIT_MS}ms ease-in forwards; }
  @media (prefers-color-scheme: dark) {
    .card {
      --bg: rgba(24, 16, 44, 0.94); --border: #3a2a63; --text: #f8f5ff; --soft: #b3a8cc; --chip: #2a1d4a; --track: #33245a;
      --brand: #c4b0fd; --ok: #4ade80; --ok-bg: #123524; --warn: #fbbf24; --warn-bg: #3b2a0b;
      box-shadow: 0 16px 40px rgba(0, 0, 0, 0.5);
    }
  }
  .icon {
    display: grid;
    place-items: center;
    width: 38px;
    height: 38px;
    border-radius: 999px;
    background: var(--ok-bg);
    color: var(--ok);
  }
  .card.warn .icon { background: var(--warn-bg); color: var(--warn); }
  .card.info .icon, .card.pending .icon { background: var(--orb); color: #ffffff; }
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
    padding: 6px 13px;
    border: 0;
    border-radius: 999px;
    background: var(--aurora);
    color: #ffffff;
    font: 600 11.5px/1.3 system-ui, -apple-system, "Segoe UI", Roboto, sans-serif;
    cursor: pointer;
  }
  .review:hover { filter: brightness(1.08); }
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
  .card.info .bar i, .card.pending .bar i { background: var(--aurora); }
  .card.paused .bar i { animation-play-state: paused; }
  [hidden] { display: none !important; }
  @keyframes jaa-in { from { opacity: 0; transform: translateY(14px) scale(.97); } to { opacity: 1; transform: none; } }
  @keyframes jaa-out { to { opacity: 0; transform: translateY(8px) scale(.98); } }
  @keyframes jaa-shrink { from { transform: scaleX(1); } to { transform: scaleX(0); } }
  @keyframes jaa-spin { to { transform: rotate(360deg); } }
  @media (prefers-reduced-motion: reduce) {
    .card, .card.leaving { animation: none; }
    .spinner { animation-duration: 1600ms; }
  }
`;

interface ToastView {
  host: HTMLElement;
  /** `null` shows the "started" notice; a summary shows the result. */
  update: (summary: FillToastSummary | null) => void;
}

let view: ToastView | null = null;

function show(summary: FillToastSummary | null): void {
  if (typeof document === 'undefined' || !document.documentElement) return;
  // On a fast page the result can arrive while the "started" notice is still up; reuse it.
  if (!view?.host.isConnected) {
    document.getElementById(HOST_ID)?.remove();
    view = createToast();
  }
  view.update(summary);
}

/** A short "filling started" notice that closes by itself after about a second. */
export function showFillStarted(): void {
  show(null);
}

/** The result of a fill, shown for a few seconds. */
export function showFillToast(summary: FillToastSummary): void {
  show(summary);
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
  let life = DONE_MS;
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
    window.clearTimeout(timer);
    card.classList.add('paused');
  });
  card.addEventListener('pointerleave', () => {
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

  const update = (summary: FillToastSummary | null) => {
    reviewIndex = -1;
    if (!summary) {
      card.className = 'card pending';
      icon.replaceChildren(element('div', 'spinner'));
      title.textContent = 'Filling this form…';
      chips.hidden = true;
      note.hidden = true;
      actions.hidden = true;
      life = STARTED_MS;
    } else {
      const tone = summary.total === 0 ? 'info' : summary.filled > 0 ? 'ok' : 'warn';
      card.className = `card ${tone}`;
      icon.replaceChildren(toneIcon(tone));
      const text = fillToastText(summary);
      title.textContent = text.title;

      const chipList = fillToastChips(summary);
      chips.replaceChildren(...chipList.map((chip) => {
        const node = element('span', `chip ${chip.tone}`);
        node.textContent = chip.label;
        return node;
      }));
      chips.hidden = chipList.length === 0;
      note.hidden = false;
      note.textContent = chipList.length ? 'Nothing was submitted. Please review.' : text.detail;

      const reviewable = reviewTargets().length;
      review.textContent = reviewable > 1 ? 'Review next field' : 'Review field';
      actions.hidden = reviewable === 0;
      life = DONE_MS;
    }
    card.style.setProperty('--life', `${life}ms`);
    restartBar();
    arm(life);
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
