import type { ButtonHTMLAttributes, InputHTMLAttributes, ReactNode, TextareaHTMLAttributes } from 'react';

export type Tone = 'slate' | 'green' | 'red' | 'amber' | 'brand';

type ButtonProps = ButtonHTMLAttributes<HTMLButtonElement> & {
  variant?: 'primary' | 'secondary' | 'ghost' | 'danger';
  size?: 'sm' | 'md' | 'lg';
};

export function Button({ variant = 'primary', size = 'md', className = '', ...props }: ButtonProps) {
  const variants = {
    primary: 'cta-glow bg-gradient-to-b from-brand-500 to-brand-700 text-white hover:from-brand-400 hover:to-brand-600 active:scale-[.98] disabled:from-brand-200 disabled:to-brand-300 disabled:shadow-none',
    secondary: 'border border-slate-200 bg-white text-ink-700 hover:border-brand-200 hover:bg-brand-50 active:scale-[.98] disabled:text-slate-400',
    ghost: 'text-slate-600 hover:bg-slate-100 active:scale-[.98] disabled:text-slate-300',
    danger: 'border border-red-200 bg-red-50 text-red-700 hover:bg-red-100 active:scale-[.98]',
  };
  const sizes = {
    sm: 'px-3 py-1.5 text-xs',
    md: 'px-4 py-2 text-sm',
    lg: 'px-5 py-3 text-sm',
  };
  return (
    <button
      {...props}
      className={`inline-flex items-center justify-center gap-2 rounded-full font-semibold transition-all duration-200 focus:outline-none focus-visible:ring-2 focus-visible:ring-brand-400 focus-visible:ring-offset-2 disabled:cursor-not-allowed ${sizes[size]} ${variants[variant]} ${className}`}
    />
  );
}

type TextFieldProps = InputHTMLAttributes<HTMLInputElement> & { label: string; hint?: string };

export function TextField({ label, hint, className = '', ...props }: TextFieldProps) {
  return (
    <label className="block">
      <span className="mb-1.5 block text-xs font-semibold text-ink-700">{label}</span>
      <input
        {...props}
        className={`w-full rounded-xl border border-slate-200 bg-white px-3.5 py-2.5 text-sm text-ink-900 outline-none transition-all placeholder:text-slate-400 hover:border-slate-300 focus:border-brand-400 focus:ring-4 focus:ring-brand-100 ${className}`}
      />
      {hint && <span className="mt-1.5 block text-[11px] leading-snug text-slate-500">{hint}</span>}
    </label>
  );
}

type TextAreaProps = TextareaHTMLAttributes<HTMLTextAreaElement> & { label: string; hint?: string };

export function TextAreaField({ label, hint, className = '', ...props }: TextAreaProps) {
  return (
    <label className="block">
      <span className="mb-1.5 block text-xs font-semibold text-ink-700">{label}</span>
      <textarea
        {...props}
        className={`w-full resize-y rounded-xl border border-slate-200 bg-white px-3.5 py-2.5 text-sm text-ink-900 outline-none transition-all placeholder:text-slate-400 hover:border-slate-300 focus:border-brand-400 focus:ring-4 focus:ring-brand-100 ${className}`}
      />
      {hint && <span className="mt-1.5 block text-[11px] leading-snug text-slate-500">{hint}</span>}
    </label>
  );
}

export function Card({ title, description, icon, action, children, tone = 'white' }: {
  title: string;
  description?: string;
  icon?: ReactNode;
  action?: ReactNode;
  children: ReactNode;
  tone?: 'white' | 'tint';
}) {
  return (
    <section className={`surface rounded-3xl p-5 ${tone === 'tint' ? 'bg-gradient-to-br from-white to-brand-50/60' : 'bg-white'}`}>
      <div className="mb-4 flex items-start justify-between gap-4">
        <div className="flex items-start gap-3">
          {icon && <div className="rounded-2xl bg-gradient-to-br from-brand-100 to-brand-50 p-2.5 text-brand-700">{icon}</div>}
          <div>
            <h2 className="text-[15px] font-semibold tracking-tight text-ink-900">{title}</h2>
            {description && <p className="mt-1 max-w-prose text-xs leading-relaxed text-slate-500">{description}</p>}
          </div>
        </div>
        {action}
      </div>
      {children}
    </section>
  );
}

