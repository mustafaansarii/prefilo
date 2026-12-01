import { useEffect, useState } from 'react';
import {
  BriefcaseBusiness, Check, CircleAlert, FolderGit2, GraduationCap, Link2, Plus, Save, SlidersHorizontal, Trash2, UserRound, Wrench,
} from 'lucide-react';
import { Badge, Button, Card, SelectField, TextAreaField, TextField } from './ui';
import { newId, type Contact, type Education, type Experience, type Preferences, type Profile, type Project } from '../types/profile';

export function ProfileEditor({ profile, onSave }: { profile: Profile; onSave: (profile: Profile) => Promise<void> }) {
  const [draft, setDraft] = useState<Profile>(profile);
  const [saving, setSaving] = useState(false);
  const [savedAt, setSavedAt] = useState<string | null>(null);
  const [skillInput, setSkillInput] = useState('');

  useEffect(() => { setDraft(profile); }, [profile]);

  const dirty = JSON.stringify({ ...draft, updatedAt: '' }) !== JSON.stringify({ ...profile, updatedAt: '' });

  async function save() {
    setSaving(true);
    await onSave({ ...draft, updatedAt: new Date().toISOString() });
    setSaving(false);
    setSavedAt(new Date().toLocaleTimeString());
  }

  function contact<K extends keyof Contact>(key: K, value: Contact[K]) {
    setDraft((current) => ({ ...current, contact: { ...current.contact, [key]: value } }));
  }
  function preference<K extends keyof Preferences>(key: K, value: Preferences[K]) {
    setDraft((current) => ({ ...current, preferences: { ...current.preferences, [key]: value } }));
  }
  function patch<K extends keyof Profile>(key: K, value: Profile[K]) {
    setDraft((current) => ({ ...current, [key]: value }));
  }

  function updateExperience(id: string, patch: Partial<Experience>) {
    patchIn('experience', id, patch);
  }
  function updateEducation(id: string, patch: Partial<Education>) {
    patchIn('education', id, patch);
  }
  function updateProject(id: string, patch: Partial<Project>) {
    patchIn('projects', id, patch);
  }
  function patchIn<K extends 'experience' | 'education' | 'projects'>(key: K, id: string, patch: Partial<Profile[K][number]>) {
    setDraft((current) => ({
      ...current,
      [key]: (current[key] as Array<{ id: string }>).map((item) => item.id === id ? { ...item, ...patch } : item),
    }));
  }
  function remove<K extends 'experience' | 'education' | 'projects'>(key: K, id: string) {
    setDraft((current) => ({ ...current, [key]: (current[key] as Array<{ id: string }>).filter((item) => item.id !== id) }));
  }
  function addSkill() {
    const value = skillInput.trim();
    if (!value || draft.skills.some((skill) => skill.toLowerCase() === value.toLowerCase())) return;
    patch('skills', [...draft.skills, value]);
    setSkillInput('');
  }

  return (
    <div className="space-y-5">
      <div className="surface sticky top-[88px] z-10 flex items-center justify-between gap-3 rounded-full py-2 pl-4 pr-2">
        <div className="flex items-center gap-2 text-xs text-slate-500">
          {dirty ? <Badge tone="amber"><CircleAlert size={12} /> Unsaved changes</Badge>
            : <Badge tone="green"><Check size={12} /> {savedAt ? `Saved at ${savedAt}` : 'All changes saved'}</Badge>}
        </div>
        <Button onClick={save} disabled={!dirty || saving}>
          <Save size={15} /> {saving ? 'Saving…' : 'Save profile'}
        </Button>
      </div>

      <Card title="Personal details" description="Used for the common identity fields on application forms." icon={<UserRound size={18} />}>
        <div className="grid gap-4 sm:grid-cols-2">
          <TextField label="Full name" value={draft.contact.fullName} onChange={(event) => contact('fullName', event.target.value)} />
          <TextField label="Professional headline" value={draft.contact.headline} onChange={(event) => contact('headline', event.target.value)} />
          <TextField label="Email" type="email" value={draft.contact.email} onChange={(event) => contact('email', event.target.value)} />
          <TextField label="Phone" value={draft.contact.phone} onChange={(event) => contact('phone', event.target.value)} />
          <TextField label="Current location" value={draft.contact.location} onChange={(event) => contact('location', event.target.value)} />
          <TextField label="LinkedIn" value={draft.contact.linkedin} onChange={(event) => contact('linkedin', event.target.value)} />
          <TextField label="GitHub" value={draft.contact.github} onChange={(event) => contact('github', event.target.value)} />
          <TextField label="Portfolio / website" value={draft.contact.portfolio} onChange={(event) => contact('portfolio', event.target.value)} />
        </div>
      </Card>

      <Card title="Summary & highlights" description="Factual text only — never add experience you do not have." icon={<Link2 size={18} />}>
        <div className="space-y-4">
          <TextAreaField label="Professional summary" rows={4} value={draft.summary} onChange={(event) => patch('summary', event.target.value)} />
          <TextAreaField
            label="Achievements & highlights (one per line)"
            rows={5}
            value={draft.highlights.join('\n')}
            onChange={(event) => patch('highlights', event.target.value.split('\n').filter(Boolean))}
          />
          <TextField label="Total experience" value={draft.totalExperience} onChange={(event) => patch('totalExperience', event.target.value)} />
        </div>
      </Card>

      <Card
        title="Work experience"
        description="Your most recent role is used for current company and title fields."
        icon={<BriefcaseBusiness size={18} />}
        action={<Button variant="secondary" size="sm" onClick={() => patch('experience', [...draft.experience, {
          id: newId(), company: '', title: '', location: '', startDate: '', endDate: '', current: false, description: '',
        }])}><Plus size={14} /> Add role</Button>}
      >
        <div className="space-y-4">
          {draft.experience.length === 0 && <p className="text-xs text-slate-500">No roles saved yet.</p>}
          {draft.experience.map((item) => (
            <div key={item.id} className="inset p-4 sm:p-5">
              <div className="mb-3 flex justify-end">
                <Button variant="ghost" size="sm" onClick={() => remove('experience', item.id)}><Trash2 size={14} /> Remove</Button>
              </div>
              <div className="grid gap-3 sm:grid-cols-2">
                <TextField label="Company" value={item.company} onChange={(event) => updateExperience(item.id, { company: event.target.value })} />
                <TextField label="Title" value={item.title} onChange={(event) => updateExperience(item.id, { title: event.target.value })} />
                <TextField label="Location" value={item.location} onChange={(event) => updateExperience(item.id, { location: event.target.value })} />
                <TextField label="Start (YYYY-MM)" value={item.startDate} onChange={(event) => updateExperience(item.id, { startDate: event.target.value })} />
                <TextField label="End (YYYY-MM)" value={item.endDate} disabled={item.current} onChange={(event) => updateExperience(item.id, { endDate: event.target.value })} />
                <label className="flex items-end gap-2 pb-3 text-xs font-medium text-ink-700">
                  <input type="checkbox" className="h-4 w-4 accent-brand-600" checked={item.current} onChange={(event) => updateExperience(item.id, { current: event.target.checked, endDate: event.target.checked ? '' : item.endDate })} />
                  This is my current role
                </label>
                <div className="sm:col-span-2">
                  <TextAreaField label="Description (one bullet per line)" rows={4} value={item.description} onChange={(event) => updateExperience(item.id, { description: event.target.value })} />
                </div>
              </div>
            </div>
          ))}
        </div>
      </Card>

      <Card
        title="Education"
        icon={<GraduationCap size={18} />}
        action={<Button variant="secondary" size="sm" onClick={() => patch('education', [...draft.education, {
          id: newId(), degree: '', school: '', location: '', startDate: '', endDate: '', details: '',
        }])}><Plus size={14} /> Add education</Button>}
      >
        <div className="space-y-4">
          {draft.education.map((item) => (
            <div key={item.id} className="inset p-4 sm:p-5">
              <div className="mb-3 flex justify-end">
                <Button variant="ghost" size="sm" onClick={() => remove('education', item.id)}><Trash2 size={14} /> Remove</Button>
              </div>
              <div className="grid gap-3 sm:grid-cols-2">
                <TextField label="Degree" value={item.degree} onChange={(event) => updateEducation(item.id, { degree: event.target.value })} />
                <TextField label="School / university" value={item.school} onChange={(event) => updateEducation(item.id, { school: event.target.value })} />
                <TextField label="Location" value={item.location} onChange={(event) => updateEducation(item.id, { location: event.target.value })} />
                <TextField label="Start year" value={item.startDate} onChange={(event) => updateEducation(item.id, { startDate: event.target.value })} />
                <TextField label="End year" value={item.endDate} onChange={(event) => updateEducation(item.id, { endDate: event.target.value })} />
                <TextField label="Details (e.g. CGPA)" value={item.details} onChange={(event) => updateEducation(item.id, { details: event.target.value })} />
              </div>
            </div>
          ))}
          {draft.education.length === 0 && <p className="text-xs text-slate-500">No education saved yet.</p>}
        </div>
      </Card>

      <Card title="Skills" description="Press Enter to add a skill. Only skills you actually have." icon={<Wrench size={18} />}>
        <div className="flex flex-wrap gap-2">
          {draft.skills.map((skill) => (
            <span key={skill} className="inline-flex items-center gap-1.5 rounded-full bg-brand-100/80 py-1.5 pl-3 pr-2 text-xs font-semibold text-brand-800 ring-1 ring-brand-200/70">
              {skill}
              <button type="button" aria-label={`Remove ${skill}`} className="flex h-4 w-4 items-center justify-center rounded-full text-brand-500 transition-colors hover:bg-brand-200 hover:text-brand-900" onClick={() => patch('skills', draft.skills.filter((item) => item !== skill))}>×</button>
            </span>
          ))}
        </div>
        <input
          value={skillInput}
          onChange={(event) => setSkillInput(event.target.value)}
          onKeyDown={(event) => { if (event.key === 'Enter') { event.preventDefault(); addSkill(); } }}
          placeholder="Type a skill and press Enter"
          aria-label="Add a skill"
          className="field mt-4 rounded-full px-4 py-2.5 text-sm"
        />
      </Card>

      <Card
        title="Projects"
        icon={<FolderGit2 size={18} />}
        action={<Button variant="secondary" size="sm" onClick={() => patch('projects', [...draft.projects, {
          id: newId(), name: '', description: '', technologies: '', link: '',
        }])}><Plus size={14} /> Add project</Button>}
      >
        <div className="space-y-4">
          {draft.projects.map((item) => (
            <div key={item.id} className="inset p-4 sm:p-5">
              <div className="mb-3 flex justify-end">
                <Button variant="ghost" size="sm" onClick={() => remove('projects', item.id)}><Trash2 size={14} /> Remove</Button>
              </div>
              <div className="grid gap-3 sm:grid-cols-2">
                <TextField label="Project name" value={item.name} onChange={(event) => updateProject(item.id, { name: event.target.value })} />
                <TextField label="Technologies" value={item.technologies} onChange={(event) => updateProject(item.id, { technologies: event.target.value })} />
                <TextField label="Link" value={item.link} onChange={(event) => updateProject(item.id, { link: event.target.value })} />
                <div className="sm:col-span-2">
                  <TextAreaField label="Description" rows={3} value={item.description} onChange={(event) => updateProject(item.id, { description: event.target.value })} />
                </div>
              </div>
            </div>
          ))}
          {draft.projects.length === 0 && <p className="text-xs text-slate-500">No projects saved yet.</p>}
        </div>
      </Card>

      <Card title="Job preferences" description="These fields are not read from your CV — fill them in yourself." icon={<SlidersHorizontal size={18} />}>
        <div className="grid gap-4 sm:grid-cols-2">
          <TextField label="Notice period" value={draft.preferences.noticePeriod} onChange={(event) => preference('noticePeriod', event.target.value)} />
          <TextField label="Expected salary" value={draft.preferences.expectedSalary} onChange={(event) => preference('expectedSalary', event.target.value)} />
          <TextField label="Current salary" value={draft.preferences.currentSalary} onChange={(event) => preference('currentSalary', event.target.value)} />
          <TextField label="Work authorization" placeholder="e.g. Yes — no sponsorship needed" value={draft.preferences.workAuthorization} onChange={(event) => preference('workAuthorization', event.target.value)} />
          <PreferenceSelect label="Require visa sponsorship (now or in future)" includeOpen={false} value={draft.preferences.requiresSponsorship ?? ''} onChange={(value) => preference('requiresSponsorship', value as Preferences['requiresSponsorship'])} />
          <PreferenceSelect label="Willing to relocate" value={draft.preferences.relocation} onChange={(value) => preference('relocation', value as Preferences['relocation'])} />
          <PreferenceSelect label="Work from office / onsite" value={draft.preferences.onsite} onChange={(value) => preference('onsite', value as Preferences['onsite'])} />
          <PreferenceSelect label="Comfortable with travel" value={draft.preferences.travel} onChange={(value) => preference('travel', value as Preferences['travel'])} />
          <PreferenceSelect label="Currently attending college" includeOpen={false} value={draft.preferences.currentlyAttendingCollege} onChange={(value) => preference('currentlyAttendingCollege', value as Preferences['currentlyAttendingCollege'])} />
        </div>
      </Card>

      <div className="flex justify-end pb-8">
        <Button onClick={save} disabled={!dirty || saving}><Save size={15} /> {saving ? 'Saving…' : 'Save profile'}</Button>
      </div>
    </div>
  );
}

function PreferenceSelect({ label, value, onChange, includeOpen = true }: {
  label: string;
  value: string;
  onChange: (value: string) => void;
  includeOpen?: boolean;
}) {
  return (
    <SelectField label={label} value={value} onChange={(event) => onChange(event.target.value)}>
      <option value="">Not specified</option>
      <option value="yes">Yes</option>
      <option value="no">No</option>
      {includeOpen && <option value="open">Open to discussion</option>}
    </SelectField>
  );
}
