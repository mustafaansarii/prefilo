import { useEffect, useRef, useState, type ReactNode } from 'react';
import {
  ArrowRight, BadgeCheck, Download, ExternalLink, FileText, History, LoaderCircle, LockKeyhole, RefreshCw, RotateCcw, ShieldCheck, Sparkles, Upload, UserRound, X, Zap,
} from 'lucide-react';
import { Badge, Button, Card, EmptyState, TextAreaField, TextField, Toast, Toggle } from './ui';
import { ApplicationTracker } from './ApplicationTracker';
import { ProfileEditor } from './ProfileEditor';
import { ResumeManager } from './ResumeManager';
import {
  addResume, clearAnswers, clearApplications, deleteApplication, deleteResume, exportProfileJson, getSettings,
  importProfileJson, listAnswers, listApplications, listResumes, loadProfile, resetAll, saveProfile,
  updateResumeParsed, updateSettings,
} from '../storage/db';
import { seedProfile } from '../data/seed-profile';
import { GROQ_ENDPOINT, GROQ_MODEL } from '../services/ai';
import { extractProfileWithAi } from '../services/cv-ai';
import { describePolicy, loadPolicy } from '../services/policy';
import { requestAiDataConsent } from '../services/browser-compat';
import { setSiteBlocked } from '../services/site-rules';
import { fetchLatestRelease, isFresh, isNewer } from '../services/update-check';
import type { AnswerRecord, ApplicationRecord, Profile, ResumeRecord, Settings } from '../types/profile';

type Tab = 'overview' | 'profile' | 'cv' | 'ai' | 'history' | 'privacy';

