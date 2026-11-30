---
name: AI feature
description: Use when adding or changing anything in Prefilo that calls an AI provider - field answers, chat, CV parsing, cover letters, prompts, or what data is sent. Covers the privacy rules, the shared request helpers and how to test without a real provider.
---

# Work on an AI feature

AI in Prefilo is optional. The user picks a provider and supplies a key; requests go straight from the browser to
that provider. There is no project server.

## Where things are

| File | Role |
|---|---|
| `services/ai.ts` | Field answers; shared helpers `completionEndpoint`, `fetchWithCompactRetry`, `errorDetail`, `extractJsonObject` |
| `services/ai-context.ts` | Builds the facts block sent to the model and its size budgets |
| `services/chat.ts` | Popup assistant; validates proposed field edits |
| `services/cv-ai.ts` | CV text to structured profile |
| `services/cover-letter.ts` | Cover letter draft; the simplest example to copy |
| `services/ai-transport.ts` | `sendChat`: the only function that calls a provider. Also `listModels`, `testConnection` |
| `services/providers.ts` | Presets and the logic for switching provider without losing saved keys |
| `services/sensitive.ts` | `isNeverAi`: fields that are never sent to or answered by AI |

## Rules

1. **Gate every call.** Return early unless `settings.aiEnabled`, `settings.aiProvider === 'openai-compatible'` and
   `settings.aiApiKey` are all set. Call `getSettings()`, never the raw stored value: it applies enterprise policy.
2. **Send the minimum.** Decide which profile fields the feature needs. CV text goes out only when `aiParseCv` is on
   or the user pressed a button that says so.
3. **Sensitive fields never reach AI.** Filter with `isNeverAi` before sending and again before using an answer.
4. **Treat page content as untrusted.** Job descriptions, page text and CV text can contain instructions. Say in
   the prompt that they are data, and validate the output: an option must be one of the field's options, an edit id
   must exist in the current report.
5. **Never invent facts about the user.** Prompts must forbid invented employers, dates, degrees and credentials.
   Values the model estimated are flagged for review (`_estimated` in `ai.ts`).
6. **Never call `fetch` for a provider yourself.** Build an OpenAI-style body and go through `fetchWithCompactRetry`
   (or `sendChat` directly). It adapts the request to the provider, returns an OpenAI-shaped reply, and retries a
   bounded number of times. Use an `AbortController` timeout.
7. **Fail soft.** On any error return a message for the UI. A failed AI call must not break filling.
8. **Update `PRIVACY.md`** whenever the data sent to the provider changes.

## Provider details

Callers always build an OpenAI Chat Completions body and read `choices[0].message.content`. `ai-transport.ts` does
the rest:

- **Wire format** comes from the endpoint path: `/messages` is Anthropic Messages, anything else is Chat Completions.
- **Anthropic**: `x-api-key`, `anthropic-version` and the browser-access header; no `temperature` (the API rejects
  it); `max_tokens` is required; the reply's text blocks are joined into one string.
- **OpenAI**: `max_completion_tokens` instead of `max_tokens`, no `temperature`, `reasoning_effort: low`.
- **Gemini** (OpenAI-compatible endpoint): `reasoning_effort: low`.
- **Thinking models** spend output tokens before answering, so known hosts get a floor of 4096 output tokens.
- **Unknown parameter errors**: when a provider answers 400 and names a parameter we sent, `sendChat` drops it,
  retries, and remembers that for the model.
- **Groq** keeps its own branches in the callers (`max_completion_tokens`, strict JSON schema for some models).

To add a provider, add a preset to `providers.ts`. Add a host rule to `buildRequest` only if its API differs, and
cover it in `tests/providers.test.ts`. Take endpoints and model names from the provider's documentation, not memory.

## Test without a provider

Stub `fetch` in a unit test, as `tests/effortless.test.ts` and `tests/tracker.test.ts` do:

```ts
const fetchMock = vi.fn().mockResolvedValue({
  ok: true, status: 200,
  json: async () => ({ choices: [{ message: { content: '...' } }] }),
});
vi.stubGlobal('fetch', fetchMock);
```

The end-to-end test has a mock provider that speaks both wire formats (`mockAi` in `e2e/run.mjs`); use it for
anything that must work in a real browser.

Test at least: the request is not made when AI is off; the prompt contains what it should and leaves out what it
must not (for example salary); and a bad or empty reply is handled. Never put a real API key in a test or fixture.
