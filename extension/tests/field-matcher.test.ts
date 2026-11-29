import { describe, expect, it } from 'vitest';
import {
  bestOption, chooseOption, coerceValue, isPlaceholderOption, matchField, pickAiOption,
} from '../services/field-matcher';
import { seedProfile } from '../data/seed-profile';
import type { DetectedField, FieldKind } from '../types/form';
import type { Profile } from '../types/profile';

function field(overrides: Partial<DetectedField> = {}): DetectedField {
  return {
    id: 'f1',
    kind: 'text' as FieldKind,
    label: '',
    name: '',
    placeholder: '',
    context: '',
    required: false,
    currentValue: '',
    options: [],
    accept: '',
    element: null as unknown as HTMLElement,
    ...overrides,
  };
}

const profile: Profile = {
  ...seedProfile(),
  preferences: {
    noticePeriod: '30 days', expectedSalary: '', currentSalary: '', workAuthorization: 'yes', relocation: 'yes',
    onsite: '', travel: '', currentlyAttendingCollege: '',
  },
};

describe('matchField', () => {
  it('matches common identity fields from the profile', () => {
    expect(matchField(field({ label: 'Email address' }), profile, false).value).toBe(profile.contact.email);
    expect(matchField(field({ label: 'Full name' }), profile, false).value).toBe('Alex Morgan');
    expect(matchField(field({ label: 'Phone number' }), profile, false).value).toBe(profile.contact.phone);
    expect(matchField(field({ label: 'City' }), profile, false).value).toBe('Austin');
  });

  it('does not confuse company name with the applicant name', () => {
    const result = matchField(field({ label: 'Company name' }), profile, false);
    expect(result.value).toBe('Acme Corp');
  });

  it('does not use neighbouring context to mislabel Country as Phone', () => {
    const result = matchField(field({ label: 'Country', context: 'Country · Phone number' }), profile, false);
    expect(result.value).toBe('USA');
  });

  it('recognises plural salary expectations and availability questions', () => {
    expect(matchField(field({ label: 'What are your salary expectations around the role?' }), profile, false).status).toBe('missing');
    expect(matchField(field({ label: 'When are you available to start?' }), profile, false).value).toBe('30 days');
  });

  it('matches dropdown options', () => {
    const result = matchField(field({
      kind: 'select',
      label: 'Years of experience',
      options: [{ value: '0', label: '0-1 years' }, { value: '1', label: '1-2 years' }, { value: '3', label: '3-5 years' }],
    }), profile, false);
    expect(result.status).toBe('filled');
    expect(result.value).toBe('3');
  });

  it('reports missing profile values instead of inventing them', () => {
    const result = matchField(field({ label: 'Expected salary' }), profile, false);
    expect(result.status).toBe('missing');
    expect(result.value).toBeNull();
  });

  it('does not invent a middle name from the full name', () => {
    expect(matchField(field({ label: 'Middle Name' }), profile, false).status).toBe('skipped');
  });

  it('never checks legal or marketing checkboxes', () => {
    expect(matchField(field({ kind: 'checkbox', label: 'I agree to the terms and conditions' }), profile, false).status).toBe('skipped');
    expect(matchField(field({ kind: 'checkbox', label: 'Subscribe to newsletter' }), profile, false).status).toBe('skipped');
  });

  it('checks preference-based checkboxes only when the profile says yes', () => {
    const relocation = matchField(field({ kind: 'checkbox', label: 'I am willing to relocate' }), profile, false);
    expect(relocation.value).toBe(true);
    const unknown = matchField(field({ kind: 'checkbox', label: 'I have a driver license' }), profile, false);
    expect(unknown.status).toBe('skipped');
  });

  it('flags open-ended questions for manual review', () => {
    const result = matchField(field({ kind: 'textarea', label: 'Why do you want to join us?' }), profile, false);
    expect(result.status).toBe('uncertain');
  });

  it('builds a grounded answer for customer-facing experience questions', () => {
    const result = matchField(field({
      kind: 'textarea',
      label: 'Please describe your customer-facing experience in internships or full-time roles that you’ve held (be detailed and specific)',
    }), profile, false);
    expect(result.status).toBe('filled');
    expect(String(result.value)).toContain('Acme Corp');
    expect(String(result.value)).toContain('100+ enterprise retail clients');
    expect(String(result.value).length).toBeLessThanOrEqual(2000);
    expect(result.reason).toMatch(/review before submitting/);
  });

  it('selects a resume file only when requested', () => {
    expect(matchField(field({ kind: 'file', label: 'Resume' }), profile, true).value).toBe('__RESUME__');
    expect(matchField(field({ kind: 'file', label: 'Resume' }), profile, false).status).toBe('skipped');
  });
});

