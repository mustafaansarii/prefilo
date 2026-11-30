import { describe, expect, it } from 'vitest';
import { authorizationAnswer, matchField, sponsorshipNeed } from '../services/field-matcher';
import { seedProfile } from '../data/seed-profile';
import type { DetectedField, FieldKind } from '../types/form';
import type { Profile } from '../types/profile';

const yn = [{ value: 'yes', label: 'Yes' }, { value: 'no', label: 'No' }];
const f = (label: string, kind: FieldKind = 'text', options: DetectedField['options'] = []): DetectedField => ({
  id: 'x', kind, label, name: '', placeholder: '', context: '', required: false, currentValue: '', options, accept: '', element: {} as HTMLElement,
});
function profileWith(patch: Partial<Profile['preferences']> = {}, contact: Partial<Profile['contact']> = {}): Profile {
  const base = seedProfile();
  return {
    ...base,
    contact: { ...base.contact, linkedin: 'https://linkedin.com/in/alex', phone: '+1 555 010 0199', ...contact },
    preferences: { ...base.preferences, expectedSalary: '150000', currentSalary: '130000', ...patch },
  };
}

describe('accuracy regressions', () => {
  it('never answers sponsorship with the authorization value', () => {
    const p = profileWith({ workAuthorization: 'Yes', requiresSponsorship: 'no' });
    expect(matchField(f('Will you now or in the future require visa sponsorship?', 'radio', yn), p, false).value).toBe('no');
    expect(matchField(f('Are you legally authorized to work in the United States?', 'radio', yn), p, false).value).toBe('yes');
  });
  it('does not guess sponsorship when the profile is silent', () => {
    const p = profileWith({ workAuthorization: 'Yes' });
    expect(matchField(f('Do you require sponsorship?', 'radio', yn), p, false).status).toBe('missing');
  });
  it('reads free-text authorization wording', () => {
    expect(authorizationAnswer('Yes — no sponsorship needed')).toBe('yes');
    expect(authorizationAnswer('US citizen')).toBe('yes');
    expect(authorizationAnswer('Not authorized')).toBe('no');
    expect(sponsorshipNeed(profileWith({ workAuthorization: 'Yes — no sponsorship needed' }))).toBe('no');
    expect(sponsorshipNeed(profileWith({ workAuthorization: 'Will require H-1B sponsorship' }))).toBe('yes');
  });
  it('does not treat "state" as a verb', () => {
    expect(matchField(f('Please state your expected salary'), profileWith(), false).value).toBe('150000');
    expect(matchField(f('State'), profileWith(), false).value).toBe('TX');
  });
  it('does not answer skill-specific experience with total experience', () => {
    expect(matchField(f('Years of experience with Python', 'number'), profileWith(), false).status).not.toBe('filled');
    expect(matchField(f('How many years of professional experience do you have?', 'number'), profileWith(), false).status).toBe('filled');
  });
  it('recognises LinkedIn labels after camel-case splitting', () => {
    expect(matchField(f('LinkedIn profile URL', 'url'), profileWith(), false).value).toBe('https://linkedin.com/in/alex');
  });
  it('fills a phone country code with the code only', () => {
    expect(matchField(f('Phone country code'), profileWith(), false).value).toBe('+1');
  });
  it('does not fill nationality with country of residence', () => {
    expect(matchField(f('Nationality'), profileWith(), false).status).not.toBe('filled');
    expect(matchField(f('Country'), profileWith(), false).value).toBe('USA');
  });
  it('derives a middle name only from the full name', () => {
    const three = profileWith({}, { fullName: 'Mohammed Mustafa Ansari' });
    expect(matchField(f('Middle name'), three, false).value).toBe('Mustafa');
    expect(matchField(f('Middle initial'), three, false).value).toBe('M');
    expect(matchField(f('Middle name'), profileWith(), false).status).toBe('skipped');
    expect(matchField(f('First name'), three, false).value).toBe('Mohammed');
    expect(matchField(f('Last name'), three, false).value).toBe('Ansari');
  });
  it('understands CTC wording', () => {
    expect(matchField(f('Current CTC'), profileWith(), false).value).toBe('130000');
    expect(matchField(f('Expected CTC'), profileWith(), false).value).toBe('150000');
  });
});
