import { isSensitiveQuestion, normalizeQuestion } from './answer-history';
import {
  newId, type AnswerSource, type ApplicationContext, type ApplicationFieldRecord, type ApplicationRecord,
} from '../types/profile';
import type { FillReport, FillResultField } from '../types/form';

/** Builds the local application record that becomes context for future AI answers. */
export function buildApplicationRecord(
  report: FillReport,
  existing?: ApplicationRecord,
  resumeId: string | null = existing?.resumeId ?? null,
): ApplicationRecord {
  const now = new Date().toISOString();
  return {
    id: existing?.id ?? newId(),
    company: report.job?.company || companyFromUrl(report.url),
    position: report.job?.title || report.title,
    jobUrl: report.url,
    createdAt: existing?.createdAt ?? now,
    updatedAt: now,
    submittedAt: existing?.submittedAt ?? null,
    resumeId,
    status: existing?.status ?? 'ready-to-submit',
    notes: existing?.notes ?? '',
    jobDescription: report.job?.description ?? existing?.jobDescription ?? '',
    fields: dedupeFields([
      ...buildFields(report),
      ...(existing?.fields ?? []),
    ]),
    context: buildContext(report, existing),
  };
}

function buildContext(report: FillReport, existing?: ApplicationRecord): ApplicationContext {
  return {
    pageTitle: report.title || existing?.context?.pageTitle || '',
    jobTitle: report.job?.title || existing?.context?.jobTitle || '',
    company: report.job?.company || companyFromUrl(report.url) || existing?.company || '',
    jobDescription: report.job?.description || existing?.context?.jobDescription || '',
    url: report.url,
    filledAt: report.at || new Date().toISOString(),
    counts: {
      filled: report.counts?.filled ?? 0,
      missing: report.counts?.missing ?? 0,
      uncertain: report.counts?.uncertain ?? 0,
      skipped: report.counts?.skipped ?? 0,
    },
    checksSummary: report.checks?.summary || '',
    frames: report.frames ?? 1,
  };
}

/** Refresh a saved report after explicit assistant edits were written to the page. */
export function applyResultsToReport(report: FillReport, results: FillResultField[]): FillReport {
  const byId = new Map(results.map((result) => [result.id, result]));
  const fields = report.fields.map((field) => {
    const result = byId.get(field.id);
    if (!result || result.status === 'skipped') return field;
    return {
      ...field,
      status: result.status,
      value: result.value,
      reason: result.reason,
      source: result.source ?? field.source,
    };
  });
  const applied = results.filter((result) => result.status === 'filled').length;
  return {
    ...report,
    fields,
    at: new Date().toISOString(),
    counts: {
      filled: fields.filter((field) => field.status === 'filled').length,
      missing: fields.filter((field) => field.status === 'missing').length,
      uncertain: fields.filter((field) => field.status === 'uncertain').length,
      skipped: fields.filter((field) => field.status === 'skipped').length,
    },
    checks: {
      ...report.checks,
      summary: [report.checks?.summary, applied
        ? `${applied} assistant change${applied === 1 ? '' : 's'} applied — review on the page before submitting.`
        : ''].filter(Boolean).join(' '),
    },
  };
}

function buildFields(report: FillReport): ApplicationFieldRecord[] {
  return report.fields
    .filter((field) => field.status === 'filled' && field.value && field.kind !== 'file' && !isSensitiveQuestion(field.label))
    .map((field) => ({
      label: field.label,
      question: normalizeQuestion(field.label),
      answer: field.value.slice(0, 2000),
      kind: field.kind,
      source: sourceFromReason(field.reason),
    }));
}

function dedupeFields(fields: ApplicationFieldRecord[]): ApplicationFieldRecord[] {
  const seen = new Map<string, ApplicationFieldRecord>();
  for (const field of fields) {
    if (!field.answer) continue;
    const key = `${field.question}::${field.answer}`;
    if (!seen.has(key)) seen.set(key, field);
  }
  return [...seen.values()];
}

export function sourceFromReason(reason: string): AnswerSource {
  if (/^AI\b/i.test(reason)) return 'ai';
  if (/^Reused\b/i.test(reason)) return 'remembered';
  if (/^(?:Matched|Built from|Uploaded)/i.test(reason)) return 'profile';
  return 'manual';
}

function companyFromUrl(url: string): string {
  try {
    const host = new URL(url).hostname.replace(/^www\./, '');
    return host.split('.')[0] ?? '';
  } catch {
    return '';
  }
}

/** Compact enough for an AI prompt but rich enough to reuse wording and facts. */
export function summarizeApplications(applications: ApplicationRecord[], limit = 20): Array<Record<string, unknown>> {
  return applications.slice(0, limit).map((application) => ({
    job: [application.position, application.company].filter(Boolean).join(' at '),
    url: application.jobUrl,
    date: application.createdAt.slice(0, 10),
    updated: application.updatedAt.slice(0, 10),
    description: (application.jobDescription || application.context?.jobDescription || '').slice(0, 900),
    checks: application.context?.checksSummary || '',
    answers: application.fields.slice(0, 60).map((field) => ({
      question: field.label,
      answer: field.answer.slice(0, 400),
      source: field.source,
    })),
  }));
}
