import { describe, expect, it } from 'vitest';
import { applyPolicy, describePolicy, hostMatches, normalizePolicy, siteAllowed } from '../services/policy';
import { shouldRefill } from '../services/auto-fill';
import { retryAfterMs, fetchWithCompactRetry, AI_BATCH_SIZE } from '../services/ai';
import { splitMulti } from '../services/autofill';
import { formatGroupValue, parseGroupValue } from '../services/checkbox-group';
import { matchCheckboxGroup } from '../services/field-matcher';
import { seedProfile } from '../data/seed-profile';
import type { Settings } from '../types/profile';
import type { DetectedField } from '../types/form';

const settings: Settings = {
  key: 'main', selectedResumeId: null, aiEnabled: true, aiProvider: 'openai-compatible',
  aiEndpoint: 'https://api.groq.com/openai/v1/chat/completions', aiModel: 'm', aiApiKey: 'k',
  aiParseCv: true, aiInstructions: '', autoFill: true, aiProviderId: 'custom', aiSavedKeys: {}, aiSavedModels: {}, aiCustomEndpoint: '', autoFillBlockedSites: [], checkForUpdates: false, updateInfo: null, manualSubmissionOnly: true,
};

describe('enterprise policy', () => {
  it('ignores malformed admin input', () => {
    expect(normalizePolicy(null)).toEqual({});
    expect(normalizePolicy({ disableAi: 'yes', blockedSites: ['A.com', 3, ''] })).toEqual({ blockedSites: ['a.com'] });
  });
  it('matches wildcard hosts', () => {
    expect(hostMatches('jobs.example.com', '*.example.com')).toBe(true);
    expect(hostMatches('example.com', '*.example.com')).toBe(true);
    expect(hostMatches('badexample.com', '*.example.com')).toBe(false);
    expect(hostMatches('example.com', 'example.com')).toBe(true);
  });
  it('blocks and allow-lists sites', () => {
    expect(siteAllowed('https://bank.com/apply', { blockedSites: ['bank.com'] })).toBe(false);
    expect(siteAllowed('https://x.workday.com/a', { allowedSites: ['*.workday.com'] })).toBe(true);
    expect(siteAllowed('https://evil.com/a', { allowedSites: ['*.workday.com'] })).toBe(false);
    expect(siteAllowed('not a url', {})).toBe(false);
  });
  it('only ever restricts settings', () => {
    expect(applyPolicy(settings, { disableAi: true }).aiEnabled).toBe(false);
    expect(applyPolicy(settings, { disableAutoFill: true }).autoFill).toBe(false);
    expect(applyPolicy(settings, { disableAiCvParsing: true }).aiParseCv).toBe(false);
    expect(applyPolicy(settings, { allowedAiHosts: ['llm.corp'] }).aiEnabled).toBe(false);
    expect(applyPolicy(settings, { allowedAiHosts: ['api.groq.com'] }).aiEnabled).toBe(true);
    const forced = applyPolicy(settings, { forcedAiEndpoint: 'https://llm.corp/v1', allowedAiHosts: ['llm.corp'] });
    expect(forced.aiEndpoint).toBe('https://llm.corp/v1');
    expect(forced.aiEnabled).toBe(true);
    expect(applyPolicy(settings, {}).manualSubmissionOnly).toBe(true);
    expect(describePolicy({ disableAi: true })).toHaveLength(1);
  });
});

describe('multi-step wizard refill', () => {
  const base = { everDetected: false, looksLikeApplication: true, newEmptyFields: 3, sends: 0, msSinceLastSend: 1e9 };
  it('requires the strict heuristic for the first fill', () => {
    expect(shouldRefill(base)).toBe(true);
    expect(shouldRefill({ ...base, looksLikeApplication: false })).toBe(false);
  });
  it('refills later steps once the page was recognised', () => {
    expect(shouldRefill({ ...base, everDetected: true, looksLikeApplication: false, sends: 1 })).toBe(true);
  });
  it('is rate limited, capped and needs new empty fields', () => {
    expect(shouldRefill({ ...base, newEmptyFields: 0 })).toBe(false);
    expect(shouldRefill({ ...base, msSinceLastSend: 100 })).toBe(false);
    expect(shouldRefill({ ...base, sends: 40 })).toBe(false);
  });
});

describe('AI robustness', () => {
  it('parses Retry-After with a cap', () => {
    expect(retryAfterMs(null)).toBe(2000);
    expect(retryAfterMs('3')).toBe(3000);
    expect(retryAfterMs('60')).toBeNull();
  });
  it('retries a 429 exactly once', async () => {
    let calls = 0;
    const original = globalThis.fetch;
    globalThis.fetch = (async () => {
      calls += 1;
      return calls === 1
        ? new Response('slow down', { status: 429, headers: { 'retry-after': '0' } })
        : new Response('{}', { status: 200 });
    }) as typeof fetch;
    try {
      const { response } = await fetchWithCompactRetry('https://x/chat/completions', 'k', new AbortController().signal, () => ({}));
      expect(response.status).toBe(200);
      expect(calls).toBe(2);
    } finally {
      globalThis.fetch = original;
    }
  });
  it('batches large forms', () => {
    expect(AI_BATCH_SIZE).toBeGreaterThan(5);
  });
});

describe('checkbox groups', () => {
  it('round-trips group values', () => {
    expect(parseGroupValue(formatGroupValue(['a', 'b', 'a', '']))).toEqual(['a', 'b']);
  });
  it('splits AI multi-select answers', () => {
    expect(splitMulti('python||sql')).toEqual(['python', 'sql']);
    expect(splitMulti('["a","b"]')).toEqual(['a', 'b']);
    expect(splitMulti('Python, SQL; Go')).toEqual(['Python', 'SQL', 'Go']);
  });
  it('ticks only options backed by profile skills and never consent', () => {
    const profile = { ...seedProfile(), skills: ['TypeScript', 'React', 'PostgreSQL'] };
    const field = {
      id: 'g', kind: 'checkboxgroup', label: 'Which technologies have you used?', name: '', placeholder: '',
      context: '', required: false, currentValue: '', accept: '', element: {} as HTMLElement,
      options: [
        { value: 'ts', label: 'TypeScript' }, { value: 'react', label: 'React' },
        { value: 'cobol', label: 'COBOL' }, { value: 'terms', label: 'I accept the terms' },
      ],
    } as DetectedField;
    const match = matchCheckboxGroup(field.label.toLowerCase(), field, profile);
    expect(match.status).toBe('filled');
    expect(parseGroupValue(String(match.value)).sort()).toEqual(['react', 'ts']);
  });
  it('leaves non-skill multi-selects to AI', () => {
    const field = {
      id: 'g', kind: 'checkboxgroup', label: 'How did you hear about us?', options: [{ value: 'li', label: 'LinkedIn' }],
    } as DetectedField;
    expect(matchCheckboxGroup(field.label.toLowerCase(), field, seedProfile()).status).toBe('uncertain');
  });
});
