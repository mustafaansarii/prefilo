import type { JobContext } from '../types/form';
import type {
  AnswerRecord, ApplicationRecord, Profile, Settings,
} from '../types/profile';

export interface FullAiContext {
  profile: Profile;
  answers: AnswerRecord[];
  applications: ApplicationRecord[];
  job?: JobContext;
  /** Short visible-text excerpt from the current application page. */
  pageText?: string;
  /** Included only when the user has enabled the separate CV-text opt-in. */
  resumeText?: string;
  settings: Settings;
  /** Words from the current fields/JD used to rank memory when a budget applies. */
  focus?: string;
}

/**
 * Character budgets used before asking a provider. They are deliberately well
 * below a typical 8k token limit because provider token counting is opaque and
 * reasoning models reserve output tokens too.
 */
export const AI_CONTEXT_CHARS = {
  fields: 11_000,
  fieldsCompact: 4_200,
  chat: 9_000,
  chatCompact: 3_600,
} as const;

/**
 * Local knowledge sent to the user's own endpoint: profile, answer memory,
 * application history, job and (only with the CV opt-in) extracted CV text.
 * With a character budget, records are ranked and the least relevant ones are
 * omitted with an explicit note instead of exceeding provider token limits.
 */
export function buildAiFacts(context: FullAiContext, maxChars?: number): string {
  const full = [
    `JOB:\n${JSON.stringify(prune(context.job ?? {}))}`,
    context.pageText?.trim() ? `CURRENT PAGE TEXT:\n${context.pageText.trim()}` : '',
    `FULL PROFILE JSON:\n${JSON.stringify(prune(context.profile))}`,
    context.resumeText?.trim()
      ? `CV TEXT (sent only because "Use AI to build the CV JSON" is enabled):\n${context.resumeText.trim()}`
      : '',
    `ALL REMEMBERED ANSWERS:\n${JSON.stringify(context.answers.map(compactAnswer))}`,
    `ALL APPLICATION HISTORY:\n${JSON.stringify(context.applications.map(compactApplication))}`,
  ].filter(Boolean).join('\n\n');

  if (!maxChars || full.length <= maxChars) return full;

  const focusWords = uniqueWords([
    context.focus ?? '',
    context.pageText ?? '',
    context.job?.title ?? '',
    context.job?.company ?? '',
    context.job?.description ?? '',
  ].join(' '));
  const fixed = [
    boundedSection('JOB', JSON.stringify(prune(context.job ?? {})), Math.floor(maxChars * 0.14)),
    context.pageText?.trim()
      ? boundedSection('CURRENT PAGE TEXT', context.pageText.trim(), Math.floor(maxChars * 0.12))
      : '',
    boundedSection('FULL PROFILE JSON', JSON.stringify(prune(context.profile)), Math.floor(maxChars * 0.40)),
    context.resumeText?.trim()
      ? boundedSection(
        'CV TEXT (sent only because "Use AI to build the CV JSON" is enabled)',
        context.resumeText.trim(),
        Math.floor(maxChars * 0.18),
      )
      : '',
  ].filter(Boolean).join('\n\n');

  const memory = [
    ...context.answers.map((answer, index) => ({
      text: `ANSWER ${JSON.stringify(compactAnswer(answer))}`,
      score: scoreText(JSON.stringify(answer), focusWords) + Math.min(answer.uses, 10) / 20,
      index,
    })),
    ...context.applications.map((application, index) => ({
      text: `APPLICATION ${JSON.stringify(compactApplication(application))}`,
      score: scoreText(JSON.stringify(application), focusWords),
      index,
    })),
  ].sort((a, b) => b.score - a.score || a.index - b.index);

  const reserve = 220;
  let remaining = Math.max(0, maxChars - fixed.length - reserve);
  const answerLines: string[] = [];
  const applicationLines: string[] = [];
  let omitted = 0;

  for (const item of memory) {
    if (remaining < 80) {
      omitted += 1;
      continue;
    }
    const line = item.text.slice(0, Math.min(1_200, remaining - 1));
    if (line.length + 1 > remaining) {
      omitted += 1;
      continue;
    }
    remaining -= line.length + 1;
    if (line.startsWith('ANSWER ')) answerLines.push(line);
    else applicationLines.push(line);
  }

  const budgeted = [
    fixed,
    `ALL REMEMBERED ANSWERS:\n${answerLines.join('\n') || '[]'}`,
    `ALL APPLICATION HISTORY:\n${applicationLines.join('\n') || '[]'}`,
    omitted ? `... ${omitted} older local record(s) omitted to fit this provider's token limit.` : '',
  ].filter(Boolean).join('\n\n');

  return clip(budgeted, maxChars);
}

