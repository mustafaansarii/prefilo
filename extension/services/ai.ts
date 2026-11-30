import type { AiAnswersResponse, AiField, JobContext } from '../types/form';
import { AI_CONTEXT_CHARS, buildAiFacts, customInstructionBlock, decisionRules } from './ai-context';
import { sendChat, type ChatBody } from './ai-transport';
import { pickAiOption } from './field-matcher';
import { isNeverAi } from './sensitive';
import { GROUP_SEPARATOR } from './checkbox-group';
import type { AnswerRecord, ApplicationRecord, Profile, Settings } from '../types/profile';

/** Recommended free, OpenAI-compatible provider for this extension. */
export const GROQ_ENDPOINT = 'https://api.groq.com/openai/v1/chat/completions';
export const GROQ_MODEL = 'openai/gpt-oss-20b';

const NON_ANSWERS = /^(?:not in profile|not specified|insufficient|unknown|i don't know|cannot determine|unable to determine|no answer)$/i;

/**
 * Keep strict JSON mode simple: every answer is a string. Enums look useful,
 * but reasoning models sometimes emit "" for one field, and a single enum
 * mismatch makes the provider reject the whole batch with a 400 — losing the
 * answers to every other field. Option validation happens locally instead.
 */
export function answerSchema(fields: AiField[]): Record<string, unknown> {
  return {
    type: 'object',
    properties: {
      ...Object.fromEntries(fields.map((field) => [field.id, { type: 'string' }])),
      _estimated: { type: 'array', items: { type: 'string' } },
    },
    required: [...fields.map((field) => field.id), '_estimated'],
    additionalProperties: false,
  };
}

/**
 * Optional, opt-in AI completion for fields the deterministic matcher cannot
 * handle. Calls an OpenAI-compatible endpoint directly from the extension; no
 * project backend is involved. Ordinary answers are guided by the local data
 * and the current page; hard safety rules are enforced before any write.
 */
/** Large forms are split so one provider call never carries 40+ questions. */
export const AI_BATCH_SIZE = 15;

export async function answerFields(
  profile: Profile,
  fields: AiField[],
  settings: Settings,
  answers: AnswerRecord[] = [],
  applications: ApplicationRecord[] = [],
  job: JobContext | undefined = undefined,
  resumeText?: string,
  pageText?: string,
): Promise<AiAnswersResponse> {
  const merged: Record<string, string> = {};
  const estimated = new Set<string>();
  const errors: string[] = [];
  let fatal = false;
  const run = async (list: AiField[], note = '') => {
    for (let start = 0; start < list.length && !fatal; start += AI_BATCH_SIZE) {
      const batch = list.slice(start, start + AI_BATCH_SIZE);
      const result = await answerFieldBatch(profile, batch, settings, answers, applications, job, resumeText, pageText, note);
      Object.assign(merged, result.answers);
      result.estimated?.forEach((id) => estimated.add(id));
      if (result.error && !errors.includes(result.error)) errors.push(result.error);
      // Stop on auth/config errors: later calls would fail the same way.
      if (result.error && /\b(?:401|403|invalid)\b/i.test(result.error)) fatal = true;
    }
  };
  await run(fields);

  // Second pass: anything still unanswered (an option that did not match, an
  // empty reply) gets one focused retry so the user is not left with gaps.
  const leftover = fields.filter((field) => !merged[field.id] && !isNeverAi([field.label, field.context, field.hint ?? ''].join(' ')));
  if (leftover.length && !fatal) {
    await run(leftover, 'RETRY: a previous attempt left these fields unanswered. Answer each one now. For fields with OPTIONS reply with the exact option.value (or its number). For text fields derive or estimate a value and list estimates in "_estimated".');
    const stillMissing = leftover.filter((field) => !merged[field.id]).length;
    // Only report errors that still matter after the retry.
    if (!stillMissing) errors.length = 0;
  }
  const answered = { answers: merged, ...(estimated.size ? { estimated: [...estimated].filter((id) => merged[id]) } : {}) };
  return errors.length ? { ...answered, error: errors.join(' ') } : answered;
}

async function answerFieldBatch(
  profile: Profile,
  fields: AiField[],
  settings: Settings,
  answers: AnswerRecord[] = [],
  applications: ApplicationRecord[] = [],
  job: JobContext | undefined = undefined,
  resumeText?: string,
  pageText?: string,
  retryNote = '',
): Promise<AiAnswersResponse> {
  if (!settings.aiEnabled || settings.aiProvider !== 'openai-compatible' || !settings.aiApiKey || !fields.length) {
    return { answers: {} };
  }
  const endpoint = completionEndpoint(settings.aiEndpoint);
  if (!endpoint) {
    return { answers: {}, error: 'AI endpoint is invalid. Use an https:// OpenAI-compatible URL.' };
  }

  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 20_000);
  try {
    // Groq's current docs use max_completion_tokens; other compatible providers
    // still expect max_tokens. Reasoning tokens count towards the limit, so the
    // Groq value needs headroom or the JSON answer gets cut off.
    const isGroq = new URL(endpoint).hostname === 'api.groq.com';
    const model = settings.aiModel || GROQ_MODEL;
    const strictJson = isGroq && /gpt-oss|qwen\/qwen3\.8/.test(model);
    const responseFormat = strictJson
      ? {
          type: 'json_schema',
          json_schema: {
            name: 'field_answers',
            strict: true,
            schema: answerSchema(fields),
          },
        }
      : isGroq
        ? { type: 'json_object' }
        : undefined;

    const focus = [
      fields.map((field) => `${field.label} ${field.context} ${field.hint ?? ''}`).join(' '),
      pageText ?? '',
      job?.title ?? '', job?.company ?? '', job?.description ?? '',
    ].join(' ');
    const factsBudget = isGroq
      ? (compact: boolean) => compact ? AI_CONTEXT_CHARS.fieldsCompact : AI_CONTEXT_CHARS.fields
      : (compact: boolean) => compact ? 5_000 : 18_000;

    const makeBody = (compact: boolean, relaxed = false) => ({
      model,
      temperature: 0.1,
      ...(isGroq
        ? { max_completion_tokens: outputBudget(fields, compact) }
        : { max_tokens: compact ? 700 : 1_200 }),
      ...(isGroq && /gpt-oss/.test(model) ? { reasoning_effort: 'low' } : {}),
      ...(responseFormat && !relaxed ? { response_format: responseFormat } : {}),
      // Groq reasoning models follow instructions in the user message more
      // reliably; strict structured output forces a parseable final answer.
      messages: [
        {
          role: 'user',
          content: [
            'You complete job application fields for one candidate.',
            'HARD RULES: never click Submit, never claim submission, never answer passwords, OTPs, CAPTCHAs, signatures, uploads, legal consent/newsletter checkboxes or identity/bank fields.',
            'Eligibility questions (work authorization, visa sponsorship, citizenship, veteran/EEO, salary history) are ordinary choices: decide them from the available options using the profile, history and job context. Never invent credentials or dates.',
            decisionRules(),
            customInstructionBlock(settings),
            'Answer EVERY listed field; the user wants zero manual work. First DERIVE answers from the local data: compute years with a skill from experience dates and descriptions that mention it, split names, take city/state/country/postal code from the location, reuse summary, projects and previous answers for open questions.',
            'If a value truly cannot be derived, give the most plausible answer consistent with the profile and job context, and put that field id in the "_estimated" array so the user can double-check it. Never invent employers, degrees, certifications or licences the profile does not list.',
            'For long text fields, write 3-6 specific sentences using concrete facts from the local data; for other fields, keep the answer short.',
            'For select/radio/combobox fields, return exactly one option.value from that field’s OPTIONS. Never invent an option outside that list.',
            'For checkboxgroup fields ("select all that apply"), return every applicable option.value joined with "||" (for example "python||sql"). Only choose options supported by the profile or context; never pick consent/terms options.',
            'If the exact answer is not in the profile, infer the most reasonable option from the question, CURRENT PAGE TEXT, job description, history and profile context.',
            'Work authorization and visa sponsorship are different questions. Answer "require sponsorship" with Yes only if the profile says sponsorship is needed; being authorized today does not mean "Yes" to sponsorship. Read negated wording ("do NOT require", "will you not") carefully.',
            'Return ONLY a JSON object mapping each field id to its answer string, plus "_estimated": an array of field ids you had to estimate. Do not wrap the JSON in markdown or code fences.',
            retryNote,
            buildAiFacts(
              { profile, answers, applications, job, pageText, resumeText, settings, focus },
              factsBudget(compact),
            ),
            `FIELDS:\n${JSON.stringify(fields)}\n\nJSON:`,
          ].join('\n'),
        },
      ],
    });

    const { response, compacted, relaxed } = await fetchWithCompactRetry(
      endpoint, settings.aiApiKey, controller.signal, makeBody,
    );

    if (!response.ok) {
      const detail = await errorDetail(response);
      const hint = response.status === 401 ? ' Check the API key in the AI answers tab.' : '';
      const retry = compacted ? ' (compact retry still too large)' : relaxed ? ' (retry without structured output still failed)' : '';
      return { answers: {}, error: `AI provider returned ${response.status}${hint}${retry}${detail ? `: ${detail}` : ''}.` };
    }

    const payload = await response.json() as { choices?: Array<{ message?: { content?: string; reasoning?: string } }> };
    const message = payload.choices?.[0]?.message;
    const parsed = parseAnswers(message?.content || message?.reasoning || '', fields);
    return compacted && !parsed.error
      ? { ...parsed, error: 'Used compact local context to fit the provider token limit.' }
      : parsed;
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    return { answers: {}, error: `AI request failed: ${message}.` };
  } finally {
    clearTimeout(timeout);
  }
}

