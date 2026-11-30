import {
  emptyProfile,
  newId,
  type Education,
  type Experience,
  type ParseResult,
  type ParseWarning,
  type Profile,
  type Project,
} from '../types/profile';

type SectionKey = 'header' | 'summary' | 'experience' | 'education' | 'skills' | 'projects' | 'highlights' | 'other';

const SECTION_LABELS = [
  'WORK EXPERIENCE',
  'EMPLOYMENT HISTORY',
  'PROFESSIONAL EXPERIENCE',
  'KEY ACHIEVEMENTS',
  'TECHNICAL SKILLS',
  'CERTIFICATIONS',
  'EXPERIENCE',
  'EMPLOYMENT',
  'SUMMARY',
  'PROFILE',
  'OBJECTIVE',
  'ABOUT',
  'EDUCATION',
  'SKILLS',
  'PROJECTS',
  'ACHIEVEMENTS',
  'AWARDS',
  'PUBLICATIONS',
];

const BOUNDARY_RE = new RegExp(`(?:^|\\s)(${SECTION_LABELS.join('|')})\\b`, 'gi');

const MONTHS = 'Jan|Feb|Mar|Apr|May|Jun|Jul|Aug|Sep|Oct|Nov|Dec';
const DATE = `(?:(?:${MONTHS})\\.?\\s+\\d{4}|\\d{4}|\\d{1,2}/\\d{4})`;
const DATE_RANGE_RE = new RegExp(`(${DATE})\\s*(?:[–—-]|\\bto\\b)\\s*(Present|Current|Now|${DATE})`, 'i');
const SINGLE_DATE_RE = new RegExp(`\\b(${DATE})\\b`, 'i');

const CATEGORY_LABELS = new Set([
  'programming languages', 'languages', 'backend & frameworks', 'backend and frameworks',
  'ai & agent engineering', 'databases', 'cloud, devops & observability', 'cloud & devops',
  'computer science', 'frameworks', 'libraries', 'tools', 'technologies', 'soft skills',
  'core competencies', 'areas of expertise', 'technical skills', 'skills', 'certifications',
]);

const TITLE_HINT_RE = /\b(engineer|developer|manager|designer|analyst|scientist|consultant|architect|lead|intern|administrator)\b/i;
const SCHOOL_HINT_RE = /\b(university|college|institute|school|academy)\b/i;
const LINK_ARTIFACT_RE = /\b(?:External-Link-Alt|Github|GitHub|LinkedIn|Live|View Project)\b/gi;

/** Turn raw CV text into a structured profile using layout-agnostic heuristics. */
export function parseProfileFromText(text: string, base: Profile = emptyProfile()): ParseResult {
  const lines = text.split(/\r?\n/).map((line) => line.trim()).filter(Boolean);
  const { header, sections } = splitIntoSections(lines);
  const warnings: ParseWarning[] = [];

  const fullName = findName(header, text) || base.contact.fullName;
  const email = text.match(/[\w.+-]+@[\w-]+\.[A-Za-z]{2,}/)?.[0] ?? base.contact.email;
  const phone = findPhone(text) || base.contact.phone;
  const linkedin = text.match(/(?:https?:\/\/)?(?:www\.)?linkedin\.com\/in\/[\w-]+/i)?.[0] ?? base.contact.linkedin;
  const github = text.match(/(?:https?:\/\/)?(?:www\.)?github\.com\/[\w-]+/i)?.[0] ?? base.contact.github;
  const portfolio = text.match(/https?:\/\/(?![\w.-]*(?:linkedin|github)\.)[\w.-]+\.[A-Za-z]{2,}[^\s]*/i)?.[0] ?? base.contact.portfolio;
  const headline = findHeadline(header) || base.contact.headline || findHeadlineFromExperience(sections.experience ?? []);

  const summaryLines = sections.summary ?? [];
  const summary = cleanProse(summaryLines.join(' ')) || base.summary;

  const experience = parseExperience(sections.experience ?? []);
  const education = parseEducation(sections.education ?? []);
  const skills = parseSkills(sections.skills ?? []);
  const projects = parseProjects(sections.projects ?? []);
  const highlights = parseHighlights(sections.highlights ?? []);
  const totalExperience = findTotalExperience(summary, experience) || base.totalExperience;

  if (!email) warnings.push({ section: 'contact', message: 'No email address found — add it manually.' });
  if (!phone) warnings.push({ section: 'contact', message: 'No phone number found — add it manually.' });
  if (!experience.length) warnings.push({ section: 'experience', message: 'No work experience entries detected. Check the raw text or add them manually.' });
  if (!education.length) warnings.push({ section: 'education', message: 'No education entry detected.' });
  if (!skills.length) warnings.push({ section: 'skills', message: 'No skills detected.' });

  const parsed = emptyProfile();
  parsed.contact = {
    fullName,
    headline,
    email,
    phone,
    location: base.contact.location || findLocation(header, experience),
    linkedin: stripProtocol(linkedin),
    github: stripProtocol(github),
    portfolio: stripProtocol(portfolio),
  };
  parsed.summary = summary;
  parsed.highlights = highlights;
  parsed.totalExperience = totalExperience;
  parsed.experience = experience;
  parsed.education = education;
  parsed.skills = skills;
  parsed.projects = projects;
  parsed.preferences = base.preferences;

  return { profile: mergeProfile(base, parsed), rawText: text, warnings };
}

