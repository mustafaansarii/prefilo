import { describe, expect, it } from 'vitest';
import { isNeverAi, isNeverFill } from '../services/sensitive';
import { isQuestionLike, isSensitiveQuestion } from '../services/answer-history';
import { matchField } from '../services/field-matcher';
import { seedProfile } from '../data/seed-profile';
import type { DetectedField } from '../types/form';

const field = (label: string, kind: DetectedField['kind'] = 'text'): DetectedField => ({
  id: 'f1', kind, label, name: '', placeholder: '', context: '', required: false,
  currentValue: '', options: [], accept: '', element: null as unknown as HTMLElement,
});

describe('shared safety denylist', () => {
  it('blocks identity, secrets, legal and third-party sensitive fields everywhere', () => {
    for (const label of [
      'Date of birth', 'Aadhaar number', 'Passport number', 'Driver license number',
      'Bank account number', 'National Insurance number', 'Criminal history',
      'Emergency contact name', 'Spouse name', 'Cardholder name', 'Signature',
      'I agree to the terms', 'I Accept', 'Subscribe to newsletter', 'Middle name',
    ]) {
      expect(isNeverFill(label), label).toBe(true);
      expect(isSensitiveQuestion(label), label).toBe(true);
      expect(matchField(field(label), seedProfile(), true).status, label).toBe('skipped');
    }
  });

  it('lets AI decide eligibility questions but still blocks secrets and consent', () => {
    expect(isNeverAi('Are you authorized to work in the US?')).toBe(false);
    expect(isNeverAi('Will you require visa sponsorship?')).toBe(false);
    expect(isNeverAi('Veteran status')).toBe(false);
    expect(isNeverAi('What is your notice period?')).toBe(false);
    expect(isNeverAi('I agree to the terms')).toBe(true);
    expect(isNeverAi('Password')).toBe(true);
  });

  it('never remembers a sensitive question', () => {
    expect(isQuestionLike('Passport number', 'text')).toBe(false);
    expect(isQuestionLike('Why do you want to join?', 'textarea')).toBe(true);
  });

  it('does not put applicant data into third-party or preference fields', () => {
    const city = matchField(field('Which city would you like to explore?', 'select'), seedProfile(), true);
    expect(city.status).toBe('uncertain');
    const emergency = matchField(field('Emergency contact number'), seedProfile(), true);
    expect(emergency.status).toBe('skipped');
  });
});