/**
 * Retry with a smaller prompt on 413, or without structured output on 400.
 * A strict schema should never cost the answers to every other field.
 */
export async function fetchWithCompactRetry(
  endpoint: string,
  apiKey: string,
  signal: AbortSignal,
  buildBody: (compact: boolean, relaxed?: boolean) => unknown,
): Promise<{ response: Response; compacted: boolean; relaxed: boolean }> {
  // sendChat adapts the request to the provider and returns an OpenAI-shaped reply.
  const send = (compact: boolean, relaxed: boolean) =>
    sendChat(endpoint, apiKey, signal, buildBody(compact, relaxed) as ChatBody);

  let first = await send(false, false);
  if (first.status === 429) {
    // One bounded retry honouring Retry-After; never loop on a rate limit.
    const delay = retryAfterMs(first.headers.get('retry-after'));
    if (delay !== null) {
      await first.text().catch(() => '');
      await new Promise((resolve) => setTimeout(resolve, delay));
      first = await send(false, false);
    }
  }
  if (first.ok || (first.status !== 413 && first.status !== 400)) {
    return { response: first, compacted: false, relaxed: false };
  }

  // Consume the rejected body so the connection can be reused by the retry.
  await first.text().catch(() => '');
  if (first.status === 413) {
    const compact = await send(true, false);
    return { response: compact, compacted: true, relaxed: false };
  }
  if (first.status === 400) {
    const relaxed = await send(false, true);
    return { response: relaxed, compacted: false, relaxed: true };
  }
  return { response: first, compacted: false, relaxed: false };
}

