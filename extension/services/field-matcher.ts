import type { Profile } from '../types/profile';
import type { DetectedField } from '../types/form';
import { isResumeLikeField } from './form-detector';
import { isPlaceholderOption } from './placeholders';
import { isNeverFill } from './sensitive';
import { formatGroupValue } from './checkbox-group';

export { isPlaceholderOption } from './placeholders';

export interface FieldMatch {
  value: string | boolean | null;
  confidence: number;
  status: 'filled' | 'missing' | 'uncertain' | 'skipped';
  reason: string;
}

export interface ScoredOption {
  value: string;
  label: string;
  score: number;
}

const YES = new Set(['yes', 'y', 'true', 'i agree', 'agree', 'authorized', 'eligible']);
const NO = new Set(['no', 'n', 'false', 'not authorized', 'not eligible']);
const isChoiceKind = (kind: DetectedField['kind']) => kind === 'select' || kind === 'radio' || kind === 'combobox';

/** Questions that refer to the employer or a third party, not the applicant. */
const THIRD_PARTY = /(?:city|location).*(?:explore|preferred|desired|target|interested)|(?:our|the)\s+(?:company|employer)|(?:spouse|emergency contact|reference|next of kin|dependent|guardian|cardholder|bank account)/i;

const ALIAS_GROUPS: string[][] = [
  ['india', 'in', 'bharat'],
  ['bangalore', 'bengaluru'],
  ['united states', 'usa', 'us', 'u s a', 'america', 'united states of america'],
  ['united kingdom', 'uk', 'u k', 'britain', 'england'],
  ['yes', 'y', 'true', 'agree', 'i agree', 'authorized', 'eligible', 'willing'],
  ['no', 'n', 'false', 'not authorized', 'not eligible', 'unwilling'],
  ['immediately', '0 days', 'no notice', 'available now'],
  ['15 days', 'two weeks', '2 weeks', 'half month'],
  ['30 days', 'one month', '1 month', '1months'],
  ['60 days', 'two months', '2 months'],
  ['90 days', 'three months', '3 months'],
  ['b tech', 'btech', 'bachelor of technology', 'b e', 'bachelor of engineering'],
];

const STOP_WORDS = new Set(['a', 'an', 'the', 'of', 'for', 'to', 'in', 'on', 'at', 'and', 'or', 'with', 'years', 'year', 'days', 'day']);

function triState(value: string | undefined): boolean | null {
  if (value === 'yes') return true;
  if (value === 'no') return false;
  return null;
}

function triStateMatch(value: string | undefined, label: string): FieldMatch {
  const desired = triState(value);
  if (desired === null) {
    return { value: null, confidence: 0, status: 'missing', reason: `Set "${label}" in the dashboard.` };
  }
  return {
    value: desired,
    confidence: 1,
    status: 'filled',
    reason: `${label} is set to ${desired ? 'yes' : 'no'} in your profile.`,
  };
}

export type ExperienceKey = 'title' | 'company' | 'description';

/**
 * Which per-job question a field asks, if any. The visible label decides a bare
 * "Company"; the field's name and placeholder can add words that hide it.
 */
export function experienceCategoryOf(field: DetectedField, primary: string): ExperienceKey | null {
  const label = humanize(field.label).toLowerCase().trim();
  return experienceCategory(label) ?? experienceCategory(primary);
}

export function experienceCategory(primary: string): ExperienceKey | null {
  if (/\bjob title\b|\bcurrent title\b|\bdesignation\b|\bposition title\b/.test(primary)) return 'title';
  if (/\bcurrent company\b|\bcurrent employer\b|\bcompany name\b/.test(primary)) return 'company';
  // A bare "Company" label is the employer in a work-experience block.
  if (/^(?:company|employer)$/.test(primary.trim())) return 'company';
  if (/\brole description\b|\bresponsibilities\b|\bduties\b/.test(primary)) return 'description';
  return null;
}

export interface ExperienceSlot {
  /** Position of this block among the repeated blocks on the page, from 0. */
  index: number;
  /** How many blocks of this question the page has. */
  total: number;
}

/**
 * Work-experience forms repeat the same questions once per job. Number each
 * repeated question in page order so block 1 gets the first profile entry,
 * block 2 the second, and so on. A question asked only once gets no slot.
 */
