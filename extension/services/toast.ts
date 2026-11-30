/**
 * Small in-page toast shown after a fill. It lives in a shadow root so the host
 * page's CSS cannot hide or restyle it, and it never blocks the form underneath.
 */

export interface FillToastSummary {
  filled: number;
  missing: number;
  uncertain: number;
  skipped: number;
  total: number;
}

const HOST_ID = 'jaa-fill-toast';
const AUTO_HIDE_MS = 8000;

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

export function showFillToast(summary: FillToastSummary): void {
  if (typeof document === 'undefined' || !document.documentElement) return;

  document.getElementById(HOST_ID)?.remove();

  const host = document.createElement('div');
  host.id = HOST_ID;
  host.style.cssText = [
    'position: fixed',
    'right: 18px',
    'bottom: 18px',
    'z-index: 2147483647',
    'pointer-events: none',
  ].join(';');

  const shadow = host.attachShadow({ mode: 'open' });
  const css = `
    :host { all: initial; }
    .card {
      pointer-events: auto;
      display: flex;
      gap: 10px;
      align-items: flex-start;
      width: 316px;
      max-width: calc(100vw - 36px);
      box-sizing: border-box;
      padding: 12px 12px 10px;
      border: 1px solid #e2e8f0;
      border-radius: 12px;
      background: #ffffff;
      box-shadow: 0 12px 32px rgba(15, 23, 42, 0.18);
      font-family: system-ui, -apple-system, "Segoe UI", Roboto, sans-serif;
      animation: jaa-toast-in 160ms ease-out;
    }
    .icon {
      flex: 0 0 28px;
      display: grid;
      place-items: center;
      width: 28px;
      height: 28px;
      border-radius: 999px;
      background: #dcfce7;
      color: #15803d;
    }
    .card.warn .icon { background: #fef3c7; color: #b45309; }
    .card.info .icon { background: #e2e8f0; color: #475569; }
    .body { flex: 1 1 auto; min-width: 0; }
    .title {
      margin: 0;
      font-size: 13px;
      font-weight: 650;
      line-height: 1.3;
      color: #0f172a;
    }
    .detail {
      margin: 2px 0 0;
      font-size: 12px;
      line-height: 1.4;
      color: #475569;
    }
    .foot {
      margin: 6px 0 0;
      font-size: 10.5px;
      line-height: 1.35;
      color: #64748b;
    }
    .close {
      flex: 0 0 auto;
      width: 22px;
      height: 22px;
      padding: 0;
      border: 0;
      border-radius: 6px;
      background: transparent;
      color: #94a3b8;
      font: 16px/1 system-ui, sans-serif;
      cursor: pointer;
    }
    .close:hover { background: #f1f5f9; color: #475569; }
    .close:focus-visible { outline: 2px solid #2563eb; outline-offset: 1px; }
    @keyframes jaa-toast-in {
      from { opacity: 0; transform: translateY(8px); }
      to { opacity: 1; transform: translateY(0); }
    }
    @media (prefers-reduced-motion: reduce) {
      .card { animation: none; }
    }
  `;

  // Constructable stylesheets bypass page CSP; a <style> node is the fallback.
  const supportsConstructable = typeof CSSStyleSheet !== 'undefined'
    && typeof CSSStyleSheet.prototype.replaceSync === 'function';
  if (supportsConstructable) {
    const sheet = new CSSStyleSheet();
    sheet.replaceSync(css);
    shadow.adoptedStyleSheets = [sheet];
  } else {
    const style = document.createElement('style');
    style.textContent = css;
    shadow.append(style);
  }

  const card = document.createElement('div');
  const tone = summary.total === 0 ? 'info' : summary.filled > 0 ? 'ok' : 'warn';
  card.className = tone === 'ok' ? 'card' : `card ${tone}`;
  card.setAttribute('role', 'status');
  card.setAttribute('aria-live', 'polite');

  const icon = document.createElement('div');
  icon.className = 'icon';
  icon.append(toneIcon(tone));

  const body = document.createElement('div');
  body.className = 'body';

  const text = fillToastText(summary);
  const title = document.createElement('p');
  title.className = 'title';
  title.textContent = text.title;

  const detail = document.createElement('p');
  detail.className = 'detail';
  detail.textContent = text.detail;

  const foot = document.createElement('p');
  foot.className = 'foot';
  foot.textContent = 'Review before submitting — nothing was submitted.';

  body.append(title, detail, foot);

  const close = document.createElement('button');
  close.className = 'close';
  close.type = 'button';
  close.textContent = '×';
  close.setAttribute('aria-label', 'Dismiss notification');

  card.append(icon, body, close);
  shadow.append(card);
  document.documentElement.append(host);

  let timer = window.setTimeout(remove, AUTO_HIDE_MS);
  function remove(): void {
    window.clearTimeout(timer);
    host.remove();
  }
  function pause(): void {
    window.clearTimeout(timer);
  }
  function resume(): void {
    window.clearTimeout(timer);
    timer = window.setTimeout(remove, AUTO_HIDE_MS);
  }

  close.addEventListener('click', remove);
  card.addEventListener('pointerenter', pause);
  card.addEventListener('pointerleave', resume);
}

const SVG_NS = 'http://www.w3.org/2000/svg';

/** Build the toast icon with DOM APIs (no innerHTML, so store linters stay clean). */
function toneIcon(tone: 'ok' | 'warn' | 'info'): SVGSVGElement {
  const svg = document.createElementNS(SVG_NS, 'svg');
  const attrs: Record<string, string> = {
    width: '16', height: '16', viewBox: '0 0 24 24', fill: 'none', stroke: 'currentColor',
    'stroke-width': tone === 'ok' ? '2.5' : '2.2', 'stroke-linecap': 'round', 'stroke-linejoin': 'round', 'aria-hidden': 'true',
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
