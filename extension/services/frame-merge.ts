import type { FillReport, FormIssue } from '../types/form';

export interface FrameResult {
  frameId: number;
  response?: FillReport | null;
  error?: string;
}

/** Merge independent per-frame reports into one review report without ID collisions. */
export function mergeFrameReports(results: FrameResult[], pageUrl: string): FillReport {
  const usable = results.filter((entry): entry is FrameResult & { response: FillReport } =>
    Boolean(entry.response && Array.isArray(entry.response.fields)));
  const main = usable.find((entry) => entry.frameId === 0)?.response;
  const metadata = main ?? usable[0]?.response;
  if (!metadata) throw new Error('No page frame responded. Refresh the page and try again.');

  const contributing = usable.filter((entry) => entry.response.fields.length > 0);
  const frameOf = (entry: FrameResult & { response: FillReport }) => entry.frameId;
  const prefix = (frameId: number, id: string) => frameId === 0 ? id : `frame${frameId}:${id}`;

  const fields = contributing.flatMap((entry) => entry.response.fields.map((field) => ({
    ...field,
    id: prefix(frameOf(entry), field.id),
    frameId: frameOf(entry),
    frameUrl: entry.response.url,
  })));

  const issues: FormIssue[] = contributing.flatMap((entry) =>
    (entry.response.checks?.issues ?? []).map((issue) => ({
      ...issue,
      fieldId: issue.fieldId ? prefix(frameOf(entry), issue.fieldId) : undefined,
      frameId: frameOf(entry),
    })));

  const counts = {
    filled: fields.filter((field) => field.status === 'filled').length,
    missing: fields.filter((field) => field.status === 'missing').length,
    uncertain: fields.filter((field) => field.status === 'uncertain').length,
    skipped: fields.filter((field) => field.status === 'skipped').length,
  };
  const blocking = issues.filter((issue) => issue.severity === 'blocking').length;

  return {
    ...metadata,
    url: pageUrl,
    at: new Date().toISOString(),
    fields,
    counts,
    checks: {
      ...metadata.checks,
      issues,
      ready: blocking === 0,
      summary: blocking
        ? `${blocking} blocking issue${blocking === 1 ? '' : 's'} across ${contributing.length || 1} frame(s). Review highlighted fields before submitting.`
        : `No blocking native-browser issues found across ${contributing.length || 1} frame(s). Review the page, then submit manually.`,
    },
    frames: contributing.length || 1,
  };
}
