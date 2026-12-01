import type { ButtonHTMLAttributes, InputHTMLAttributes, ReactNode, SelectHTMLAttributes, TextareaHTMLAttributes } from 'react';

export type Tone = 'slate' | 'green' | 'red' | 'amber' | 'brand';

type ButtonProps = ButtonHTMLAttributes<HTMLButtonElement> & {
  variant?: 'primary' | 'secondary' | 'light' | 'ghost' | 'danger';
  size?: 'sm' | 'md' | 'lg';
};

export function Button({ variant = 'primary', size = 'md', className = '', ...props }: ButtonProps) {
  const variants = {
    primary: 'aurora-fill cta-glow hover:brightness-110 active:scale-[.98] disabled:opacity-45 disabled:shadow-none disabled:hover:brightness-100',
    secondary: 'border border-brand-200/80 bg-white/90 text-ink-700 shadow-sm hover:border-brand-300 hover:bg-brand-50 hover:text-brand-700 active:scale-[.98] disabled:text-slate-400 disabled:hover:border-brand-200/80 disabled:hover:bg-white/90',
    // For use on the gradient hero, where the primary gradient would disappear.
    light: 'bg-white text-brand-700 shadow-lg shadow-brand-900/20 hover:bg-brand-50 active:scale-[.98] disabled:bg-white/25 disabled:text-white/90 disabled:shadow-none disabled:ring-1 disabled:ring-white/40',
    ghost: 'text-ink-500 hover:bg-brand-100/70 hover:text-brand-700 active:scale-[.98] disabled:text-slate-300',
    danger: 'border border-red-200 bg-red-50 text-red-700 hover:bg-red-100 active:scale-[.98]',
  };
  const sizes = {
    sm: 'px-3.5 py-1.5 text-xs',
    md: 'px-4.5 py-2 text-sm',
    lg: 'px-5 py-3 text-sm',
  };
  return (
    <button
      {...props}
      className={`inline-flex items-center justify-center gap-2 rounded-full font-semibold transition-all duration-200 focus:outline-none focus-visible:ring-2 focus-visible:ring-brand-400 focus-visible:ring-offset-2 disabled:cursor-not-allowed ${sizes[size]} ${variants[variant]} ${className}`}
    />
  );
}

const LABEL = 'mb-1.5 block text-xs font-semibold text-ink-700';
const HINT = 'mt-1.5 block text-[11px] leading-snug text-slate-500';

type TextFieldProps = InputHTMLAttributes<HTMLInputElement> & { label: string; hint?: string };

export function TextField({ label, hint, className = '', ...props }: TextFieldProps) {
  return (
    <label className="block">
      <span className={LABEL}>{label}</span>
      <input {...props} className={`field rounded-full px-4 py-2.5 text-sm ${className}`} />
      {hint && <span className={HINT}>{hint}</span>}
    </label>
  );
}

type TextAreaProps = TextareaHTMLAttributes<HTMLTextAreaElement> & { label: string; hint?: string };

export function TextAreaField({ label, hint, className = '', ...props }: TextAreaProps) {
  return (
    <label className="block">
      <span className={LABEL}>{label}</span>
      <textarea {...props} className={`field resize-y rounded-2xl px-4 py-3 text-sm leading-relaxed ${className}`} />
      {hint && <span className={HINT}>{hint}</span>}
    </label>
  );
}

type SelectFieldProps = SelectHTMLAttributes<HTMLSelectElement> & { label: string };

export function SelectField({ label, className = '', children, ...props }: SelectFieldProps) {
  return (
    <label className="block">
      <span className={LABEL}>{label}</span>
      <select {...props} className={`field rounded-full px-4 py-2.5 text-sm ${className}`}>{children}</select>
    </label>
  );
}