export function Badge({ children, tone = 'slate' }: { children: ReactNode; tone?: Tone }) {
  const tones: Record<Tone, string> = {
    slate: 'bg-slate-100 text-slate-600',
    green: 'bg-emerald-50 text-emerald-700 ring-1 ring-emerald-100',
    amber: 'bg-amber-50 text-amber-700 ring-1 ring-amber-100',
    red: 'bg-red-50 text-red-700 ring-1 ring-red-100',
    brand: 'bg-brand-50 text-brand-700 ring-1 ring-brand-100',
  };
  return <span className={`inline-flex items-center gap-1 rounded-full px-2.5 py-1 text-[11px] font-semibold ${tones[tone]}`}>{children}</span>;
}

export function EmptyState({ icon, title, description }: { icon?: ReactNode; title: string; description: string }) {
  return (
    <div className="rounded-2xl border border-dashed border-slate-200 bg-gradient-to-b from-slate-50/80 to-white px-4 py-9 text-center">
      {icon && <div className="mx-auto mb-3 w-fit rounded-2xl bg-white p-3 text-brand-500 shadow-sm">{icon}</div>}
      <p className="text-sm font-semibold text-ink-900">{title}</p>
      <p className="mx-auto mt-1.5 max-w-sm text-xs leading-relaxed text-slate-500">{description}</p>
    </div>
  );
}

export function Toast({ message, tone = 'slate' }: { message: string; tone?: Tone }) {
  const tones: Record<Tone, string> = {
    slate: 'bg-ink-900 text-white',
    green: 'bg-emerald-700 text-white',
    red: 'bg-red-700 text-white',
    amber: 'bg-amber-700 text-white',
    brand: 'bg-brand-700 text-white',
  };
  return (
    <div className={`fade-up fixed bottom-6 left-1/2 z-50 max-w-md -translate-x-1/2 rounded-2xl px-5 py-3 text-center text-xs font-medium shadow-2xl backdrop-blur ${tones[tone]}`}>
      {message}
    </div>
  );
}

export function Progress({ value, total, label, tone = 'brand' }: { value: number; total: number; label?: string; tone?: 'brand' | 'green' | 'amber' }) {
  const percent = total > 0 ? Math.min(100, Math.round((value / total) * 100)) : 0;
  const color = tone === 'green' ? 'bg-emerald-500' : tone === 'amber' ? 'bg-amber-500' : 'bg-gradient-to-r from-brand-500 to-brand-300';
  return (
    <div>
      {label && (
        <div className="mb-1.5 flex items-baseline justify-between gap-2">
          <span className="text-[11px] font-medium text-slate-600">{label}</span>
          <span className="text-[11px] font-semibold tabular-nums text-ink-900">{value}/{total}</span>
        </div>
      )}
      <div className="track h-1.5">
        <div className={`h-full rounded-full transition-all duration-500 ${color}`} style={{ width: `${percent}%` }} />
      </div>
    </div>
  );
}

export function Toggle({ checked, onChange, disabled = false, label, description }: {
  checked: boolean;
  onChange: (checked: boolean) => void;
  disabled?: boolean;
  label: string;
  description?: string;
}) {
  return (
    <div className={`flex items-start gap-3 rounded-2xl border p-4 transition-colors ${checked ? 'border-brand-200 bg-brand-50/50' : 'border-slate-200 bg-white'} ${disabled ? 'opacity-60' : ''}`}>
      <button
        type="button"
        role="switch"
        aria-checked={checked}
        aria-label={label}
        disabled={disabled}
        onClick={() => onChange(!checked)}
        className={`relative mt-0.5 h-5 w-9 shrink-0 rounded-full transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-brand-400 ${checked ? 'bg-brand-600' : 'bg-slate-300'}`}
      >
        <span className={`absolute top-0.5 h-4 w-4 rounded-full bg-white shadow transition-all ${checked ? 'left-[18px]' : 'left-0.5'}`} />
      </button>
      <span>
        <span className="block text-sm font-semibold text-ink-900">{label}</span>
        {description && <span className="mt-1 block text-xs leading-relaxed text-slate-500">{description}</span>}
      </span>
    </div>
  );
}

export function StatTile({ label, value, hint }: { label: string; value: string; hint?: string }) {
  return (
    <div className="surface-hover rounded-2xl border border-slate-100 bg-slate-50/70 p-3.5">
      <p className="text-[10px] font-semibold uppercase tracking-wider text-slate-500">{label}</p>
      <p className="mt-1.5 truncate text-lg font-bold tracking-tight text-ink-900" title={value}>{value || '—'}</p>
      {hint && <p className="mt-0.5 truncate text-[10px] text-slate-500">{hint}</p>}
    </div>
  );
}
