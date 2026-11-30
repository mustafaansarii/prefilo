import { useRef, useState } from 'react';
import { CheckCircle2, Download, FileJson2, FileText, LoaderCircle, Sparkles, Trash2, UploadCloud } from 'lucide-react';
import { Badge, Button, Card, EmptyState } from './ui';
import { extractCvText } from '../services/cv-text';
import { parseProfileFromText } from '../services/cv-parser';
import { extractProfileWithAi } from '../services/cv-ai';
import { makeResumeId } from '../storage/db';
import type { ParseResult, Profile, ResumeRecord, Settings } from '../types/profile';

export function ResumeManager({ resume, profile, settings, onUploaded, onRemoved, onToast }: {
  resume: ResumeRecord | null;
  profile: Profile;
  settings: Settings;
  onUploaded: (resume: ResumeRecord, profile: Profile) => void;
  onRemoved: () => void;
  onToast: (message: string, tone: 'green' | 'red' | 'amber') => void;
}) {
  const inputRef = useRef<HTMLInputElement>(null);
  const [busy, setBusy] = useState(false);
  const [dragging, setDragging] = useState(false);
  const [result, setResult] = useState<ParseResult | null>(null);

  async function handleFile(file: File | undefined) {
    if (!file) return;
    if (!/\.(pdf|docx|txt)$/i.test(file.name)) {
      onToast('Unsupported file. Upload a PDF, DOCX or TXT resume.', 'red');
      return;
    }
    if (file.size > 15 * 1024 * 1024) {
      onToast('That file is larger than 15 MB.', 'red');
      return;
    }
    setBusy(true);
    try {
      const text = await extractCvText(file);
      if (text.trim().length < 50) throw new Error('Could not read enough text from this file. Scanned/image-only PDFs are not supported.');

      const local = parseProfileFromText(text, profile);
      const ai = await extractProfileWithAi(text, profile, settings);
      if (ai.error) onToast(ai.error, 'amber');
      const parsed: ParseResult = {
        profile: ai.usedAi ? ai.profile : local.profile,
        rawText: text,
        warnings: ai.usedAi ? ai.warnings : local.warnings,
      };
      const parser = ai.usedAi ? 'ai' : 'local';
      const record: ResumeRecord = {
        id: makeResumeId(),
        label: file.name.replace(/\.[^.]+$/, ''),
        fileName: file.name,
        fileSize: file.size,
        mimeType: file.type || (file.name.toLowerCase().endsWith('.pdf') ? 'application/pdf' : 'application/octet-stream'),
        createdAt: new Date().toISOString(),
        text,
        profile: parsed.profile,
        parsedJson: JSON.stringify(parsed.profile, null, 2),
        parser,
        parsedAt: new Date().toISOString(),
        file,
      };
      setResult(parsed);
      onUploaded(record, parsed.profile);
      onToast(`${parser === 'ai' ? 'AI parsed' : 'Parsed'} ${file.name}. PDF and JSON are saved on this device.`, 'green');
    } catch (error) {
      onToast(error instanceof Error ? error.message : 'Could not parse this file.', 'red');
    } finally {
      setBusy(false);
      if (inputRef.current) inputRef.current.value = '';
    }
  }

  function download(blob: Blob, name: string) {
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = name;
    link.click();
    URL.revokeObjectURL(url);
  }

  function downloadPdf() {
    if (!resume) return;
    download(resume.file, resume.fileName);
  }

  function downloadJson() {
    if (!resume) return;
    const json = resume.parsedJson ?? JSON.stringify(resume.profile, null, 2);
    download(new Blob([json], { type: 'application/json' }), `${resume.label || 'cv'}.profile.json`);
  }

  return (
    <div className="space-y-5">
      <Card title="Your CV" description="One active CV is kept. The original file and its structured JSON are both stored on this device." icon={<FileText size={18} />}>
        {resume ? (
          <div className="rounded-xl border border-green-200 bg-green-50/60 p-4">
            <div className="flex items-start justify-between gap-3">
              <div className="flex items-start gap-3">
                <div className="rounded-lg bg-white p-2 text-green-700"><FileText size={18} /></div>
                <div>
                  <p className="text-sm font-semibold text-slate-900">{resume.fileName}</p>
                  <p className="mt-0.5 text-xs text-slate-500">{(resume.fileSize / 1024).toFixed(0)} KB · added {new Date(resume.createdAt).toLocaleString()}</p>
                  <p className="mt-1 text-[11px] text-slate-500">
                    JSON saved · {resume.parser === 'ai' ? <span className="font-medium text-brand-700">AI extracted</span> : 'local parser'} · original PDF kept
                  </p>
                </div>
              </div>
              <Badge tone="green"><CheckCircle2 size={12} /> Active</Badge>
            </div>
            <div className="mt-4 flex flex-wrap gap-2">
              <Button size="sm" variant="secondary" onClick={downloadPdf}><Download size={14} /> Download PDF</Button>
              <Button size="sm" variant="secondary" onClick={downloadJson}><FileJson2 size={14} /> Download JSON</Button>
              <Button size="sm" variant="secondary" onClick={() => inputRef.current?.click()}><UploadCloud size={14} /> Replace</Button>
              <Button size="sm" variant="danger" onClick={() => { onRemoved(); setResult(null); }}><Trash2 size={14} /> Remove</Button>
            </div>
          </div>
        ) : (
          <EmptyState
            icon={<UploadCloud size={28} />}
            title="No CV uploaded"
            description="Upload a PDF resume and we will extract your details locally. Nothing is uploaded to a server."
          />
        )}

        <div
          onDragOver={(event) => { event.preventDefault(); setDragging(true); }}
          onDragLeave={() => setDragging(false)}
          onDrop={(event) => {
            event.preventDefault();
            setDragging(false);
            void handleFile(event.dataTransfer.files[0]);
          }}
          className={`mt-4 rounded-xl border-2 border-dashed p-6 text-center transition-colors ${dragging ? 'border-brand-500 bg-brand-50' : 'border-slate-300 bg-slate-50'}`}
        >
          <input
            ref={inputRef}
            type="file"
            accept=".pdf,.docx,.txt,application/pdf"
            className="hidden"
            onChange={(event) => void handleFile(event.target.files?.[0])}
          />
          <Button variant="secondary" disabled={busy} onClick={() => inputRef.current?.click()}>
            {busy ? <LoaderCircle size={15} className="animate-spin" /> : <UploadCloud size={15} />}
            {busy ? 'Reading CV…' : 'Choose a PDF or DOCX'}
          </Button>
          <p className="mt-2 text-[11px] text-slate-500">or drag and drop here · PDF, DOCX or TXT · max 15 MB</p>
        </div>
      </Card>

      {result && (
        <Card title="Extraction report" description="Fields the parser recognized. Correct anything inaccurate in the Profile tab." icon={<CheckCircle2 size={18} />}>
          <div className="grid gap-3 sm:grid-cols-3">
            <Stat label="Name" value={result.profile.contact.fullName} />
            <Stat label="Email" value={result.profile.contact.email} />
            <Stat label="Phone" value={result.profile.contact.phone} />
            <Stat label="Experience entries" value={String(result.profile.experience.length)} />
            <Stat label="Education entries" value={String(result.profile.education.length)} />
            <Stat label="Skills" value={String(result.profile.skills.length)} />
            <Stat label="Projects" value={String(result.profile.projects.length)} />
            <Stat label="Highlights" value={String(result.profile.highlights.length)} />
            <Stat label="Text characters" value={String(result.rawText.length)} />
          </div>
          {result.warnings.length > 0 && (
            <div className="mt-4 rounded-lg bg-amber-50 p-3">
              <p className="text-xs font-semibold text-amber-800">Needs your attention</p>
              <ul className="mt-1 space-y-1 text-[11px] text-amber-700">
                {result.warnings.map((warning) => <li key={`${warning.section}-${warning.message}`}>• {warning.message}</li>)}
              </ul>
            </div>
          )}
          <details className="mt-4">
            <summary className="cursor-pointer text-xs font-medium text-slate-600">View extracted raw text</summary>
            <pre className="mt-2 max-h-64 overflow-auto whitespace-pre-wrap rounded-lg bg-slate-900 p-3 text-[10px] leading-relaxed text-slate-200">{result.rawText}</pre>
          </details>
        </Card>
      )}
    </div>
  );
}

function Stat({ label, value }: { label: string; value: string }) {
  return (
    <div className="rounded-lg border border-slate-200 bg-slate-50 p-3">
      <p className="text-[11px] uppercase tracking-wide text-slate-500">{label}</p>
      <p className="mt-1 truncate text-sm font-semibold text-slate-800" title={value}>{value || '—'}</p>
    </div>
  );
}
