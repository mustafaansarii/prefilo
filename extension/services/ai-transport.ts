/**
 * The one place that talks to an AI provider. Callers build an OpenAI-style
 * chat request and read an OpenAI-style reply; this module adapts both to the
 * endpoint the user configured, so the rest of the code has a single format.
 *
 * Two wire formats are supported: OpenAI Chat Completions (Groq, Gemini,
 * OpenAI, OpenCode, OpenRouter and most others) and Anthropic Messages
 * (any endpoint whose path ends in /messages).
 */

export type ChatBody = Record<string, unknown> & {
  model: string;
  messages: Array<{ role: string; content: string }>;
};

export type ApiStyle = 'openai' | 'anthropic';

/** Parameters a provider or model rejected; learned from its 400 replies. */
type Quirk = 'no-temperature' | 'completion-tokens' | 'no-reasoning-effort' | 'no-effort';

const ANTHROPIC_VERSION = '2026-10-21';
/** Thinking models spend output tokens before they answer, so small limits return nothing. */
const THINKING_HEADROOM = 4096;
const NOT_CHAT_MODEL = /embed|tts|speech|transcri|whisper|image|video|audio|moderation|realtime|live|rerank|guard|lyria|veo|imagen/i;

const learnedQuirks = new Map<string, Set<Quirk>>();

function hostOf(endpoint: string): string {
  try {
    return new URL(endpoint).hostname.toLowerCase();
  } catch {
    return '';
  }
}

export function apiStyle(endpoint: string): ApiStyle {
  try {
    return new URL(endpoint).pathname.replace(/\/+$/, '').endsWith('/messages') ? 'anthropic' : 'openai';
  } catch {
    return 'openai';
  }
}

function authHeaders(endpoint: string, apiKey: string): Record<string, string> {
  if (apiStyle(endpoint) === 'anthropic') {
    const versioned = { 'anthropic-version': ANTHROPIC_VERSION };
    // Anthropic rejects requests that carry a browser Origin unless this header opts in.
    return hostOf(endpoint) === 'api.anthropic.com'
      ? { ...versioned, 'x-api-key': apiKey, 'anthropic-dangerous-direct-browser-access': 'true' }
      : { ...versioned, Authorization: `Bearer ${apiKey}` };
  }
  return apiKey ? { Authorization: `Bearer ${apiKey}` } : {};
}

function tokenLimit(body: Record<string, unknown>): number {
  return Number(body.max_completion_tokens ?? body.max_tokens) || 0;
}

/** Build the provider-specific request from an OpenAI-style body. Exported for tests. */
export function buildRequest(
  endpoint: string,
  apiKey: string,
  body: ChatBody,
  quirks: ReadonlySet<Quirk> = new Set(),
): { headers: Record<string, string>; body: Record<string, unknown> } {
  const headers = { 'Content-Type': 'application/json', ...authHeaders(endpoint, apiKey) };
  const host = hostOf(endpoint);

  if (apiStyle(endpoint) === 'anthropic') {
    const system = body.messages.filter((message) => message.role === 'system').map((message) => message.content).join('\n\n');
    return {
      headers,
      body: {
        model: body.model,
        // Messages has no temperature parameter in this API version and requires max_tokens.
        max_tokens: Math.max(tokenLimit(body), THINKING_HEADROOM),
        messages: body.messages
          .filter((message) => message.role !== 'system')
          .map((message) => ({ role: message.role === 'assistant' ? 'assistant' : 'user', content: message.content })),
        ...(system ? { system } : {}),
        ...(quirks.has('no-effort') ? {} : { output_config: { effort: 'low' } }),
      },
    };
  }

  const next: Record<string, unknown> = { ...body };
  const limit = tokenLimit(next);
  if (host === 'api.openai.com') {
    // Current OpenAI models reason before answering: they take max_completion_tokens
    // and reject a custom temperature.
    delete next.max_tokens;
    delete next.temperature;
    next.max_completion_tokens = Math.max(limit, THINKING_HEADROOM);
    next.reasoning_effort ??= 'low';
  } else if (host === 'generativelanguage.googleapis.com') {
    delete next.max_completion_tokens;
    next.max_tokens = Math.max(limit, THINKING_HEADROOM);
    next.reasoning_effort ??= 'low';
  } else if (host === 'opencode.ai' || host === 'openrouter.ai') {
    const key = 'max_completion_tokens' in next ? 'max_completion_tokens' : 'max_tokens';
    next[key] = Math.max(limit, THINKING_HEADROOM);
  }

  if (quirks.has('no-temperature')) delete next.temperature;
  if (quirks.has('no-reasoning-effort')) delete next.reasoning_effort;
  if (quirks.has('completion-tokens') && 'max_tokens' in next) {
    next.max_completion_tokens = next.max_tokens;
    delete next.max_tokens;
  }
  return { headers, body: next };
}

/** Which parameter a 400 reply complains about, if it is one we sent and can drop. */
function quirkFrom(errorText: string, sent: Record<string, unknown>, known: ReadonlySet<Quirk>): Quirk | null {
  const text = errorText.toLowerCase();
  if ('temperature' in sent && !known.has('no-temperature') && text.includes('temperature')) return 'no-temperature';
  if ('max_tokens' in sent && !known.has('completion-tokens') && text.includes('max_completion_tokens')) return 'completion-tokens';
  if ('reasoning_effort' in sent && !known.has('no-reasoning-effort') && text.includes('reasoning')) return 'no-reasoning-effort';
  if ('output_config' in sent && !known.has('no-effort') && /output_config|effort/.test(text)) return 'no-effort';
  return null;
}