export function experienceSlots(fields: DetectedField[]): Map<string, ExperienceSlot> {
  const primaryOf = (field: DetectedField) => humanize([field.label, field.name, field.placeholder].filter(Boolean).join(' ')).toLowerCase();
  const totals: Record<ExperienceKey, number> = { title: 0, company: 0, description: 0 };
  const categories = new Map<string, ExperienceKey>();
  for (const field of fields) {
    const category = experienceCategoryOf(field, primaryOf(field));
    if (!category) continue;
    categories.set(field.id, category);
    totals[category] += 1;
  }
  const seen: Record<ExperienceKey, number> = { title: 0, company: 0, description: 0 };
  const slots = new Map<string, ExperienceSlot>();
  for (const field of fields) {
    const category = categories.get(field.id);
    if (!category) continue;
    slots.set(field.id, { index: seen[category], total: totals[category] });
    seen[category] += 1;
  }
  return slots;
}

/** Map a detected field to local profile data. No network calls, no invented answers. */
export function matchField(field: DetectedField, profile: Profile, includeResume: boolean, slot?: ExperienceSlot): FieldMatch {
  // Context can mention neighbouring fields ("Country · Phone"); only the
  // field's own label/name/placeholder should decide text-field meaning.
  const primary = humanize([field.label, field.name, field.placeholder].filter(Boolean).join(' ')).toLowerCase();
  const context = humanize(field.context).toLowerCase();
  const text = `${primary} ${context}`.trim();

  if (field.kind === 'file') {
    if (!isResumeLikeField(field)) {
      return { value: null, confidence: 1, status: 'skipped', reason: 'Not a resume/CV upload — attach this file manually.' };
    }
    return includeResume
      ? { value: '__RESUME__', confidence: 1, status: 'filled', reason: 'Resume file selected from local storage.' }
      : { value: null, confidence: 0, status: 'skipped', reason: 'Upload a CV in the dashboard to enable this field.' };
  }

  // Middle name comes straight from the full name; with no middle name the
  // correct answer is an empty field, so nothing is sent to AI to invent one.
  if (/\bmiddle (?:name|initial)\b/.test(primary) && !THIRD_PARTY.test(primary)) {
    const parts = profile.contact.fullName.trim().split(/\s+/);
    const middle = parts.length >= 3 ? parts.slice(1, -1).join(' ') : '';
    if (!middle) return { value: null, confidence: 1, status: 'skipped', reason: 'No middle name in your profile — left blank, which is correct.' };
    const value = /initial/.test(primary) ? middle[0]!.toUpperCase() : middle;
    return { value, confidence: 1, status: 'filled', reason: 'Middle name taken from your full name.' };
  }

  if (isNeverFill(primary)) {
    return { value: null, confidence: 1, status: 'skipped', reason: 'Sensitive or consent field — decide this manually.' };
  }

  // A repeated work-experience block gets the profile entry at the same position.
  const category = experienceCategoryOf(field, primary);
  if (category && slot && slot.total > 1 && !isChoiceKind(field.kind) && field.kind !== 'checkboxgroup') {
    const role = profile.experience[slot.index];
    const value = !role ? '' : category === 'title' ? role.title : category === 'company' ? role.company : role.description;
    const number = slot.index + 1;
    if (!value) {
      return { value: null, confidence: 0, status: 'missing', reason: `Work experience ${number} has no ${category === 'description' ? 'description' : category === 'title' ? 'job title' : 'company'} in your profile.` };
    }
    return { value, confidence: 1, status: 'filled', reason: `Matched work experience ${number} in your profile.` };
  }

  if (field.kind === 'checkboxgroup') return matchCheckboxGroup(primary, field, profile);
  if (field.kind === 'checkbox') return matchCheckbox(text, profile);
  if (field.kind === 'radio' || field.kind === 'combobox') return matchChoice(text, field, profile);

  if ((field.kind === 'textarea' || field.kind === 'contenteditable') && customerQuestion(primary)) {
    const answer = customerExperienceAnswer(profile);
    if (answer) {
      return {
        value: answer,
        confidence: 0.9,
        status: 'filled',
        reason: 'Built from the client/customer work in your profile — review before submitting.',
      };
    }
  }

  if (THIRD_PARTY.test(primary) && field.kind !== 'textarea' && field.kind !== 'contenteditable') {
    return { value: null, confidence: 0, status: 'uncertain', reason: 'This looks like a third-party or preference question — review manually.' };
  }

  const rule = rules.find((candidate) => candidate.test(primary));
  if (rule) {
    const rawValue = rule.value(profile);
    if (!rawValue) {
      return { value: null, confidence: 0, status: 'missing', reason: `Matched "${rule.name}" but your profile has no value for it.` };
    }
    if (isChoiceKind(field.kind)) {
      const option = chooseOption(field.options, rawValue);
      if (!option) {
        return { value: null, confidence: 0.3, status: 'uncertain', reason: `No matching option for "${rawValue}".` };
      }
      return { value: option.value, confidence: option.score, status: 'filled', reason: `Matched "${rule.name}" to option "${option.label}".` };
    }
    const value = coerceValue(field, rawValue);
    if (field.kind === 'date' && !isDateValue(String(value))) {
      return { value: null, confidence: 0.2, status: 'uncertain', reason: `Set an exact date for "${rule.name}" manually.` };
    }
    return { value, confidence: 1, status: 'filled', reason: `Matched "${rule.name}" from your profile.` };
  }

  if (field.kind === 'textarea' || field.kind === 'contenteditable') {
    return { value: null, confidence: 0, status: 'uncertain', reason: 'Open-ended question — AI can answer it if enabled; otherwise review manually.' };
  }
  return { value: null, confidence: 0, status: 'uncertain', reason: 'No reliable profile match — review manually.' };
}

