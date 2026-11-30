import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  applicationsToCsv, applyApplicationPatch, buildApplicationRecord, statusLabel,
} from '../services/application-history';
import { shouldKeepWatching } from '../services/auto-fill';
import { cleanLetter, coverLetterPrompt, draftCoverLetter } from '../services/cover-letter';
import { autoFillBlockedOn, setSiteBlocked, siteHost } from '../services/site-rules';
import { compareVersions, fetchLatestRelease, isFresh, isNewer } from '../services/update-check';
import { seedProfile } from '../data/seed-profile';
import type { ApplicationRecord, Settings } from '../types/profile';

const settings: Settings = {
  key: 'main', selectedResumeId: null, aiEnabled: true, aiProvider: 'openai-compatible',
  aiEndpoint: 'https://example.test/v1/chat/completions', aiModel: 'm', aiApiKey: 'k',
  aiParseCv: false, aiInstructions: '', autoFill: true, aiProviderId: 'custom', aiSavedKeys: {}, aiSavedModels: {}, aiCustomEndpoint: '', autoFillBlockedSites: [], checkForUpdates: false,
  updateInfo: null, manualSubmissionOnly: true,
};

const application: ApplicationRecord = {
  id: 'a1', company: 'NewCo', position: 'Backend Engineer', jobUrl: 'https://newco.example/jobs/1',
  createdAt: '2026-11-01T10:00:00.000Z', updatedAt: '2026-11-01T10:00:00.000Z', submittedAt: null,
  resumeId: null, status: 'ready-to-submit', notes: '', coverLetter: '',
  jobDescription: 'Build order APIs in Python.', fields: [],
  context: {
    pageTitle: '', jobTitle: '', company: '', jobDescription: '', url: '', filledAt: '',
    counts: { filled: 0, missing: 0, uncertain: 0, skipped: 0 }, checksSummary: '', frames: 1,
  },
};

afterEach(() => vi.unstubAllGlobals());

describe('application tracker', () => {
  it('records the applied date the first time the user marks an application as applied', () => {
    const applied = applyApplicationPatch(application, { status: 'applied' }, '2026-11-05T09:00:00.000Z');
    expect(applied.status).toBe('applied');
    expect(applied.submittedAt).toBe('2026-11-05T09:00:00.000Z');

    const interview = applyApplicationPatch(applied, { status: 'interview' }, '2026-11-20T09:00:00.000Z');
    expect(interview.submittedAt).toBe('2026-11-05T09:00:00.000Z');

    expect(applyApplicationPatch(interview, { status: 'ready-to-submit' }).submittedAt).toBeNull();
  });

  it('keeps status, notes and cover letter when the same form is filled again', () => {
    const tracked = applyApplicationPatch(application, { status: 'interview', notes: 'Call on Friday', coverLetter: 'Dear Hiring Manager,' });
    const refilled = buildApplicationRecord({
      url: application.jobUrl, title: 'Backend Engineer', at: '2026-11-21T00:00:00.000Z', fields: [],
      counts: { filled: 0, missing: 0, uncertain: 0, skipped: 0 }, checks: { ready: true, issues: [], summary: '' },
    }, tracked);
    expect(refilled.status).toBe('interview');
    expect(refilled.notes).toBe('Call on Friday');
    expect(refilled.coverLetter).toBe('Dear Hiring Manager,');
    expect(refilled.submittedAt).toBe(tracked.submittedAt);
  });

  it('labels legacy statuses as the first stage', () => {
    expect(statusLabel('saved')).toBe('Filled');
    expect(statusLabel('offer')).toBe('Offer');
  });

  it('exports a CSV that quotes values and neutralises spreadsheet formulas', () => {
    const csv = applicationsToCsv([
      { ...application, company: '=HYPERLINK("http://evil")', notes: 'Line one\nsaid "hi", twice', status: 'applied', submittedAt: '2026-11-05T09:00:00.000Z' },
    ]);
    const [header, row] = csv.split('\r\n');
    expect(header).toBe('"Company","Position","Status","Applied on","Filled on","URL","Notes"');
    expect(row).toContain('"\'=HYPERLINK(""http://evil"")"');
    expect(row).toContain('"Applied","2026-11-05","2026-11-01"');
    expect(row).toContain('"Line one said ""hi"", twice"');
  });
});

describe('per-site auto-fill switch', () => {
  it('matches the exact hostname only', () => {
    const blocked = { autoFillBlockedSites: ['jobs.example.com'] };
    expect(autoFillBlockedOn('https://jobs.example.com/apply/1', blocked)).toBe(true);
    expect(autoFillBlockedOn('https://JOBS.example.com:8443/x', blocked)).toBe(true);
    expect(autoFillBlockedOn('https://example.com/apply', blocked)).toBe(false);
    expect(autoFillBlockedOn('chrome://extensions', blocked)).toBe(false);
  });

  it('adds and removes sites without duplicates', () => {
    const added = setSiteBlocked(['b.com'], 'A.com', true);
    expect(added).toEqual(['a.com', 'b.com']);
    expect(setSiteBlocked(added, 'a.com', true)).toEqual(['a.com', 'b.com']);
    expect(setSiteBlocked(added, 'a.com', false)).toEqual(['b.com']);
  });

  it('has no site for pages that cannot be filled', () => {
    expect(siteHost('about:blank')).toBeNull();
    expect(siteHost('not a url')).toBeNull();
    expect(siteHost('http://localhost:8000/test-form.html')).toBe('localhost');
  });
});

