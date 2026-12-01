import { useEffect, useState } from 'react';
import { createRoot } from 'react-dom/client';
import {
  AlertTriangle, CheckCircle2, Clipboard, ExternalLink, FileText, LoaderCircle, MessageCircle, MousePointerClick, Settings2, WandSparkles, XCircle,
} from 'lucide-react';
import '../../styles.css';
import { Button, Progress, Switch } from '../../components/ui';
import { getSettings, listResumes, loadProfile, updateSettings } from '../../storage/db';
import { autoFillBlockedOn, setSiteBlocked, siteHost } from '../../services/site-rules';
import { clearPageHighlights, runOnActiveTab } from '../../services/tab-bridge';
import type { ChatMessage, ChatResponse, FillReport, FillResultField } from '../../types/form';
import type { Profile, ResumeRecord } from '../../types/profile';

function Popup() {
  const [profile, setProfile] = useState<Profile | null>(null);
  const [resume, setResume] = useState<ResumeRecord | null>(null);
  const [page, setPage] = useState<{ host: string; supported: boolean; site: string | null; url: string } | null>(null);
  const [report, setReport] = useState<FillReport | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [aiEnabled, setAiEnabled] = useState(false);
  const [autoFill, setAutoFill] = useState(false);
  const [blockedSites, setBlockedSites] = useState<string[]>([]);
  const [reloadHint, setReloadHint] = useState(false);
  const [chatOpen, setChatOpen] = useState(false);
  const [chatBusy, setChatBusy] = useState(false);
  const [chatInput, setChatInput] = useState('');
  const [chat, setChat] = useState<ChatMessage[]>([]);
  const [chatError, setChatError] = useState('');

  useEffect(() => {
    void (async () => {
      setProfile(await loadProfile());
      setResume((await listResumes())[0] ?? null);
      const [tab] = await browser.tabs.query({ active: true, currentWindow: true });
      const url = tab?.url ?? '';
      const supported = /^https?:\/\//.test(url);
      let host = 'Unsupported page';
      try { host = supported ? new URL(url).host : host; } catch { /* keep fallback */ }
      setPage({ host, supported, site: siteHost(url), url });
      const settings = await getSettings();
      setAiEnabled(settings.aiEnabled && settings.aiProvider === 'openai-compatible' && Boolean(settings.aiApiKey));
      setAutoFill(settings.autoFill);
      setBlockedSites(settings.autoFillBlockedSites);
      const saved = await browser.runtime.sendMessage({ type: 'JAA_REPORT_GET' }) as FillReport | null;
      // Only restore an exact tab/URL match — a different job on the same host must not show stale fields.
      if (saved?.url === url && saved.tabId === tab?.id && supported) setReport(saved);
    })();
  }, []);

  async function fill() {
    if (!profile) return;
    setBusy(true);
    setError('');
    setReport(null);
    try {
      const result = await runOnActiveTab(profile, Boolean(resume));
      await browser.runtime.sendMessage({ type: 'JAA_REPORT_SAVE', report: result }).catch(() => undefined);
      setReport(result);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'Autofill failed.');
    } finally {
      setBusy(false);
    }
  }

  async function toggleAutoFill(on: boolean) {
    // Policy can force this off, so show what was actually saved.
    const next = await updateSettings({ autoFill: on });
    setAutoFill(next.autoFill);
    setReloadHint(next.autoFill);
  }

  async function toggleSite(on: boolean) {
    if (!page?.site) return;
    const next = await updateSettings({ autoFillBlockedSites: setSiteBlocked(blockedSites, page.site, !on) });
    setBlockedSites(next.autoFillBlockedSites);
    setReloadHint(on);
  }

  async function clear() {
    await clearPageHighlights();
    setReport(null);
  }

  async function askAssistant(question: string) {
    const text = question.trim();
    if (!text || chatBusy) return;
    const history = chat;
    setChat((current) => [...current, { role: 'user', text }]);
    setChatInput('');
    setChatOpen(true);
    setChatBusy(true);
    setChatError('');
    try {
      const response = await browser.runtime.sendMessage({
        type: 'JAA_CHAT',
        question: text,
        history,
        report,
      }) as ChatResponse;
      setChat((current) => [...current, { role: 'assistant', text: response.answer }]);
      if (response.updatedReport) setReport(response.updatedReport);
      if (response.error) setChatError(response.error);
    } catch {
      setChat((current) => [...current, {
        role: 'assistant',
        text: 'The assistant could not be reached. Local checks are still available in the review panel.',
      }]);
    } finally {
      setChatBusy(false);
    }
  }

  function askAboutField(field: FillResultField) {
    void askAssistant(`Why was "${field.label}" ${field.status}? ${field.reason}`);
  }

  function openDashboard(hash = '') {
    void browser.tabs.create({ url: browser.runtime.getURL(`/options.html${hash}`) });
  }

  const ready = Boolean(page?.supported && profile?.contact.fullName);
  const siteBlocked = Boolean(page && autoFillBlockedOn(page.url, { autoFillBlockedSites: blockedSites }));

  return (
    <div className="w-[380px]">
      <header className="flex items-center justify-between border-b border-white/70 bg-white/60 px-4 py-3 backdrop-blur-xl">
        <div className="flex items-center gap-2.5">
          <img src="/icons/icon-48.png" alt="" className="h-9 w-9 rounded-xl shadow-md shadow-brand-500/30" />
          <div>
            <p className="text-sm font-bold leading-tight tracking-tight text-ink-900">Prefilo</p>
            <p className="text-[10px] text-ink-500">Your private application co-pilot</p>
          </div>
        </div>
        <Button variant="secondary" size="sm" aria-label="Open dashboard" title="Open dashboard" onClick={() => openDashboard()} className="h-8 w-8 px-0! py-0!">
          <Settings2 size={15} />
        </Button>
      </header>

      <main className="scroll-thin max-h-[560px] space-y-3 overflow-y-auto px-3 py-3">
        <section className="hero-surface relative overflow-hidden rounded-[26px] p-4 text-white shadow-lg shadow-brand-700/25">
          <div className="hero-rings pointer-events-none absolute inset-0" />
          <div className="relative">
            <div className="flex items-center justify-between gap-2">
              <span className="flex items-center gap-1.5 text-[10px] font-semibold uppercase tracking-wider text-white/80">
                <span className="live-dot h-1.5 w-1.5 rounded-full bg-emerald-300" /> Current page
              </span>
              {page && (
                <span className={`rounded-full px-2 py-0.5 text-[10px] font-semibold ${page.supported ? 'bg-white/20 text-white' : 'bg-white text-red-700'}`}>
                  {page.supported ? 'Supported' : 'Unsupported'}
                </span>
              )}
            </div>
            <p className="mt-1.5 truncate text-[15px] font-semibold tracking-tight">{page?.host ?? 'Detecting…'}</p>

            {report ? (
              <div className="mt-3 rounded-2xl border border-white/25 bg-white/15 p-3 backdrop-blur-sm">
                <div className="flex items-end justify-between gap-2">
                  <div>
                    <p className="text-[10px] font-medium uppercase tracking-wider text-white/75">Last fill</p>
                    <p className="mt-0.5 text-[11px] text-white/85">Review before you submit</p>
                  </div>
                  <p className="text-2xl font-bold leading-none tabular-nums">
                    {report.counts.filled}<span className="text-sm font-medium text-white/75">/{report.fields.length}</span>
                  </p>
                </div>
                <div className="mt-2.5 h-1.5 overflow-hidden rounded-full bg-white/25">
                  <div className="h-full rounded-full bg-white transition-all duration-500" style={{ width: `${report.fields.length ? Math.round(report.counts.filled / report.fields.length * 100) : 0}%` }} />
                </div>
                <div className="mt-2 flex flex-wrap gap-x-3 gap-y-0.5 text-[10px] text-white/85">
                  <span>{report.counts.filled} filled</span>
                  <span>{report.counts.missing + report.counts.uncertain} to review</span>
                  <span>{report.counts.skipped} manual</span>
                </div>
              </div>
            ) : (
              <p className="mt-2 max-w-[300px] text-[11px] leading-relaxed text-white/85">
                {autoFill && siteBlocked
                  ? 'Auto-fill is off for this site. Press Fill when you are ready, review every answer, then submit it yourself.'
                  : autoFill
                  ? 'Auto-fill is on for detected job forms. Review every answer on the page, then submit it yourself.'
                  : 'Auto-fill is off. Press Fill when you are ready, review every answer, then submit it yourself.'}
              </p>
            )}

            <Button variant="light" size="lg" className="mt-3.5 w-full" disabled={!ready || busy} onClick={() => void fill()}>
              {busy ? <LoaderCircle size={16} className="animate-spin" /> : <WandSparkles size={16} />}
              {busy ? 'Filling…' : 'Fill this form now'}
            </Button>
            <p className="mt-2.5 text-center text-[10px] text-white/75">
              or press <kbd className="rounded-md bg-white/20 px-1.5 py-0.5 font-semibold text-white">Alt</kbd> + <kbd className="rounded-md bg-white/20 px-1.5 py-0.5 font-semibold text-white">F</kbd> on the page
            </p>
          </div>
        </section>

        <div className="surface grid grid-cols-3 divide-x divide-brand-100 rounded-3xl">
          <MiniStat label="Profile" value={profile?.contact.fullName?.split(' ')[0] ?? 'Missing'} ok={Boolean(profile?.contact.fullName)} />
          <MiniStat label="CV" value={resume ? 'Stored' : 'None'} ok={Boolean(resume)} />
          <MiniStat label="AI" value={aiEnabled ? 'On' : 'Off'} ok={aiEnabled} />
        </div>

        <div className="surface divide-y divide-brand-100 rounded-3xl">
          <SwitchRow
            label="Auto-fill job forms"
            description={autoFill ? 'Fills detected job forms when they load.' : 'Off everywhere. Use the Fill button or Alt + F.'}
            checked={autoFill}
            onChange={(on) => void toggleAutoFill(on)}
          />
          {autoFill && page?.site && (
            <SwitchRow
              label={`Auto-fill on ${page.site}`}
              description={siteBlocked ? 'Off for this site. The Fill button still works.' : 'On for this site.'}
              checked={!siteBlocked}
              onChange={(on) => void toggleSite(on)}
            />
          )}
          {reloadHint && <p className="px-4 py-2 text-[10px] leading-snug text-slate-500">Reload the page for auto-fill to start on it.</p>}
        </div>

        {!ready && (
          <p role="status" className="rounded-2xl border border-amber-200/80 bg-amber-50/90 px-3.5 py-2.5 text-[11px] leading-snug text-amber-900">
            Open an http(s) job page and add your name in the dashboard first.
          </p>
        )}
        {error && <p role="alert" className="rounded-2xl border border-red-200/80 bg-red-50/90 px-3.5 py-2.5 text-[11px] leading-snug text-red-700">{error}</p>}

        {report && <ReviewPanel report={report} onClear={() => void clear()} onAsk={askAboutField} />}

        <section className="surface overflow-hidden rounded-3xl">
          <button
            type="button"
            aria-expanded={chatOpen}
            className="flex w-full items-center justify-between gap-2 px-4 py-3 text-left transition-colors hover:bg-white/70 focus:outline-none focus-visible:bg-white/70"
            onClick={() => setChatOpen((open) => !open)}
          >
            <span className="flex items-center gap-2.5">
              <span className="orb h-9 w-9"><MessageCircle size={15} /></span>
              <span>
                <span className="block text-xs font-bold text-ink-900">Ask about this form</span>
                <span className="block text-[10px] text-slate-500">{chat.length ? `${chat.length} messages` : 'Local help, always available'}</span>
              </span>
            </span>
            <span className="text-[11px] font-semibold text-brand-700">{chatOpen ? 'Hide' : 'Open'}</span>
          </button>
          {chatOpen && (
            <div className="border-t border-brand-100 p-3">
              <div className="mb-2 flex flex-wrap gap-1.5">
                {[
                  'How do I fix blocking issues?',
                  'Why was a field skipped?',
                  'Shorten my longest answer',
                  'What should I check before submitting?',
                ].map((prompt) => (
                  <button
                    key={prompt}
                    type="button"
                    className="rounded-full border border-brand-200/80 bg-white/90 px-2.5 py-1 text-[10px] font-medium text-ink-700 transition-colors hover:border-brand-300 hover:bg-brand-50 hover:text-brand-700"
                    onClick={() => void askAssistant(prompt)}
                  >
                    {prompt}
                  </button>
                ))}
              </div>
              <div className="inset scroll-thin max-h-52 space-y-2 overflow-y-auto p-2.5">
                {chat.length === 0 && (
                  <p className="px-1 py-1 text-[10px] leading-relaxed text-slate-500">
                    Ask why a field was skipped, what to fix, or ask me to rewrite an ordinary answer. I never fill secrets or press Submit.
                  </p>
                )}
                {chat.map((message, index) => (
                  <div
                    key={`${message.role}-${index}`}
                    className={`fade-up whitespace-pre-wrap rounded-2xl px-2.5 py-2 text-[10px] leading-relaxed ${
                      message.role === 'user' ? 'aurora-fill ml-8' : 'mr-8 bg-brand-50 text-ink-700'
                    }`}
                  >
                    {message.text}
                  </div>
                ))}
                {chatBusy && <p className="px-1 text-[10px] text-slate-400">Thinking…</p>}
              </div>
              {chatError && <p className="mt-2 text-[10px] leading-snug text-amber-700">{chatError}</p>}
              <div className="mt-2 flex gap-1.5">
                <input
                  aria-label="Ask a question about this form"
                  className="field field-accent min-w-0 flex-1 rounded-full px-3.5 py-2 text-[11px]"
                  value={chatInput}
                  placeholder="Ask a question…"
                  onChange={(event) => setChatInput(event.target.value)}
                  onKeyDown={(event) => { if (event.key === 'Enter') void askAssistant(chatInput); }}
                />
                <Button size="sm" disabled={chatBusy || !chatInput.trim()} onClick={() => void askAssistant(chatInput)}>Ask</Button>
              </div>
              <p className="mt-2 px-1 text-[9px] leading-snug text-slate-500">
                {aiEnabled
                  ? 'AI answers go directly to your configured provider. Nothing is stored in a cloud.'
                  : 'Local diagnostics are on. Enable AI in the dashboard for tailored explanations.'}
              </p>
            </div>
          )}
        </section>

        <div className="grid grid-cols-2 gap-2">
          <Button variant="secondary" size="sm" onClick={() => openDashboard()}><Settings2 size={14} /> Dashboard</Button>
          <Button variant="secondary" size="sm" onClick={() => openDashboard('#cv')}><FileText size={14} /> Upload CV</Button>
        </div>

        <div className="surface flex items-start gap-2.5 rounded-3xl px-3.5 py-3 text-[11px] leading-snug text-ink-700">
          <MousePointerClick size={14} className="mt-0.5 shrink-0 text-brand-600" />
          <span>Colored outlines show what was filled. Review everything and <strong>submit manually</strong> — this extension never presses Submit.</span>
        </div>
      </main>
    </div>
  );
}

