import { describe, expect, it } from 'vitest';
import { applyResultsToReport, buildApplicationRecord, summarizeApplications } from '../services/application-history';
import type { ApplicationRecord } from '../types/profile';
import type { FillReport } from '../types/form';

const report: FillReport = {
  url: 'https://job-boards.greenhouse.io/newco/jobs/123',
  title: 'Software Engineer',
  at: '2026-11-28T00:00:00.000Z',
  job: { title: 'Software Engineer', company: 'NewCo', description: 'Client integrations' },
  fields: [
    { id: '1', label: 'Why do you want to join?', kind: 'textarea', status: 'filled', value: 'I like client work.', reason: 'AI answer was grounded in your profile — review before submitting.' },
    { id: '2', label: 'Email', kind: 'email', status: 'filled', value: 'alex.morgan@example.com', reason: 'Matched "email" from your profile.' },
    { id: '3', label: 'Are you comfortable traveling?', kind: 'radio', status: 'filled', value: 'yes', reason: 'Reused your previous answer to a similar question (used 2×).' },
    { id: '4', label: 'Password', kind: 'text', status: 'missing', value: '', reason: 'Sensitive field.' },
    { id: '5', label: 'Attach resume', kind: 'file', status: 'filled', value: 'resume.pdf', reason: 'Uploaded resume.pdf.' },
  ],
  counts: { filled: 4, missing: 1, uncertain: 0, skipped: 0 },
  checks: { ready: false, issues: [], summary: 'Review manually.' },
};

describe('buildApplicationRecord', () => {
  it('stores every safe filled answer with its source', () => {
    const record = buildApplicationRecord(report);
    expect(record.company).toBe('NewCo');
    expect(record.position).toBe('Software Engineer');
    expect(record.jobDescription).toBe('Client integrations');
    expect(record.context.jobTitle).toBe('Software Engineer');
    expect(record.context.company).toBe('NewCo');
    expect(record.context.counts.filled).toBe(4);
    expect(record.fields.map((field) => field.source)).toEqual(['ai', 'profile', 'remembered']);
    expect(record.fields.some((field) => field.label === 'Password')).toBe(false);
    expect(record.fields.some((field) => field.kind === 'file')).toBe(false);
  });

  it('updates the same URL instead of creating a duplicate', () => {
    const existing: ApplicationRecord = {
      id: 'fixed-id', company: 'OldCo', position: 'Old role', jobUrl: report.url,
      createdAt: '2026-01-01T00:00:00.000Z', updatedAt: '2026-01-01T00:00:00.000Z',
      submittedAt: null, resumeId: null, status: 'saved', notes: 'Keep this', coverLetter: '', jobDescription: '', fields: [],
      context: {
        pageTitle: 'Old role', jobTitle: 'Old role', company: 'OldCo', jobDescription: '',
        url: report.url, filledAt: '2026-01-01T00:00:00.000Z',
        counts: { filled: 0, missing: 0, uncertain: 0, skipped: 0 }, checksSummary: '', frames: 1,
      },
    };
    const record = buildApplicationRecord(report, existing);
    expect(record.id).toBe('fixed-id');
    expect(record.createdAt).toBe(existing.createdAt);
    expect(record.notes).toBe('Keep this');
    expect(record.position).toBe('Software Engineer');
  });
});

describe('applyResultsToReport', () => {
  it('folds assistant edits into the report and the next saved application', () => {
    const updated = applyResultsToReport(report, [{
      id: '2', label: 'Email', kind: 'email', status: 'filled',
      value: 'new@example.com', reason: 'AI assistant applied your requested change — review before submitting.', source: 'ai',
    }]);
    expect(updated.fields.find((field) => field.id === '2')?.value).toBe('new@example.com');
    expect(updated.counts.filled).toBe(4);
    expect(updated.checks.summary).toContain('assistant change');
    expect(buildApplicationRecord(updated).fields.some((field) => field.answer === 'new@example.com')).toBe(true);
  });
});

describe('summarizeApplications', () => {
  it('creates compact AI context with job, description and answers', () => {
    const summary = summarizeApplications([buildApplicationRecord(report)]);
    expect(summary).toHaveLength(1);
    expect(summary[0]?.job).toBe('Software Engineer at NewCo');
    expect(summary[0]?.description).toBe('Client integrations');
    expect(JSON.stringify(summary)).toContain('I like client work.');
  });
});
