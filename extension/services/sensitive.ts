/** Shared denylists so deterministic filling, AI and answer memory agree on what is off-limits. */

const NEVER_FILL_SOURCE = [
  'password', 'passcode', 'otp', 'one.?time', 'captcha', 'security question',
  'cvv', 'card number', 'iban', 'ssn', 'social security', 'aadhaar', 'national id',
  'national insurance', 'passport', 'driver licen[cs]e', 'bank account',
  'date of birth', 'birthdate', '\\bdob\\b',
  'criminal', 'signature',
  'terms', 'conditions', 'privacy policy', 'newsletter', 'subscribe', 'consent', 'i accept',
  'middle name', 'middle initial',
  'emergency contact', 'next of kin', 'spouse', 'dependent', 'guardian', 'cardholder',
].join('|');

/**
 * Eligibility/EEO questions are ordinary application choices: the user has
 * explicitly opted in to AI deciding them from the available options. Secrets,
 * legal consent, signatures, identity/bank data and uploads remain off-limits.
 */
const NEVER_AI_EXTRA = '';

export const NEVER_FILL_PATTERN = new RegExp(NEVER_FILL_SOURCE, 'i');
export const NEVER_AI_PATTERN = NEVER_AI_EXTRA
  ? new RegExp(`${NEVER_FILL_SOURCE}|${NEVER_AI_EXTRA}`, 'i')
  : NEVER_FILL_PATTERN;

export function isNeverFill(value: string): boolean {
  return NEVER_FILL_PATTERN.test(value);
}

export function isNeverAi(value: string): boolean {
  return NEVER_AI_PATTERN.test(value);
}
