import { afterEach, describe, expect, it, vi } from 'vitest';
import { chatAboutApplication, isForbiddenRequest, localChatAnswer, sanitizeEdits } from '../services/chat';
import { seedProfile } from '../data/seed-profile';
import { GROQ_ENDPOINT, GROQ_MODEL } from '../services/ai';
import type { FillReport } from '../types/form';
import type { Settings } from '../types/profile';

const settings: Settings = {
  key: 'main', selectedResumeId: null, aiEnabled: true, aiProvider: 'openai-compatible',
  aiEndpoint: GROQ_ENDPOINT, aiModel: GROQ_MODEL, aiApiKey: 'gsk_test', aiParseCv: false,
  aiInstructions: '', autoFill: true, aiProviderId: 'custom', aiSavedKeys: {}, aiSavedModels: {}, aiCustomEndpoint: '', autoFillBlockedSites: [], checkForUpdates: false, updateInfo: null,
  manualSubmissionOnly: true,
};

afterEach(() => {
  vi.unstubAllGlobals();
});

const report: FillReport = {
  url: 'https://job-boards.greenhouse.io/example',
  title: 'Example',
  at: '2026-01-01T00:00:00.000Z',
  job: { title: 'Engineer', company: 'Example', description: 'Build things.' },
  fields: [
    { id: 'a', label: 'First Name', kind: 'text', status: 'filled', value: 'Alex', reason: 'Matched first name from your profile.', source: 'profile' },
    { id: 'b', label: 'Are you authorized to work?', kind: 'radio', status: 'skipped', value: '', reason: 'Legal consent — decide manually.', source: 'manual' },
    { id: 'c', label: 'Expected salary', kind: 'select', status: 'uncertain', value: '', reason: 'No matching option for 1500000.', source: 'manual' },
  ],
  counts: { filled: 1, missing: 0, uncertain: 1, skipped: 1 },
  checks: {
    ready: false,
    summary: '1 required field still needs attention before you submit.',
    issues: [{ fieldId: 'c', label: 'Expected salary', severity: 'blocking', message: 'No matching option.' }],
  },
};

describe('local chat diagnostics', () => {
  it('refuses to take over submission or secrets', () => {
    expect(isForbiddenRequest('Please click submit for me')).toBe(true);
    const answer = localChatAnswer('Please click submit for me', report);
    expect(answer).toContain('cannot click Submit');
    expect(answer).toContain('never submit');
  });

  it('still diagnoses submission problems phrased as a question', () => {
    expect(isForbiddenRequest('what issue is coming in submitting form?')).toBe(false);
    const answer = localChatAnswer('what issue is coming in submitting form?', report);
    expect(answer).toContain('Blocking (1)');
    expect(answer).toContain('Expected salary');
    expect(answer).toContain('Submit button yourself');
  });

  it('explains a specific skipped field', () => {
    const answer = localChatAnswer('Why was authorized to work skipped?', report);
    expect(answer).toContain('Are you authorized to work?');
    expect(answer).toContain('intentionally left for you');
  });

  it('asks for a report before diagnosing', () => {
    const answer = localChatAnswer('what should I check?');
    expect(answer).toContain('Fill this form now');
  });

  it('tells the user to enable AI before asking for edits', () => {
    expect(localChatAnswer('rewrite my answer', report)).toContain('enable AI');
  });
});

describe('assistant edits', () => {
  it('keeps only safe, known fields from the current report', () => {
    expect(sanitizeEdits([
      { id: 'a', value: '  A shorter answer.  ' },
      { id: 'b', value: 'yes' },
      { id: 'unknown', value: 'injected' },
      { id: 'a', value: 'duplicate' },
    ], report)).toEqual([{ id: 'a', value: 'A shorter answer.' }]);
  });

  it('retries with a compact prompt when the provider rejects the request size', async () => {
    const fetchMock = vi.fn()
      .mockResolvedValueOnce({ ok: false, status: 413, text: async () => 'Request too large' })
      .mockResolvedValueOnce({
        ok: true,
        json: async () => ({
          choices: [{
            message: {
              content: JSON.stringify({
                answer: 'Review the highlighted fields. Submit manually when you are satisfied.',
                edits: [],
              }),
            },
          }],
        }),
      });
    vi.stubGlobal('fetch', fetchMock);

    const result = await chatAboutApplication({
      question: 'What should I check before submitting?',
      history: [],
      report,
      profile: seedProfile(),
      settings,
      resumeText: 'Long CV detail. '.repeat(2000),
    });

    expect(fetchMock).toHaveBeenCalledTimes(2);
    const first = JSON.parse(String(fetchMock.mock.calls[0]?.[1]?.body));
    const second = JSON.parse(String(fetchMock.mock.calls[1]?.[1]?.body));
    expect(second.max_completion_tokens).toBeLessThan(first.max_completion_tokens);
    expect(String(second.messages[0].content).length).toBeLessThan(String(first.messages[0].content).length);
    expect(result.answer).toContain('compact local context');
    expect(result.local).toBeUndefined();
  });

  it('returns field-level edits from the opt-in AI reply', async () => {
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue({
      ok: true,
      json: async () => ({
        choices: [{
          message: {
            content: JSON.stringify({
              answer: 'I shortened your answer. Submit manually when you are satisfied.',
              edits: [{ id: 'a', value: 'Shorter answer.' }],
            }),
          },
        }],
      }),
    }));

    const result = await chatAboutApplication({
      question: 'Shorten my answer to the first question',
      history: [],
      report,
      profile: seedProfile(),
      settings,
    });

    expect(result.edits).toEqual([{ id: 'a', value: 'Shorter answer.' }]);
    expect(result.answer).toContain('Submit manually');
    const body = String(vi.mocked(fetch).mock.calls[0]?.[1]?.body);
    expect(body).toContain('assistant_reply');
    expect(body).toContain('never click Submit');
  });
});
