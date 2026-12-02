/// <reference types="vite/client" />
import { parseHTML } from 'linkedom';
import { beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  applicationFlowKey, blocksAutoFillStep, continuesApplicationStep, looksLikeJobApplication,
} from '../services/auto-fill';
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

  it('does not auto-fill a university admission form on an /apply URL', () => {
    document.body.innerHTML = `
      <main>
        <h1>Admission Application Form</h1>
        <form>
          <label>Full name <input name="name"></label>
          <label>Email <input type="email" name="email"></label>
          <label>University <input name="university"></label>
          <label>Course <select name="course"><option>B.Tech</option></select></label>
          <label>Graduation year <input name="year"></label>
        </form>
      </main>
    `;
    expect(looksLikeJobApplication('https://university.example/apply')).toBe(false);
  });

  it('does not auto-fill a scholarship form with education fields', () => {
    document.body.innerHTML = `
      <h1>Scholarship Application</h1>
      <form>
        <label>Name <input name="name"></label>
        <label>Email <input type="email" name="email"></label>
        <label>College <input name="college"></label>
        <label>Degree <input name="degree"></label>
        <label>CGPA <input name="cgpa"></label>
      </form>
    `;
    expect(looksLikeJobApplication('https://example.org/scholarship/apply')).toBe(false);
  });

  it('does not auto-fill a feedback survey that asks about education', () => {
    document.body.innerHTML = `
      <h1>Student Feedback Survey</h1>
      <form>
        <label>Name <input name="name"></label>
        <label>Email <input type="email" name="email"></label>
        <label>University <input name="university"></label>
        <label>How would you rate the course? <input name="rating"></label>
      </form>
    `;
    expect(looksLikeJobApplication('https://example.com/survey')).toBe(false);
  });

  it('does not auto-fill the newsletter form on a careers listing page', () => {
    document.body.innerHTML = `
      <h1>Careers at Acme</h1>
      <article>Senior Engineer. Apply through our portal.</article>
      <footer>
        <form>
          <label>Email <input type="email" name="email"></label>
          <label>Subscribe <input type="checkbox" name="subscribe"></label>
        </form>
      </footer>
    `;
    expect(looksLikeJobApplication('https://acme.example/careers')).toBe(false);
  });

  it('ignores a login panel that sits next to a real application form', () => {
    document.body.innerHTML = `
      <header>
        <form>
          <label>Email <input type="email" name="email"></label>
          <label>Password <input type="password" name="password"></label>
        </form>
      </header>
      <main>
        <h1>Job Application</h1>
        <form>
          <label>Position applied for <input name="position"></label>
          <label>Full name <input name="name"></label>
          <label>Resume <input type="file" name="resume"></label>
        </form>
      </main>
    `;
    expect(looksLikeJobApplication('https://acme.example/careers/apply')).toBe(true);
  });

  it('treats a known ATS host as a job application', () => {
    document.body.innerHTML = `
      <form>
        <label>First name <input name="first_name"></label>
        <label>Email <input type="email" name="email"></label>
        <label>Phone <input type="tel" name="phone"></label>
        <label>Resume <input type="file" name="resume"></label>
      </form>
    `;
    expect(looksLikeJobApplication('https://boards.greenhouse.io/acme/jobs/123')).toBe(true);
  });

  it('recognises the contact-only first step of a split application', () => {
    document.body.innerHTML = `
      <h1>Personal details</h1>
      <form>
        <label>First name <input name="first"></label>
        <label>Email <input type="email" name="email"></label>
        <label>Phone <input type="tel" name="phone"></label>
        <button type="button">Continue</button>
      </form>
    `;
    expect(looksLikeJobApplication('https://acme.example/careers/apply/123/personal')).toBe(true);
  });

  it('does not treat a job-alert signup as an applicant step', () => {
    document.body.innerHTML = `
      <form>
        <label>Name <input name="name"></label>
        <label>Email <input type="email" name="email"></label>
        <label>Phone <input type="tel" name="phone"></label>
        <button type="submit">Create alert</button>
      </form>
    `;
    expect(looksLikeJobApplication('https://acme.example/careers')).toBe(false);
  });

  it('does not treat a contact form with a message box as an applicant step', () => {
    document.body.innerHTML = `
      <form>
        <label>Name <input name="name"></label>
        <label>Email <input type="email" name="email"></label>
        <label>Phone <input type="tel" name="phone"></label>
        <label>Message <textarea name="message"></textarea></label>
      </form>
    `;
    expect(looksLikeJobApplication('https://acme.example/careers')).toBe(false);
  });
});

describe('application flow memory', () => {
  it('keeps one key for every step of an application', () => {
    expect(applicationFlowKey('https://acme.example/careers/apply/123/personal'))
      .toBe('acme.example/careers/apply/123');
    expect(applicationFlowKey('https://acme.example/careers/apply/123/education'))
      .toBe('acme.example/careers/apply/123');
    expect(applicationFlowKey('https://acme.example/careers/apply/124/personal'))
      .toBe('acme.example/careers/apply/124');
    expect(applicationFlowKey('https://acme.example/careers')).toBe('acme.example/careers');
  });

  it('treats an ATS tenant as one flow', () => {
    expect(applicationFlowKey('https://acme.wd3.myworkdayjobs.com/en-US/acme/job/123'))
      .toBe('acme.wd3.myworkdayjobs.com');
  });

  it('trusts a one-question later step that has no job wording', () => {
    document.body.innerHTML = `
      <form><label>LinkedIn profile <input name="linkedin"></label></form>
    `;
    expect(looksLikeJobApplication('https://acme.example/careers/apply/2')).toBe(false);
    expect(continuesApplicationStep()).toBe(true);
  });

  it('does not trust a login or newsletter step', () => {
    document.body.innerHTML = `
      <form><label>Password <input type="password" name="password"></label></form>
    `;
    expect(continuesApplicationStep()).toBe(false);

    document.body.innerHTML = `
      <form>
        <label>Email <input type="email" name="email"></label>
        <label>Subscribe <input type="checkbox" name="subscribe"></label>
      </form>
    `;
    expect(continuesApplicationStep()).toBe(false);
  });
});

describe('auto-fill step guard', () => {
  it('blocks a login or payment step even after a job form was recognised', () => {
    document.body.innerHTML = `
      <form>
        <label>Card number <input name="card"></label>
        <label>CVV <input name="cvv"></label>
      </form>
    `;
    expect(blocksAutoFillStep()).toBe(true);
  });

  it('lets a normal wizard step continue', () => {
    document.body.innerHTML = `
      <form>
        <label>Are you legally authorised to work here? <input type="radio" name="auth"></label>
      </form>
    `;
    expect(blocksAutoFillStep()).toBe(false);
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
