import { parseHTML } from 'linkedom';
import { beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { detectFields } from '../services/form-detector';
import { applyCheckboxGroup, parseGroupValue, readCheckboxGroup } from '../services/checkbox-group';

const { window, document } = parseHTML('<!doctype html><html><body></body></html>');

beforeAll(() => {
  for (const key of ['HTMLElement', 'HTMLInputElement', 'HTMLSelectElement', 'HTMLTextAreaElement', 'Document', 'ShadowRoot', 'Element', 'Node', 'Event']) {
    vi.stubGlobal(key, (window as unknown as Record<string, unknown>)[key]);
  }
  vi.stubGlobal('document', document);
  vi.stubGlobal('getComputedStyle', () => ({ display: 'block', visibility: 'visible', opacity: '1' }));
  (window.Element.prototype as unknown as { getClientRects: () => unknown[] }).getClientRects = () => [{}];
});

beforeEach(() => { document.body.innerHTML = ''; });

describe('checkbox group detection (DOM)', () => {
  it('folds a fieldset of checkboxes into one question', () => {
    document.body.innerHTML = `
      <form>
        <fieldset>
          <legend>Which languages do you use? (select all that apply)</legend>
          <label><input type="checkbox" name="lang" value="ts"> TypeScript</label>
          <label><input type="checkbox" name="lang" value="py"> Python</label>
          <label><input type="checkbox" name="lang" value="go"> Go</label>
        </fieldset>
        <label><input type="checkbox" name="relocate"> Willing to relocate</label>
      </form>`;
    const fields = detectFields();
    const groups = fields.filter((field) => field.kind === 'checkboxgroup');
    expect(groups).toHaveLength(1);
    expect(groups[0]!.label).toMatch(/Which languages/);
    expect(groups[0]!.options.map((option) => option.value)).toEqual(['ts', 'py', 'go']);
    // The standalone checkbox stays a normal yes/no checkbox.
    expect(fields.filter((field) => field.kind === 'checkbox')).toHaveLength(1);
  });

  it('ticks requested boxes and never a consent option', () => {
    document.body.innerHTML = `
      <fieldset>
        <legend>Select all that apply</legend>
        <label><input type="checkbox" name="x" value="a"> Remote</label>
        <label><input type="checkbox" name="x" value="b"> Hybrid</label>
        <label><input type="checkbox" name="x" value="c"> I accept the terms and conditions</label>
      </fieldset>`;
    const first = document.querySelector('input') as unknown as HTMLInputElement;
    applyCheckboxGroup(first, ['a', 'c']);
    expect(parseGroupValue(readCheckboxGroup(first))).toEqual(['a']);
  });
});
