---
name: AI feature
description: Use when adding or changing anything in Prefilo that calls an AI provider - field answers, chat, CV parsing, cover letters, prompts, or what data is sent. Covers the privacy rules, the shared request helpers and how to test without a real provider.
---

# Work on an AI feature

AI in Prefilo is optional. The user supplies an OpenAI-compatible endpoint and key; requests go straight from the
browser to that endpoint. There is no project server.

## Where things are

| File | Role |
|---|---|
| `services/ai.ts` | Field answers; shared helpers `completionEndpoint`, `fetchWithCompactRetry`, `errorDetail`, `extractJsonObject` |
| `services/ai-context.ts` | Builds the facts block sent to the model and its size budgets |
| `services/chat.ts` | Popup assistant; validates proposed field edits |
| `services/cv-ai.ts` | CV text to structured profile |
| `services/cover-letter.ts` | Cover letter draft; the simplest example to copy |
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
6. **Bounded retries only.** Use `fetchWithCompactRetry`; it retries once on 413, 400 or 429 and never loops. Use an
   `AbortController` timeout.
7. **Fail soft.** On any error return a message for the UI. A failed AI call must not break filling.
8. **Update `PRIVACY.md`** whenever the data sent to the provider changes.

## Provider details

- Groq (`api.groq.com`) takes `max_completion_tokens` and, for `gpt-oss` models, `reasoning_effort`. Other providers
  take `max_tokens`. Existing calls show the branching.
- Strict JSON schema output is used only for models known to support it, with a fallback when the provider rejects it.

## Test without a provider

Stub `fetch` in a unit test, as `tests/effortless.test.ts` and `tests/tracker.test.ts` do:

```ts
const fetchMock = vi.fn().mockResolvedValue({
  ok: true, status: 200,
  json: async () => ({ choices: [{ message: { content: '...' } }] }),
});
vi.stubGlobal('fetch', fetchMock);
```

Test at least: the request is not made when AI is off; the prompt contains what it should and leaves out what it
must not (for example salary); and a bad or empty reply is handled. Never put a real API key in a test or fixture.