const SKILL_QUESTION = /\b(?:skills?|technolog(?:y|ies)|languages?|frameworks?|tools?|platforms?|stack|familiar|proficien|experience with|worked with|select all)\b/;

/**
 * "Which of these do you know? (select all that apply)" — tick the options
 * that match skills listed in the profile. Anything else is left to AI or
 * manual review; we never tick boxes the profile does not support.
 */
export function matchCheckboxGroup(primary: string, field: DetectedField, profile: Profile): FieldMatch {
  const options = field.options.filter((option) => !isNeverFill(option.label));
  if (!options.length) {
    return { value: null, confidence: 0, status: 'skipped', reason: 'Only consent-style options — decide this manually.' };
  }
  if (SKILL_QUESTION.test(primary) && profile.skills.length) {
    const skills = profile.skills.map((skill) => normalize(skill)).filter(Boolean);
    const picked = options.filter((option) => {
      const label = normalize(option.label || option.value);
      return Boolean(label) && skills.some((skill) => skill === label || aliasEquivalent(skill, label)
        || (label.length > 2 && containsWord(skill, label)) || (skill.length > 2 && containsWord(label, skill)));
    });
    if (picked.length) {
      return {
        value: formatGroupValue(picked.map((option) => option.value)),
        confidence: 0.9,
        status: 'filled',
        reason: `Ticked ${picked.length} option${picked.length === 1 ? '' : 's'} that match skills in your profile.`,
      };
    }
  }
  return { value: null, confidence: 0, status: 'uncertain', reason: 'Multi-select question — AI can choose options if enabled; otherwise review manually.' };
}

interface Rule {
  name: string;
  test: (text: string) => boolean;
  value: (profile: Profile) => string;
}

const has = (pattern: RegExp) => (text: string) => pattern.test(text);

/**
 * "Years of experience" for the whole career, not for one skill. "Years of
 * experience with Python" must go to AI/manual: answering it with total
 * experience overstates or understates the candidate.
 */
function totalExperienceQuestion(text: string): boolean {
  const asksYears = /\byears? of (?:\w+ ){0,2}experience\b|\btotal (?:\w+ )?experience\b|\byears experience\b|\bexperience range\b|\bhow many years\b.*\bexperience\b/.test(text);
  const specific = /\bexperience (?:with|in|using|on|of) (?!(?:the )?(?:industry|software|work|total))\w|\bwith (?:\w+ ){0,2}(?:experience)\b|\byears? (?:of )?(?:\w+ )?(?:python|java|react|sql|aws|sales|management|leadership)\b/.test(text);
  return asksYears && !specific;
}

function customerQuestion(text: string): boolean {
  return /\b(?:customer|client)[- ]facing\b|\b(?:customers|clients)\b/.test(text);
}

