import { openDB, type DBSchema, type IDBPDatabase } from 'idb';
import { GROQ_ENDPOINT, GROQ_MODEL } from '../services/ai';
import { normalizeQuestion } from '../services/answer-history';
import { applyApplicationPatch, buildApplicationRecord } from '../services/application-history';
import { applyPolicy, loadPolicy } from '../services/policy';
import { CUSTOM_PROVIDER, providerForEndpoint } from '../services/providers';
import type { FillReport } from '../types/form';
import {
  PROFILE_VERSION,
  emptyProfile,
  newId,
  type AnswerRecord,
  type ApplicationContext,
  type ApplicationRecord,
  type ApplicationStatus,
  type Profile,
  type ResumeRecord,
  type Settings,
} from '../types/profile';

interface AppDB extends DBSchema {
  profile: { key: string; value: { key: string; data: Profile } };
  resumes: { key: string; value: ResumeRecord; indexes: { 'by-createdAt': string } };
  settings: { key: string; value: Settings };
  applications: { key: string; value: ApplicationRecord };
  answers: { key: string; value: AnswerRecord; indexes: { 'by-question': string; 'by-updatedAt': string } };
}

// Kept from the project's earlier name so existing local data is not lost.
const DB_NAME = 'job-application-assistant';
const DB_VERSION = 2;
const MAIN_KEY = 'main';

let dbPromise: Promise<IDBPDatabase<AppDB>> | null = null;

function db() {
  if (!dbPromise) {
    dbPromise = openDB<AppDB>(DB_NAME, DB_VERSION, {
      upgrade(database) {
        if (!database.objectStoreNames.contains('profile')) database.createObjectStore('profile', { keyPath: 'key' });
        if (!database.objectStoreNames.contains('resumes')) {
          const store = database.createObjectStore('resumes', { keyPath: 'id' });
          store.createIndex('by-createdAt', 'createdAt');
        }
        if (!database.objectStoreNames.contains('settings')) database.createObjectStore('settings', { keyPath: 'key' });
        if (!database.objectStoreNames.contains('applications')) database.createObjectStore('applications', { keyPath: 'id' });
        if (!database.objectStoreNames.contains('answers')) {
          const store = database.createObjectStore('answers', { keyPath: 'id' });
          store.createIndex('by-question', 'question');
          store.createIndex('by-updatedAt', 'updatedAt');
        }
      },
    });
  }
  return dbPromise;
}

export function defaultSettings(): Settings {
  return {
    key: MAIN_KEY,
    selectedResumeId: null,
    aiEnabled: false,
    aiProvider: 'none',
    aiEndpoint: GROQ_ENDPOINT,
    aiModel: GROQ_MODEL,
    aiApiKey: '',
    aiProviderId: 'groq',
    aiSavedKeys: {},
    aiSavedModels: {},
    aiCustomEndpoint: '',
    aiParseCv: false,
    aiInstructions: '',
    autoFill: true,
    autoFillBlockedSites: [],
    checkForUpdates: false,
    updateInfo: null,
    manualSubmissionOnly: true,
  };
}

/** Fill in fields added in later versions so an old local profile never crashes the UI. */
function normalizeProfile(value: Partial<Profile> | undefined): Profile {
  const base = emptyProfile();
  if (!value) return base;
  return {
    ...base,
    ...value,
    version: PROFILE_VERSION,
    contact: { ...base.contact, ...value.contact },
    preferences: { ...base.preferences, ...value.preferences },
    experience: value.experience ?? base.experience,
    education: value.education ?? base.education,
    skills: value.skills ?? base.skills,
    projects: value.projects ?? base.projects,
    highlights: value.highlights ?? base.highlights,
  };
}

export async function loadProfile(): Promise<Profile> {
  const record = await (await db()).get('profile', MAIN_KEY);
  return normalizeProfile(record?.data);
}

export async function saveProfile(profile: Profile): Promise<Profile> {
  const next = { ...profile, version: PROFILE_VERSION, updatedAt: new Date().toISOString() };
  await (await db()).put('profile', { key: MAIN_KEY, data: next });
  return next;
}

export async function hasProfile(): Promise<boolean> {
  return Boolean(await (await db()).get('profile', MAIN_KEY));
}

export async function listResumes(): Promise<ResumeRecord[]> {
  const all = await (await db()).getAll('resumes');
  return all.sort((a, b) => b.createdAt.localeCompare(a.createdAt));
}

export async function getResume(id: string): Promise<ResumeRecord | undefined> {
  return (await db()).get('resumes', id);
}