describe('chooseOption', () => {
  it('maps aliases and never selects placeholders', () => {
    const country = chooseOption([
      { value: '', label: 'Select…' },
      { value: 'US', label: 'United States' },
      { value: 'IN', label: 'India' },
    ], 'India');
    expect(country?.value).toBe('IN');

    const notice = chooseOption([
      { value: 'immediate', label: 'Immediately' },
      { value: 'month', label: '1 month' },
    ], '30 days');
    expect(notice?.value).toBe('month');
  });

  it('matches salary and experience ranges', () => {
    expect(chooseOption([{ value: 'mid', label: '10-20 LPA' }], '1500000')?.value).toBe('mid');
    expect(chooseOption([
      { value: '0', label: '0-1 years' },
      { value: '1', label: '1-2 years' },
      { value: '3', label: '3-5 years' },
    ], '1+ year')?.value).toBe('1');
  });

  it('rejects weak matches', () => {
    expect(bestOption([{ value: 'a', label: 'Unrelated option' }], 'Alex Morgan')).toBeNull();
  });
});

describe('pickAiOption', () => {
  const choices = [
    { value: '', label: 'Select One' },
    { value: 'remote', label: 'Remote' },
    { value: 'hybrid', label: 'Hybrid' },
    { value: 'onsite', label: 'On-site' },
  ];

  it('accepts an exact option value or label', () => {
    expect(pickAiOption(choices, 'hybrid')?.value).toBe('hybrid');
    expect(pickAiOption(choices, 'On-site')?.value).toBe('onsite');
  });

  it('accepts an option number', () => {
    expect(pickAiOption(choices, '2')?.value).toBe('hybrid');
    expect(pickAiOption(choices, 'Option 3')?.value).toBe('onsite');
  });

  it('decides a real option even when no profile fact matches', () => {
    const result = pickAiOption(choices, 'something the profile never mentions');
    expect(result).not.toBeNull();
    expect(choices.slice(1).some((option) => option.value === result?.value)).toBe(true);
  });

  it('never selects a placeholder option', () => {
    const result = pickAiOption(choices, 'Select One');
    expect(result?.value).not.toBe('');
    expect(result?.label).not.toBe('Select One');
    expect(pickAiOption([{ value: '', label: 'Choose…' }], 'Choose…')).toBeNull();
  });

  it('recognises decorated and real placeholder options', () => {
    for (const label of [
      'Select One', 'Select One Required', '— Make a Selection —', '-- Select --',
      'Please choose…', '(Choose)', 'No Selection', 'N/A', 'None', '—', '',
    ]) {
      expect(isPlaceholderOption(label), label).toBe(true);
    }
    for (const label of ['Yes', 'No', 'India', '0 - 5%', 'LinkedIn']) {
      expect(isPlaceholderOption(label), label).toBe(false);
    }
  });

  it('never resolves an AI answer to a placeholder with a non-empty value', () => {
    const portalChoices = [
      { value: '— Make a Selection —', label: '— Make a Selection —' },
      { value: 'yes-id', label: 'Yes' },
      { value: 'no-id', label: 'No' },
    ];
    expect(pickAiOption(portalChoices, '— Make a Selection —')?.value).toBe('yes-id');
    expect(chooseOption(portalChoices, '— Make a Selection —')).toBeNull();
  });
});

describe('coerceValue', () => {
  it('formats values for the real input type', () => {
    expect(coerceValue(field({ kind: 'number' }), '30 days')).toBe('30');
    expect(coerceValue(field({ kind: 'url' }), 'linkedin.com/in/alexmorgan')).toBe('https://linkedin.com/in/alexmorgan');
    // No exact day is known, so no day is fabricated.
    expect(coerceValue(field({ kind: 'date' }), 'May 2026')).toBe('May 2026');
    expect(coerceValue(field({ kind: 'date' }), '12/05/2026')).toBe('2026-05-12');
    expect(coerceValue(field({ kind: 'number', label: 'Expected salary (INR)' }), '15 LPA')).toBe('1500000');
  });
});
