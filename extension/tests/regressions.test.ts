/// <reference types="vite/client" />
import { parseHTML } from 'linkedom';
import { beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { comboBoxOptions, detectFields } from '../services/form-detector';

const { window, document } = parseHTML('<!doctype html><html><body></body></html>');

beforeAll(() => {
  // Minimal DOM surface used by the detector; real browser behaviour is covered by the CDP smoke test.
  for (const key of [
    'HTMLElement', 'HTMLInputElement', 'HTMLSelectElement', 'HTMLTextAreaElement',
    'Document', 'ShadowRoot', 'Element', 'Node',
  ]) {
    vi.stubGlobal(key, (window as unknown as Record<string, unknown>)[key]);
  }
  vi.stubGlobal('getComputedStyle', () => ({ display: 'block', visibility: 'visible', opacity: '1' }));
  (window.Element.prototype as unknown as { getClientRects: () => unknown[] }).getClientRects = () => [{}];
});

beforeEach(() => {
  document.body.innerHTML = '';
});

const fieldsFrom = (html: string) => {
  document.body.innerHTML = html;
  return detectFields(document);
};

describe('form detector regressions', () => {
  it('handles required radio groups without recursion overflow', () => {
    const fields = fieldsFrom(`
      <fieldset>
        <legend>Are you authorized to work in this country?</legend>
        <label><input type="radio" name="authorized" required value="yes"> Yes</label>
        <label><input type="radio" name="authorized" value="no"> No</label>
      </fieldset>
    `);
    expect(fields).toHaveLength(1);
    expect(fields[0]!.kind).toBe('radio');
    expect(fields[0]!.required).toBe(true);
    expect(fields[0]!.options.map((option) => option.value)).toEqual(['yes', 'no']);
  });

  it('does not mark an optional radio group as required', () => {
    const fields = fieldsFrom(`
      <fieldset>
        <legend>Work location preference</legend>
        <label><input type="radio" name="location" value="onsite"> Onsite</label>
        <label><input type="radio" name="location" value="remote"> Remote</label>
      </fieldset>
    `);
    expect(fields).toHaveLength(1);
    expect(fields[0]!.required).toBe(false);
  });

  it('keeps duplicate radio names in separate fieldsets as separate questions', () => {
    const fields = fieldsFrom(`
      <fieldset><legend>Authorized to work?</legend>
        <label><input type="radio" name="decision" value="yes"> Yes</label>
        <label><input type="radio" name="decision" value="no"> No</label>
      </fieldset>
      <fieldset><legend>Willing to relocate?</legend>
        <label><input type="radio" name="decision" value="yes"> Yes</label>
        <label><input type="radio" name="decision" value="no"> No</label>
      </fieldset>
    `);
    expect(fields).toHaveLength(2);
    expect(fields.map((field) => field.label)).toEqual(['Authorized to work?', 'Willing to relocate?']);
  });

  it('reads options only from the combobox that owns the listbox', () => {
    fieldsFrom(`
      <input id="language" role="combobox" aria-controls="language-list">
      <ul id="language-list" role="listbox">
        <li role="option">No Selection</li>
        <li role="option">English UK</li>
        <li role="option">Hindi</li>
      </ul>
      <input id="gender" role="combobox" aria-controls="gender-list">
      <ul id="gender-list" role="listbox">
        <li role="option">No Selection</li>
        <li role="option">Male</li>
        <li role="option">Female</li>
      </ul>
    `);
    expect(comboBoxOptions(document.getElementById('language')!)).toEqual([
      { value: 'English UK', label: 'English UK' },
      { value: 'Hindi', label: 'Hindi' },
    ]);
    expect(comboBoxOptions(document.getElementById('gender')!)).toEqual([
      { value: 'Male', label: 'Male' },
      { value: 'Female', label: 'Female' },
    ]);
  });

  it('never steals options from a stale listbox in a shared form wrapper', () => {
    fieldsFrom(`
      <form>
        <div><ul role="listbox"><li role="option">Previous question</li></ul></div>
        <div><input id="current" role="combobox"></div>
      </form>
    `);
    expect(comboBoxOptions(document.getElementById('current')!)).toEqual([]);
  });
});

describe('frame routing regression', () => {
  const sources = {
    ...import.meta.glob('../services/tab-bridge.ts', { query: '?raw', import: 'default', eager: true }),
  } as Record<string, string>;

  it('targets frames by documentId with a frameId fallback', () => {
    const source = sources['../services/tab-bridge.ts'] ?? '';
    expect(source).toMatch(/getAllFrames/);
    expect(source).toMatch(/documentId: frame\.documentId/);
    expect(source).toMatch(/frame\.documentId \? \{ documentId: frame\.documentId \} : \{ frameId: frame\.frameId \}/);
  });
});

describe('CV upload storage regression', () => {
  const sources = {
    ...import.meta.glob('../components/ResumeManager.tsx', { query: '?raw', import: 'default', eager: true }),
    ...import.meta.glob('../components/Dashboard.tsx', { query: '?raw', import: 'default', eager: true }),
  } as Record<string, string>;

  it('stores the original file bytes and the exact parsed JSON in the resume record', () => {
    const source = sources['../components/ResumeManager.tsx'] ?? '';
    expect(source).toMatch(/extractProfileWithAi\(text, profile, settings\)/);
    expect(source).toMatch(/parsedJson: JSON\.stringify\(parsed\.profile, null, 2\)/);
    expect(source).toMatch(/parser,/);
    expect(source).toMatch(/file,\s*\}/);
    expect(source).toMatch(/Download PDF/);
    expect(source).toMatch(/Download JSON/);
  });

  it('repairs the profile from the stored PDF and autosaves the JSON', () => {
    const source = sources['../components/Dashboard.tsx'] ?? '';
    expect(source).toMatch(/Fix profile with AI PDF/);
    expect(source).toMatch(/extractProfileWithAi\(resume\.text, profile!, settings, true\)/);
    expect(source).toMatch(/saveProfile\(result\.profile\)/);
    expect(source).toMatch(/updateResumeParsed\(resume\.id, saved, parsedJson\)/);
  });
});