/** Turn an Anthropic Messages reply into the OpenAI shape the callers read. */
async function anthropicToOpenAi(response: Response): Promise<Response> {
  if (!response.ok) return response;
  const payload = await response.json() as { content?: Array<{ type?: string; text?: string }> };
  const content = (payload.content ?? [])
    .filter((block) => block?.type === 'text' && typeof block.text === 'string')
    .map((block) => block.text)
    .join('');
  return new Response(JSON.stringify({ choices: [{ message: { role: 'assistant', content } }] }), {
    status: 200,
    headers: { 'Content-Type': 'application/json' },
  });
}

/**
 * Send one chat request. The reply always has the OpenAI Chat Completions
 * shape. When a provider rejects a parameter by name (400), that parameter is
 * dropped and the request is sent again, at most twice; the lesson is
 * remembered for the model so later requests do not repeat the failure.
 */
export async function sendChat(endpoint: string, apiKey: string, signal: AbortSignal, body: ChatBody): Promise<Response> {
  const style = apiStyle(endpoint);
  const memory = `${hostOf(endpoint)}|${body.model}`;
  const quirks = new Set(learnedQuirks.get(memory));

  for (let attempt = 0; ; attempt += 1) {
    const request = buildRequest(endpoint, apiKey, body, quirks);
    const response = await fetch(endpoint, {
      method: 'POST',
      signal,
      headers: request.headers,
      body: JSON.stringify(request.body),
    });
    if (response.status !== 400) return style === 'anthropic' ? anthropicToOpenAi(response) : response;

    // The body can be read once; hand callers a fresh copy of what was read.
    const text = await response.text().catch(() => '');
    const quirk = attempt < 2 ? quirkFrom(text, request.body, quirks) : null;
    if (!quirk) return new Response(text, { status: 400 });
    quirks.add(quirk);
    learnedQuirks.set(memory, new Set(quirks));
  }
}

function modelsUrl(endpoint: string): string {
  const url = new URL(endpoint);
  // OpenCode publishes one list for every API family it serves.
  if (url.hostname === 'opencode.ai') return 'https://opencode.ai/inference/v1/models';
  url.pathname = url.pathname.replace(/\/+$/, '').replace(/\/(?:chat\/completions|messages)$/, '') + '/models';
  url.search = '';
  return url.toString();
}

/** Ask the provider which models the key can use, for the model picker. */
export async function listModels(endpoint: string, apiKey: string, signal?: AbortSignal): Promise<string[]> {
  const style = apiStyle(endpoint);
  const response = await fetch(modelsUrl(endpoint), { signal, headers: authHeaders(endpoint, apiKey) });
  if (!response.ok) throw new Error(`The provider returned ${response.status} for its model list.`);
  const payload = await response.json() as { data?: unknown; models?: unknown };
  const entries = Array.isArray(payload.data) ? payload.data : Array.isArray(payload.models) ? payload.models : [];
  const family = style === 'anthropic' ? 'messages' : 'chat-completions';
  const ids = entries.flatMap((entry) => {
    if (!entry || typeof entry !== 'object') return [];
    const model = entry as { id?: unknown; name?: unknown; type?: unknown; api?: Record<string, unknown>; cost?: { text?: { input?: { price?: number } } } };
    const id = String(model.id ?? model.name ?? '').replace(/^models\//, '');
    if (!id || NOT_CHAT_MODEL.test(id)) return [];
    if (model.type !== undefined && model.type !== 'chat' && model.type !== 'model') return [];
    if (model.api) {
      // OpenCode: keep models served in this endpoint's format; its free models only work inside OpenCode.
      if (!(family in model.api) || model.cost?.text?.input?.price === 0) return [];
    }
    return [id];
  });
  return [...new Set(ids)].sort((a, b) => a.localeCompare(b)).slice(0, 400);
}

export interface ConnectionResult {
  ok: boolean;
  message: string;
}

/** Send a tiny request so the user learns right away whether the key, endpoint and model work. */
export async function testConnection(endpoint: string, apiKey: string, model: string): Promise<ConnectionResult> {
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 25_000);
  try {
    const response = await sendChat(endpoint, apiKey, controller.signal, {
      model,
      max_tokens: 256,
      messages: [{ role: 'user', content: 'Reply with the single word OK.' }],
    });
    if (!response.ok) {
      const raw = (await response.text().catch(() => '')).replace(/\s+/g, ' ').trim();
      let detail = raw.slice(0, 300);
      try {
        const parsed = JSON.parse(raw) as { error?: { message?: string } | string };
        const message = typeof parsed.error === 'string' ? parsed.error : parsed.error?.message;
        if (message) detail = String(message).slice(0, 300);
      } catch {
        // Not JSON: show the raw text.
      }
      const hint = response.status === 401 || response.status === 403 ? ' Check the API key.'
        : response.status === 404 ? ' Check the model name and endpoint.'
          : response.status === 429 ? ' You are rate-limited or out of credit.' : '';
      return { ok: false, message: `The provider returned ${response.status}.${hint}${detail ? ` ${detail}` : ''}` };
    }
    const payload = await response.json() as { choices?: Array<{ message?: { content?: string } }> };
    const reply = payload.choices?.[0]?.message?.content?.trim();
    return reply
      ? { ok: true, message: `Connected. ${model} replied.` }
      : { ok: true, message: `Connected, but ${model} returned no text. If answers come back empty, try another model.` };
  } catch (error) {
    const aborted = error instanceof Error && error.name === 'AbortError';
    return { ok: false, message: aborted ? 'No reply within 25 seconds.' : `Could not reach the provider: ${error instanceof Error ? error.message : String(error)}` };
  } finally {
    clearTimeout(timeout);
  }
}

/** Test hook: forget what earlier requests taught us about a provider. */
export function resetLearnedQuirks(): void {
  learnedQuirks.clear();
}