/** Retry-After in ms, capped at 8s. Missing header → 2s. Longer waits are not retried. */
export function retryAfterMs(header: string | null): number | null {
  if (!header) return 2_000;
  const seconds = Number(header);
  const ms = Number.isFinite(seconds) ? seconds * 1000 : Date.parse(header) - Date.now();
  if (!Number.isFinite(ms)) return 2_000;
  if (ms > 8_000) return null;
  return Math.max(0, ms);
}

/** Keep reasoning-model JSON answers small enough for low free-tier token limits. */
export function outputBudget(fields: Array<{ id: string }>, compact: boolean): number {
  const base = compact ? 240 : 480;
  const perField = compact ? 90 : 260;
  const cap = compact ? 1_000 : 2_400;
  return Math.min(cap, Math.max(compact ? 400 : 800, base + fields.length * perField));
}

export async function errorDetail(response: Response): Promise<string> {
  const raw = (await response.text().catch(() => '')).trim();
  if (!raw) return '';
  try {
    const parsed = JSON.parse(raw) as { error?: { message?: string; failed_generation?: string } };
    const message = parsed.error?.message ? String(parsed.error.message) : '';
    const generated = parsed.error?.failed_generation ? String(parsed.error.failed_generation) : '';
    return [message, generated && `Generated: ${generated}`].filter(Boolean).join(' ').replace(/\s+/g, ' ').slice(0, 500);
  } catch {
    return raw.replace(/\s+/g, ' ').slice(0, 300);
  }
}