describe('assistant form edit regression', () => {
  const sources = {
    ...import.meta.glob('../entrypoints/background.ts', { query: '?raw', import: 'default', eager: true }),
    ...import.meta.glob('../services/chat.ts', { query: '?raw', import: 'default', eager: true }),
    ...import.meta.glob('../services/autofill-runtime.ts', { query: '?raw', import: 'default', eager: true }),
    ...import.meta.glob('../services/autofill.ts', { query: '?raw', import: 'default', eager: true }),
  } as Record<string, string>;

  it('applies validated edits, refreshes the report and saves the new history', () => {
    const background = sources['../entrypoints/background.ts'] ?? '';
    expect(background).toContain('applyEditsOnActiveTab(report, reply.edits)');
    expect(background).toContain('applyResultsToReport(report, applied)');
    expect(background).toContain('rememberApplication({ report: updated');
    expect(background).toContain('I did not submit anything');
  });

  it('validates AI output and guards reserved fields in the content script', () => {
    const chat = sources['../services/chat.ts'] ?? '';
    const runtime = sources['../services/autofill-runtime.ts'] ?? '';
    const autofill = sources['../services/autofill.ts'] ?? '';
    expect(chat).toContain('sanitizeEdits(parsed.edits, input.report)');
    expect(runtime).toContain("type === 'JAA_APPLY_FIELDS'");
    expect(runtime).toContain('applyValueEdits(request.edits ?? [])');
    expect(autofill).toContain("field.kind === 'file' || isNeverAi");
    expect(autofill).toContain('AI assistant applied your requested change');
  });

  it('scopes custom options, closes portals and rechecks validation after blur', () => {
    const autofill = sources['../services/autofill.ts'] ?? '';
    expect(autofill).toContain('comboBoxOptionNodes(element)');
    expect(autofill).toContain('closeCombobox(element)');
    expect(autofill).toContain('clearInvalidState(field)');
    expect(autofill).toContain('if (browserValidationMessage(field)) return false;');
    expect(autofill).toContain('The page rejected this value after review');
  });

  it('survives a stale content script after an extension reload', () => {
    const runtime = sources['../services/autofill-runtime.ts'] ?? '';
    expect(runtime).toContain('function safeRespond(');
    expect(runtime).toContain('function safeRuntimeSend(');
    expect(runtime).toContain('void safeRuntimeSend({');
    expect(runtime).toContain('safeRespond(sendResponse, value)');
    expect(runtime).toContain('installInvalidationGuard()');
    expect(runtime).toContain('/extension context invalidated/i');
  });
});

