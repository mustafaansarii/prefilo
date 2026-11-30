import { useState } from 'react';
import { Clipboard, Download, History, LoaderCircle, PenLine, Trash2 } from 'lucide-react';
import { Badge, Button, Card, EmptyState, TextAreaField, type Tone } from './ui';
import { applicationsToCsv, statusLabel, TRACKER_STATUSES } from '../services/application-history';
import { draftCoverLetter } from '../services/cover-letter';
import { updateApplication } from '../storage/db';
import type { ApplicationRecord, ApplicationStatus, Profile, Settings } from '../types/profile';

type Filter = 'all' | ApplicationStatus;

const STATUS_TONE: Record<ApplicationStatus, Tone> = {
  saved: 'slate',
  filling: 'slate',
  'ready-to-submit': 'slate',
  applied: 'brand',
  interview: 'amber',
  offer: 'green',
  rejected: 'red',
};

/** Legacy values are shown as the first stage so the select always has a match. */
function stage(status: ApplicationStatus): ApplicationStatus {
  return TRACKER_STATUSES.some((item) => item.value === status) ? status : 'ready-to-submit';
}

export function ApplicationTracker({ applications, profile, settings, resumeText, onChanged, onRemove, onClear, onToast }: {
  applications: ApplicationRecord[];
  profile: Profile;
  settings: Settings;
  /** Passed only when the separate CV-text opt-in is on. */
  resumeText?: string;
  onChanged: (application: ApplicationRecord) => void;
  onRemove: (id: string) => void;
  onClear: () => void;
  onToast: (message: string, tone?: 'slate' | 'green' | 'red' | 'amber') => void;
}) {
  const [filter, setFilter] = useState<Filter>('all');
  const [drafting, setDrafting] = useState<string | null>(null);
  const [draftCount, setDraftCount] = useState(0);

  const visible = filter === 'all' ? applications : applications.filter((item) => stage(item.status) === filter);
  const count = (status: ApplicationStatus) => applications.filter((item) => stage(item.status) === status).length;

  async function patch(id: string, change: Partial<Pick<ApplicationRecord, 'status' | 'notes' | 'coverLetter'>>) {
    const updated = await updateApplication(id, change);
    if (updated) onChanged(updated);
    return updated;
  }

  function exportCsv() {
    // The BOM makes Excel read the file as UTF-8.
    const url = URL.createObjectURL(new Blob([`\uFEFF${applicationsToCsv(applications)}`], { type: 'text/csv;charset=utf-8' }));
    const link = document.createElement('a');
    link.href = url;
    link.download = 'job-applications.csv';
    link.click();
    URL.revokeObjectURL(url);
    onToast('Applications exported as CSV.', 'green');
  }

  async function draft(application: ApplicationRecord) {
    setDrafting(application.id);
    try {
      const result = await draftCoverLetter(profile, application, settings, resumeText);
      if (!result.text) {
        onToast(result.error ?? 'Could not draft a cover letter.', 'amber');
        return;
      }
      await patch(application.id, { coverLetter: result.text });
      // Remount the editor so it shows the new draft instead of the old text.
      setDraftCount((value) => value + 1);
      onToast('Cover letter drafted. Review and edit it before you use it.', 'green');
    } finally {
      setDrafting(null);
    }
  }

  async function copy(text: string) {
    try {
      await navigator.clipboard.writeText(text);
      onToast('Cover letter copied.', 'green');
    } catch {
      onToast('Could not copy. Select the text and copy it manually.', 'amber');
    }
  }

  return (
    <Card
      title="Application tracker"
      description="Every filled form is saved here and used as context for the next application. Set the status yourself as things move on."
      icon={<History size={18} />}
      action={
        <div className="flex shrink-0 flex-wrap justify-end gap-2">
          <Button variant="secondary" size="sm" disabled={!applications.length} onClick={exportCsv}><Download size={14} /> Export CSV</Button>
          <Button variant="secondary" size="sm" disabled={!applications.length} onClick={onClear}>Clear history</Button>
        </div>
      }
    >
      {applications.length === 0 ? (
        <EmptyState
          icon={<History size={28} />}
          title="No applications saved yet"
          description="Fill any job application and its answers will appear here for reuse on the next form."
        />
      ) : (
        <div className="space-y-4">
          <div className="flex flex-wrap gap-1.5">
            {([['all', 'All', applications.length], ...TRACKER_STATUSES.map((item) => [item.value, item.label, count(item.value)])] as Array<[Filter, string, number]>).map(([key, label, total]) => (
              <button
                key={key}
                type="button"
                aria-pressed={filter === key}
                onClick={() => setFilter(key)}
                className={`rounded-full border px-3 py-1.5 text-[11px] font-semibold transition-colors ${filter === key ? 'border-brand-500 bg-brand-600 text-white' : 'border-slate-200 bg-white text-slate-600 hover:border-brand-200 hover:text-brand-700'}`}
              >
                {label} <span className="tabular-nums opacity-70">{total}</span>
              </button>
            ))}
          </div>

          {visible.length === 0 && <p className="py-4 text-center text-xs text-slate-500">No applications with this status.</p>}

          <div className="space-y-3">
            {visible.map((application) => (
              <div key={application.id} className="rounded-2xl border border-slate-200 bg-slate-50/70 p-4">
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div className="min-w-0 flex-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <p className="truncate text-sm font-semibold text-slate-900">
                        {application.position || 'Application'} {application.company && <span className="font-medium text-slate-500">at {application.company}</span>}
                      </p>
                      <Badge tone={STATUS_TONE[application.status]}>{statusLabel(application.status)}</Badge>
                    </div>
                    <a href={application.jobUrl} target="_blank" rel="noreferrer" className="mt-1 block truncate text-[11px] text-brand-700 hover:underline">{application.jobUrl}</a>
                    <p className="mt-2 text-[11px] text-slate-500">
                      {application.fields.length} saved answers · filled {new Date(application.context?.filledAt || application.createdAt).toLocaleDateString()}
                      {application.submittedAt && ` · applied ${new Date(application.submittedAt).toLocaleDateString()}`}
                    </p>
                  </div>
                  <div className="flex shrink-0 items-center gap-2">
                    <label className="sr-only" htmlFor={`status-${application.id}`}>Status</label>
                    <select
                      id={`status-${application.id}`}
                      value={stage(application.status)}
                      onChange={(event) => void patch(application.id, { status: event.target.value as ApplicationStatus })}
                      className="rounded-full border border-slate-200 bg-white px-3 py-1.5 text-xs font-semibold text-ink-700 outline-none transition-colors hover:border-brand-200 focus:border-brand-400 focus:ring-2 focus:ring-brand-100"
                    >
                      {TRACKER_STATUSES.map((item) => <option key={item.value} value={item.value}>{item.label}</option>)}
                    </select>
                    <Button variant="ghost" size="sm" aria-label="Remove application" onClick={() => onRemove(application.id)}>
                      <Trash2 size={14} />
                    </Button>
                  </div>
                </div>

                <div className="mt-3">
                  <TextAreaField
                    key={`notes-${application.id}`}
                    label="Notes"
                    rows={2}
                    defaultValue={application.notes}
                    placeholder="Recruiter name, interview date, follow-up…"
                    onBlur={(event) => {
                      if (event.target.value !== application.notes) void patch(application.id, { notes: event.target.value });
                    }}
                  />
                </div>

                <div className="mt-3 flex flex-wrap items-center gap-2">
                  <Button variant="secondary" size="sm" disabled={drafting !== null} onClick={() => void draft(application)}>
                    {drafting === application.id ? <LoaderCircle size={14} className="animate-spin" /> : <PenLine size={14} />}
                    {drafting === application.id ? 'Drafting…' : application.coverLetter ? 'Redraft cover letter' : 'Draft cover letter'}
                  </Button>
                  {application.coverLetter && (
                    <Button variant="secondary" size="sm" onClick={() => void copy(application.coverLetter)}><Clipboard size={14} /> Copy letter</Button>
                  )}
                  {!settings.aiEnabled && <span className="text-[11px] text-slate-500">Needs AI turned on in AI settings.</span>}
                </div>

                {application.coverLetter && (
                  <div className="mt-3">
                    <TextAreaField
                      key={`letter-${application.id}-${draftCount}`}
                      label="Cover letter draft"
                      rows={9}
                      defaultValue={application.coverLetter}
                      hint="Drafted by AI from your profile and this job description. Check every claim, then copy it. Edits are saved when you click away."
                      onBlur={(event) => {
                        if (event.target.value !== application.coverLetter) void patch(application.id, { coverLetter: event.target.value });
                      }}
                    />
                  </div>
                )}

                <details className="mt-3">
                  <summary className="cursor-pointer text-xs font-medium text-brand-700">View saved context and answers</summary>
                  <div className="mt-2 space-y-2">
                    <p className="text-[11px] text-slate-600"><span className="font-medium">Page:</span> {application.context?.pageTitle || application.position || '—'}</p>
                    <p className="text-[11px] text-slate-600"><span className="font-medium">Check:</span> {application.context?.checksSummary || 'No blocking native-browser issues found.'}</p>
                    {application.jobDescription && (
                      <p className="whitespace-pre-wrap rounded-lg bg-white p-2 text-[11px] leading-relaxed text-slate-600">
                        <span className="font-medium">Job description:</span> {application.jobDescription}
                      </p>
                    )}
                    {application.fields.map((field, index) => (
                      <p key={`${field.question}-${index}`} className="text-[11px] text-slate-600">
                        <span className="font-medium">{field.label}:</span> {field.answer}
                      </p>
                    ))}
                  </div>
                </details>
              </div>
            ))}
          </div>
        </div>
      )}
    </Card>
  );
}
