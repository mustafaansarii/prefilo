import { useState } from 'react';
import { CheckCircle2, ExternalLink, ListRestart, LoaderCircle, PlugZap, XCircle } from 'lucide-react';
import { Button, TextField } from './ui';
import { completionEndpoint } from '../services/ai';
import { listModels, testConnection, type ConnectionResult } from '../services/ai-transport';
import {
  CUSTOM_PROVIDER, PROVIDERS, providerById, providersWithKeys, selectProvider,
} from '../services/providers';
import type { Settings } from '../types/profile';

export function AiProviderSettings({ settings, onPatch }: {
  settings: Settings;
  onPatch: (patch: Partial<Settings>) => Promise<void>;
}) {
  const [models, setModels] = useState<string[]>([]);
  const [loadingModels, setLoadingModels] = useState(false);
  const [modelsError, setModelsError] = useState('');
  const [testing, setTesting] = useState(false);
  const [result, setResult] = useState<ConnectionResult | null>(null);

  const provider = providerById(settings.aiProviderId);
  const custom = provider.id === CUSTOM_PROVIDER;
  const withKeys = providersWithKeys(settings);
  const endpoint = completionEndpoint(settings.aiEndpoint);
  const canCall = Boolean(endpoint && settings.aiApiKey.trim());

  async function choose(id: string) {
    setModels([]);
    setModelsError('');
    setResult(null);
    await onPatch(selectProvider(settings, id));
  }

  async function loadModels() {
    if (!endpoint) return;
    setLoadingModels(true);
    setModelsError('');
    try {
      const found = await listModels(endpoint, settings.aiApiKey);
      setModels(found);
      if (!found.length) setModelsError('The provider returned no chat models for this key.');
    } catch (error) {
      setModels([]);
      setModelsError(error instanceof Error ? error.message : 'Could not load the model list.');
    } finally {
      setLoadingModels(false);
    }
  }

  async function test() {
    if (!endpoint) return;
    setTesting(true);
    setResult(null);
    try {
      setResult(await testConnection(endpoint, settings.aiApiKey, settings.aiModel || provider.defaultModel));
    } finally {
      setTesting(false);
    }
  }

  return (
    <div className="mt-5">
      <p className="mb-2 text-xs font-semibold text-ink-700">AI provider</p>
      <div className="flex flex-wrap gap-2" role="radiogroup" aria-label="AI provider">
        {PROVIDERS.map((item) => {
          const active = item.id === provider.id;
          return (
            <button
              key={item.id}
              type="button"
              role="radio"
              aria-checked={active}
              onClick={() => void choose(item.id)}
              className={`inline-flex items-center gap-1.5 rounded-full border px-3.5 py-2 text-xs font-semibold transition-colors ${active ? 'border-brand-500 bg-brand-600 text-white' : 'border-slate-200 bg-white text-ink-700 hover:border-brand-200 hover:bg-brand-50'}`}
            >
              {item.name}
              {withKeys.has(item.id) && (
                <span className={`h-1.5 w-1.5 rounded-full ${active ? 'bg-emerald-300' : 'bg-emerald-500'}`} title="A key is saved for this provider" />
              )}
            </button>
          );
        })}
      </div>
      <p className="mt-2 text-[11px] leading-snug text-slate-500">
        {provider.note}{' '}
        {provider.keyUrl && (
          <a href={provider.keyUrl} target="_blank" rel="noreferrer" className="inline-flex items-center gap-1 font-semibold text-brand-700 hover:underline">
            Get an API key from {provider.name} <ExternalLink size={11} />
          </a>
        )}
        {withKeys.size > 0 && ' A green dot marks providers with a saved key.'}
      </p>

      {settings.aiEnabled && !settings.aiApiKey && (
        <p className="mt-3 text-[11px] text-amber-700">AI is on, but no API key is saved for {provider.name}. Paste one below.</p>
      )}

      <div className="mt-4 grid gap-4 sm:grid-cols-2">
        <TextField
          label={custom ? 'Endpoint URL' : 'Endpoint'}
          value={settings.aiEndpoint}
          readOnly={!custom}
          placeholder="https://api.example.com/v1/chat/completions"
          hint={custom ? 'An OpenAI-compatible chat completions URL, or an Anthropic-style URL ending in /messages.' : undefined}
          className={custom ? '' : 'bg-slate-50 text-slate-500'}
          onChange={(event) => void onPatch({ aiEndpoint: event.target.value, aiCustomEndpoint: event.target.value, aiProvider: 'openai-compatible' })}
        />
        <div>
          <TextField
            label="Model"
            value={settings.aiModel}
            list="ai-model-options"
            placeholder={provider.defaultModel || 'model name'}
            onChange={(event) => void onPatch({ aiModel: event.target.value, aiProvider: 'openai-compatible' })}
          />
          <datalist id="ai-model-options">
            {models.map((model) => <option key={model} value={model} />)}
          </datalist>
          <div className="mt-1.5 flex flex-wrap items-center gap-2">
            <button
              type="button"
              disabled={!endpoint || loadingModels}
              onClick={() => void loadModels()}
              className="inline-flex items-center gap-1 text-[11px] font-semibold text-brand-700 hover:underline disabled:text-slate-400 disabled:no-underline"
            >
              {loadingModels ? <LoaderCircle size={11} className="animate-spin" /> : <ListRestart size={11} />} Load models from {provider.name}
            </button>
            {models.length > 0 && <span className="text-[11px] text-slate-500">{models.length} found. Click the field to pick one.</span>}
            {modelsError && <span className="text-[11px] text-amber-700">{modelsError}</span>}
          </div>
        </div>
        <div className="sm:col-span-2">
          <TextField
            label={`${provider.name} API key`}
            type="password"
            autoComplete="off"
            value={settings.aiApiKey}
            placeholder={provider.keyPlaceholder}
            hint="Stored only in this browser and sent only to the endpoint above."
            onChange={(event) => void onPatch({ aiApiKey: event.target.value, aiProvider: 'openai-compatible' })}
          />
        </div>
      </div>

      <div className="mt-4 flex flex-wrap items-center gap-3">
        <Button variant="secondary" size="sm" disabled={!canCall || testing} onClick={() => void test()}>
          {testing ? <LoaderCircle size={14} className="animate-spin" /> : <PlugZap size={14} />} Test connection
        </Button>
        {result && (
          <span className={`inline-flex items-start gap-1.5 text-[11px] leading-snug ${result.ok ? 'text-emerald-700' : 'text-red-700'}`}>
            {result.ok ? <CheckCircle2 size={13} className="mt-px shrink-0" /> : <XCircle size={13} className="mt-px shrink-0" />}
            {result.message}
          </span>
        )}
        {!result && <span className="text-[11px] text-slate-500">Sends one short message to check the key, endpoint and model.</span>}
      </div>
    </div>
  );
}