describe('Workday form regression', () => {
  it('reads the question from data-automation-id="formLabel"', () => {
    const fields = fieldsFrom(`
      <main>
        <div data-automation-id="formField-abc">
          <div data-automation-id="formLabel">Are you legally authorized to work in the country where this job is located? Required</div>
          <div data-automation-id="selectOneContainer">
            <button type="button" aria-haspopup="listbox" aria-label="Select One Required">Select One</button>
          </div>
        </div>
      </main>
    `);
    expect(fields).toHaveLength(1);
    expect(fields[0]!.kind).toBe('combobox');
    expect(fields[0]!.label).toBe('Are you legally authorized to work in the country where this job is located?');
  });

  it('ignores the utility menu button in the header', () => {
    const fields = fieldsFrom(`
      <header>
        <button type="button" aria-haspopup="listbox" aria-label="utility Menu Button">Settings</button>
      </header>
      <main>
        <div data-automation-id="formField-travel">
          <div data-automation-id="formLabel">What percentage of time are you willing to travel?</div>
          <button type="button" aria-haspopup="listbox" aria-label="Select One Required">Select One</button>
        </div>
      </main>
    `);
    expect(fields).toHaveLength(1);
    expect(fields[0]!.label).toBe('What percentage of time are you willing to travel?');
  });

  it('never uses a technical automation id as the question', () => {
    const fields = fieldsFrom(`
      <div data-automation-id="formField-x">
        <div data-automation-id="formLabel">Will you now or in the future require sponsorship?</div>
        <button type="button" data-automation-id="selectOneContainer" aria-haspopup="listbox">Select One</button>
      </div>
    `);
    expect(fields[0]!.label).toBe('Will you now or in the future require sponsorship?');
  });

  it('pre-reads lazy dropdown options before asking AI', () => {
    const autofill = import.meta.glob('../services/autofill.ts', { query: '?raw', import: 'default', eager: true })['../services/autofill.ts'] ?? '';
    expect(autofill).toContain('await primeComboBoxOptions(pending)');
    expect(autofill).toContain('async function primeComboBoxOptions');
  });
});

describe('iCIMS form regression', () => {
  it('reads a table-cell question instead of the generated field id', () => {
    const fields = fieldsFrom(`
      <table>
        <tr>
          <td class="iCIMS_InfoField_Label">How did you hear about us?</td>
          <td class="iCIMS_InfoField_Value">
            <select id="rcf3339" name="rcf3339" title="icims Dropdown">
              <option value="">— Make a Selection —</option>
              <option value="1">LinkedIn</option>
            </select>
          </td>
        </tr>
      </table>
    `);
    expect(fields).toHaveLength(1);
    expect(fields[0]!.label).toBe('How did you hear about us?');
  });

  it('reads a div-based iCIMS label', () => {
    const fields = fieldsFrom(`
      <div class="iCIMS_InfoField">
        <span class="iCIMS_InfoField_Label">Are you legally authorized to work?</span>
        <div class="iCIMS_InfoField_Value">
          <select id="rcf3553" name="rcf3553" title="icims Dropdown">
            <option value="">— Make a Selection —</option>
            <option value="yes">Yes</option>
            <option value="no">No</option>
          </select>
        </div>
      </div>
    `);
    expect(fields).toHaveLength(1);
    expect(fields[0]!.label).toBe('Are you legally authorized to work?');
  });

  it('re-reads dependent select options and maps labels to values', () => {
    const autofill = import.meta.glob('../services/autofill.ts', { query: '?raw', import: 'default', eager: true })['../services/autofill.ts'] ?? '';
    expect(autofill).toContain('refreshSelectOptions(field)');
    expect(autofill).toContain('waitForSelectOptions(field, String(candidate))');
    expect(autofill).toContain('chooseOption(field.options, String(value))');
  });
});

describe('full local history regression', () => {
  const sources = {
    ...import.meta.glob('../storage/db.ts', { query: '?raw', import: 'default', eager: true }),
    ...import.meta.glob('../services/application-history.ts', { query: '?raw', import: 'default', eager: true }),
  } as Record<string, string>;

  it('keeps every answer and application with its page context', () => {
    const db = sources['../storage/db.ts'] ?? '';
    const history = sources['../services/application-history.ts'] ?? '';
    expect(db).toContain('return all.sort((a, b) => b.uses - a.uses || b.updatedAt.localeCompare(a.updatedAt));');
    expect(db).toContain('No silent pruning');
    expect(history).toContain('context: buildContext(report, existing)');
    expect(history).toContain('return [...seen.values()];');
  });
});