describe('page watcher', () => {
  it('stops watching pages that never look like a job application', () => {
    expect(shouldKeepWatching(false, 3, 24)).toBe(true);
    expect(shouldKeepWatching(false, 24, 24)).toBe(false);
  });

  it('keeps watching a recognised application for later wizard steps', () => {
    expect(shouldKeepWatching(true, 500, 24)).toBe(true);
  });
});

describe('update check', () => {
  it('compares versions numerically', () => {
    expect(compareVersions('1.10.0', '1.9.3')).toBeGreaterThan(0);
    expect(compareVersions('v1.1.0', '1.1.0')).toBe(0);
    expect(compareVersions('1.0.0', '1.0.1')).toBeLessThan(0);
    expect(isNewer({ checkedAt: '', latest: '1.2.0', url: '' }, '1.1.0')).toBe(true);
    expect(isNewer({ checkedAt: '', latest: '1.1.0', url: '' }, '1.1.0')).toBe(false);
    expect(isNewer(null, '1.1.0')).toBe(false);
  });

  it('reuses a recent result instead of asking again', () => {
    const now = Date.parse('2026-11-30T12:00:00.000Z');
    expect(isFresh({ checkedAt: '2026-11-30T06:00:00.000Z', latest: '1.0.0', url: '' }, now)).toBe(true);
    expect(isFresh({ checkedAt: '2026-11-29T06:00:00.000Z', latest: '1.0.0', url: '' }, now)).toBe(false);
    expect(isFresh(null, now)).toBe(false);
  });

  it('reads the latest release and sends no credentials', async () => {
    const fetchMock = vi.fn().mockResolvedValue({
      ok: true, status: 200,
      json: async () => ({ tag_name: 'v1.2.0', html_url: 'https://github.com/mustafaansarii/prefilo/releases/tag/v1.2.0' }),
    });
    vi.stubGlobal('fetch', fetchMock);
    const info = await fetchLatestRelease();
    expect(info.latest).toBe('1.2.0');
    expect(info.url).toContain('/releases/tag/v1.2.0');
    const [url, init] = fetchMock.mock.calls[0]!;
    expect(url).toBe('https://api.github.com/repos/mustafaansarii/prefilo/releases/latest');
    expect(init.credentials).toBe('omit');
    expect(init.body).toBeUndefined();
  });

  it('rejects an unexpected response', async () => {
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue({ ok: true, status: 200, json: async () => ({ tag_name: 'nightly', html_url: 'https://evil.example/x' }) }));
    await expect(fetchLatestRelease()).rejects.toThrow(/release version/);
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue({ ok: false, status: 403, json: async () => ({}) }));
    await expect(fetchLatestRelease()).rejects.toThrow(/403/);
  });
});

describe('cover letter draft', () => {
  it('builds the prompt from the job and the profile, without salary or preferences', () => {
    const profile = { ...seedProfile(), preferences: { ...seedProfile().preferences, expectedSalary: '987654' } };
    const prompt = coverLetterPrompt(profile, application, settings);
    expect(prompt).toContain('Backend Engineer');
    expect(prompt).toContain('Build order APIs in Python.');
    expect(prompt).toContain(profile.contact.fullName);
    expect(prompt).toContain('Never invent employers');
    expect(prompt).not.toContain('987654');
    expect(prompt).not.toContain('CV TEXT:\n');
  });

  it('returns the cleaned letter from the provider', async () => {
    const fetchMock = vi.fn().mockResolvedValue({
      ok: true, status: 200,
      json: async () => ({ choices: [{ message: { content: '```text\nDear Hiring Manager,\n\nI am **excited**.\n\nSincerely,\nAlex Morgan\n```' } }] }),
    });
    vi.stubGlobal('fetch', fetchMock);
    const result = await draftCoverLetter(seedProfile(), application, settings);
    expect(result.error).toBeUndefined();
    expect(result.text).toBe('Dear Hiring Manager,\n\nI am excited.\n\nSincerely,\nAlex Morgan');
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });

  it('does not call the provider when AI is off or there is nothing to write for', async () => {
    const fetchMock = vi.fn();
    vi.stubGlobal('fetch', fetchMock);
    expect((await draftCoverLetter(seedProfile(), application, { ...settings, aiEnabled: false })).error).toMatch(/Enable AI/);
    expect((await draftCoverLetter(seedProfile(), { company: '', position: '', jobDescription: '' }, settings)).error).toMatch(/no job title/);
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it('strips model preambles', () => {
    expect(cleanLetter('<think>plan</think>Here is your cover letter:\nDear Hiring Manager,')).toBe('Dear Hiring Manager,');
  });
});
