import { useEffect, useState } from 'react';
import { createRoot } from 'react-dom/client';
import {
  AlertTriangle, CheckCircle2, Clipboard, ExternalLink, FileText, LoaderCircle, LockKeyhole, MessageCircle, MousePointerClick, Settings2, WandSparkles, XCircle,
} from 'lucide-react';
import '../../styles.css';
import { Badge, Button, Progress } from '../../components/ui';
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
    <div className="w-[380px] bg-[#f7f9fc]">
      <header className="flex items-center justify-between border-b border-slate-200/80 bg-white px-4 py-3">
        <div className="flex items-center gap-2.5">
          <img src="/icons/icon-32.png" alt="" className="h-9 w-9 rounded-xl shadow-sm" />
          <div>
            <p className="text-[13px] font-bold leading-tight tracking-tight text-ink-900">Prefilo</p>
            <p className="text-[10px] text-slate-500">Your private application co-pilot</p>
          </div>
        </div>
        <Button variant="ghost" size="sm" aria-label="Open dashboard" onClick={() => openDashboard()} className="h-8 w-8 rounded-full p-0">
          <Settings2 size={16} />
        </Button>
      </header>

      <main className="scroll-thin max-h-[560px] space-y-3 overflow-y-auto px-3 py-3">
        <section className="hero-surface relative overflow-hidden rounded-3xl p-4 text-white shadow-lg">
          <div className="hero-rings pointer-events-none absolute inset-0" />
          <div className="relative">
            <div className="flex items-center justify-between gap-2">
              <span className="flex items-center gap-1.5 text-[10px] font-semibold uppercase tracking-wider text-white/70">
                <span className="live-dot h-1.5 w-1.5 rounded-full bg-emerald-400" /> Current page
              </span>
              {page && (
                <span className={`rounded-full px-2 py-0.5 text-[10px] font-semibold ${page.supported ? 'bg-white/15 text-white' : 'bg-red-500/25 text-red-100'}`}>
                  {page.supported ? 'Supported' : 'Unsupported'}
                </span>
              )}
            </div>
            <p className="mt-1.5 truncate text-[15px] font-semibold tracking-tight">{page?.host ?? 'Detecting…'}</p>

            {report ? (
              <div className="mt-3 rounded-2xl bg-white/10 p-3 backdrop-blur-sm">
                <div className="flex items-end justify-between gap-2">
                  <div>
                    <p className="text-[10px] font-medium uppercase tracking-wider text-white/60">Last fill</p>
                    <p className="mt-0.5 text-[11px] text-white/75">Review before you submit</p>
                  </div>
                  <p className="text-2xl font-bold leading-none tabular-nums">
                    {report.counts.filled}<span className="text-sm font-medium text-white/60">/{report.fields.length}</span>
                  </p>
                </div>
                <div className="track mt-2.5 h-1.5 bg-white/20">
                  <div className="h-full rounded-full bg-white transition-all duration-500" style={{ width: `${report.fields.length ? Math.round(report.counts.filled / report.fields.length * 100) : 0}%` }} />
                </div>
                <div className="mt-2 flex flex-wrap gap-x-3 gap-y-0.5 text-[10px] text-white/75">
                  <span>{report.counts.filled} filled</span>
                  <span>{report.counts.missing + report.counts.uncertain} to review</span>
                  <span>{report.counts.skipped} manual</span>
                </div>
              </div>
            ) : (
              <p className="mt-2 max-w-[300px] text-[11px] leading-relaxed text-white/75">
                {autoFill && siteBlocked
                  ? 'Auto-fill is off for this site. Press Fill when you are ready, review every answer, then submit it yourself.'
                  : autoFill
                  ? 'Auto-fill is on for detected job forms. Review every answer on the page, then submit it yourself.'
                  : 'Auto-fill is off. Press Fill when you are ready, review every answer, then submit it yourself.'}
              </p>
            )}

            <Button size="lg" className="mt-3 w-full" disabled={!ready || busy} onClick={() => void fill()}>
              {busy ? <LoaderCircle size={16} className="animate-spin" /> : <WandSparkles size={16} />}
              {busy ? 'Filling…' : 'Fill this form now'}
            </Button>
            <p className="mt-2 text-center text-[10px] text-white/55">
              or press <kbd className="rounded bg-white/15 px-1.5 py-0.5 font-semibold text-white/85">Alt</kbd> + <kbd className="rounded bg-white/15 px-1.5 py-0.5 font-semibold text-white/85">F</kbd> on the page
            </p>
          </div>
        </section>

        <div className="surface grid grid-cols-3 divide-x divide-slate-100 rounded-2xl">
          <MiniStat label="Profile" value={profile?.contact.fullName?.split(' ')[0] ?? 'Missing'} ok={Boolean(profile?.contact.fullName)} />
          <MiniStat label="CV" value={resume ? 'Stored' : 'None'} ok={Boolean(resume)} />
          <MiniStat label="AI" value={aiEnabled ? 'On' : 'Off'} ok={aiEnabled} />
        </div>

        <div className="surface divide-y divide-slate-100 rounded-2xl">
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
          {reloadHint && <p className="px-3 py-2 text-[10px] leading-snug text-slate-500">Reload the page for auto-fill to start on it.</p>}
        </div>

        {!ready && (
          <p className="rounded-xl bg-amber-50 px-3 py-2 text-[11px] leading-snug text-amber-800">
            Open an http(s) job page and add your name in the dashboard first.
          </p>
        )}
        {error && <p className="rounded-xl bg-red-50 px-3 py-2 text-[11px] leading-snug text-red-700">{error}</p>}

        {report && <ReviewPanel report={report} onClear={() => void clear()} onAsk={askAboutField} />}

        <section className="surface overflow-hidden rounded-3xl">
          <button
            type="button"
            className="flex w-full items-center justify-between gap-2 px-4 py-3 text-left transition-colors hover:bg-slate-50"
            onClick={() => setChatOpen((open) => !open)}
          >
            <span className="flex items-center gap-2.5">
              <span className="rounded-xl bg-gradient-to-br from-brand-100 to-brand-50 p-2 text-brand-700"><MessageCircle size={15} /></span>
              <span>
                <span className="block text-xs font-bold text-ink-900">Ask about this form</span>
                <span className="block text-[10px] text-slate-500">{chat.length ? `${chat.length} messages` : 'Local help, always available'}</span>
              </span>
            </span>
            <span className="text-[11px] font-semibold text-brand-700">{chatOpen ? 'Hide' : 'Open'}</span>
          </button>
          {chatOpen && (
            <div className="border-t border-slate-100 bg-slate-50/60 p-3">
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
                    className="rounded-full border border-slate-200 bg-white px-2.5 py-1 text-[10px] font-medium text-slate-600 transition-colors hover:border-brand-200 hover:text-brand-700"
                    onClick={() => void askAssistant(prompt)}
                  >
                    {prompt}
                  </button>
                ))}
              </div>
              <div className="scroll-thin max-h-52 space-y-2 overflow-y-auto rounded-2xl bg-white p-2.5 shadow-inner">
                {chat.length === 0 && (
                  <p className="px-1 py-1 text-[10px] leading-relaxed text-slate-500">
                    Ask why a field was skipped, what to fix, or ask me to rewrite an ordinary answer. I never fill secrets or press Submit.
                  </p>
                )}
                {chat.map((message, index) => (
                  <div
                    key={`${message.role}-${index}`}
                    className={`fade-up whitespace-pre-wrap rounded-2xl px-2.5 py-2 text-[10px] leading-relaxed ${
                      message.role === 'user' ? 'ml-8 bg-brand-600 text-white' : 'mr-8 bg-slate-100 text-ink-700'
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
                  className="min-w-0 flex-1 rounded-full border border-slate-200 bg-white px-3 py-2 text-[11px] outline-none transition-colors focus:border-brand-400 focus:ring-2 focus:ring-brand-100"
                  value={chatInput}
                  placeholder="Ask a question…"
                  onChange={(event) => setChatInput(event.target.value)}
                  onKeyDown={(event) => { if (event.key === 'Enter') void askAssistant(chatInput); }}
                />
                <Button size="sm" disabled={chatBusy || !chatInput.trim()} onClick={() => void askAssistant(chatInput)}>Ask</Button>
              </div>
              <p className="mt-2 px-1 text-[9px] leading-snug text-slate-400">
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

        <div className="flex items-start gap-2.5 rounded-2xl border border-amber-100 bg-amber-50/70 px-3 py-2.5 text-[11px] leading-snug text-amber-900">
          <MousePointerClick size={14} className="mt-0.5 shrink-0" />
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
    <div className="flex items-center justify-between gap-3 px-3 py-2.5">
      <div className="min-w-0">
        <p className="truncate text-[11px] font-semibold text-ink-900">{label}</p>
        <p className="text-[10px] leading-snug text-slate-500">{description}</p>
      </div>
      <button
        type="button"
        role="switch"
        aria-checked={checked}
        aria-label={label}
        onClick={() => onChange(!checked)}
        className={`relative h-5 w-9 shrink-0 rounded-full transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-brand-400 ${checked ? 'bg-brand-600' : 'bg-slate-300'}`}
      >
        <span className={`absolute top-0.5 h-4 w-4 rounded-full bg-white shadow transition-all ${checked ? 'left-[18px]' : 'left-0.5'}`} />
      </button>
    </div>
  );
}

function MiniStat({ label, value, ok }: { label: string; value: string; ok: boolean }) {
  return (
    <div className="px-3 py-3 text-center">
      <p className="text-[9px] font-semibold uppercase tracking-wider text-slate-400">{label}</p>
      <p className={`mt-1 truncate text-xs font-bold ${ok ? 'text-ink-900' : 'text-slate-400'}`} title={value}>{value}</p>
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
      <div className="flex items-center justify-between gap-2 border-b border-slate-100 px-4 py-3">
        <div>
          <p className="text-xs font-bold text-ink-900">Review</p>
          <p className="text-[10px] text-slate-500">{report.fields.length} fields detected</p>
        </div>
        <Button variant="ghost" size="sm" onClick={onClear}>Clear marks</Button>
      </div>

      {checks && (
        <div className={`border-b px-4 py-3 ${checks.ready ? 'bg-emerald-50/70' : 'bg-red-50/70'}`}>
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
              tone === 'green' ? 'bg-emerald-50' : tone === 'red' ? 'bg-red-50' : tone === 'amber' ? 'bg-amber-50' : 'bg-slate-100'
            }`}>
              <p className="text-sm font-bold tabular-nums text-ink-900">{count}</p>
              <p className="text-[9px] font-medium text-slate-500">{label}</p>
            </div>
          ))}
        </div>
      </div>

      <div className="scroll-thin max-h-80 space-y-2.5 overflow-y-auto border-t border-slate-100 p-2.5">
        {report.fields.length === 0 && <p className="p-3 text-center text-[11px] text-slate-500">No form fields detected on this page.</p>}
        {sourceGroups.map((group) => {
          const fields = report.fields.filter((field) => groupFor(field) === group.key);
          if (!fields.length) return null;
          return (
            <div key={group.key}>
              <p className="px-1.5 pb-1.5 text-[9px] font-bold uppercase tracking-widest text-slate-400">{group.label}</p>
              <div className="space-y-1.5">
                {fields.map((field) => {
                  const Icon = field.status === 'filled' ? CheckCircle2 : field.status === 'skipped' ? XCircle : AlertTriangle;
                  const iconClass = field.status === 'filled' ? 'text-emerald-600' : field.status === 'missing' ? 'text-red-600' : field.status === 'skipped' ? 'text-slate-400' : 'text-amber-600';
                  return (
                    <div key={field.id} className="rounded-2xl border border-slate-100 bg-white px-2.5 py-2 transition-colors hover:border-brand-200">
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
      <div className="flex items-center gap-1.5 border-t border-slate-100 px-4 py-2.5 text-[10px] text-slate-500">
        <ExternalLink size={11} /> Review the page itself — outlines mark green / amber / red fields.
      </div>
    </section>
  );
}

createRoot(document.getElementById('root')!).render(<Popup />);
