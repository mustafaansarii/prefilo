import { afterEach, describe, expect, it, vi } from 'vitest';
import { answerFields, answerSchema } from '../services/ai';
import { seedProfile } from '../data/seed-profile';
import type { AiField } from '../types/form';
import type { Settings } from '../types/profile';

const settings: Settings = {
  key: 'main', selectedResumeId: null, aiEnabled: true, aiProvider: 'openai-compatible',
  aiEndpoint: 'https://example.test/v1/chat/completions', aiModel: 'm', aiApiKey: 'k',
  aiParseCv: false, aiInstructions: '', autoFill: true, aiProviderId: 'custom', aiSavedKeys: {}, aiSavedModels: {}, aiCustomEndpoint: '', autoFillBlockedSites: [], checkForUpdates: false, updateInfo: null, manualSubmissionOnly: true,
};
const reply = (content: unknown) => ({ ok: true, status: 200, json: async () => ({ choices: [{ message: { content: JSON.stringify(content) } }] }) });

afterEach(() => vi.unstubAllGlobals());

describe('effortless AI filling', () => {
  const fields: AiField[] = [
    { id: 'zip', label: 'Postal code', kind: 'text', context: '', options: [] },
    { id: 'pyYears', label: 'Years of experience with Python', kind: 'number', context: '', options: [] },
    { id: 'shift', label: 'Preferred shift', kind: 'radio', context: '', options: [{ value: 'day', label: 'Day' }, { value: 'night', label: 'Night' }] },
  ];

  it('asks for an _estimated list in strict mode', () => {
    const schema = answerSchema(fields) as { required: string[] };
    expect(schema.required).toContain('_estimated');
  });

  it('returns estimated ids and retries fields left unanswered', async () => {
    const fetchMock = vi.fn()
      .mockResolvedValueOnce(reply({ zip: '78701', pyYears: '4', shift: 'whenever', _estimated: ['zip'] }))
      .mockResolvedValueOnce(reply({ shift: 'day', _estimated: [] }));
    vi.stubGlobal('fetch', fetchMock);
    const result = await answerFields(seedProfile(), fields, settings);
    expect(fetchMock).toHaveBeenCalledTimes(2);
    expect(result.answers).toEqual({ zip: '78701', pyYears: '4', shift: 'day' });
    expect(result.estimated).toEqual(['zip']);
    expect(result.error).toBeUndefined();
    // The retry only re-asks the missing field.
    const second = JSON.parse(fetchMock.mock.calls[1]![1].body as string) as { messages: Array<{ content: string }> };
    expect(second.messages[0]!.content).toContain('RETRY');
    expect(second.messages[0]!.content).toContain('"shift"');
    expect(second.messages[0]!.content).not.toContain('"zip"');
  });

  it('does not retry after an auth error', async () => {
    const fetchMock = vi.fn().mockResolvedValue({ ok: false, status: 401, text: async () => '', json: async () => ({}) });
    vi.stubGlobal('fetch', fetchMock);
    const result = await answerFields(seedProfile(), fields, settings);
    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(result.error).toMatch(/401/);
  });
});
