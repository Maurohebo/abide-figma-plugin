import type { ButtonHTMLAttributes, ReactNode } from 'react';

const cx = (...classes: Array<string | false | null | undefined>) => classes.filter(Boolean).join(' ');

type ButtonVariant = 'primary' | 'secondary' | 'ghost' | 'danger';

const BUTTON: Record<ButtonVariant, string> = {
  primary: 'bg-brand text-fg-onbrand hover:bg-brand-hover',
  secondary: 'border border-line text-fg hover:bg-surface-hover',
  ghost: 'text-fg-brand hover:bg-surface-hover',
  danger: 'text-fg-danger hover:bg-danger-soft',
};

export function Button({
  variant = 'secondary',
  size = 'md',
  className,
  ...props
}: ButtonHTMLAttributes<HTMLButtonElement> & { variant?: ButtonVariant; size?: 'sm' | 'md' }) {
  return (
    <button
      type="button"
      className={cx(
        'inline-flex shrink-0 items-center justify-center gap-1 rounded-md font-medium whitespace-nowrap',
        size === 'sm' ? 'h-5 px-1.5 text-[10px]' : 'h-7 px-2.5',
        'disabled:cursor-not-allowed disabled:opacity-40 focus-visible:outline-2 focus-visible:outline-line-selected',
        BUTTON[variant],
        className,
      )}
      {...props}
    />
  );
}

export function Section({ title, hint, action, children }: { title: string; hint?: string; action?: ReactNode; children: ReactNode }) {
  return (
    <section className="border-b border-line px-4 py-3">
      <div className="mb-2 flex items-center justify-between gap-2">
        <h2 className="font-semibold">{title}</h2>
        {action}
      </div>
      {hint && <p className="mb-2 text-fg-secondary">{hint}</p>}
      {children}
    </section>
  );
}

type Tone = 'neutral' | 'brand' | 'danger' | 'warning' | 'success';

const BADGE: Record<Tone, string> = {
  neutral: 'bg-surface-tertiary text-fg-secondary',
  brand: 'bg-brand-soft text-fg-brand',
  danger: 'bg-danger-soft text-fg-danger',
  warning: 'bg-warning-soft text-fg-warning',
  success: 'bg-success-soft text-fg-success',
};

export function Badge({ tone = 'neutral', children }: { tone?: Tone; children: ReactNode }) {
  return <span className={cx('inline-flex h-4 items-center rounded px-1 text-[10px] font-medium whitespace-nowrap', BADGE[tone])}>{children}</span>;
}

const NOTICE: Record<'info' | 'warning' | 'danger', string> = {
  info: 'bg-surface-secondary text-fg-secondary',
  warning: 'bg-warning-soft text-fg',
  danger: 'bg-danger-soft text-fg',
};

export function Notice({ tone = 'info', children }: { tone?: 'info' | 'warning' | 'danger'; children: ReactNode }) {
  return <div className={cx('rounded-md px-2.5 py-2', NOTICE[tone])}>{children}</div>;
}

/** value in 0..1, or null for an indeterminate bar. */
export function ProgressBar({ value }: { value: number | null }) {
  return (
    <div className="h-1 w-full overflow-hidden rounded-full bg-surface-tertiary" role="progressbar" aria-valuenow={value === null ? undefined : Math.round(value * 100)}>
      <div
        className={cx('h-full rounded-full bg-brand transition-[width] duration-150', value === null && 'w-1/3 animate-pulse')}
        style={value === null ? undefined : { width: `${Math.max(2, Math.min(100, value * 100))}%` }}
      />
    </div>
  );
}

export function Swatch({ hex, opacity = 1, size = 16 }: { hex: string; opacity?: number; size?: number }) {
  return (
    <span className="swatch inline-block shrink-0 overflow-hidden rounded border border-line" style={{ width: size, height: size }}>
      <span className="block h-full w-full" style={{ backgroundColor: hex, opacity }} />
    </span>
  );
}

export function Segmented<T extends string>({
  options,
  value,
  onChange,
  disabled,
  label,
}: {
  options: { value: T; label: string }[];
  value: T;
  onChange: (value: T) => void;
  disabled?: boolean;
  label: string;
}) {
  return (
    <div role="radiogroup" aria-label={label} className="flex rounded-md bg-surface-secondary p-0.5">
      {options.map((o) => (
        <button
          key={o.value}
          type="button"
          role="radio"
          aria-checked={o.value === value}
          disabled={disabled}
          onClick={() => onChange(o.value)}
          className={cx(
            'h-6 flex-1 rounded px-2 whitespace-nowrap disabled:opacity-40',
            o.value === value ? 'bg-surface font-medium shadow-sm' : 'text-fg-secondary hover:text-fg',
          )}
        >
          {o.label}
        </button>
      ))}
    </div>
  );
}

export function TextField({ label, value, onChange }: { label: string; value: string; onChange: (value: string) => void }) {
  return (
    <label className="flex flex-col gap-1">
      <span className="text-fg-secondary">{label}</span>
      <input
        className="h-7 rounded-md border border-line bg-surface px-2 outline-none focus:border-line-selected"
        value={value}
        onChange={(e) => onChange(e.target.value)}
      />
    </label>
  );
}

export { cx };
