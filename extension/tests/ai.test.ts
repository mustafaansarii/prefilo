import { afterEach, describe, expect, it, vi } from 'vitest';
import { answerFields, answerSchema, completionEndpoint, GROQ_ENDPOINT, GROQ_MODEL } from '../services/ai';
import { seedProfile } from '../data/seed-profile';
import type { AiField } from '../types/form';
import type { AnswerRecord, ApplicationRecord, Settings } from '../types/profile';

const settings: Settings = {
  key: 'main',
  selectedResumeId: null,
  aiEnabled: true,
  aiProvider: 'openai-compatible',
  aiEndpoint: GROQ_ENDPOINT,
  aiModel: GROQ_MODEL,
  aiApiKey: 'gsk_test',
  aiParseCv: false,
  aiInstructions: '',
  autoFill: true, aiProviderId: 'custom', aiSavedKeys: {}, aiSavedModels: {}, aiCustomEndpoint: '', autoFillBlockedSites: [], checkForUpdates: false, updateInfo: null,
  manualSubmissionOnly: true,
};

const fields: AiField[] = [{
  id: 'field-1',
  label: 'Why do you want to join?',
  kind: 'textarea',
  context: 'Application question',
  options: [],
}];

afterEach(() => {
  vi.unstubAllGlobals();
});

describe('completionEndpoint', () => {
  it('accepts both a base URL and a full chat completions URL', () => {
    expect(completionEndpoint('https://api.groq.com/openai/v1')).toBe(GROQ_ENDPOINT);
    expect(completionEndpoint(GROQ_ENDPOINT)).toBe(GROQ_ENDPOINT);
  });

  it('rejects insecure non-local endpoints', () => {
    expect(completionEndpoint('http://api.example.com/v1')).toBeNull();
  });
});