/** Reuse only profile bullets that mention clients/customers; never invent a story. */
function customerExperienceAnswer(profile: Profile): string {
  const lines: string[] = [];
  for (const job of profile.experience) {
    for (const line of job.description.split(/\n+/)) {
      if (!/\b(?:clients?|customers?|enterprise|stakeholders?|POS)\b/i.test(line)) continue;
      lines.push(`${job.title} at ${job.company}: ${line.trim()}`);
    }
  }
  return lines.slice(0, 5).join('\n').slice(0, 2000);
}

const rules: Rule[] = [
  { name: 'phone country code', test: has(/\b(?:country|dial(?:ling)?|calling) code\b/), value: (p) => p.contact.phone.match(/^\s*(\+\d{1,3})/)?.[1] ?? '' },
  { name: 'email', test: has(/\be-?mail\b|\bemail address\b/), value: (p) => p.contact.email },
  { name: 'phone', test: has(/\bphone\b|\bmobile\b|\btelephone\b|\bcontact number\b|\bcell number\b/), value: (p) => p.contact.phone },
  { name: 'first name', test: has(/\bfirst name\b|\bgiven name\b/), value: (p) => p.contact.fullName.split(/\s+/)[0] ?? '' },
  { name: 'last name', test: has(/\blast name\b|\bsurname\b|\bfamily name\b/), value: (p) => { const parts = p.contact.fullName.trim().split(/\s+/); return parts.length >= 2 ? parts.at(-1)! : ''; } },
  { name: 'linkedin', test: has(/\blinked ?in\b/), value: (p) => p.contact.linkedin },
  { name: 'github', test: has(/\bgithub\b|\bgit hub\b/), value: (p) => p.contact.github },
  { name: 'portfolio', test: has(/\bportfolio\b|\bwebsite\b|\bpersonal site\b/), value: (p) => p.contact.portfolio },
  {
    name: 'full name',
    test: (text) => /\bfull name\b|\byour name\b|\bcandidate name\b|\bapplicant name\b|\bname\b/.test(text)
      && !/\b(company|employer|university|school|college|institute|project|manager|recruiter|user|file|spouse|emergency contact|reference|next of kin|dependent|guardian|cardholder|bank account|account holder|middle|initial)\b/.test(text),
    value: (p) => p.contact.fullName,
  },
  { name: 'city', test: has(/\bcity\b|\bcurrent city\b/), value: (p) => (p.contact.location.split(',')[0] ?? '').trim() },
  {
    name: 'state',
    // "Please state your salary" is not a US state; require the label to be
    // about a state/province, not use "state" as a verb.
    test: (text) => /^(?:home |current |residential )?(?:state|province|region)\b|\bstate ?(?:\/|or) ?province\b|\bstate of residence\b|\b(?:home|current) state\b/.test(text.trim())
      && !/\bstate (?:your|why|how|the|any|if|what|whether)\b/.test(text),
    value: (p) => {
      const parts = p.contact.location.split(',').map((part) => part.trim()).filter(Boolean);
      return parts.length >= 3 ? parts.at(-2) ?? '' : '';
    },
  },
  // Nationality/citizenship is not where you live; leave it to the user or AI.
  { name: 'country', test: (text) => /\bcountry\b/.test(text) && !/\b(?:citizenship|nationality|passport|issu)/.test(text), value: (p) => (p.contact.location.split(',').at(-1) ?? '').trim() },
  { name: 'location', test: has(/\blocation\b|\bwhere are you based\b|\bcurrent address\b/), value: (p) => p.contact.location },
  { name: 'headline', test: has(/\bheadline\b|\bcurrent role\b|\bdesired (?:role|job title|position)\b/), value: (p) => p.contact.headline },
  { name: 'current company', test: has(/\bcurrent company\b|\bcurrent employer\b|\bcompany name\b/), value: (p) => p.experience.find((e) => e.current)?.company ?? p.experience[0]?.company ?? '' },
  { name: 'job title', test: has(/\bjob title\b|\bcurrent title\b|\bdesignation\b|\bposition title\b/), value: (p) => p.experience.find((e) => e.current)?.title ?? p.experience[0]?.title ?? '' },
  { name: 'experience', test: totalExperienceQuestion, value: (p) => p.totalExperience },
  {
    name: 'availability',
    test: has(/\bavailable to start\b|\bwhen can you (?:start|join)\b|\bavailability\b|\bnotice period\b|\bnotice\b/),
    value: (p) => p.preferences.noticePeriod,
  },
  {
    name: 'expected salary',
    test: has(/\bexpected salary\b|\bdesired salary\b|\bsalary expectations?\b|\bcompensation expectations?\b/),
    value: (p) => p.preferences.expectedSalary,
  },
  { name: 'current salary', test: has(/\bcurrent (?:salary|compensation|ctc|base pay)\b|\bcurrent annual (?:salary|ctc)\b/), value: (p) => p.preferences.currentSalary },
  { name: 'expected ctc', test: has(/\bexpected ctc\b|\bexpected compensation\b|\bsalary expectation\b|\bdesired (?:pay|compensation)\b/), value: (p) => p.preferences.expectedSalary },
  { name: 'work authorization', test: has(/\bwork authorization\b|\bwork permit\b|\bright to work\b|\bvisa status\b/), value: (p) => p.preferences.workAuthorization },
  { name: 'skills', test: has(/\bskills\b|\btechnologies\b|\btechnical expertise\b/), value: (p) => p.skills.join(', ') },
  {
    name: 'university',
    test: has(/\buniversity\b|\bschool\b|\bcollege\b|\binstitute\b|\beducation institution\b/),
    value: (p) => p.education[0]?.school ?? '',
  },
  { name: 'education', test: has(/\beducation\b|\bqualification\b/), value: (p) => p.education.map((e) => e.degree).join(', ') },
  { name: 'degree', test: has(/\bdegree\b/), value: (p) => p.education[0]?.degree ?? '' },
  { name: 'graduation year', test: has(/\bgraduation year\b|\byear of graduation\b|\bgraduate year\b/), value: (p) => p.education[0]?.endDate?.slice(0, 4) ?? '' },
  { name: 'graduation month', test: has(/\bgraduation month\b|\bmonth of graduation\b/), value: (p) => monthName(p.education[0]?.endDate ?? '') },
  { name: 'graduation date', test: has(/\bgraduation date\b|\bdate of graduation\b/), value: (p) => p.education[0]?.endDate ?? '' },
  {
    name: 'professional summary',
    test: has(/\btell us about yourself\b|\babout yourself\b|\bprofessional summary\b|\bintroduce yourself\b/),
    value: (p) => p.summary,
  },
  { name: 'experience details', test: has(/\bdescribe your (work )?experience\b|\brelevant experience\b/), value: (p) => p.experience.map((e) => e.description).join('\n').slice(0, 2000) },
];

