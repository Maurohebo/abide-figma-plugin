import type { ButtonHTMLAttributes, ReactNode } from 'react';

const cx = (...classes: Array<string | false | null | undefined>) => classes.filter(Boolean).join(' ');

/** Shared look of native selects and text inputs. */
export const FIELD =
  'rounded border border-line-strong bg-surface-secondary text-fg outline-none focus:border-line-selected disabled:opacity-50';

type ButtonVariant = 'primary' | 'secondary' | 'ghost' | 'danger';

const BUTTON: Record<ButtonVariant, string> = {
  primary: 'bg-brand text-fg-onbrand font-semibold hover:bg-brand-hover',
  secondary: 'border border-line-strong text-fg hover:bg-surface-tertiary',
  ghost: 'text-fg-brand hover:bg-surface-tertiary hover:text-fg',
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
        'inline-flex shrink-0 items-center justify-center gap-1 rounded whitespace-nowrap',
        size === 'sm' ? 'h-[22px] px-2 text-[11px]' : 'h-[26px] px-3',
        'disabled:cursor-not-allowed disabled:opacity-40 focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-line-selected',
        BUTTON[variant],
        className,
      )}
      {...props}
    />
  );
}

export function Section({ title, hint, action, children }: { title: string; hint?: string; action?: ReactNode; children: ReactNode }) {
  return (
    <section className="border-b border-line px-3.5 py-3">
      <div className="mb-2 flex items-center justify-between gap-2">
        <h2 className="font-semibold">{title}</h2>
        {action}
      </div>
      {hint && <p className="mb-2 text-fg-secondary">{hint}</p>}
      {children}
    </section>
  );
}

type Tone = 'neutral' | 'brand' | 'danger' | 'warning' | 'success' | 'info';

const BADGE: Record<Tone, string> = {
  neutral: 'bg-surface-tertiary text-fg-secondary',
  brand: 'bg-surface-tertiary text-fg',
  danger: 'bg-danger-soft text-fg-danger',
  warning: 'bg-warning-soft text-fg-warning',
  success: 'bg-success-soft text-fg-success',
  info: 'bg-info-soft text-fg-info',
};

export function Badge({ tone = 'neutral', children }: { tone?: Tone; children: ReactNode }) {
  return (
    <span className={cx('inline-flex h-[18px] items-center rounded-[3px] px-1.5 text-[10.5px] font-medium whitespace-nowrap', BADGE[tone])}>
      {children}
    </span>
  );
}

const NOTICE: Record<'info' | 'warning' | 'danger', string> = {
  info: 'border border-line bg-surface-secondary text-fg-secondary',
  warning: 'bg-warning-soft text-fg',
  danger: 'bg-danger-soft text-fg',
};

export function Notice({ tone = 'info', children }: { tone?: 'info' | 'warning' | 'danger'; children: ReactNode }) {
  return <div className={cx('rounded px-2.5 py-2', NOTICE[tone])}>{children}</div>;
}

/** value in 0..1, or null for an indeterminate bar. */
export function ProgressBar({ value }: { value: number | null }) {
  return (
    <div className="h-1 w-full overflow-hidden rounded-full bg-surface-tertiary" role="progressbar" aria-valuenow={value === null ? undefined : Math.round(value * 100)}>
      <div
        className={cx('h-full rounded-full bg-accent transition-[width] duration-150', value === null && 'w-1/3 animate-pulse')}
        style={value === null ? undefined : { width: `${Math.max(2, Math.min(100, value * 100))}%` }}
      />
    </div>
  );
}

export function Swatch({ hex, opacity = 1, size = 12 }: { hex: string; opacity?: number; size?: number }) {
  return (
    <span className="swatch inline-block shrink-0 overflow-hidden rounded-[3px] border border-line-strong" style={{ width: size, height: size }}>
      <span className="block h-full w-full" style={{ backgroundColor: hex, opacity }} />
    </span>
  );
}

/** A row of toggle buttons, one selected (filters). */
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
    <div role="radiogroup" aria-label={label} className="flex flex-wrap gap-1.5">
      {options.map((o) => (
        <button
          key={o.value}
          type="button"
          role="radio"
          aria-checked={o.value === value}
          disabled={disabled}
          onClick={() => onChange(o.value)}
          className={cx(
            'h-[22px] rounded border px-2 text-[11px] whitespace-nowrap disabled:opacity-40',
            o.value === value ? 'border-line-strong bg-surface-tertiary text-fg' : 'border-line text-fg-secondary hover:text-fg',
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
      <input className={cx('h-[26px] px-2', FIELD)} value={value} onChange={(e) => onChange(e.target.value)} />
    </label>
  );
}

export { cx };