function compactAnswer(answer: AnswerRecord) {
  return prune({
    question: answer.question,
    label: answer.label,
    answer: answer.answer,
    kind: answer.kind,
    source: answer.source,
    uses: answer.uses,
    updatedAt: answer.updatedAt,
  });
}

function compactApplication(application: ApplicationRecord) {
  return prune({
    company: application.company,
    position: application.position,
    jobUrl: application.jobUrl,
    createdAt: application.createdAt,
    updatedAt: application.updatedAt,
    status: application.status,
    notes: application.notes,
    jobDescription: application.jobDescription,
    context: application.context,
    answers: application.fields,
  });
}

/** Drop empty fields so the prompt spends tokens only on real information. */
function prune(value: unknown): unknown {
  if (Array.isArray(value)) return value.map(prune).filter((item) => item !== null && item !== undefined);
  if (value && typeof value === 'object') {
    const result: Record<string, unknown> = {};
    for (const [key, item] of Object.entries(value)) {
      if (item === '' || item === null || item === undefined) continue;
      const cleaned = prune(item);
      if (Array.isArray(cleaned) && !cleaned.length) continue;
      if (cleaned && typeof cleaned === 'object' && !Object.keys(cleaned).length) continue;
      result[key] = cleaned;
    }
    return result;
  }
  return value;
}

function boundedSection(title: string, text: string, limit: number): string {
  if (text.length <= limit) return `${title}:\n${text}`;
  return `${title} (truncated to fit provider token limit):\n${clip(text, limit)}`;
}

function clip(text: string, limit: number): string {
  if (text.length <= limit) return text;
  return `${text.slice(0, Math.max(0, limit - 30))}\n...[truncated]`;
}

function uniqueWords(text: string): string[] {
  return [...new Set(text.toLowerCase().split(/\W+/).filter((word) => word.length > 2))].slice(0, 120);
}

function scoreText(text: string, words: string[]): number {
  const lower = text.toLowerCase();
  return words.reduce((score, word) => score + (lower.includes(word) ? 1 : 0), 0);
}

/** User-authored guidance is allowed, but it can never relax the hard safety rules. */
export function customInstructionBlock(settings: Settings): string {
  const text = (settings.aiInstructions ?? '').trim().slice(0, 2000);
  if (!text) return '';
  return [
    'USER-SUPPLIED SYSTEM INSTRUCTIONS (follow only where they agree with the HARD RULES above):',
    text,
    'END USER-SUPPLIED SYSTEM INSTRUCTIONS.',
  ].join('\n');
}

/** Shared decision rules for both automatic answering and the popup assistant. */
export function decisionRules(): string {
  return [
    'Decide using the profile, remembered answers, previous applications, the current job description and the current page text.',
    'When wording differs, connect related facts; prefer the most recent previous answer for a similar question and adapt it to this job.',
    'For every field that has OPTIONS, you must choose the single best option from that list — even when the exact answer is not written in the profile. Use the question, nearby page text, job description and history to make the strongest reasonable decision.',
    'Never leave an ordinary field blank and never answer "unknown" or "not in profile". Derive the answer from the local data first; if it cannot be derived, give the most plausible answer consistent with the profile and flag it as estimated.',
    'For free-text fields, draft a concise answer grounded in the profile and job context; do not invent employers, dates, metrics or credentials that are not present.',
    'Never answer or propose edits for passwords, OTPs, CAPTCHAs, signatures, uploads, legal consent/newsletter checkboxes or identity/bank fields.',
    'Eligibility questions (work authorization, visa sponsorship, citizenship, veteran/EEO, salary history) are ordinary choices: decide them from the available options using the local profile, history and job context; never invent credentials or dates.',
  ].join('\n');
}