function matchCheckbox(text: string, profile: Profile): FieldMatch {
  if (isNeverFill(text) || /\b(agreement|background check)\b/.test(text)) {
    return { value: null, confidence: 1, status: 'skipped', reason: 'Legal consent / marketing checkbox — always decide manually.' };
  }
  const preference = preferenceFor(text, profile);
  if (preference) return preference;
  return { value: null, confidence: 0, status: 'uncertain', reason: 'Checkbox meaning is unclear — review manually.' };
}

function preferenceFor(text: string, profile: Profile): FieldMatch | null {
  // "Traveling onsite" must be checked before generic "onsite" preferences.
  if (/\btravel|onsite to meet|site visit/.test(text)) return triStateMatch(profile.preferences.travel, 'Willingness to travel');
  if (/\bcurrently attending college|currently enrolled|are you a student/.test(text)) return triStateMatch(profile.preferences.currentlyAttendingCollege, 'Currently attending college');
  if (/\bwork from (?:the )?office|onsite|on-site|hybrid|in office|days?\s*\/\s*week/.test(text)) return triStateMatch(profile.preferences.onsite, 'Office/onsite preference');
  if (/\brelocat|\bmove to\b/.test(text)) return triStateMatch(profile.preferences.relocation, 'Relocation preference');
  // Sponsorship must be checked first: "Are you authorized… or will you
  // require sponsorship?" is a sponsorship question, and answering it with the
  // authorization value inverts the meaning.
  if (/\bsponsor(?:ship|ed)?\b|\b(?:h-?1b|visa) (?:support|transfer)\b/.test(text)) {
    return triStateMatch(sponsorshipNeed(profile), 'Visa sponsorship');
  }
  if (/\b(authori[sz]ed to work|work authori[sz]ation|right to work|eligible to work|legally (?:authori[sz]ed|able|permitted))\b/.test(text)) {
    return triStateMatch(authorizationAnswer(profile.preferences.workAuthorization), 'Work authorization');
  }
  return null;
}