export async function addResume(record: ResumeRecord): Promise<void> {
  const database = await db();
  await database.put('resumes', record);
  const settings = await getSettings();
  if (!settings.selectedResumeId) await updateSettings({ selectedResumeId: record.id });
}

/** Replace only the parsed JSON snapshot; the original file bytes are untouched. */
export async function updateResumeParsed(id: string, profile: Profile, parsedJson: string): Promise<ResumeRecord | undefined> {
  const database = await db();
  const existing = await database.get('resumes', id);
  if (!existing) return undefined;
  const updated: ResumeRecord = {
    ...existing,
    profile,
    parsedJson,
    parser: 'ai',
    parsedAt: new Date().toISOString(),
  };
  await database.put('resumes', updated);
  return updated;
}

export async function deleteResume(id: string): Promise<void> {
  const database = await db();
  await database.delete('resumes', id);
  const settings = await getSettings();
  if (settings.selectedResumeId === id) {
    const remaining = await listResumes();
    await updateSettings({ selectedResumeId: remaining[0]?.id ?? null });
  }
}

/** The user's own saved settings, before any enterprise policy is applied. */
async function storedSettings(): Promise<Settings> {
  const stored = await (await db()).get('settings', MAIN_KEY);
  const merged = { ...defaultSettings(), ...stored };
  // Settings saved before provider presets existed only have an endpoint.
  const legacy = stored && stored.aiProviderId === undefined;
  const aiProviderId = legacy ? providerForEndpoint(merged.aiEndpoint) : merged.aiProviderId;
  return {
    ...merged,
    aiProviderId,
    aiCustomEndpoint: legacy && aiProviderId === CUSTOM_PROVIDER ? merged.aiEndpoint : merged.aiCustomEndpoint,
    aiSavedKeys: merged.aiSavedKeys && typeof merged.aiSavedKeys === 'object' ? merged.aiSavedKeys : {},
    aiSavedModels: merged.aiSavedModels && typeof merged.aiSavedModels === 'object' ? merged.aiSavedModels : {},
    autoFillBlockedSites: Array.isArray(merged.autoFillBlockedSites) ? merged.autoFillBlockedSites : [],
  };
}

/** Effective settings: user choices narrowed by managed (enterprise) policy. */
export async function getSettings(): Promise<Settings> {
  const [settings, policy] = await Promise.all([storedSettings(), loadPolicy()]);
  return applyPolicy(settings, policy);
}

export async function updateSettings(patch: Partial<Settings>): Promise<Settings> {
  // Persist the user's raw choice; policy is re-applied on every read, so a
  // removed policy restores the user's own settings.
  const next: Settings = { ...(await storedSettings()), ...patch, key: MAIN_KEY, manualSubmissionOnly: true };
  await (await db()).put('settings', next);
  return applyPolicy(next, await loadPolicy());
}

export async function listAnswers(): Promise<AnswerRecord[]> {
  const all = await (await db()).getAll('answers');
  return all.sort((a, b) => b.uses - a.uses || b.updatedAt.localeCompare(a.updatedAt));
}

export async function rememberAnswer(
  input: Omit<AnswerRecord, 'id' | 'question' | 'uses' | 'createdAt' | 'updatedAt'>,
): Promise<void> {
  const question = normalizeQuestion(input.label);
  const answer = input.answer.trim();
  if (!question || !answer || answer.length > 1000) return;
  const database = await db();
  const now = new Date().toISOString();
  const existing = await database.getAllFromIndex('answers', 'by-question', question);
  const matching = existing.find((item) => item.answer.trim() === answer);

  if (matching) {
    await database.put('answers', { ...matching, answer, kind: input.kind, source: input.source, uses: matching.uses + 1, updatedAt: now });
  } else {
    await database.put('answers', {
      id: newId(), question, label: input.label, answer, kind: input.kind, source: input.source,
      uses: 1, createdAt: now, updatedAt: now,
    });
  }

  // All remembered answers are kept: old applications are the memory that makes
  // later forms faster. Users can clear them explicitly in Privacy.
}

export async function clearAnswers(): Promise<void> {
  await (await db()).clear('answers');
}

function emptyApplicationContext(value: Partial<ApplicationContext> = {}): ApplicationContext {
  return {
    pageTitle: value.pageTitle ?? '',
    jobTitle: value.jobTitle ?? '',
    company: value.company ?? '',
    jobDescription: value.jobDescription ?? '',
    url: value.url ?? '',
    filledAt: value.filledAt ?? '',
    counts: {
      filled: value.counts?.filled ?? 0,
      missing: value.counts?.missing ?? 0,
      uncertain: value.counts?.uncertain ?? 0,
      skipped: value.counts?.skipped ?? 0,
    },
    checksSummary: value.checksSummary ?? '',
    frames: value.frames ?? 1,
  };
}

