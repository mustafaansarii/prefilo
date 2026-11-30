/// <reference types="vite/client" />
import { parseHTML } from 'linkedom';
import { beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { looksLikeJobApplication } from '../services/auto-fill';
import { hasExistingValue } from '../services/autofill';
import type { DetectedField, FieldKind } from '../types/form';

const { window, document } = parseHTML('<!doctype html><html><body></body></html>');

beforeAll(() => {
  for (const key of [
    'HTMLElement', 'HTMLInputElement', 'HTMLSelectElement', 'HTMLTextAreaElement',
    'Document', 'ShadowRoot', 'Element', 'Node',
  ]) {
    vi.stubGlobal(key, (window as unknown as Record<string, unknown>)[key]);
  }
  vi.stubGlobal('document', document);
  vi.stubGlobal('getComputedStyle', () => ({ display: 'block', visibility: 'visible', opacity: '1' }));
  (window.Element.prototype as unknown as { getClientRects: () => unknown[] }).getClientRects = () => [{}];
});

beforeEach(() => {
  document.body.innerHTML = '';
});

function field(element: HTMLElement, kind: FieldKind): DetectedField {
  return {
    id: 'f1', kind, label: '', name: '', placeholder: '', context: '', required: false,
    currentValue: '', options: [], accept: '', element,
  };
}

const sources = {
  ...import.meta.glob('../entrypoints/*.{ts,tsx}', { query: '?raw', import: 'default', eager: true }),
  ...import.meta.glob('../entrypoints/popup/*.tsx', { query: '?raw', import: 'default', eager: true }),
  ...import.meta.glob('../services/*.ts', { query: '?raw', import: 'default', eager: true }),
} as Record<string, string>;

const source = (path: string): string => {
  const value = sources[`../${path}`];
  expect(value, `missing source ${path}`).toBeTruthy();
  return value ?? '';
};

describe('auto-fill detection', () => {
  it('recognizes a job application with a resume upload and apply URL', () => {
    document.body.innerHTML = `
      <main>
        <h1>Software Engineer</h1>
        <p>Apply for this job</p>
        <label>First name <input name="firstName"></label>
        <label>Email <input type="email" name="email"></label>
        <label>Resume <input type="file" name="resume" accept=".pdf,.doc"></label>
      </main>
    `;
    expect(looksLikeJobApplication('https://example.com/apply')).toBe(true);
  });

  it('does not treat a login form as a job application', () => {
    document.body.innerHTML = `
      <form>
        <label>Email <input type="email" name="email"></label>
        <label>Password <input type="password" name="password"></label>
      </form>
    `;
    expect(looksLikeJobApplication('https://example.com/login')).toBe(false);
  });

  it('auto-fills a Google Form that asks for job-specific details', () => {
    document.body.innerHTML = `
      <form>
        <label>Full name <input name="name"></label>
        <label>Email <input type="email" name="email"></label>
        <label>LinkedIn profile <input name="linkedin"></label>
        <label>Notice period <input name="notice"></label>
      </form>
    `;
    expect(looksLikeJobApplication('https://docs.google.com/forms/d/e/abc/viewform')).toBe(true);
    expect(looksLikeJobApplication('https://forms.gle/xyz')).toBe(true);
  });

  it('does not auto-fill a plain Google Form', () => {
    document.body.innerHTML = `
      <form>
        <label>Name <input name="name"></label>
        <label>Email <input type="email" name="email"></label>
        <label>Favourite colour <input name="colour"></label>
      </form>
    `;
    expect(looksLikeJobApplication('https://docs.google.com/forms/d/e/abc/viewform')).toBe(false);
  });

  it('does not touch a generic contact form', () => {
    document.body.innerHTML = `
      <form>
        <label>Name <input name="name"></label>
        <label>Email <input type="email" name="email"></label>
        <label>Message <textarea name="message"></textarea></label>
      </form>
    `;
    expect(looksLikeJobApplication('https://example.com/contact')).toBe(false);
  });
});

describe('auto-fill empty-field guard', () => {
  it('keeps real text values but treats prompt text as empty', () => {
    const input = document.createElement('input');
    input.value = 'Alex Morgan';
    expect(hasExistingValue(field(input, 'text'))).toBe(true);

    input.value = 'Enter your full name';
    expect(hasExistingValue(field(input, 'text'))).toBe(false);

    input.value = '';
    expect(hasExistingValue(field(input, 'text'))).toBe(false);
  });

  it('ignores select placeholders and keeps real selections', () => {
    const select = document.createElement('select');
    select.innerHTML = '<option value="0">Select One</option><option value="US">United States</option>';
    const [placeholder, real] = [...select.options];
    if (!placeholder || !real) throw new Error('Expected two select options');
    placeholder.selected = true;
    expect(hasExistingValue(field(select, 'select'))).toBe(false);

    placeholder.selected = false;
    real.selected = true;
    expect(hasExistingValue(field(select, 'select'))).toBe(true);
  });

  it('keeps checked boxes and leaves unchecked boxes available', () => {
    const input = document.createElement('input');
    input.type = 'checkbox';
    input.checked = true;
    expect(hasExistingValue(field(input, 'checkbox'))).toBe(true);

    input.checked = false;
    expect(hasExistingValue(field(input, 'checkbox'))).toBe(false);
  });

  it('allows an empty resume upload but preserves one already chosen', () => {
    const input = document.createElement('input');
    input.type = 'file';
    expect(hasExistingValue(field(input, 'file'))).toBe(false);

    Object.defineProperty(input, 'files', { value: [{}], configurable: true });
    expect(hasExistingValue(field(input, 'file'))).toBe(true);
  });
});

describe('auto-fill wiring', () => {
  it('installs auto-fill in the content script and asks the background once', () => {
    const content = source('entrypoints/content.ts');
    expect(content).toContain('installAutofillMessaging()');
    expect(content).toContain('installAutoFill()');

    const auto = source('services/auto-fill.ts');
    expect(auto).toContain("type: 'JAA_AUTO_FILL'");
    expect(auto).toContain('looksLikeJobApplication');
  });

  it('runs auto-fill with empty-field protection', () => {
    const background = source('entrypoints/background.ts');
    expect(background).toContain("case 'JAA_AUTO_FILL'");
    expect(background).toContain('onlyEmpty: true');
    expect(background).toContain('showFillToastOnTab(tabId, report)');

    const runtime = source('services/autofill-runtime.ts');
    expect(runtime).toContain('request.onlyEmpty');
  });

  it('never contains a submit click path', () => {
    for (const file of [
      'entrypoints/content.ts', 'entrypoints/background.ts', 'services/autofill.ts',
      'services/autofill-runtime.ts', 'services/tab-bridge.ts', 'services/auto-fill.ts',
      'entrypoints/popup/main.tsx',
    ]) {
      expect(source(file), file).not.toMatch(/click\(\)\s*;?\s*\/\/\s*submit|submit\w*\.click\(/i);
    }
  });
});