/** Read free-text authorization like "Yes — no sponsorship needed" or "US citizen". */
export function authorizationAnswer(value: string): 'yes' | 'no' | undefined {
  const lower = value.trim().toLowerCase();
  if (!lower) return undefined;
  if (/^(?:no|n)\b|\bnot (?:authori[sz]ed|eligible)\b/.test(lower)) return 'no';
  if (/^(?:yes|y)\b|\b(?:authori[sz]ed|eligible|citizen|permanent resident|green card|right to work|settled status|ilr)\b/.test(lower)) return 'yes';
  return undefined;
}

/** Explicit profile choice first, then unambiguous wording in the authorization text. */
export function sponsorshipNeed(profile: Profile): 'yes' | 'no' | undefined {
  const explicit = profile.preferences.requiresSponsorship;
  if (explicit === 'yes' || explicit === 'no') return explicit;
  const lower = profile.preferences.workAuthorization.toLowerCase();
  if (/\b(?:no|not|without|don'?t|do not|never)\b[^.]{0,20}\bsponsor/.test(lower)) return 'no';
  if (/\b(?:need|require|requires|will require|needs)\b[^.]{0,20}\bsponsor/.test(lower)) return 'yes';
  if (/\bcitizen\b|\bpermanent resident\b|\bgreen card\b/.test(lower)) return 'no';
  return undefined;
}

function matchChoice(text: string, field: DetectedField, profile: Profile): FieldMatch {
  const preference = preferenceFor(text, profile);
  if (preference) return booleanToChoice(preference, field);

  if (totalExperienceQuestion(text)) {
    const option = chooseOption(field.options, profile.totalExperience);
    if (option) return { value: option.value, confidence: option.score, status: 'filled', reason: `Matched experience to "${option.label}".` };
  }

  // Rules such as country or graduation year also apply to radio groups.
  const rule = rules.find((candidate) => candidate.test(text));
  if (rule) {
    const rawValue = rule.value(profile);
    if (!rawValue) return { value: null, confidence: 0, status: 'missing', reason: `Matched "${rule.name}" but your profile has no value for it.` };
    const option = chooseOption(field.options, rawValue);
    if (option) return { value: option.value, confidence: option.score, status: 'filled', reason: `Matched "${rule.name}" to option "${option.label}".` };
    return { value: null, confidence: 0.3, status: 'uncertain', reason: `No matching option for "${rawValue}".` };
  }

  return { value: null, confidence: 0, status: 'uncertain', reason: 'No reliable profile match — review manually.' };
}

function booleanToChoice(match: FieldMatch, field: DetectedField): FieldMatch {
  if (typeof match.value !== 'boolean') return match;
  const option = chooseOption(field.options, match.value ? 'yes' : 'no');
  if (!option) {
    return { value: null, confidence: 0.2, status: 'uncertain', reason: 'No matching yes/no option for this question — review manually.' };
  }
  return {
    value: option.value,
    confidence: Math.max(match.confidence, option.score),
    status: 'filled',
    reason: `${match.reason} Selected "${option.label}".`,
  };
}

/**
 * Pick the correct option by label, value, alias, range, or strong token overlap.
 * Placeholder options ("Select…") are never chosen.
 */
export function chooseOption(options: DetectedField['options'], candidate: string): ScoredOption | null {
  const wanted = normalize(candidate);
  if (!wanted) return null;
  let best: ScoredOption | null = null;

  for (const option of options) {
    const rawLabel = option.label || option.value;
    if (!rawLabel || isPlaceholderOption(rawLabel)) continue;
    const texts = [normalize(rawLabel), normalize(option.value)].filter(Boolean);
    if (!texts.length) continue;

    let score = 0;
    for (const text of texts) {
      const level = educationLevel(wanted);
      if (text === wanted) score = Math.max(score, 1);
      else if (aliasEquivalent(text, wanted)) score = Math.max(score, 0.95);
      else if (level && educationLevel(text) === level) score = Math.max(score, 0.9);
      else if (containsWord(text, wanted) || containsWord(wanted, text)) score = Math.max(score, 0.88);
      else {
        const tokenScore = tokenOverlap(wanted, text);
        if (tokenScore >= 0.6) score = Math.max(score, tokenScore);
      }
    }
    score = Math.max(score, rangeScore(candidate, rawLabel));

    if (!best || score > best.score) {
      best = { value: option.value, label: rawLabel, score };
    }
  }
  return best && best.score >= 0.55 ? best : null;
}

/**
 * AI answers must resolve to a real option even when the model replies with a
 * label instead of a value, an option number, or uncertain wording. Placeholder
 * options are still excluded. This is only used for opt-in AI answers; the
 * deterministic matcher keeps its stricter `chooseOption` threshold.
 */
export function pickAiOption(options: DetectedField['options'], candidate: string): ScoredOption | null {
  const usable = options.filter((option) => {
    const label = option.label || option.value;
    return Boolean(option.value) && !isPlaceholderOption(label);
  });
  if (!usable.length) return null;

  const answer = candidate.trim();
  const exact = usable.find((option) =>
    normalize(option.value) === normalize(answer) || normalize(option.label || option.value) === normalize(answer));
  if (exact) {
    return { value: exact.value, label: exact.label || exact.value, score: 1 };
  }

  const numbered = answer.match(/^(?:option\s*)?(\d+)$/i);
  if (numbered) {
    const index = Number(numbered[1]) - 1;
    const selected = usable[index];
    if (selected) return { value: selected.value, label: selected.label || selected.value, score: 0.99 };
  }

  // No silent fallback to the first option: an answer that matches nothing is
  // not a decision, so the field goes to review instead.
  return chooseOption(usable, candidate);
}

/** Backwards-compatible wrapper used by older callers and tests. */
export function bestOption(options: DetectedField['options'], candidate: string): ScoredOption | null {
  return chooseOption(options, candidate);
}

/** Convert a profile value into the format the actual input accepts. */
export function coerceValue(field: DetectedField, value: string | boolean): string | boolean {
  if (typeof value === 'boolean') return value;
  const raw = value.trim();
  if (field.kind === 'number') {
    const label = [field.label, field.name, field.placeholder].join(' ');
    if (/\b(salary|compensation|ctc|pay)\b/i.test(label) && /\b(lpa|lac|lakh|lakhs|crore|cr)\b/i.test(raw)) {
      const amount = parseAmount(raw);
      return amount === null ? raw : String(amount);
    }
    return raw.match(/\d+(?:\.\d+)?/)?.[0] ?? raw;
  }
  if (field.kind === 'date') {
    return toIsoDate(raw) ?? raw;
  }
  if (field.kind === 'url' && raw && !/^https?:\/\//i.test(raw) && raw.includes('.')) {
    return `https://${raw}`;
  }
  return raw;
}

/**
 * The level of a degree, so "Bachelor of Science in Computer Science" matches a
 * dropdown that says "Bachelor's degree". Only the level is compared.
 */
export function educationLevel(text: string): string | null {
  if (/\bhigh school\b|\bsecondary\b/.test(text)) return 'high school';
  if (/\bassociate\b/.test(text)) return 'associate';
  if (/\bbachelor|\bb s\b|\bb a\b|\bb tech\b|\bb e\b|\bundergraduate\b/.test(text)) return 'bachelor';
  if (/\bmaster|\bm s\b|\bm a\b|\bm tech\b|\bmba\b|\bpostgraduate\b/.test(text)) return 'master';
  if (/\bdoctor|\bphd\b|\bdoctorate\b/.test(text)) return 'doctorate';
  return null;
}

function aliasEquivalent(a: string, b: string): boolean {
  const groupA = aliasGroup(a);
  const groupB = aliasGroup(b);
  return groupA !== null && groupA === groupB;
}

function aliasGroup(value: string): number | null {
  const normalized = value.replace(/\s+/g, ' ').trim();
  for (let index = 0; index < ALIAS_GROUPS.length; index += 1) {
    if (ALIAS_GROUPS[index]?.includes(normalized)) return index;
  }
  return null;
}

function containsWord(haystack: string, needle: string): boolean {
  const words = haystack.split(/\s+/).map(singular);
  const target = needle.split(/\s+/).map(singular);
  if (!target.length) return false;
  for (let index = 0; index <= words.length - target.length; index += 1) {
    if (target.every((word, offset) => words[index + offset] === word)) return true;
  }
  return false;
}

function tokenOverlap(a: string, b: string): number {
  const left = new Set(a.split(/\s+/).filter((word) => word.length > 1 && !STOP_WORDS.has(word)).map(singular));
  const right = new Set(b.split(/\s+/).filter((word) => word.length > 1 && !STOP_WORDS.has(word)).map(singular));
  if (!left.size || !right.size) return 0;
  const shared = [...left].filter((word) => right.has(word)).length;
  return shared / Math.max(left.size, right.size);
}

function rangeScore(candidate: string, optionText: string): number {
  const wanted = parseAmount(candidate);
  if (wanted === null) return 0;
  const range = parseRange(optionText);
  if (range && wanted >= range.min && wanted <= range.max) {
    const wantedStart = candidate.match(/\d+/)?.[0];
    const optionStart = optionText.match(/\d+/)?.[0];
    return optionStart && wantedStart === optionStart ? 0.92 : 0.82;
  }
  const exact = parseAmount(optionText);
  return exact !== null && exact === wanted ? 0.9 : 0;
}

function parseAmount(value: string): number | null {
  const match = value.replace(/,/g, '').match(/(\d+(?:\.\d+)?)\s*(lpa|lac|lakh|lakhs|crore|cr)?/i);
  if (!match) return null;
  const amount = Number(match[1]);
  if (!Number.isFinite(amount)) return null;
  const unit = match[2]?.toLowerCase();
  const multiplier = unit === 'crore' || unit === 'cr' ? 10_000_000 : unit ? 100_000 : 1;
  return amount * multiplier;
}

function parseRange(value: string): { min: number; max: number } | null {
  const match = value.replace(/,/g, '').match(/(\d+(?:\.\d+)?)\s*(lpa|lac|lakh|lakhs|crore|cr)?\s*(?:-|–|—|to)\s*(\d+(?:\.\d+)?)\s*(lpa|lac|lakh|lakhs|crore|cr)?/i);
  if (!match) return null;
  const toAmount = (number: string, unit: string | undefined) => {
    const multiplier = unit === 'crore' || unit === 'cr' ? 10_000_000 : unit ? 100_000 : 1;
    return Number(number) * multiplier;
  };
  const unit = match[2] ?? match[4];
  return { min: toAmount(match[1] ?? '0', unit), max: toAmount(match[3] ?? '0', match[4] ?? unit) };
}

function isDateValue(value: string): boolean {
  return /^\d{4}-\d{2}-\d{2}$/.test(value);
}

function toIsoDate(value: string): string | null {
  const iso = value.match(/\b(\d{4})-(\d{1,2})-(\d{1,2})\b/);
  if (iso) return `${iso[1]}-${iso[2]!.padStart(2, '0')}-${iso[3]!.padStart(2, '0')}`;

  const numeric = value.match(/\b(\d{1,2})[\/-](\d{1,2})[\/-](\d{4})\b/);
  if (numeric) {
    const day = Number(numeric[1]);
    const month = Number(numeric[2]);
    if (day >= 1 && day <= 31 && month >= 1 && month <= 12) {
      return `${numeric[3]}-${String(month).padStart(2, '0')}-${String(day).padStart(2, '0')}`;
    }
  }

  const months: Record<string, string> = { jan: '01', feb: '02', mar: '03', apr: '04', may: '05', jun: '06', jul: '07', aug: '08', sep: '09', oct: '10', nov: '11', dec: '12' };
  const monthFirst = value.match(/\b(jan|feb|mar|apr|may|jun|jul|aug|sep|oct|nov|dec)[a-z]*\s+\d{1,2},?\s+(\d{4})\b/i);
  if (monthFirst) {
    const month = months[monthFirst[1]!.toLowerCase()];
    if (month) return `${monthFirst[2]}-${month}-01`;
  }
  // Month/year or a bare year has no exact day, so never fabricate day 01.
  return null;
}

function monthName(value: string): string {
  const month = value.match(/\d{4}-(\d{1,2})/)?.[1];
  if (!month) return '';
  return ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'][Number(month) - 1] ?? '';
}

function normalize(value: string): string {
  return value
    .toLowerCase()
    .replace(/https?:\/\//g, '')
    .replace(/[_-]+/g, ' ')
    .replace(/[^a-z0-9\s./+&-]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

function singular(value: string): string {
  return value.length > 3 && value.endsWith('s') ? value.slice(0, -1) : value;
}

function humanize(value: string): string {
  return value.replace(/[_-]+/g, ' ').replace(/([a-z])([A-Z])/g, '$1 $2');
}