function SwitchRow({ label, description, checked, onChange }: {
  label: string;
  description: string;
  checked: boolean;
  onChange: (checked: boolean) => void;
}) {
  return (
    <div className="flex items-center justify-between gap-3 px-4 py-3">
      <div className="min-w-0">
        <p className="truncate text-xs font-semibold text-ink-900">{label}</p>
        <p className="mt-0.5 text-[10px] leading-snug text-slate-500">{description}</p>
      </div>
      <Switch checked={checked} onChange={onChange} label={label} />
    </div>
  );
}

function MiniStat({ label, value, ok }: { label: string; value: string; ok: boolean }) {
  return (
    <div className="px-3 py-3 text-center">
      <p className="text-[9px] font-semibold uppercase tracking-wider text-slate-500">{label}</p>
      <p className={`mt-1 flex items-center justify-center gap-1.5 text-xs font-bold ${ok ? 'text-ink-900' : 'text-slate-500'}`} title={value}>
        <span className={`h-1.5 w-1.5 shrink-0 rounded-full ${ok ? 'bg-emerald-500' : 'bg-slate-300'}`} />
        <span className="truncate">{value}</span>
      </p>
    </div>
  );
}

type GroupKey = 'profile' | 'remembered' | 'ai' | 'attention' | 'manual';

