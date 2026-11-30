import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { answerFields, completionEndpoint } from '../services/ai';
import {
  apiStyle, buildRequest, listModels, resetLearnedQuirks, sendChat, testConnection,
} from '../services/ai-transport';
import {
  PROVIDERS, providerForEndpoint, providersWithKeys, selectProvider,
} from '../services/providers';
import { seedProfile } from '../data/seed-profile';
import type { Settings } from '../types/profile';

const ANTHROPIC = 'https://api.anthropic.com/v1/messages';
const OPENAI = 'https://api.openai.com/v1/chat/completions';
const GEMINI = 'https://generativelanguage.googleapis.com/v1beta/openai/chat/completions';
const body = { model: 'm', temperature: 0.1, max_tokens: 700, messages: [{ role: 'user', content: 'Hello' }] };
const signal = new AbortController().signal;
const reply = (content: string) => new Response(JSON.stringify({ choices: [{ message: { content } }] }), { status: 200 });

const base = {
  aiProviderId: 'groq', aiEndpoint: 'https://api.groq.com/openai/v1/chat/completions', aiModel: 'openai/gpt-oss-20b',
  aiApiKey: 'gsk_one', aiSavedKeys: {}, aiSavedModels: {}, aiCustomEndpoint: '',
};

beforeEach(() => resetLearnedQuirks());
afterEach(() => vi.unstubAllGlobals());

