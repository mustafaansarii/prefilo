/** Core data model. Keep this file dependency-free so it can be shared by every entrypoint. */

export interface Contact {
  fullName: string;
  headline: string;
  email: string;
  phone: string;
  location: string;
  linkedin: string;
  github: string;
  portfolio: string;
}

export interface Experience {
  id: string;
  company: string;
  title: string;
  location: string;
  startDate: string;
  endDate: string;
  current: boolean;
  description: string;
}

export interface Education {
  id: string;
  degree: string;
  school: string;
  location: string;
  startDate: string;
  endDate: string;
  details: string;
}

export interface Project {
  id: string;
  name: string;
  description: string;
  technologies: string;
  link: string;
}

export interface Preferences {
  noticePeriod: string;
  expectedSalary: string;
  currentSalary: string;
  workAuthorization: string;
  /** Separate from authorization: authorized today can still need sponsorship later. */
  requiresSponsorship: '' | 'yes' | 'no';
  relocation: '' | 'yes' | 'no' | 'open';
  onsite: '' | 'yes' | 'no' | 'open';
  travel: '' | 'yes' | 'no' | 'open';
  currentlyAttendingCollege: '' | 'yes' | 'no';
}

export interface Profile {
  version: number;
  updatedAt: string;
  contact: Contact;
  summary: string;
  /** Factual achievements and distinctions; used later for grounded AI answers. */
  highlights: string[];
  totalExperience: string;
  experience: Experience[];
  education: Education[];
  skills: string[];
  projects: Project[];
  preferences: Preferences;
}

export interface ResumeRecord {
  id: string;
  label: string;
  fileName: string;
  fileSize: number;
  mimeType: string;
  createdAt: string;
  /** Plain text extracted from the CV, kept for parsing/debugging. */
  text: string;
  /** Structured JSON produced from this CV (AI when enabled, otherwise local parsing). */
  profile: Profile;
  /** Exact JSON text that was produced, kept so it can be downloaded or re-imported. */
  parsedJson?: string;
  parser?: 'ai' | 'local';
  parsedAt?: string;
  /** Original file bytes, stored locally for the future upload step. */
  file: Blob;
}

/** A locally remembered answer to an application question, reused on later forms. */
export interface AnswerRecord {
  id: string;
  /** Normalized question text, used to find the same question on another form. */
  question: string;
  label: string;
  answer: string;
  kind: string;
  source: 'profile' | 'ai' | 'manual';
  uses: number;
  createdAt: string;
  updatedAt: string;
}

export interface Settings {
  key: 'main';
  selectedResumeId: string | null;
  /** AI is opt-in for custom application questions and the assistant. */
  aiEnabled: boolean;
  /** 'openai-compatible' means "configured": the wire format is chosen from the endpoint. */
  aiProvider: 'none' | 'openai-compatible';
  aiEndpoint: string;
  aiModel: string;
  /** Stored only in this browser profile; sent directly to the configured endpoint. */
  aiApiKey: string;
  /** Preset in use (see services/providers.ts); 'custom' for a hand-entered endpoint. */
  aiProviderId: string;
  /** Keys and models of the providers not in use, kept so switching back restores them. */
  aiSavedKeys: Record<string, string>;
  aiSavedModels: Record<string, string>;
  /** Endpoint typed for the custom provider, kept while a preset is selected. */
  aiCustomEndpoint: string;
  /** Separate opt-in: CV text is a larger disclosure than a profile, so it needs its own switch. */
  aiParseCv: boolean;
  /** User-written guidance for ordinary fields. It cannot relax the safety rules. */
  aiInstructions: string;
  /** Fill detected job application forms when they load, without a button press. */
  autoFill: boolean;
  /** Hostnames where the user turned automatic filling off. Manual fill still works there. */
  autoFillBlockedSites: string[];
  /** Opt-in: ask GitHub for the latest release when the dashboard opens. */
  checkForUpdates: boolean;
  /** Result of the last update check, cached so GitHub is not asked on every visit. */
  updateInfo: UpdateInfo | null;
  /** Hard guarantee: the extension never presses a final submit button. */
  manualSubmissionOnly: true;
}

export interface UpdateInfo {
  checkedAt: string;
  latest: string;
  url: string;
}

export interface ParseWarning {
  section: string;
  message: string;
}

export interface ParseResult {
  profile: Profile;
  rawText: string;
  warnings: ParseWarning[];
}

/** 'saved' and 'filling' are legacy values; new records start as 'ready-to-submit'. */
export type ApplicationStatus =
  | 'saved'
  | 'filling'
  | 'ready-to-submit'
  | 'applied'
  | 'interview'
  | 'rejected'
  | 'offer';

export type AnswerSource = 'profile' | 'ai' | 'remembered' | 'manual';

export interface ApplicationFieldRecord {
  label: string;
  question: string;
  answer: string;
  kind: string;
  source: AnswerSource;
}

/** Snapshot of the page and fill result that produced an application record. */
export interface ApplicationContext {
  pageTitle: string;
  jobTitle: string;
  company: string;
  jobDescription: string;
  url: string;
  filledAt: string;
  counts: { filled: number; missing: number; uncertain: number; skipped: number };
  checksSummary: string;
  frames: number;
}

export interface ApplicationRecord {
  id: string;
  company: string;
  position: string;
  jobUrl: string;
  createdAt: string;
  updatedAt: string;
  submittedAt: string | null;
  resumeId: string | null;
  status: ApplicationStatus;
  notes: string;
  /** AI-drafted cover letter the user chose to keep with this application. */
  coverLetter: string;
  /** Local copy of the job description, used as AI context on later forms. */
  jobDescription: string;
  /** Every answer filled on this application, kept for reuse. */
  fields: ApplicationFieldRecord[];
  /** Page/job snapshot used as context on later applications. */
  context: ApplicationContext;
}

export const PROFILE_VERSION = 1;

export function emptyProfile(): Profile {
  return {
    version: PROFILE_VERSION,
    updatedAt: new Date().toISOString(),
    contact: {
      fullName: '',
      headline: '',
      email: '',
      phone: '',
      location: '',
      linkedin: '',
      github: '',
      portfolio: '',
    },
    summary: '',
    highlights: [],
    totalExperience: '',
    experience: [],
    education: [],
    skills: [],
    projects: [],
    preferences: {
      noticePeriod: '',
      expectedSalary: '',
      currentSalary: '',
      workAuthorization: '',
      requiresSponsorship: '',
      relocation: '',
      onsite: '',
      travel: '',
      currentlyAttendingCollege: '',
    },
  };
}

export function newId(): string {
  return globalThis.crypto?.randomUUID?.() ?? `id-${Date.now()}-${Math.random().toString(36).slice(2)}`;
}