export function completionEndpoint(value: string): string | null {
  try {
    const input = value.trim() || GROQ_ENDPOINT;
    const url = new URL(input);
    if (url.protocol !== 'https:' && !(url.protocol === 'http:' && url.hostname === 'localhost')) return null;
    // A full request URL is used as written: Chat Completions, or Anthropic-style Messages.
    if (/\/(?:chat\/completions|messages)\/?$/.test(url.pathname)) return url.toString();
    const base = url.toString().endsWith('/') ? url.toString() : `${url.toString()}/`;
    return new URL('chat/completions', base).toString();
  } catch {
    return null;
  }
}

export function extractJsonObject(text: string): string | null {
  const start = text.indexOf('{');
  if (start < 0) return null;
  let depth = 0;
  let inString = false;
  let escaped = false;
  for (let index = start; index < text.length; index += 1) {
    const char = text[index];
    if (inString) {
      if (escaped) escaped = false;
      else if (char === '\\') escaped = true;
      else if (char === '"') inString = false;
      continue;
    }
    if (char === '"') inString = true;
    else if (char === '{') depth += 1;
    else if (char === '}') {
      depth -= 1;
      if (depth === 0) return text.slice(start, index + 1);
    }
  }
  return null;
}

function parseAnswers(content: string, fields: AiField[]): AiAnswersResponse {
  const cleaned = content
    .replace(/<think>[\s\S]*?<\/think>/gi, '')
    .replace(/^```(?:json)?\s*/i, '')
    .replace(/```$/, '')
    .trim();
  const json = extractJsonObject(cleaned);
  if (!json) {
    return { answers: {}, error: 'AI reply was not valid JSON — no fields were filled.' };
  }
  let parsed: Record<string, unknown>;
  try {
    parsed = JSON.parse(json) as Record<string, unknown>;
  } catch {
    return { answers: {}, error: 'AI reply was not valid JSON — no fields were filled.' };
  }

  const answers: Record<string, string> = {};
  for (const field of fields) {
    const raw = parsed[field.id];
    if (raw === null || raw === undefined) continue;
    let answer = Array.isArray(raw) ? raw.join(field.kind === 'checkboxgroup' ? GROUP_SEPARATOR : ', ') : String(raw);
    answer = answer.trim().replace(/^["']|["']$/g, '').replace(/^(?:answer|response)\s*:\s*/i, '').trim();
    const limit = ['textarea', 'contenteditable', 'select', 'radio', 'combobox', 'checkboxgroup'].includes(field.kind) ? 2000 : 500;
    if (!answer || answer.length > limit) continue;
    if (isNeverAi([field.label, field.context, field.hint ?? ''].join(' '))) continue;
    if (['select', 'radio', 'combobox'].includes(field.kind) && field.options.length) {
      // An AI choice is accepted even when no profile value matches it: the
      // model is allowed to decide from the question, page text and history.
      const option = pickAiOption(field.options, answer);
      if (!option) continue;
      answer = option.value;
    } else if (NON_ANSWERS.test(answer)) {
      // Choice widgets whose options are not exposed in the DOM still get a
      // decided answer; the autofill layer types it into the combobox.
      continue;
    }
    answers[field.id] = answer;
  }

  if (!Object.keys(answers).length) {
    return { answers: {}, error: 'AI could not decide any safe answers for these fields — review them manually.' };
  }
  const flagged = Array.isArray(parsed._estimated)
    ? parsed._estimated.map(String).filter((id) => id in answers)
    : [];
  return flagged.length ? { answers, estimated: flagged } : { answers };
}