export function Dashboard() {
  const [tab, setTab] = useState<Tab>(() => {
    const hash = location.hash.slice(1);
    return hash === 'profile' || hash === 'cv' || hash === 'ai' || hash === 'history' || hash === 'privacy' || hash === 'overview' ? hash : 'overview';
  });
  const [profile, setProfile] = useState<Profile | null>(null);
  const [resume, setResume] = useState<ResumeRecord | null>(null);
  const [settings, setSettings] = useState<Settings | null>(null);
  const [answers, setAnswers] = useState<AnswerRecord[]>([]);
  const [applications, setApplications] = useState<ApplicationRecord[]>([]);
  const [toast, setToast] = useState<{ message: string; tone: 'slate' | 'green' | 'red' | 'amber' } | null>(null);
  const [fixingProfile, setFixingProfile] = useState(false);
  const fileInput = useRef<HTMLInputElement>(null);
  const [policyNotes, setPolicyNotes] = useState<string[]>([]);
  const [checkingUpdate, setCheckingUpdate] = useState(false);
  const version = browser.runtime.getManifest().version;

  useEffect(() => {
    void loadPolicy().then((policy) => setPolicyNotes(describePolicy(policy)));
  }, []);

  useEffect(() => {
    void (async () => {
      const [loadedProfile, loadedResumes, loadedSettings, loadedAnswers, loadedApplications] = await Promise.all([
        loadProfile(), listResumes(), getSettings(), listAnswers(), listApplications(),
      ]);
      setProfile(loadedProfile);
      setResume(loadedResumes[0] ?? null);
      setSettings(loadedSettings);
      setAnswers(loadedAnswers);
      setApplications(loadedApplications);
      // Opt-in only, and at most twice a day: this is the one request to a fixed host.
      if (loadedSettings.checkForUpdates && !isFresh(loadedSettings.updateInfo)) {
        try {
          setSettings(await updateSettings({ updateInfo: await fetchLatestRelease() }));
        } catch {
          // Offline or rate-limited: the dashboard works the same without it.
        }
      }
    })();
  }, []);

  useEffect(() => {
    if (!toast) return;
    const timer = setTimeout(() => setToast(null), 4500);
    return () => clearTimeout(timer);
  }, [toast]);

  function notify(message: string, tone: 'slate' | 'green' | 'red' | 'amber' = 'slate') {
    setToast({ message, tone });
  }

  function go(next: Tab) {
    setTab(next);
    location.hash = next;
  }

  async function patchSettings(patch: Partial<Settings>) {
    setSettings(await updateSettings(patch));
  }

  async function handleUploaded(record: ResumeRecord, parsedProfile: Profile) {
    for (const old of await listResumes()) await deleteResume(old.id);
    await addResume(record);
    await saveProfile(parsedProfile);
    setResume(record);
    setProfile(parsedProfile);
  }

  async function handleRemoved() {
    if (resume) await deleteResume(resume.id);
    setResume(null);
    notify('CV removed from this device.', 'slate');
  }

  async function exportJson() {
    const json = await exportProfileJson();
    const url = URL.createObjectURL(new Blob([json], { type: 'application/json' }));
    const link = document.createElement('a');
    link.href = url;
    link.download = 'prefilo-profile.json';
    link.click();
    URL.revokeObjectURL(url);
    notify('Profile exported as JSON.', 'green');
  }

  async function importJson(file: File | undefined) {
    if (!file) return;
    try {
      setProfile(await importProfileJson(await file.text()));
      setAnswers(await listAnswers());
      setApplications(await listApplications());
      notify('Profile and local history imported.', 'green');
    } catch (error) {
      notify(error instanceof Error ? error.message : 'Import failed.', 'red');
    }
    if (fileInput.current) fileInput.current.value = '';
  }

  async function clearAll() {
    if (!confirm('Delete your profile, CV and all local data? This cannot be undone.')) return;
    await resetAll();
    setProfile(null);
    setResume(null);
    setSettings(await getSettings());
    setAnswers([]);
    setApplications([]);
    notify('All local data was deleted.', 'slate');
  }

  async function forgetAnswers() {
    if (!confirm('Forget all answers remembered from previous forms?')) return;
    await clearAnswers();
    setAnswers([]);
    notify('Remembered answers cleared.', 'slate');
  }

  async function forgetHistory() {
    if (!confirm('Delete all saved applications and their filled answers?')) return;
    await clearApplications();
    setApplications([]);
    notify('Application history cleared.', 'slate');
  }

  async function checkUpdateNow() {
    setCheckingUpdate(true);
    try {
      const info = await fetchLatestRelease();
      setSettings(await updateSettings({ updateInfo: info }));
      notify(isNewer(info, version) ? `Version ${info.latest} is available.` : 'You have the latest version.', 'green');
    } catch (error) {
      notify(error instanceof Error ? `Update check failed: ${error.message}` : 'Update check failed.', 'amber');
    } finally {
      setCheckingUpdate(false);
    }
  }

  async function removeApplication(id: string) {
    await deleteApplication(id);
    setApplications(await listApplications());
    notify('Application removed.', 'slate');
  }

  async function restoreSample() {
    const sample = await saveProfile(seedProfile());
    setProfile(sample);
    notify('Sample profile restored from your resume. Review it and save.', 'green');
  }

  async function fixProfileWithAi() {
    if (!resume?.text?.trim()) {
      notify('Upload a CV in the CV & JSON tab first.', 'amber');
      return;
    }
    if (!settings || !settings.aiEnabled || settings.aiProvider !== 'openai-compatible' || !settings.aiApiKey) {
      notify('Enable AI and add your API key in AI settings first.', 'amber');
      return;
    }
    setFixingProfile(true);
    try {
      // The click is explicit consent; only the extracted text leaves the browser,
      // never the PDF bytes.
      const result = await extractProfileWithAi(resume.text, profile!, settings, true);
      if (!result.usedAi) {
        notify(result.error ?? 'AI could not read this PDF. Your profile was not changed.', 'red');
        return;
      }
      const saved = await saveProfile(result.profile);
      const parsedJson = JSON.stringify(saved, null, 2);
      const updated = await updateResumeParsed(resume.id, saved, parsedJson);
      setProfile(saved);
      if (updated) setResume(updated);
      notify('Profile fixed from your PDF and saved on this device.', 'green');
    } catch (error) {
      notify(error instanceof Error ? error.message : 'Could not fix the profile.', 'red');
    } finally {
      setFixingProfile(false);
    }
  }

  const ready = Boolean(profile && settings);
  const score = profileScore(profile);

  return (
    <div className="min-h-screen">
      <header className="sticky top-0 z-20 border-b border-slate-200/70 bg-white/85 backdrop-blur-xl">
        <div className="mx-auto flex max-w-5xl items-center justify-between gap-4 px-6 py-4">
          <div className="flex items-center gap-3">
            <img src="/icons/icon-48.png" alt="" className="h-11 w-11 rounded-2xl shadow-sm" />
            <div>
              <h1 className="text-sm font-bold tracking-tight text-ink-900">Prefilo</h1>
              <p className="text-[11px] text-slate-500">Private by default · you always submit manually</p>
            </div>
          </div>
          <Badge tone="green"><LockKeyhole size={12} /> On this device only</Badge>
        </div>
      </header>

      <div className="mx-auto max-w-5xl px-6 py-6">
        <nav className="scroll-thin mb-6 flex gap-1 overflow-x-auto rounded-full border border-slate-200/80 bg-white p-1.5 shadow-sm">
          {([
            ['overview', 'Overview', <Zap size={15} key="overview" />],
            ['profile', 'Profile', <UserRound size={15} key="profile" />],
            ['cv', 'CV & JSON', <FileText size={15} key="cv" />],
            ['ai', 'AI settings', <Sparkles size={15} key="ai" />],
            ['history', 'Applications', <History size={15} key="history" />],
            ['privacy', 'Privacy', <ShieldCheck size={15} key="privacy" />],
          ] as const).map(([key, label, icon]) => (
            <button
              key={key}
              type="button"
              onClick={() => go(key)}
              className={`flex flex-1 items-center justify-center gap-2 whitespace-nowrap rounded-full px-4 py-2 text-xs font-semibold transition-all ${tab === key ? 'bg-gradient-to-b from-brand-500 to-brand-700 text-white shadow-md' : 'text-slate-600 hover:bg-brand-50 hover:text-brand-700'}`}
            >
              {icon} {label}
            </button>
          ))}
        </nav>

        {settings?.checkForUpdates && isNewer(settings.updateInfo, version) && (
          <div className="mb-6 flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-brand-200 bg-brand-50 px-4 py-3 text-xs text-brand-900">
            <span><strong>Version {settings.updateInfo!.latest} is available.</strong> You have {version}. Download it and reload the extension to update.</span>
            <a href={settings.updateInfo!.url} target="_blank" rel="noreferrer" className="inline-flex items-center gap-1 font-semibold text-brand-700 hover:underline">
              Open release <ExternalLink size={12} />
            </a>
          </div>
        )}

        {!ready ? (
          <p className="text-sm text-slate-500">Loading your local data…</p>
        ) : tab === 'overview' ? (
          <div className="fade-up space-y-5">
            <section className="hero-surface relative overflow-hidden rounded-3xl p-6 text-white shadow-xl sm:p-8">
              <div className="hero-rings pointer-events-none absolute inset-0" />
              <div className="relative flex flex-col gap-7 sm:flex-row sm:items-center sm:justify-between">
                <div className="max-w-xl">
                  <p className="text-[10px] font-bold uppercase tracking-[.22em] text-white/60">Ready when you are</p>
                  <h2 className="mt-2 text-2xl font-bold leading-tight tracking-tight sm:text-3xl">Apply faster, without giving up control.</h2>
                  <p className="mt-3 text-sm leading-relaxed text-white/75">
                    Your profile, CV and every answer stay in this browser. Job application forms fill automatically — review everything, then submit it yourself.
                  </p>
                  <div className="mt-5 flex flex-wrap gap-2">
                    <Button size="sm" variant="secondary" onClick={() => go('cv')}><Upload size={14} /> {resume ? 'Replace CV' : 'Upload CV'}</Button>
                    <Button size="sm" variant="secondary" onClick={() => go('profile')}><UserRound size={14} /> Edit profile</Button>
                  </div>
                </div>
                <ScoreRing value={score} />
              </div>
            </section>

            <div className="grid gap-4 sm:grid-cols-3">
              <OverviewCard
                icon={<FileText size={18} />}
                title={resume ? 'CV stored locally' : 'No CV yet'}
                description={resume ? `${resume.fileName} · original PDF + JSON saved` : 'Upload a PDF to generate a structured profile JSON.'}
                action={resume ? 'Manage CV' : 'Upload CV'}
                onClick={() => go('cv')}
                done={Boolean(resume)}
              />
              <OverviewCard
                icon={<Sparkles size={18} />}
                title={settings!.aiEnabled ? 'AI is on' : 'AI is off'}
                description={settings!.aiEnabled ? 'Answers and CV parsing use your own endpoint.' : 'Local matching works offline. AI is entirely optional.'}
                action="AI settings"
                onClick={() => go('ai')}
                done={settings!.aiEnabled}
              />
              <OverviewCard
                icon={<History size={18} />}
                title={`${applications.length} application${applications.length === 1 ? '' : 's'} saved`}
                description={`${answers.length} answers remembered for reuse on future forms.`}
                action="View history"
                onClick={() => go('history')}
                done={applications.length > 0}
              />
            </div>

            <Card title="How it works" description="Three steps, all on your device." icon={<BadgeCheck size={18} />}>
              <div className="grid gap-3 sm:grid-cols-3">
                {[
                  ['1', 'Add your CV', 'The original PDF and a structured JSON profile are stored locally. AI extraction is a separate opt-in.'],
                  ['2', 'Open a job form', 'It fills automatically when a job application is detected. Use the popup button or Alt + F to refill.'],
                  ['3', 'Review & submit', 'Check colored outlines, fix anything, and press the site’s Submit button yourself.'],
                ].map(([number, title, text]) => (
                  <div key={number} className="rounded-2xl border border-slate-100 bg-slate-50/70 p-4">
                    <span className="flex h-7 w-7 items-center justify-center rounded-full bg-brand-100 text-xs font-bold text-brand-700">{number}</span>
                    <p className="mt-3 text-sm font-semibold text-ink-900">{title}</p>
                    <p className="mt-1 text-xs leading-relaxed text-slate-500">{text}</p>
                  </div>
                ))}
              </div>
            </Card>
          </div>
        ) : tab === 'profile' ? (
          <div className="fade-up space-y-5">
            <Card
              title="Fix profile with AI PDF"
              description="Rebuild this profile from your stored CV and save it automatically. Useful when the first parse split lines or mixed up fields."
              icon={<Sparkles size={18} />}
              action={
                <Button size="sm" disabled={fixingProfile || !resume} onClick={() => void fixProfileWithAi()}>
                  {fixingProfile ? <LoaderCircle size={14} className="animate-spin" /> : <Sparkles size={14} />}
                  {fixingProfile ? 'Fixing…' : 'Fix & autosave'}
                </Button>
              }
            >
              <div className="flex flex-wrap items-center gap-2">
                <Badge tone={resume ? 'green' : 'amber'}>
                  {resume ? `PDF: ${resume.fileName}` : 'No PDF stored'}
                </Badge>
                <Badge tone={settings!.aiEnabled ? 'green' : 'slate'}>
                  {settings!.aiEnabled ? 'AI enabled' : 'AI off'}
                </Badge>
                <span className="text-[11px] leading-snug text-slate-500">
                  Only the text already extracted from the PDF is sent to your configured endpoint. The original PDF never leaves this browser. Any repaired profile and JSON are saved locally.
                </span>
              </div>
            </Card>
            <ProfileEditor profile={profile!} onSave={async (next) => { setProfile(await saveProfile(next)); notify('Profile saved.', 'green'); }} />
          </div>
        ) : tab === 'cv' ? (
          <ResumeManager
            resume={resume}
            profile={profile!}
            settings={settings!}
            onUploaded={(record, parsedProfile) => void handleUploaded(record, parsedProfile)}
            onRemoved={() => void handleRemoved()}
            onToast={notify}
          />
        ) : tab === 'ai' ? (
          <div className="space-y-5">
            {policyNotes.length > 0 && (
              <div className="rounded-lg border border-amber-200 bg-amber-50 p-3 text-xs text-amber-900">
                <p className="font-semibold">Managed by your organization</p>
                <ul className="mt-1 list-disc pl-4">
                  {policyNotes.map((note) => <li key={note}>{note}</li>)}
                </ul>
              </div>
            )}
            <Card
              title="AI answers (optional)"
              description="For questions the normal matcher cannot answer. Off by default; no AI is used until you enable it."
              icon={<Sparkles size={18} />}
            >
              <div className="space-y-3">
                <Toggle
                  checked={settings!.aiEnabled}
                  label="Let AI fill unanswered fields"
                  description="Answers are constrained to the profile in this browser. If the profile lacks the answer, the field stays for manual review."
                  onChange={(checked) => void (async () => {
                    // Firefox: ask for data-transmission consent inside the click.
                    if (checked && !(await requestAiDataConsent())) {
                      notify('AI stays off: data-sharing consent was not granted.', 'amber');
                      return;
                    }
                    const next = await updateSettings({
                      aiEnabled: checked,
                      aiProvider: checked ? 'openai-compatible' : 'none',
                      ...(checked ? {} : { aiParseCv: false }),
                    });
                    setSettings(next);
                    if (checked && !next.aiEnabled) notify('Your organization does not allow AI with this endpoint.', 'amber');
                  })()}
                />
                <Toggle
                  checked={settings!.aiParseCv}
                  disabled={!settings!.aiEnabled}
                  label="Use AI to build the CV JSON (separate opt-in)"
                  description="The text extracted from a new CV is sent once, directly to the endpoint below. The original PDF, extracted text and the resulting JSON are all saved in this browser. If AI is off or fails, local parsing is used instead."
                  onChange={(checked) => void patchSettings({ aiParseCv: checked })}
                />
              </div>

              {(settings!.aiApiKey && !settings!.aiEnabled) && (
                <p className="mt-2 text-[11px] text-amber-700">
                  Your API key is saved, but AI is OFF. Enable the toggle above to use it.
                </p>
              )}
              {(settings!.aiEnabled && !settings!.aiApiKey) && (
                <p className="mt-2 text-[11px] text-amber-700">
                  AI is on, but no API key is saved. Paste a Groq key below.
                </p>
              )}

              <div className="mt-5 flex flex-wrap items-center gap-2">
                <Button
                  variant="secondary"
                  size="sm"
                  onClick={() => void patchSettings({
                    aiEndpoint: GROQ_ENDPOINT,
                    aiModel: GROQ_MODEL,
                    aiProvider: 'openai-compatible',
                  })}
                >
                  Use Groq free (recommended)
                </Button>
                <span className="text-[11px] text-slate-500">
                  Fast free tier, no card required.{' '}
                  <a href="https://console.groq.com/keys" target="_blank" rel="noreferrer" className="inline-flex items-center gap-1 font-semibold text-brand-700 hover:underline">
                    Get a free key at console.groq.com/keys <ExternalLink size={11} />
                  </a>
                </span>
              </div>

              <div className="mt-5 grid gap-4 sm:grid-cols-2">
                <TextField
                  label="AI endpoint (OpenAI-compatible)"
                  value={settings!.aiEndpoint}
                  placeholder={GROQ_ENDPOINT}
                  onChange={(event) => void patchSettings({ aiEndpoint: event.target.value, aiProvider: 'openai-compatible' })}
                />
                <TextField
                  label="Model"
                  value={settings!.aiModel}
                  placeholder={GROQ_MODEL}
                  onChange={(event) => void patchSettings({ aiModel: event.target.value, aiProvider: 'openai-compatible' })}
                />
                <TextField
                  label="API key"
                  type="password"
                  value={settings!.aiApiKey}
                  placeholder="gsk_..."
                  hint="Groq key from console.groq.com/keys. Stored only in this browser and sent directly to the endpoint above."
                  className="sm:col-span-2"
                  onChange={(event) => void patchSettings({ aiApiKey: event.target.value, aiProvider: 'openai-compatible' })}
                />
              </div>

              <div className="mt-5">
                <TextAreaField
                  label="AI system instructions (optional)"
                  rows={5}
                  value={settings!.aiInstructions}
                  placeholder="Example: Prefer recent backend roles. Keep answers under 120 words. For preference questions, choose the closest option supported by my profile."
                  hint="These instructions go with the full profile, all remembered answers, all saved applications , the job description and the current page. They cannot enable submission, secrets, consent, signatures or uploads."
                  onChange={(event) => void patchSettings({ aiInstructions: event.target.value.slice(0, 2000) })}
                />
              </div>

              <div className="mt-5 rounded-xl bg-amber-50 p-4 text-xs text-amber-800">
                AI is only used for ordinary application questions and, if you switch it on above, one-time CV JSON extraction. It never answers passwords, OTPs, CAPTCHAs, legal consent or newsletter checkboxes, and it never submits a form. No chats or extracted data are stored outside this browser.
              </div>
            </Card>
          </div>
        ) : tab === 'history' ? (
          <div className="space-y-5">
            <ApplicationTracker
              applications={applications}
              profile={profile!}
              settings={settings!}
              resumeText={settings!.aiParseCv ? resume?.text : undefined}
              onChanged={(updated) => setApplications((current) => current.map((item) => item.id === updated.id ? updated : item))}
              onRemove={(id) => void removeApplication(id)}
              onClear={() => void forgetHistory()}
              onToast={notify}
            />
            <Card
              title="Remembered answers"
              description={`All ${answers.length} answers kept for reuse on later forms. Nothing is pruned automatically.`}
              icon={<BadgeCheck size={18} />}
              action={<Button variant="secondary" size="sm" onClick={() => void forgetAnswers()}>Forget answers</Button>}
            >
              {answers.length === 0 ? (
                <EmptyState icon={<BadgeCheck size={28} />} title="No remembered answers yet" description="Answers you fill or edit are saved here for the next application." />
              ) : (
                <div className="scroll-thin max-h-80 space-y-2 overflow-y-auto">
                  {answers.map((answer) => (
                    <div key={answer.id} className="rounded-xl border border-slate-200 bg-slate-50 p-3">
                      <p className="text-[11px] font-medium text-slate-800">{answer.label}</p>
                      <p className="mt-1 break-words text-[11px] text-slate-600">{answer.answer}</p>
                      <p className="mt-1 text-[10px] text-slate-400">Used {answer.uses}× · {answer.source}</p>
                    </div>
                  ))}
                </div>
              )}
            </Card>
          </div>
        ) : (
          <div className="space-y-5">
            <Card title="Automatic filling" description="Choose whether detected job application forms fill as soon as they load." icon={<Zap size={18} />}>
              <Toggle
                checked={settings!.autoFill}
                label="Auto-fill job application forms"
                description="Only runs on pages that look like job applications, only fills empty fields, and never submits. Turn it off to fill only from the popup button or Alt + F."
                onChange={(checked) => void patchSettings({ autoFill: checked })}
              />
              <div className="mt-4 rounded-xl border border-slate-200 bg-slate-50 p-4 text-xs text-slate-600">
                <p className="font-medium text-slate-800">You can always refill manually:</p>
                <ul className="mt-2 space-y-1">
                  <li>• Open the toolbar popup and press <strong>Fill this form now</strong>.</li>
                  <li>• Or press <strong>Alt + F</strong> on the job application page.</li>
                </ul>
                <p className="mt-2 text-[11px] text-slate-500">Final submission is always manual.</p>
              </div>
            </Card>

            <Card title="Sites where auto-fill is off" description="Turn auto-fill off for a site from the toolbar popup. The Fill button and Alt + F still work there." icon={<ShieldCheck size={18} />}>
              {settings!.autoFillBlockedSites.length === 0 ? (
                <p className="text-xs text-slate-500">No sites yet. Auto-fill runs on every detected job form.</p>
              ) : (
                <ul className="flex flex-wrap gap-2">
                  {settings!.autoFillBlockedSites.map((site) => (
                    <li key={site} className="inline-flex items-center gap-1.5 rounded-full border border-slate-200 bg-slate-50 py-1 pl-3 pr-1 text-xs font-medium text-ink-700">
                      {site}
                      <button
                        type="button"
                        aria-label={`Allow auto-fill on ${site}`}
                        className="rounded-full p-1 text-slate-500 transition-colors hover:bg-slate-200 hover:text-ink-900"
                        onClick={() => void patchSettings({ autoFillBlockedSites: setSiteBlocked(settings!.autoFillBlockedSites, site, false) })}
                      >
                        <X size={12} />
                      </button>
                    </li>
                  ))}
                </ul>
              )}
            </Card>

            <Card title="Updates" description={`You have version ${version}. This extension is installed by hand, so it does not update itself.`} icon={<RefreshCw size={18} />}>
              <Toggle
                checked={settings!.checkForUpdates}
                label="Check GitHub for new versions"
                description="Off by default. When on, opening this dashboard asks api.github.com for the latest release, at most twice a day. The request contains none of your data, but GitHub sees your IP address like any website you visit."
                onChange={(checked) => void (async () => {
                  await patchSettings({ checkForUpdates: checked, ...(checked ? {} : { updateInfo: null }) });
                  if (checked) await checkUpdateNow();
                })()}
              />
              {settings!.checkForUpdates && (
                <div className="mt-4 flex flex-wrap items-center gap-3">
                  <Button variant="secondary" size="sm" disabled={checkingUpdate} onClick={() => void checkUpdateNow()}>
                    {checkingUpdate ? <LoaderCircle size={14} className="animate-spin" /> : <RefreshCw size={14} />} Check now
                  </Button>
                  <span className="text-[11px] text-slate-500">
                    {settings!.updateInfo
                      ? `Latest release: ${settings!.updateInfo.latest} · checked ${new Date(settings!.updateInfo.checkedAt).toLocaleString()}`
                      : 'Not checked yet.'}
                  </span>
                </div>
              )}
            </Card>

            <Card title="Your data, your device" description="Profile and CV are stored in this browser's IndexedDB. There is no project server, account or analytics." icon={<ShieldCheck size={18} />}>
              <ul className="space-y-2 text-xs text-slate-600">
                <li>• Auto-fill reads and fills job application pages when they load if the toggle above is on. It only fills empty fields and never submits.</li>
                <li>• It never clicks Submit, and it never collects passwords or OTPs.</li>
                <li>• Legal consent, newsletter and similar checkboxes are always left for you.</li>
                <li>• Optional AI answers go directly from your browser to the endpoint you configure.</li>
                <li>• Answers you confirm or edit locally are remembered ({answers.length}) and reused on later application questions.</li>
                <li>• Full application history is saved locally ({applications.length} applications) and used as AI context next time.</li>
                <li>• Chrome locks extension storage to this browser profile; OS disk encryption is still recommended.</li>
              </ul>
              <div className="mt-5 flex flex-wrap gap-2">
                <Button variant="secondary" onClick={() => void exportJson()}><Download size={15} /> Export profile JSON</Button>
                <Button variant="secondary" onClick={() => fileInput.current?.click()}><Upload size={15} /> Import profile JSON</Button>
                <input ref={fileInput} type="file" accept="application/json,.json" className="hidden" onChange={(event) => void importJson(event.target.files?.[0])} />
                <Button variant="secondary" onClick={() => void restoreSample()}><RotateCcw size={15} /> Restore demo profile</Button>
                <Button variant="secondary" onClick={() => void forgetAnswers()}><RotateCcw size={15} /> Forget remembered answers</Button>
                <Button variant="secondary" onClick={() => void forgetHistory()}><RotateCcw size={15} /> Forget application history</Button>
                <Button variant="danger" onClick={() => void clearAll()}><RotateCcw size={15} /> Delete all local data</Button>
              </div>
            </Card>
          </div>
        )}
      </div>

      {toast && <Toast message={toast.message} tone={toast.tone} />}
    </div>
  );
}