function normalizeApplication(value: ApplicationRecord): ApplicationRecord {
  return {
    ...value,
    updatedAt: value.updatedAt ?? value.createdAt,
    submittedAt: value.submittedAt ?? null,
    resumeId: value.resumeId ?? null,
    status: value.status ?? 'ready-to-submit',
    notes: value.notes ?? '',
    coverLetter: value.coverLetter ?? '',
    jobDescription: value.jobDescription ?? '',
    fields: Array.isArray(value.fields) ? value.fields : [],
    context: emptyApplicationContext(value.context),
  };
}

export async function listApplications(): Promise<ApplicationRecord[]> {
  const all = await (await db()).getAll('applications');
  return all.map(normalizeApplication).sort((a, b) => b.updatedAt.localeCompare(a.updatedAt));
}

/** Tracker edits made by the user: status, notes and a kept cover letter. */
export async function updateApplication(
  id: string,
  patch: Partial<Pick<ApplicationRecord, 'status' | 'notes' | 'coverLetter'>>,
): Promise<ApplicationRecord | undefined> {
  const database = await db();
  const existing = await database.get('applications', id);
  if (!existing) return undefined;
  const updated = applyApplicationPatch(normalizeApplication(existing), patch);
  await database.put('applications', updated);
  return updated;
}

export async function deleteApplication(id: string): Promise<void> {
  await (await db()).delete('applications', id);
}

export async function clearApplications(): Promise<void> {
  await (await db()).clear('applications');
}

/** Saves the full filled form so its answers become context for future applications. */
export async function rememberApplication(input: {
  report: FillReport;
  resumeId?: string | null;
  status?: ApplicationStatus;
  submittedAt?: string | null;
  notes?: string;
}): Promise<ApplicationRecord> {
  const database = await db();
  const existing = (await database.getAll('applications')).find((item) => item.jobUrl === input.report.url);
  const record = buildApplicationRecord(input.report, existing ? normalizeApplication(existing) : undefined, input.resumeId);
  if (input.status) record.status = input.status;
  if (input.submittedAt !== undefined) record.submittedAt = input.submittedAt;
  if (input.notes !== undefined) record.notes = input.notes;
  await database.put('applications', record);

  for (const field of record.fields) {
    await rememberAnswer({
      label: field.label,
      answer: field.answer,
      kind: field.kind,
      source: field.source === 'remembered' || field.source === 'manual' ? 'manual' : field.source,
    });
  }

  // No silent pruning: the full application history is kept until the user
  // deletes an entry or clears history from the Privacy tab.
  return record;
}

/** Wipe everything on this device. Intentionally does not restore the sample profile. */
export async function resetAll(): Promise<void> {
  const database = await db();
  await Promise.all([
    database.clear('profile'),
    database.clear('resumes'),
    database.clear('settings'),
    database.clear('applications'),
    database.clear('answers'),
  ]);
}

export async function exportProfileJson(): Promise<string> {
  const [profile, answers, applications] = await Promise.all([loadProfile(), listAnswers(), listApplications()]);
  return JSON.stringify({ exportedAt: new Date().toISOString(), profile, answers, applications }, null, 2);
}

export async function importProfileJson(json: string): Promise<Profile> {
  const parsed = JSON.parse(json) as {
    profile?: Partial<Profile>;
    answers?: AnswerRecord[];
    applications?: ApplicationRecord[];
  } | Partial<Profile>;
  const candidate = 'profile' in parsed && parsed.profile ? parsed.profile : parsed as Partial<Profile>;
  if (!candidate || typeof candidate !== 'object' || !candidate.contact) {
    throw new Error('This file does not contain a valid profile.');
  }
  const saved = await saveProfile(normalizeProfile(candidate));
  const answers = 'answers' in parsed && Array.isArray(parsed.answers) ? parsed.answers : [];
  for (const answer of answers) {
    if (!answer?.label || !answer?.answer) continue;
    const source = answer.source === 'ai' || answer.source === 'profile' ? answer.source : 'manual';
    await rememberAnswer({ label: answer.label, answer: answer.answer, kind: answer.kind ?? 'text', source });
  }
  const applications = 'applications' in parsed && Array.isArray(parsed.applications) ? parsed.applications : [];
  if (applications.length) {
    const database = await db();
    await Promise.all(applications
      .filter((item) => item?.jobUrl && Array.isArray(item.fields))
      .map((item) => database.put('applications', normalizeApplication(item))));
  }
  return saved;
}

export function makeResumeId(): string {
  return newId();
}
