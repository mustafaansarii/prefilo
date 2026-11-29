import type { JobContext } from '../types/form';

const DESCRIPTION_SELECTORS = [
  '[data-testid="job-description"]',
  '[data-testid="jobDescription"]',
  '#job-description',
  '.job-description',
  '.jobDescription',
  '[class*="job-description" i]',
  '[class*="jobDescription" i]',
  'article',
  'main',
];

/** Extracts the job title/company/description locally from an application page. */
export function readJobContext(): JobContext {
  if (typeof document === 'undefined') return { title: '', company: '', description: '' };

  const structured = readJsonLd();
  const title = firstText(
    structured.title,
    document.querySelector('h1')?.textContent,
    document.title.split(/\s+[|–—-]\s+/)[0],
  );
  const company = firstText(
    structured.company,
    meta('og:site_name'),
    document.querySelector('[data-testid="company-name"]')?.textContent,
    hostnameCompany(),
  );
  const description = firstText(
    structured.description,
    ...DESCRIPTION_SELECTORS.map((selector) => document.querySelector(selector)?.textContent),
  );

  return {
    title: title.slice(0, 200),
    company: company.slice(0, 120),
    description: description.slice(0, 12_000),
  };
}

function readJsonLd(): { title?: string; company?: string; description?: string } {
  const found: { title?: string; company?: string; description?: string } = {};
  for (const element of document.querySelectorAll('script[type="application/ld+json"]')) {
    try {
      walkJsonLd(JSON.parse(element.textContent ?? ''), found);
    } catch {
      // A malformed structured-data block must never break autofill.
    }
    if (found.title && found.description) break;
  }
  return found;
}

function walkJsonLd(value: unknown, found: { title?: string; company?: string; description?: string }): void {
  if (!value || typeof value !== 'object') return;
  if (Array.isArray(value)) {
    for (const item of value) walkJsonLd(item, found);
    return;
  }
  const object = value as Record<string, unknown>;
  const types = Array.isArray(object['@type']) ? object['@type'] : [object['@type']];
  if (types.some((type) => String(type).toLowerCase().includes('jobposting'))) {
    found.title ||= text(object.title);
    found.description ||= text(object.description);
    const org = object.hiringOrganization;
    found.company ||= typeof org === 'string' ? text(org) : org && typeof org === 'object' ? text((org as Record<string, unknown>).name) : '';
  }
  for (const child of Object.values(object)) walkJsonLd(child, found);
}

function meta(property: string): string {
  return document.querySelector(`meta[property="${property}"], meta[name="${property}"]`)?.getAttribute('content') ?? '';
}

function hostnameCompany(): string {
  const host = location.hostname.replace(/^www\./, '');
  if (host.includes('greenhouse')) return 'Greenhouse';
  if (host.includes('lever')) return 'Lever';
  if (host.includes('ashby')) return 'Ashby';
  if (host.includes('workday')) return 'Workday';
  return host.split('.')[0] ?? '';
}

function firstText(...values: Array<string | undefined | null>): string {
  for (const value of values) {
    const cleaned = text(value);
    if (cleaned) return cleaned;
  }
  return '';
}

function text(value: unknown): string {
  if (typeof value === 'string') return value.replace(/\s+/g, ' ').trim();
  if (typeof value === 'number') return String(value);
  return '';
}