function profileScore(profile: Profile | null): number {
  if (!profile) return 0;
  const checks = [
    profile.contact.fullName,
    profile.contact.email,
    profile.contact.phone,
    profile.contact.location,
    profile.contact.headline,
    profile.summary,
    profile.skills.length > 0,
    profile.experience.length > 0,
    profile.education.length > 0,
    profile.preferences.noticePeriod || profile.preferences.expectedSalary,
  ];
  return Math.round(checks.filter(Boolean).length / checks.length * 100);
}

function ScoreRing({ value }: { value: number }) {
  const radius = 42;
  const circumference = 2 * Math.PI * radius;
  const offset = circumference * (1 - Math.min(100, Math.max(0, value)) / 100);
  return (
    <div className="relative mx-auto flex h-32 w-32 shrink-0 items-center justify-center">
      <svg viewBox="0 0 100 100" className="absolute inset-0 h-full w-full -rotate-90" aria-hidden="true">
        <circle cx="50" cy="50" r={radius} fill="none" stroke="rgba(255,255,255,.16)" strokeWidth="8" />
        <circle
          cx="50" cy="50" r={radius} fill="none" stroke="#8fb0ff" strokeWidth="8" strokeLinecap="round"
          strokeDasharray={circumference} strokeDashoffset={offset} className="transition-all duration-700"
        />
      </svg>
      <div className="relative text-center">
        <p className="text-2xl font-bold leading-none tabular-nums">{value}%</p>
        <p className="mt-1 text-[9px] font-semibold uppercase tracking-widest text-white/65">Profile ready</p>
      </div>
    </div>
  );
}

function OverviewCard({ icon, title, description, action, onClick, done }: {
  icon: ReactNode;
  title: string;
  description: string;
  action: string;
  onClick: () => void;
  done: boolean;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      className="surface surface-hover rounded-3xl p-5 text-left"
    >
      <div className="flex items-start justify-between gap-3">
        <span className={`rounded-2xl p-2.5 ${done ? 'bg-emerald-50 text-emerald-700' : 'bg-brand-50 text-brand-700'}`}>{icon}</span>
        <Badge tone={done ? 'green' : 'slate'}>{done ? 'Ready' : 'To do'}</Badge>
      </div>
      <p className="mt-4 text-sm font-bold text-ink-900">{title}</p>
      <p className="mt-1.5 text-xs leading-relaxed text-slate-500">{description}</p>
      <span className="mt-4 inline-flex items-center gap-1 text-[11px] font-bold text-brand-700">
        {action} <ArrowRight size={13} />
      </span>
    </button>
  );
}