describe('provider presets', () => {
  it('lists the main providers with an https endpoint, a model and a key page', () => {
    expect(PROVIDERS.map((provider) => provider.id)).toEqual(['groq', 'gemini', 'openai', 'anthropic', 'opencode', 'openrouter', 'custom']);
    for (const provider of PROVIDERS.filter((item) => item.id !== 'custom')) {
      expect(completionEndpoint(provider.endpoint), provider.id).toBe(provider.endpoint);
      expect(provider.defaultModel, provider.id).not.toBe('');
      expect(provider.keyUrl, provider.id).toMatch(/^https:\/\//);
    }
  });

  it('keeps each provider’s key and model when switching back and forth', () => {
    const onClaude = selectProvider(base, 'anthropic');
    expect(onClaude).toMatchObject({ aiProviderId: 'anthropic', aiEndpoint: ANTHROPIC, aiModel: 'claude-haiku-5-5', aiApiKey: '' });
    expect(onClaude.aiSavedKeys).toEqual({ groq: 'gsk_one' });

    const withClaudeKey = { ...onClaude, aiApiKey: 'sk-ant-two', aiModel: 'claude-sonnet-5-5' };
    const backOnGroq = selectProvider(withClaudeKey, 'groq');
    expect(backOnGroq).toMatchObject({ aiProviderId: 'groq', aiApiKey: 'gsk_one', aiModel: 'openai/gpt-oss-20b' });

    const claudeAgain = selectProvider(backOnGroq, 'anthropic');
    expect(claudeAgain).toMatchObject({ aiApiKey: 'sk-ant-two', aiModel: 'claude-sonnet-5-5' });
    expect([...providersWithKeys(claudeAgain)].sort()).toEqual(['anthropic', 'groq']);
  });

  it('remembers a custom endpoint while a preset is selected', () => {
    const custom = { ...selectProvider(base, 'custom'), aiEndpoint: 'http://localhost:11434/v1/chat/completions', aiApiKey: 'local' };
    const away = selectProvider(custom, 'openai');
    expect(away.aiEndpoint).toBe(OPENAI);
    expect(selectProvider(away, 'custom').aiEndpoint).toBe('http://localhost:11434/v1/chat/completions');
  });

  it('recognises the provider of settings saved before presets existed', () => {
    expect(providerForEndpoint('https://api.groq.com/openai/v1/chat/completions')).toBe('groq');
    expect(providerForEndpoint(GEMINI)).toBe('gemini');
    expect(providerForEndpoint('https://llm.corp.example/v1/chat/completions')).toBe('custom');
    expect(providerForEndpoint('')).toBe('groq');
  });
});

describe('provider request formats', () => {
  it('picks the wire format from the endpoint path', () => {
    expect(apiStyle(ANTHROPIC)).toBe('anthropic');
    expect(apiStyle('https://opencode.ai/inference/anthropic/v1/messages')).toBe('anthropic');
    expect(apiStyle(OPENAI)).toBe('openai');
    expect(completionEndpoint(ANTHROPIC)).toBe(ANTHROPIC);
    expect(completionEndpoint('https://api.mistral.ai/v1')).toBe('https://api.mistral.ai/v1/chat/completions');
  });

  it('sends Anthropic a Messages request with its own auth headers and no temperature', () => {
    const request = buildRequest(ANTHROPIC, 'sk-ant', {
      ...body, messages: [{ role: 'system', content: 'Be brief.' }, { role: 'user', content: 'Hello' }],
    });
    expect(request.headers).toMatchObject({
      'x-api-key': 'sk-ant', 'anthropic-version': '2026-10-21', 'anthropic-dangerous-direct-browser-access': 'true',
    });
    expect(request.headers).not.toHaveProperty('Authorization');
    expect(request.body).toEqual({
      model: 'm', max_tokens: 4096, system: 'Be brief.',
      messages: [{ role: 'user', content: 'Hello' }], output_config: { effort: 'low' },
    });
  });

  it('uses a bearer token for Anthropic-style gateways', () => {
    const request = buildRequest('https://opencode.ai/inference/anthropic/v1/messages', 'oc-key', body);
    expect(request.headers.Authorization).toBe('Bearer oc-key');
    expect(request.headers).not.toHaveProperty('x-api-key');
  });

  it('adapts token and reasoning parameters for OpenAI and Gemini', () => {
    const openai = buildRequest(OPENAI, 'sk', body).body;
    expect(openai).toMatchObject({ max_completion_tokens: 4096, reasoning_effort: 'low' });
    expect(openai).not.toHaveProperty('max_tokens');
    expect(openai).not.toHaveProperty('temperature');

    const gemini = buildRequest(GEMINI, 'key', body).body;
    expect(gemini).toMatchObject({ max_tokens: 4096, reasoning_effort: 'low', temperature: 0.1 });
  });

  it('leaves Groq and unknown endpoints exactly as the caller built them', () => {
    expect(buildRequest('https://api.groq.com/openai/v1/chat/completions', 'gsk', body).body).toEqual(body);
    expect(buildRequest('https://llm.corp.example/v1/chat/completions', 'k', body)).toEqual({
      headers: { 'Content-Type': 'application/json', Authorization: 'Bearer k' }, body,
    });
  });

  it('turns an Anthropic reply into the shape the rest of the code reads', async () => {
    const fetchMock = vi.fn().mockResolvedValue(new Response(JSON.stringify({
      content: [{ type: 'thinking', thinking: 'hmm' }, { type: 'text', text: '{"a":' }, { type: 'text', text: '"b"}' }],
    }), { status: 200 }));
    vi.stubGlobal('fetch', fetchMock);
    const response = await sendChat(ANTHROPIC, 'sk-ant', signal, body);
    expect(await response.json()).toEqual({ choices: [{ message: { role: 'assistant', content: '{"a":"b"}' } }] });
  });

  it('drops a parameter the provider rejects by name, then remembers it', async () => {
    const endpoint = 'https://llm.corp.example/v1/chat/completions';
    const fetchMock = vi.fn()
      .mockResolvedValueOnce(new Response('{"error":{"message":"Unsupported value: \'temperature\' does not support 0.1 with this model."}}', { status: 400 }))
      .mockImplementation(async () => reply('ok'));
    vi.stubGlobal('fetch', fetchMock);

    expect((await sendChat(endpoint, 'k', signal, body)).status).toBe(200);
    expect(fetchMock).toHaveBeenCalledTimes(2);
    expect(JSON.parse(fetchMock.mock.calls[0]![1].body)).toHaveProperty('temperature');
    expect(JSON.parse(fetchMock.mock.calls[1]![1].body)).not.toHaveProperty('temperature');

    await sendChat(endpoint, 'k', signal, body);
    expect(fetchMock).toHaveBeenCalledTimes(3);
    expect(JSON.parse(fetchMock.mock.calls[2]![1].body)).not.toHaveProperty('temperature');
  });

  it('renames max_tokens when a provider asks for max_completion_tokens', async () => {
    const fetchMock = vi.fn()
      .mockResolvedValueOnce(new Response("Unsupported parameter: 'max_tokens'. Use 'max_completion_tokens' instead.", { status: 400 }))
      .mockResolvedValueOnce(reply('ok'));
    vi.stubGlobal('fetch', fetchMock);
    await sendChat('https://llm.corp.example/v1/chat/completions', 'k', signal, body);
    expect(JSON.parse(fetchMock.mock.calls[1]![1].body)).toMatchObject({ max_completion_tokens: 700 });
  });

  it('does not retry a 400 it cannot fix, and keeps the error readable', async () => {
    const fetchMock = vi.fn().mockResolvedValue(new Response('{"error":{"message":"model not found"}}', { status: 400 }));
    vi.stubGlobal('fetch', fetchMock);
    const response = await sendChat(OPENAI, 'sk', signal, body);
    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(response.status).toBe(400);
    expect(await response.text()).toContain('model not found');
  });

  it('fills fields through an Anthropic endpoint end to end', async () => {
    const fetchMock = vi.fn().mockImplementation(async () => new Response(JSON.stringify({
      content: [{ type: 'text', text: '{"why":"I enjoy building reliable systems.","_estimated":[]}' }],
    }), { status: 200 }));
    vi.stubGlobal('fetch', fetchMock);
    const settings: Settings = {
      key: 'main', selectedResumeId: null, aiEnabled: true, aiProvider: 'openai-compatible', aiEndpoint: ANTHROPIC,
      aiModel: 'claude-haiku-5-5', aiApiKey: 'sk-ant', aiProviderId: 'anthropic', aiSavedKeys: {}, aiSavedModels: {},
      aiCustomEndpoint: '', aiParseCv: false, aiInstructions: '', autoFill: true, autoFillBlockedSites: [],
      checkForUpdates: false, updateInfo: null, manualSubmissionOnly: true,
    };
    const result = await answerFields(seedProfile(), [
      { id: 'why', label: 'Why do you want to join us?', kind: 'textarea', context: '', options: [] },
    ], settings);
    expect(result.answers).toEqual({ why: 'I enjoy building reliable systems.' });
    const [url, init] = fetchMock.mock.calls[0]!;
    expect(url).toBe(ANTHROPIC);
    expect(init.headers['x-api-key']).toBe('sk-ant');
    expect(JSON.parse(init.body).messages[0].content).toContain('Why do you want to join us?');
  });
});

describe('model list and connection test', () => {
  it('lists chat models and skips embeddings, images and speech', async () => {
    const fetchMock = vi.fn().mockResolvedValue(new Response(JSON.stringify({
      data: [{ id: 'gpt-6-luna' }, { id: 'text-embedding-3-small' }, { id: 'gpt-image-2.6-flare' }, { id: 'models/gemini-3.5-flash-lite' }],
    }), { status: 200 }));
    vi.stubGlobal('fetch', fetchMock);
    expect(await listModels(OPENAI, 'sk')).toEqual(['gemini-3.5-flash-lite', 'gpt-6-luna']);
    expect(fetchMock.mock.calls[0]![0]).toBe('https://api.openai.com/v1/models');
    expect(fetchMock.mock.calls[0]![1].headers.Authorization).toBe('Bearer sk');
  });

  it('asks Anthropic for models with its own headers', async () => {
    const fetchMock = vi.fn().mockResolvedValue(new Response(JSON.stringify({ data: [{ type: 'model', id: 'claude-haiku-5-5' }] }), { status: 200 }));
    vi.stubGlobal('fetch', fetchMock);
    expect(await listModels(ANTHROPIC, 'sk-ant')).toEqual(['claude-haiku-5-5']);
    expect(fetchMock.mock.calls[0]![0]).toBe('https://api.anthropic.com/v1/models');
    expect(fetchMock.mock.calls[0]![1].headers['x-api-key']).toBe('sk-ant');
  });

  it('keeps only paid chat-completions models from OpenCode', async () => {
    const paid = { text: { input: { price: 0.12 } } };
    const free = { text: { input: { price: 0 } } };
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(new Response(JSON.stringify({ data: [
      { id: 'deepseek-v4.1-flash', type: 'chat', api: { 'chat-completions': {} }, cost: paid },
      { id: 'beam-free', type: 'chat', api: { 'chat-completions': {} }, cost: free },
      { id: 'claude-haiku-5-5', type: 'chat', api: { messages: {} }, cost: paid },
      { id: 'jev-1.14', type: 'decision', api: { systemone: {} }, cost: paid },
    ] }), { status: 200 })));
    expect(await listModels('https://opencode.ai/inference/openai/v1/chat/completions', 'k')).toEqual(['deepseek-v4.1-flash']);
  });

  it('reports a working connection and explains a rejected key', async () => {
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(reply('OK')));
    expect(await testConnection(GEMINI, 'key', 'gemini-3.5-flash-lite')).toEqual({ ok: true, message: 'Connected. gemini-3.5-flash-lite replied.' });

    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(new Response('{"error":{"message":"Invalid API key"}}', { status: 401 })));
    const failed = await testConnection(OPENAI, 'bad', 'gpt-6-luna');
    expect(failed.ok).toBe(false);
    expect(failed.message).toBe('The provider returned 401. Check the API key. Invalid API key');
  });
});