/** Parsed values win where present; everything the CV did not mention is preserved. */
export function mergeProfile(base: Profile, parsed: Profile): Profile {
  return {
    ...base,
    updatedAt: new Date().toISOString(),
    contact: { ...base.contact, ...compact(parsed.contact as unknown as Record<string, string>) },
    summary: parsed.summary || base.summary,
    highlights: parsed.highlights.length ? parsed.highlights : base.highlights,
    totalExperience: parsed.totalExperience || base.totalExperience,
    experience: parsed.experience.length ? parsed.experience : base.experience,
    education: parsed.education.length ? parsed.education : base.education,
    skills: parsed.skills.length ? parsed.skills : base.skills,
    projects: parsed.projects.length ? parsed.projects : base.projects,
  };
}

/** RegExp index access is typed as possibly undefined; keep the parser strict without `!` everywhere. */
function group(match: RegExpMatchArray | RegExpExecArray | null, index = 1): string {
  return match?.[index] ?? '';
}

function compact<T extends Record<string, string>>(record: T): Partial<T> {
  return Object.fromEntries(Object.entries(record).filter(([, value]) => value)) as Partial<T>;
}

function splitIntoSections(lines: string[]): { header: string[]; sections: Record<SectionKey, string[]> } {
  const sections: Record<SectionKey, string[]> = {
    header: [], summary: [], experience: [], education: [], skills: [], projects: [], highlights: [], other: [],
  };
  let current: SectionKey = 'header';

  for (const line of lines) {
    const matches = [...line.matchAll(BOUNDARY_RE)];
    const boundaries = matches.filter((match) => {
      const label = group(match);
      const atStart = match.index === 0 || line.slice(0, match.index).trim() === '';
      return atStart || label === label.toUpperCase();
    });

    if (!boundaries.length) {
      sections[current].push(line);
      continue;
    }

    let cursor = 0;
    for (const match of boundaries) {
      const start = match.index ?? 0;
      if (start > cursor) sections[current].push(line.slice(cursor, start).trim());
      current = sectionKey(group(match));
      cursor = start + group(match, 0).length;
    }
    if (cursor < line.length) sections[current].push(line.slice(cursor).trim());
  }

  for (const key of Object.keys(sections) as SectionKey[]) {
    sections[key] = sections[key].map((line) => line.trim()).filter(Boolean);
  }
  return { header: sections.header, sections };
}