describe('answerFields', () => {
  it('uses Groq max_completion_tokens and parses the JSON answer', async () => {
    const fetchMock = vi.fn().mockResolvedValue({
      ok: true,
      json: async () => ({ choices: [{ message: { content: '{"field-1":"I have relevant backend experience."}' } }] }),
    });
    vi.stubGlobal('fetch', fetchMock);

    const remembered: AnswerRecord[] = [{
      id: 'a1', question: 'why do you want to join', label: 'Why do you want to join?',
      answer: 'I have relevant backend experience.', kind: 'textarea', source: 'manual',
      uses: 2, createdAt: '2026-01-01T00:00:00.000Z', updatedAt: '2026-01-01T00:00:00.000Z',
    }];
    const result = await answerFields(seedProfile(), fields, settings, remembered);

    expect(result.answers['field-1']).toBe('I have relevant backend experience.');
    const body = JSON.parse(String(fetchMock.mock.calls[0]?.[1]?.body));
    expect(body.model).toBe(GROQ_MODEL);
    expect(body.max_completion_tokens).toBeGreaterThan(0);
    expect(body.max_completion_tokens).toBeLessThan(4096);
    expect(body.max_tokens).toBeUndefined();
    expect(body.reasoning_effort).toBe('low');
    expect(body.response_format.type).toBe('json_schema');
    expect(body.response_format.json_schema.strict).toBe(true);
    expect(body.response_format.json_schema.schema.required).toEqual(['field-1', '_estimated']);
    expect(body.messages[0].role).toBe('user');
    expect(body.messages[0].content).toContain('Return ONLY a JSON object');
    expect(body.messages[0].content).toContain('ALL REMEMBERED ANSWERS');
    expect(body.messages[0].content).toContain('I have relevant backend experience.');
  });

  it('extracts JSON even when a reasoning model adds text around it', async () => {
    const fetchMock = vi.fn().mockResolvedValue({
      ok: true,
      json: async () => ({
        choices: [{
          message: { content: '<think>The profile has Acme Corp experience.</think>\n{"field-1":"I worked at Acme Corp."}' },
        }],
      }),
    });
    vi.stubGlobal('fetch', fetchMock);

    const result = await answerFields(seedProfile(), fields, settings);
    expect(result.answers['field-1']).toBe('I worked at Acme Corp.');
    expect(result.error).toBeUndefined();
  });

  it('keeps detailed textarea answers instead of dropping them as too long', async () => {
    const longAnswer = [
      'At Acme Corp I built a multi-tenant order integration service connecting client ordering platforms to POS systems.',
      'At Beta Labs I developed production features for OMNI, a platform serving 100+ enterprise retail clients.',
      'I also built reporting tools used by 100+ enterprise clients for finance, billing and reconciliation.',
    ].join(' ');
    const fetchMock = vi.fn().mockResolvedValue({
      ok: true,
      json: async () => ({ choices: [{ message: { content: JSON.stringify({ 'field-1': longAnswer }) } }] }),
    });
    vi.stubGlobal('fetch', fetchMock);

    const result = await answerFields(seedProfile(), fields, settings);
    expect(result.answers['field-1']).toBe(longAnswer);
    expect(result.error).toBeUndefined();
  });

  it('uses reasoning output when Groq leaves content empty', async () => {
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue({
      ok: true,
      json: async () => ({
        choices: [{ message: { content: '', reasoning: '{"field-1":"I worked with enterprise clients."}' } }],
      }),
    }));

    const result = await answerFields(seedProfile(), fields, settings);
    expect(result.answers['field-1']).toBe('I worked with enterprise clients.');
  });

  it('passes the current job and previous application context to the AI', async () => {
    const fetchMock = vi.fn().mockResolvedValue({
      ok: true,
      json: async () => ({ choices: [{ message: { content: '{"field-1":"I worked with enterprise clients."}' } }] }),
    });
    vi.stubGlobal('fetch', fetchMock);

    const application: ApplicationRecord = {
      id: 'app-1', company: 'OldCo', position: 'Backend Engineer', jobUrl: 'https://example.com/job/1',
      createdAt: '2026-01-01T00:00:00.000Z', updatedAt: '2026-01-01T00:00:00.000Z', submittedAt: null,
      resumeId: null, status: 'ready-to-submit', notes: '', coverLetter: '', jobDescription: 'Customer-facing systems',
      fields: [{
        label: 'Describe your customer-facing experience', question: 'describe your customer facing experience',
        answer: 'I worked with enterprise clients.', kind: 'textarea', source: 'ai',
      }],
      context: {
        pageTitle: 'Backend Engineer', jobTitle: 'Backend Engineer', company: 'OldCo',
        jobDescription: 'Customer-facing systems', url: 'https://example.com/job/1',
        filledAt: '2026-01-01T00:00:00.000Z',
        counts: { filled: 1, missing: 0, uncertain: 0, skipped: 0 },
        checksSummary: '', frames: 1,
      },
    };
    const job = { title: 'Software Engineer', company: 'NewCo', description: 'Work on client integrations.' };

    const result = await answerFields(seedProfile(), fields, settings, [], [application], job);
    expect(result.answers['field-1']).toBe('I worked with enterprise clients.');
    const prompt = String(fetchMock.mock.calls[0]?.[1]?.body);
    expect(prompt).toContain('ALL APPLICATION HISTORY');
    expect(prompt).toContain('OldCo');
    expect(prompt).toContain('NewCo');
    expect(prompt).toContain('client integrations');
  });

  it('sends the full history and user system instructions to the AI', async () => {
    const fetchMock = vi.fn().mockResolvedValue({
      ok: true,
      json: async () => ({ choices: [{ message: { content: '{"field-1":"I worked with enterprise clients."}' } }] }),
    });
    vi.stubGlobal('fetch', fetchMock);

    const application: ApplicationRecord = {
      id: 'app-2', company: 'OldCo', position: 'Backend Engineer', jobUrl: 'https://example.com/job/2',
      createdAt: '2026-01-01T00:00:00.000Z', updatedAt: '2026-01-01T00:00:00.000Z', submittedAt: null,
      resumeId: null, status: 'ready-to-submit', notes: '', coverLetter: '', jobDescription: 'Customer-facing systems',
      fields: [],
      context: {
        pageTitle: 'Backend Engineer', jobTitle: 'Backend Engineer', company: 'OldCo',
        jobDescription: 'Customer-facing systems', url: 'https://example.com/job/2',
        filledAt: '2026-01-01T00:00:00.000Z',
        counts: { filled: 0, missing: 0, uncertain: 0, skipped: 0 }, checksSummary: '', frames: 1,
      },
    };
    const job = { title: 'Platform Engineer', company: 'NewCo', description: 'LLM platform integrations' };

    const result = await answerFields(
      seedProfile(), fields, { ...settings, aiInstructions: 'Keep answers under 100 words.' },
      [], [application], job, 'FULL CV TEXT',
    );

    expect(result.answers['field-1']).toBe('I worked with enterprise clients.');
    const prompt = String(fetchMock.mock.calls[0]?.[1]?.body);
    expect(prompt).toContain('USER-SUPPLIED SYSTEM INSTRUCTIONS');
    expect(prompt).toContain('Keep answers under 100 words.');
    expect(prompt).toContain('CV TEXT');
    expect(prompt).toContain('FULL CV TEXT');
  });

  it('retries with compact context and a smaller response budget after a 413', async () => {
    const fetchMock = vi.fn()
      .mockResolvedValueOnce({ ok: false, status: 413, text: async () => 'Request too large for model' })
      .mockResolvedValueOnce({
        ok: true,
        json: async () => ({ choices: [{ message: { content: '{"field-1":"I worked with enterprise clients."}' } }] }),
      });
    vi.stubGlobal('fetch', fetchMock);

    const result = await answerFields(
      seedProfile(), fields, { ...settings, aiParseCv: true }, [], [], undefined,
      'CV facts about backend integrations. '.repeat(1000),
    );

    expect(fetchMock).toHaveBeenCalledTimes(2);
    const first = JSON.parse(String(fetchMock.mock.calls[0]?.[1]?.body));
    const second = JSON.parse(String(fetchMock.mock.calls[1]?.[1]?.body));
    expect(second.max_completion_tokens).toBeLessThan(first.max_completion_tokens);
    expect(String(second.messages[0].content).length).toBeLessThan(String(first.messages[0].content).length);
    expect(result.answers['field-1']).toBe('I worked with enterprise clients.');
    expect(result.error).toContain('compact local context');
  });

  it('reports an invalid API key instead of silently returning no answers', async () => {
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue({
      ok: false,
      status: 401,
      text: async () => 'Invalid API Key',
    }));

    const result = await answerFields(seedProfile(), fields, settings);
    expect(result.answers).toEqual({});
    expect(result.error).toMatch(/401/);
    expect(result.error).toMatch(/API key/);
  });

  it('decides an option that is not in the profile and sends the page text', async () => {
    const choiceFields: AiField[] = [{
      id: 'arrangement',
      label: 'Preferred work arrangement',
      kind: 'select',
      context: 'Application question · Work arrangement',
      options: [
        { value: '', label: 'Select One' },
        { value: 'remote', label: 'Remote' },
        { value: 'hybrid', label: 'Hybrid' },
        { value: 'onsite', label: 'On-site' },
      ],
    }];
    const fetchMock = vi.fn().mockResolvedValue({
      ok: true,
      json: async () => ({ choices: [{ message: { content: '{"arrangement":"hybrid"}' } }] }),
    });
    vi.stubGlobal('fetch', fetchMock);

    const result = await answerFields(
      seedProfile(), choiceFields, settings, [], [], undefined, undefined,
      'This role follows a hybrid schedule in the Bengaluru office.',
    );

    expect(result.answers['arrangement']).toBe('hybrid');
    const body = JSON.parse(String(fetchMock.mock.calls[0]?.[1]?.body));
    const prompt = String(body.messages[0].content);
    expect(prompt).toContain('CURRENT PAGE TEXT');
    expect(prompt).toContain('hybrid schedule');
    expect(prompt).toContain('must choose the single best option');
    // No enum: one invalid answer must never reject the whole batch.
    const schema = body.response_format.json_schema.schema;
    expect(schema.properties.arrangement).toEqual({ type: 'string' });
  });

  it('never fills a placeholder option and still decides eligibility questions', async () => {
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue({
      ok: true,
      json: async () => ({
        choices: [{
          message: {
            content: JSON.stringify({
              arrangement: 'Select One',
              authorization: 'yes',
            }),
          },
        }],
      }),
    }));
    const choiceFields: AiField[] = [
      {
        id: 'arrangement', label: 'Preferred work arrangement', kind: 'radio', context: 'Work arrangement',
        options: [
          { value: '', label: 'Select One' },
          { value: 'remote', label: 'Remote' },
          { value: 'hybrid', label: 'Hybrid' },
        ],
      },
      {
        id: 'authorization', label: 'Are you legally authorized to work here?', kind: 'radio',
        context: 'Employment eligibility', options: [{ value: 'yes', label: 'Yes' }, { value: 'no', label: 'No' }],
      },
    ];

    const result = await answerFields(seedProfile(), choiceFields, settings);
    // A placeholder answer is not a decision: the field is left for review
    // instead of silently taking the first real option.
    expect(result.answers['arrangement']).toBeUndefined();
    expect(result.answers['authorization']).toBe('yes');
  });

  it('decides eligibility questions from the available options when enabled', async () => {
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue({
      ok: true,
      json: async () => ({ choices: [{ message: { content: '{"visa":"yes"}' } }] }),
    }));
    const eligibility: AiField[] = [{
      id: 'visa', label: 'Will you now or in the future require visa sponsorship?',
      kind: 'select', context: 'Eligibility',
      options: [{ value: 'yes', label: 'Yes' }, { value: 'no', label: 'No' }],
    }];

    const result = await answerFields(seedProfile(), eligibility, settings);
    expect(result.answers.visa).toBe('yes');
    expect(result.error).toBeUndefined();
  });

  it('keeps good answers when the model leaves one field empty', async () => {
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue({
      ok: true,
      json: async () => ({ choices: [{ message: { content: '{"field-1":"","field-2":"yes"}' } }] }),
    }));
    const twoFields: AiField[] = [
      ...fields,
      { id: 'field-2', label: 'Present employer?', kind: 'checkbox', context: 'Employment', options: [] },
    ];

    const result = await answerFields(seedProfile(), twoFields, settings);
    expect(result.answers['field-1']).toBeUndefined();
    expect(result.answers['field-2']).toBe('yes');
  });

  it('retries without structured output after a schema 400', async () => {
    const fetchMock = vi.fn()
      .mockResolvedValueOnce({ ok: false, status: 400, text: async () => 'Generated JSON does not match the expected schema' })
      .mockResolvedValueOnce({
        ok: true,
        json: async () => ({ choices: [{ message: { content: '{"field-1":"I worked with enterprise clients."}' } }] }),
      });
    vi.stubGlobal('fetch', fetchMock);

    const result = await answerFields(seedProfile(), fields, settings);
    expect(fetchMock).toHaveBeenCalledTimes(2);
    const first = JSON.parse(String(fetchMock.mock.calls[0]?.[1]?.body));
    const second = JSON.parse(String(fetchMock.mock.calls[1]?.[1]?.body));
    expect(first.response_format).toBeDefined();
    expect(second.response_format).toBeUndefined();
    expect(result.answers['field-1']).toBe('I worked with enterprise clients.');
  });
});

describe('answerSchema', () => {
  it('uses plain strings so one undecided field cannot reject the whole batch', () => {
    const schema = answerSchema([
      {
        id: 'work', label: 'Work arrangement', kind: 'select', context: '',
        options: [{ value: '', label: 'Select One' }, { value: 'hybrid', label: 'Hybrid' }, { value: 'remote', label: 'Remote' }],
      },
      fields[0]!,
    ]) as { properties: Record<string, { type: string; enum?: string[] }>; required: string[] };
    expect(schema.properties.work).toEqual({ type: 'string' });
    expect(schema.properties['field-1']).toEqual({ type: 'string' });
    expect(schema.required).toEqual(['work', 'field-1', '_estimated']);
  });
});
