import { describe, expect, it } from 'vitest';
import { mergeFrameReports } from '../services/frame-merge';
import type { FillReport } from '../types/form';

const report = (frameId: number, id: string, label: string, status: 'filled' | 'missing' = 'filled'): FillReport => ({
  url: frameId === 0 ? 'https://jobs.example/apply/1' : 'https://embed.example/form',
  title: frameId === 0 ? 'Software Engineer' : 'Application form',
  at: '2026-01-01T00:00:00.000Z',
  job: { title: 'Software Engineer', company: 'Example', description: '' },
  fields: [{ id, label, kind: 'text', status, value: status === 'filled' ? 'Alex' : '', reason: 'test' }],
  counts: { filled: status === 'filled' ? 1 : 0, missing: status === 'filled' ? 0 : 1, uncertain: 0, skipped: 0 },
  checks: {
    ready: status === 'filled',
    issues: status === 'filled' ? [] : [{ fieldId: id, label, severity: 'blocking', message: 'Empty' }],
    summary: status === 'filled' ? 'OK' : 'Needs attention',
  },
});

describe('mergeFrameReports', () => {
  it('prefixes duplicate field IDs and merges counts and checks', () => {
    const merged = mergeFrameReports([
      { frameId: 0, response: report(0, 'jaa-field-1', 'First Name') },
      { frameId: 3, response: report(3, 'jaa-field-1', 'Cover letter', 'missing') },
    ], 'https://jobs.example/apply/1');

    expect(merged.fields.map((field) => field.id)).toEqual(['jaa-field-1', 'frame3:jaa-field-1']);
    expect(merged.fields[1]?.frameId).toBe(3);
    expect(merged.counts).toEqual({ filled: 1, missing: 1, uncertain: 0, skipped: 0 });
    expect(merged.checks.ready).toBe(false);
    expect(merged.checks.issues[0]?.fieldId).toBe('frame3:jaa-field-1');
    expect(merged.url).toBe('https://jobs.example/apply/1');
    expect(merged.title).toBe('Software Engineer');
    expect(merged.frames).toBe(2);
  });

  it('uses an iframe report when the main frame has no fields', () => {
    const empty = report(0, 'unused', 'unused');
    empty.fields = [];
    const merged = mergeFrameReports([
      { frameId: 0, response: empty },
      { frameId: 2, response: report(2, 'jaa-field-9', 'Email') },
    ], 'https://jobs.example/apply/2');
    expect(merged.fields).toHaveLength(1);
    expect(merged.fields[0]?.frameId).toBe(2);
    expect(merged.frames).toBe(1);
  });

  it('fails clearly when no frame responds', () => {
    expect(() => mergeFrameReports([{ frameId: 0, error: 'no listener' }], 'https://jobs.example/apply')).toThrow(/No page frame responded/);
  });
});