function sectionKey(label: string): SectionKey {
  const value = label.toUpperCase();
  if (['SUMMARY', 'PROFILE', 'OBJECTIVE', 'ABOUT'].includes(value)) return 'summary';
  if (['EXPERIENCE', 'WORK EXPERIENCE', 'PROFESSIONAL EXPERIENCE', 'EMPLOYMENT', 'EMPLOYMENT HISTORY'].includes(value)) return 'experience';
  if (value === 'EDUCATION') return 'education';
  if (['SKILLS', 'TECHNICAL SKILLS'].includes(value)) return 'skills';
  if (value === 'PROJECTS') return 'projects';
  if (['KEY ACHIEVEMENTS', 'ACHIEVEMENTS', 'AWARDS', 'CERTIFICATIONS'].includes(value)) return 'highlights';
  return 'other';
}

function findName(header: string[], text: string): string {
  for (const line of header.slice(0, 6)) {
    const cleaned = line
      .replace(/\b(?:Phone|Mobile|Tel|Envelope|Email|E-mail|LINKEDIN|Github|GitHub|Website|Portfolio)\b/gi, ' ')
      .replace(/[^\p{L}\p{M}\s.'-]/gu, ' ')
      .replace(/\s+/g, ' ')
      .trim();
    const words = cleaned.split(' ').filter(Boolean);
    if (words.length >= 2 && words.length <= 5 && words.every((word) => /^\p{L}[\p{L}'.-]*$/u.test(word)) && cleaned.length <= 60) {
      return cleaned;
    }
  }
  // Fallback: first line of the document if it looks like a name.
  const first = text.split(/\r?\n/)[0]?.trim() ?? '';
  return /^[\p{L}][\p{L}\s.'-]{2,60}$/u.test(first) ? first : '';
}

function findHeadline(header: string[]): string {
  for (const line of header.slice(0, 6)) {
    if (line.includes('|') && TITLE_HINT_RE.test(line)) return cleanProse(line);
    if (TITLE_HINT_RE.test(line) && line.length < 100 && !/@|https?:/.test(line)) return cleanProse(line);
  }
  return '';
}

function findHeadlineFromExperience(lines: string[]): string {
  for (const line of lines) {
    if (TITLE_HINT_RE.test(line)) return cleanProse(line.split(/\s{2,}|[–—]/)[0] ?? '');
  }
  return '';
}

function findPhone(text: string): string {
  const preferred = text.split(/\r?\n/).find((line) => /phone|mobile|tel\b|contact/i.test(line)) ?? text;
  for (const candidate of [preferred, text]) {
    const match = candidate.match(/\+?\d[\d\s().-]{7,18}\d/);
    if (match) {
      const value = group(match, 0);
      const digits = value.replace(/\D/g, '');
      if (digits.length >= 10 && digits.length <= 15) return value.replace(/\s+/g, ' ').trim();
    }
  }
  return '';
}

function findLocation(header: string[], experience: Experience[]): string {
  for (const line of header.slice(0, 6)) {
    const match = line.match(/\b([A-Z][a-z]+(?:\s+[A-Z][a-z]+)*,\s*[A-Z][a-z]+)\b/);
    const found = group(match);
    if (found && !/university|college|engineer/i.test(found)) return found;
  }
  return experience.find((entry) => entry.location)?.location ?? '';
}

function cleanProse(value: string): string {
  return value.replace(LINK_ARTIFACT_RE, ' ').replace(/\s+/g, ' ').trim();
}

function stripProtocol(url: string): string {
  return url.replace(/^https?:\/\//i, '').replace(/^www\./i, '').replace(/[.,;)]+$/, '');
}

interface DateInfo {
  raw: string;
  start: string;
  end: string;
  current: boolean;
  index: number;
}

function findDateRange(line: string): DateInfo | null {
  const match = DATE_RANGE_RE.exec(line);
  if (!match) return null;
  return {
    raw: group(match, 0),
    start: toYearMonth(group(match)),
    end: /present|current|now/i.test(group(match, 2)) ? '' : toYearMonth(group(match, 2)),
    current: /present|current|now/i.test(group(match, 2)),
    index: match.index,
  };
}

function toYearMonth(value: string): string {
  const monthName = value.match(new RegExp(`(${MONTHS})`, 'i'))?.[1];
  const year = value.match(/\d{4}/)?.[0] ?? '';
  if (monthName && year) {
    const month = new Date(`${monthName} 1, 2000`).getMonth() + 1;
    return `${year}-${String(month).padStart(2, '0')}`;
  }
  return value.replace(/\//g, '-');
}

function splitCompanyLocation(line: string): { company: string; location: string } {
  // Split before collapsing whitespace — CV text often uses columns aligned with spaces.
  const parts = line.split(/\s{2,}|\s*[|•]\s*/).map((part) => cleanProse(part)).filter(Boolean);
  if (parts.length >= 2) return { company: parts[0] ?? '', location: parts.slice(1).join(', ') };
  const cleaned = cleanProse(line);
  const comma = cleaned.match(/^(.{2,60}?),\s*([A-Z][A-Za-z\s,]+)$/);
  if (comma) return { company: group(comma), location: group(comma, 2) };
  return { company: cleaned, location: '' };
}

function splitTitleCompany(before: string): { title: string; company: string } {
  const cleaned = cleanProse(before);
  const parts = cleaned.split(/\s*[|—–]\s*|\s+at\s+/i).map((part) => part.trim()).filter(Boolean);
  if (parts.length >= 2) {
    const titleIndex = parts.findIndex((part) => TITLE_HINT_RE.test(part));
    if (titleIndex >= 0) {
      const title = parts[titleIndex] ?? '';
      const company = parts.find((part, index) => index !== titleIndex && !TITLE_HINT_RE.test(part)) ?? '';
      return { title, company };
    }
    return { title: parts[0] ?? '', company: parts[1] ?? '' };
  }
  return { title: cleaned, company: '' };
}

function parseExperience(lines: string[]): Experience[] {
  const entries: Experience[] = [];
  let current: Experience | null = null;
  let pendingTitle = '';

  for (const raw of lines) {
    const date = findDateRange(raw);
    if (date) {
      const before = raw.slice(0, date.index);
      const after = raw.slice(date.index + date.raw.length);
      const { title, company } = splitTitleCompany(before);
      current = {
        id: newId(),
        title: title || pendingTitle,
        company,
        location: '',
        startDate: date.start,
        endDate: date.end,
        current: date.current,
        description: '',
      };
      pendingTitle = '';
      if (after.trim()) {
        const meta = splitCompanyLocation(after);
        if (!current.company) current.company = meta.company;
        if (!current.location) current.location = meta.location;
      }
      entries.push(current);
      continue;
    }

    const isBullet = /^[•●▪◦*-]\s+/.test(raw);
    const text = raw.replace(/^[•●▪◦*-]\s+/, '').trim();
    if (!text) continue;

    if (isBullet) {
      if (current) current.description += `${current.description ? '\n' : ''}${text}`;
      continue;
    }

    if (!current) {
      if (text.length < 100 && TITLE_HINT_RE.test(text)) pendingTitle = cleanProse(text);
      continue;
    }

    if (text.length < 90 && (!current.company || !current.location)) {
      const meta = splitCompanyLocation(text);
      if (!current.company) current.company = meta.company;
      if (!current.location && meta.location) current.location = meta.location;
    } else if (!current.title && TITLE_HINT_RE.test(text)) {
      current.title = cleanProse(text);
    } else {
      current.description += `${current.description ? '\n' : ''}${text}`;
    }
  }

  return entries.map((entry) => ({ ...entry, title: entry.title || 'Role not detected' }));
}

function parseEducation(lines: string[]): Education[] {
  const entries: Education[] = [];
  let current: Education | null = null;
  const degreeRe = /\b(B\.?\s?Tech|B\.?\s?Sc|M\.?\s?Tech|M\.?\s?Sc|BCA|MCA|MBA|BE|B\.?E|PhD|Bachelor'?s?|Master'?s?|Associate|Diploma)\b/i;

  for (const raw of lines) {
    const text = raw.replace(/^[•●▪◦*-]\s+/, '').trim();
    if (!text) continue;

    const dateMatch = SINGLE_DATE_RE.exec(text);
    if (degreeRe.test(text) && (!current || current.degree)) {
      current = {
        id: newId(),
        degree: cleanProse(dateMatch ? text.slice(0, dateMatch.index) : text),
        school: '', location: '', startDate: '', endDate: '', details: '',
      };
      entries.push(current);
      if (dateMatch) {
        const range = findDateRange(text);
        current.startDate = range?.start ?? toYearMonth(group(dateMatch));
        current.endDate = range?.end ?? '';
      }
      continue;
    }

    if (!current) continue;

    if (dateMatch && !current.startDate) {
      const range = findDateRange(text);
      current.startDate = range?.start ?? toYearMonth(group(dateMatch));
      current.endDate = range?.end ?? '';
      continue;
    }

    if (SCHOOL_HINT_RE.test(text) && !current.school) {
      const meta = splitCompanyLocation(text);
      current.school = meta.company;
      current.location = meta.location;
      continue;
    }

    if (/\b(CGPA|GPA|Grade|Honors|Merit)\b/i.test(text)) {
      current.details = [current.details, cleanProse(text)].filter(Boolean).join('\n');
    }
  }

  return entries;
}

function parseSkills(lines: string[]): string[] {
  const skills: string[] = [];
  const seen = new Set<string>();
  for (const line of lines) {
    const cleaned = line.replace(LINK_ARTIFACT_RE, ' ');
    const tokens = cleaned.split(/[,;|•]|\s{2,}/).map((token) => token.trim()).filter(Boolean);
    for (const token of tokens) {
      const value = token.replace(/\s+/g, ' ').trim();
      const key = value.toLowerCase();
      if (value.length < 2 || value.length > 60 || CATEGORY_LABELS.has(key)) continue;
      if (/^https?:|^\d+$/.test(value) || seen.has(key)) continue;
      seen.add(key);
      skills.push(value);
    }
  }
  return skills;
}

function parseProjects(lines: string[]): Project[] {
  const projects: Project[] = [];
  let current: Project | null = null;

  for (const raw of lines) {
    const isBullet = /^[•●▪◦*-]\s+/.test(raw);
    const text = raw.replace(/^[•●▪◦*-]\s+/, '').trim();
    if (!text) continue;

    if (isBullet && current) {
      current.description += `${current.description ? '\n' : ''}${text}`;
      continue;
    }

    const techLine = /,/.test(text) && /\b(Spring|React|Java|Python|TypeScript|Node|Docker|PostgreSQL|MySQL|MongoDB|Redis|Docker|AWS|WebSocket|FastAPI|LangChain|GraphQL)\b/i.test(text);
    if (techLine && current && !current.technologies) {
      current.technologies = cleanProse(text);
      continue;
    }

    if (!current || current.description) {
      current = {
        id: newId(),
        name: cleanProse(text).replace(/\s{2,}.*$/, ''),
        description: '',
        technologies: '',
        link: text.match(/https?:\/\/\S+/)?.[0] ?? '',
      };
      projects.push(current);
    }
  }

  return projects;
}

function parseHighlights(lines: string[]): string[] {
  const highlights: string[] = [];
  let pending = '';
  for (const raw of lines) {
    const text = cleanProse(raw.replace(/^[•●▪◦*-]\s+/, ''));
    if (!text || /^https?:/.test(text)) continue;
    if (text.length < 35) {
      pending = pending ? `${pending} — ${text}` : text;
      continue;
    }
    highlights.push(pending ? `${pending}: ${text}` : text);
    pending = '';
  }
  if (pending) highlights.push(pending);
  return highlights;
}

function findTotalExperience(summary: string, experience: Experience[]): string {
  const explicit = summary.match(/(\d{1,2})\+?\s*(?:years?|yrs?)/i);
  if (explicit) {
    const count = Number(group(explicit));
    return `${count}+ ${count === 1 ? 'year' : 'years'}`;
  }
  const years = experience
    .flatMap((entry) => [Number(entry.startDate.slice(0, 4)), Number((entry.endDate || new Date().toISOString().slice(0, 7)).slice(0, 4))])
    .filter((year) => Number.isFinite(year) && year > 1980);
  if (!years.length) return '';
  const span = Math.max(...years) - Math.min(...years);
  return `${Math.max(1, span)}+ ${span <= 1 ? 'year' : 'years'}`;
}
