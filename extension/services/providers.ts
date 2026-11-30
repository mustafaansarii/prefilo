import type { Settings } from '../types/profile';
import { GROQ_ENDPOINT, GROQ_MODEL } from './ai';

export interface ProviderPreset {
  id: string;
  name: string;
  /** Full request URL. Empty for the custom provider, where the user types it. */
  endpoint: string;
  /** A low-cost model to start with; the user can change it or load the provider's list. */
  defaultModel: string;
  /** Page where the user creates an API key. */
  keyUrl: string;
  keyPlaceholder: string;
  note: string;
}

export const CUSTOM_PROVIDER = 'custom';

/**
 * Endpoints and starting models were taken from each provider's documentation.
 * Model names change often, which is why the dashboard can load the live list.
 */
export const PROVIDERS: ProviderPreset[] = [
  {
    id: 'groq',
    name: 'Groq',
    endpoint: GROQ_ENDPOINT,
    defaultModel: GROQ_MODEL,
    keyUrl: 'https://console.groq.com/keys',
    keyPlaceholder: 'gsk_...',
    note: 'Fast, with a free tier and no card required.',
  },
  {
    id: 'gemini',
    name: 'Google Gemini',
    endpoint: 'https://generativelanguage.googleapis.com/v1beta/openai/chat/completions',
    defaultModel: 'gemini-3.5-flash-lite',
    keyUrl: 'https://aistudio.google.com/apikey',
    keyPlaceholder: 'Gemini API key',
    note: 'Create the key in Google AI Studio.',
  },
  {
    id: 'openai',
    name: 'OpenAI',
    endpoint: 'https://api.openai.com/v1/chat/completions',
    defaultModel: 'gpt-6-luna',
    keyUrl: 'https://platform.openai.com/api-keys',
    keyPlaceholder: 'sk-...',
    note: 'Needs a funded OpenAI API account. A ChatGPT subscription does not include API access.',
  },
  {
    id: 'anthropic',
    name: 'Anthropic Claude',
    endpoint: 'https://api.anthropic.com/v1/messages',
    defaultModel: 'claude-haiku-5-5',
    keyUrl: 'https://platform.claude.com/settings/keys',
    keyPlaceholder: 'sk-ant-...',
    note: 'Needs a funded Claude API account. A Claude subscription does not include API access.',
  },
  {
    id: 'opencode',
    name: 'OpenCode',
    endpoint: 'https://opencode.ai/inference/openai/v1/chat/completions',
    defaultModel: 'deepseek-v4.1-flash',
    keyUrl: 'https://opencode.ai/console',
    keyPlaceholder: 'OpenCode API key',
    note: 'Paid models only. OpenCode’s free models work inside the OpenCode app, not from other tools.',
  },
  {
    id: 'openrouter',
    name: 'OpenRouter',
    endpoint: 'https://openrouter.ai/api/v1/chat/completions',
    defaultModel: 'openai/gpt-6-luna',
    keyUrl: 'https://openrouter.ai/keys',
    keyPlaceholder: 'sk-or-...',
    note: 'One key for models from many providers.',
  },
  {
    id: CUSTOM_PROVIDER,
    name: 'Custom',
    endpoint: '',
    defaultModel: '',
    keyUrl: '',
    keyPlaceholder: 'API key',
    note: 'Any OpenAI-compatible chat completions URL (Mistral, DeepSeek, xAI, a local server), or an Anthropic-style URL ending in /messages.',
  },
];

export function providerById(id: string): ProviderPreset {
  return PROVIDERS.find((provider) => provider.id === id) ?? PROVIDERS.find((provider) => provider.id === CUSTOM_PROVIDER)!;
}

/** Which preset an endpoint belongs to; used for settings saved before presets existed. */
export function providerForEndpoint(endpoint: string): string {
  let host = '';
  try {
    host = new URL(endpoint.trim()).hostname.toLowerCase();
  } catch {
    return endpoint.trim() ? CUSTOM_PROVIDER : 'groq';
  }
  const match = PROVIDERS.find((provider) => provider.endpoint && new URL(provider.endpoint).hostname === host);
  return match?.id ?? CUSTOM_PROVIDER;
}

function withoutEmpty(values: Record<string, string>): Record<string, string> {
  return Object.fromEntries(Object.entries(values).filter(([, value]) => value.trim()));
}

type ProviderFields = Pick<Settings,
  'aiProviderId' | 'aiEndpoint' | 'aiModel' | 'aiApiKey' | 'aiSavedKeys' | 'aiSavedModels' | 'aiCustomEndpoint'>;

/**
 * Switch provider. The key and model of the provider being left are kept, so
 * switching back restores them; `aiEndpoint`, `aiModel` and `aiApiKey` always
 * hold the active provider's values, which is what every AI call reads.
 */
export function selectProvider(settings: ProviderFields, id: string): ProviderFields & { aiProvider: 'openai-compatible' } {
  const preset = providerById(id);
  const keys = withoutEmpty({ ...settings.aiSavedKeys, [settings.aiProviderId]: settings.aiApiKey });
  const models = withoutEmpty({ ...settings.aiSavedModels, [settings.aiProviderId]: settings.aiModel });
  const customEndpoint = settings.aiProviderId === CUSTOM_PROVIDER ? settings.aiEndpoint : settings.aiCustomEndpoint;
  return {
    aiProvider: 'openai-compatible',
    aiProviderId: preset.id,
    aiEndpoint: preset.id === CUSTOM_PROVIDER ? customEndpoint : preset.endpoint,
    aiModel: models[preset.id] ?? preset.defaultModel,
    aiApiKey: keys[preset.id] ?? '',
    aiSavedKeys: keys,
    aiSavedModels: models,
    aiCustomEndpoint: customEndpoint,
  };
}

/** Providers that have a saved key, including the active one. */
export function providersWithKeys(settings: Pick<Settings, 'aiProviderId' | 'aiApiKey' | 'aiSavedKeys'>): Set<string> {
  const ids = new Set(Object.keys(withoutEmpty(settings.aiSavedKeys)));
  if (settings.aiApiKey.trim()) ids.add(settings.aiProviderId);
  else ids.delete(settings.aiProviderId);
  return ids;
}