export function Card({ title, description, icon, action, children }: {
  title: string;
  description?: string;
  icon?: ReactNode;
  action?: ReactNode;
  children: ReactNode;
}) {
  return (
    <section className="surface rounded-[28px] p-5 sm:p-6">
      <div className="mb-5 flex flex-wrap items-start justify-between gap-4">
        <div className="flex min-w-0 items-start gap-3">
          {icon && <div className="orb h-10 w-10">{icon}</div>}
          <div className="min-w-0">
            <h2 className="text-base font-bold tracking-tight text-ink-900">{title}</h2>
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
    slate: 'bg-white/80 text-slate-600 ring-1 ring-slate-200',
    green: 'bg-emerald-50 text-emerald-700 ring-1 ring-emerald-200/70',
    amber: 'bg-amber-50 text-amber-700 ring-1 ring-amber-200/70',
    red: 'bg-red-50 text-red-700 ring-1 ring-red-200/70',
    brand: 'bg-brand-50 text-brand-700 ring-1 ring-brand-200/70',
  };
  return <span className={`inline-flex items-center gap-1 rounded-full px-2.5 py-1 text-[11px] font-semibold ${tones[tone]}`}>{children}</span>;
}

/** A short coloured message inside a card: a warning, a tip or a managed-policy note. */
export function Notice({ children, tone = 'amber', className = '' }: { children: ReactNode; tone?: 'amber' | 'red' | 'brand'; className?: string }) {
  const tones = {
    amber: 'border-amber-200/80 bg-amber-50/80 text-amber-900',
    red: 'border-red-200/80 bg-red-50/80 text-red-800',
    brand: 'border-brand-200/80 bg-brand-50/80 text-brand-900',
  };
  return <div className={`rounded-2xl border px-4 py-3 text-xs leading-relaxed ${tones[tone]} ${className}`}>{children}</div>;
}

export function EmptyState({ icon, title, description }: { icon?: ReactNode; title: string; description: string }) {
  return (
    <div className="rounded-3xl border border-dashed border-brand-200 bg-white/50 px-4 py-10 text-center">
      {icon && <div className="orb mx-auto mb-4 h-14 w-14">{icon}</div>}
      <p className="text-sm font-bold text-ink-900">{title}</p>
      <p className="mx-auto mt-1.5 max-w-sm text-xs leading-relaxed text-slate-500">{description}</p>
    </div>
  );
}

export function Toast({ message, tone = 'slate' }: { message: string; tone?: Tone }) {
  const dots: Record<Tone, string> = {
    slate: 'bg-brand-500',
    green: 'bg-emerald-500',
    red: 'bg-red-500',
    amber: 'bg-amber-500',
    brand: 'bg-brand-500',
  };
  return (
    <div role="status" className="surface fade-up fixed bottom-6 left-1/2 z-50 flex max-w-md -translate-x-1/2 items-center gap-2.5 rounded-full py-3 pl-4 pr-5 text-xs font-semibold text-ink-900">
      <span className={`h-2 w-2 shrink-0 rounded-full ${dots[tone]}`} />
      {message}
    </div>
  );
}

export function Progress({ value, total, label, tone = 'brand' }: { value: number; total: number; label?: string; tone?: 'brand' | 'green' | 'amber' }) {
  const percent = total > 0 ? Math.min(100, Math.round((value / total) * 100)) : 0;
  const color = tone === 'green' ? 'bg-emerald-500' : tone === 'amber' ? 'bg-amber-500' : 'aurora-fill';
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

/** The switch itself, shared by the dashboard toggles and the popup rows. */
export function Switch({ checked, onChange, disabled = false, label }: {
  checked: boolean;
  onChange: (checked: boolean) => void;
  disabled?: boolean;
  label: string;
}) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={checked}
      aria-label={label}
      disabled={disabled}
      onClick={() => onChange(!checked)}
      className={`relative h-6 w-11 shrink-0 rounded-full transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-brand-400 focus-visible:ring-offset-2 disabled:cursor-not-allowed ${checked ? 'aurora-fill' : 'bg-slate-300'}`}
    >
      <span className={`absolute top-0.5 h-5 w-5 rounded-full bg-white shadow-md transition-all ${checked ? 'left-[22px]' : 'left-0.5'}`} />
    </button>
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
    <div className={`inset flex items-start gap-3.5 p-4 transition-colors ${checked ? 'border-brand-300/70 bg-brand-50/70' : ''} ${disabled ? 'opacity-60' : ''}`}>
      <Switch checked={checked} onChange={onChange} disabled={disabled} label={label} />
      <span>
        <span className="block text-sm font-semibold text-ink-900">{label}</span>
        {description && <span className="mt-1 block text-xs leading-relaxed text-slate-500">{description}</span>}
      </span>
    </div>
  );
}