const sourceGroups: Array<{ key: GroupKey; label: string }> = [
  { key: 'profile', label: 'Filled from profile' },
  { key: 'remembered', label: 'Reused saved answers' },
  { key: 'ai', label: 'AI answered' },
  { key: 'attention', label: 'Needs attention' },
  { key: 'manual', label: 'Manual only' },
];

function groupFor(field: FillResultField): GroupKey {
  if (field.status === 'missing' || field.status === 'uncertain') return 'attention';
  if (field.status === 'skipped') return 'manual';
  if (field.source === 'remembered') return 'remembered';
  if (field.source === 'ai') return 'ai';
  return 'profile';
}

function ReviewPanel({ report, onClear, onAsk }: { report: FillReport; onClear: () => void; onAsk: (field: FillResultField) => void }) {
  const [copied, setCopied] = useState(false);
  const checks = report.checks;
  const issues = checks?.issues ?? [];

  async function copyDebug() {
    try {
      await navigator.clipboard.writeText(JSON.stringify(report, null, 2));
      setCopied(true);
      setTimeout(() => setCopied(false), 1500);
    } catch {
      setCopied(false);
    }
  }

  return (
    <section className="surface fade-up overflow-hidden rounded-3xl">
      <div className="flex items-center justify-between gap-2 border-b border-brand-100 px-4 py-3">
        <div>
          <p className="text-xs font-bold text-ink-900">Review</p>
          <p className="text-[10px] text-slate-500">{report.fields.length} fields detected</p>
        </div>
        <Button variant="ghost" size="sm" onClick={onClear}>Clear marks</Button>
      </div>

      {checks && (
        <div className={`border-b border-brand-100 px-4 py-3 ${checks.ready ? 'bg-emerald-50/70' : 'bg-red-50/70'}`}>
          <div className="flex items-start gap-2">
            {checks.ready
              ? <CheckCircle2 size={15} className="mt-0.5 shrink-0 text-emerald-700" />
              : <AlertTriangle size={15} className="mt-0.5 shrink-0 text-red-700" />}
            <p className={`flex-1 text-[11px] font-medium leading-snug ${checks.ready ? 'text-emerald-900' : 'text-red-900'}`}>
              {checks.summary}
            </p>
          </div>
          {issues.length > 0 && (
            <ul className="mt-2 space-y-1">
              {issues.slice(0, 6).map((issue, index) => (
                <li key={`${issue.fieldId}-${index}`} className="text-[10px] leading-snug text-slate-600">
                  <span className="font-semibold">{issue.label}:</span> {issue.message}
                </li>
              ))}
            </ul>
          )}
          <button
            type="button"
            className="mt-2 inline-flex items-center gap-1 text-[10px] font-semibold text-brand-700 hover:underline"
            onClick={() => void copyDebug()}
          >
            <Clipboard size={11} /> {copied ? 'Copied' : 'Copy debug JSON'}
          </button>
        </div>
      )}

      <div className="px-4 py-3">
        <Progress
          value={report.counts.filled}
          total={report.fields.length || 1}
          label="Filled from your data"
          tone={report.counts.filled === report.fields.length ? 'green' : 'brand'}
        />
        <div className="mt-3 grid grid-cols-4 gap-1.5">
          {([
            ['green', 'Filled', report.counts.filled],
            ['red', 'Missing', report.counts.missing],
            ['amber', 'Review', report.counts.uncertain],
            ['slate', 'Manual', report.counts.skipped],
          ] as const).map(([tone, label, count]) => (
            <div key={label} className={`rounded-xl px-1 py-2 text-center ${
              tone === 'green' ? 'bg-emerald-50' : tone === 'red' ? 'bg-red-50' : tone === 'amber' ? 'bg-amber-50' : 'bg-brand-50'
            }`}>
              <p className="text-sm font-bold tabular-nums text-ink-900">{count}</p>
              <p className="text-[9px] font-medium text-slate-500">{label}</p>
            </div>
          ))}
        </div>
      </div>

      <div className="scroll-thin max-h-80 space-y-2.5 overflow-y-auto border-t border-brand-100 p-2.5">
        {report.fields.length === 0 && <p className="p-3 text-center text-[11px] text-slate-500">No form fields detected on this page.</p>}
        {sourceGroups.map((group) => {
          const fields = report.fields.filter((field) => groupFor(field) === group.key);
          if (!fields.length) return null;
          return (
            <div key={group.key}>
              <p className="px-1.5 pb-1.5 text-[9px] font-bold uppercase tracking-widest text-slate-500">{group.label} · {fields.length}</p>
              <div className="space-y-1.5">
                {fields.map((field) => {
                  const Icon = field.status === 'filled' ? CheckCircle2 : field.status === 'skipped' ? XCircle : AlertTriangle;
                  const iconClass = field.status === 'filled' ? 'text-emerald-600' : field.status === 'missing' ? 'text-red-600' : field.status === 'skipped' ? 'text-slate-400' : 'text-amber-600';
                  return (
                    <div key={field.id} className="inset px-3 py-2 transition-colors hover:border-brand-300">
                      <div className="flex items-start gap-2">
                        <Icon size={13} className={`mt-0.5 shrink-0 ${iconClass}`} />
                        <div className="min-w-0 flex-1">
                          <p className="truncate text-[11px] font-semibold text-ink-900">{field.label}</p>
                          <p className="text-[10px] leading-snug text-slate-500">{field.reason}</p>
                          {field.status === 'filled' && field.value && field.value !== '__RESUME__' && (
                            <p className="mt-0.5 truncate text-[10px] text-emerald-700" title={field.value}>{field.value.slice(0, 80)}</p>
                          )}
                          <button
                            type="button"
                            className="mt-1 text-[10px] font-semibold text-brand-700 hover:underline"
                            onClick={() => onAsk(field)}
                          >
                            Ask why
                          </button>
                        </div>
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>
          );
        })}
      </div>
      <div className="flex items-center gap-1.5 border-t border-brand-100 px-4 py-2.5 text-[10px] text-slate-500">
        <ExternalLink size={11} /> Review the page itself — outlines mark green / amber / red fields.
      </div>
    </section>
  );
}

createRoot(document.getElementById('root')!).render(<Popup />);
