import { Loader2, Minus, Plus } from 'lucide-react'
import type { ButtonHTMLAttributes, ComponentType, ReactNode } from 'react'
import { forwardRef, useEffect } from 'react'

export const cx = (...parts: (string | false | null | undefined)[]) => parts.filter(Boolean).join(' ')

type Variant = 'primary' | 'secondary' | 'ghost' | 'danger' | 'danger-ghost'
type Size = 'sm' | 'md' | 'lg'

const VARIANTS: Record<Variant, string> = {
  primary:
    'bg-brand-600 text-white shadow-[0_1px_2px_rgb(63_27_102/0.3),inset_0_1px_0_rgb(255_255_255/0.12)] hover:bg-brand-700 active:bg-brand-800',
  secondary: 'border border-slate-200 bg-white text-slate-700 shadow-[0_1px_2px_rgb(16_24_40/0.05)] hover:bg-slate-50 hover:text-slate-900',
  ghost: 'text-slate-600 hover:bg-slate-100 hover:text-slate-900',
  danger: 'bg-red-600 text-white shadow-sm hover:bg-red-700',
  'danger-ghost': 'text-red-600 hover:bg-red-50',
}
const SIZES: Record<Size, string> = {
  sm: 'h-8 gap-1.5 rounded-md px-2.5 text-[13px]',
  md: 'h-9 gap-2 rounded-lg px-3.5 text-sm',
  lg: 'h-11 gap-2 rounded-xl px-5 text-[15px]',
}

export interface ButtonProps extends ButtonHTMLAttributes<HTMLButtonElement> {
  variant?: Variant
  size?: Size
  icon?: ComponentType<{ className?: string }>
  loading?: boolean
}

export const Button = forwardRef<HTMLButtonElement, ButtonProps>(function Button(
  { variant = 'secondary', size = 'md', icon: Icon, loading, className, children, disabled, ...rest },
  ref,
) {
  return (
    <button
      ref={ref}
      disabled={disabled || loading}
      className={cx(
        'inline-flex shrink-0 cursor-pointer items-center justify-center font-semibold whitespace-nowrap transition select-none disabled:cursor-not-allowed disabled:opacity-50',
        VARIANTS[variant],
        SIZES[size],
        className,
      )}
      {...rest}
    >
      {loading ? <Loader2 className="size-4 animate-spin" /> : Icon && <Icon className="size-4" />}
      {children}
    </button>
  )
})

/** Class string with the button look, for links (<Link>, <a>). */
export const buttonClass = (variant: Variant = 'secondary', size: Size = 'md', extra?: string) =>
  cx(
    'inline-flex shrink-0 items-center justify-center font-semibold whitespace-nowrap transition select-none',
    VARIANTS[variant],
    SIZES[size],
    extra,
  )

export function IconButton({
  icon: Icon,
  label,
  className,
  active,
  tone = 'default',
  ...rest
}: ButtonHTMLAttributes<HTMLButtonElement> & {
  icon: ComponentType<{ className?: string }>
  label: string
  active?: boolean
  tone?: 'default' | 'danger'
}) {
  return (
    <button
      type="button"
      title={label}
      aria-label={label}
      className={cx(
        'inline-flex size-8 shrink-0 cursor-pointer items-center justify-center rounded-lg transition disabled:cursor-not-allowed disabled:opacity-40',
        active ? 'bg-brand-100 text-brand-700' : 'text-slate-500 hover:bg-slate-100 hover:text-slate-900',
        tone === 'danger' && 'hover:bg-red-50 hover:text-red-600',
        className,
      )}
      {...rest}
    >
      <Icon className="size-4" />
    </button>
  )
}

export function Badge({ children, tone = 'slate', className }: { children: ReactNode; tone?: 'slate' | 'brand' | 'green' | 'amber'; className?: string }) {
  const tones = {
    slate: 'bg-slate-100 text-slate-600',
    brand: 'bg-brand-50 text-brand-700 ring-1 ring-brand-100',
    green: 'bg-emerald-50 text-emerald-700 ring-1 ring-emerald-100',
    amber: 'bg-amber-50 text-amber-700 ring-1 ring-amber-100',
  }
  return (
    <span className={cx('inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-xs font-medium', tones[tone], className)}>
      {children}
    </span>
  )
}

export function Spinner({ className }: { className?: string }) {
  return <Loader2 className={cx('size-5 animate-spin text-brand-500', className)} />
}

export function Skeleton({ className }: { className?: string }) {
  return <div className={cx('animate-pulse rounded-lg bg-slate-200/70', className)} />
}

export function Switch({ checked, onChange, label, disabled }: { checked: boolean; onChange: (v: boolean) => void; label?: ReactNode; disabled?: boolean }) {
  return (
    <label className={cx('inline-flex cursor-pointer items-center gap-2.5 text-sm text-slate-700 select-none', disabled && 'cursor-not-allowed opacity-60')}>
      <button
        type="button"
        role="switch"
        aria-checked={checked}
        disabled={disabled}
        onClick={() => onChange(!checked)}
        className={cx(
          'relative inline-flex h-5 w-9 shrink-0 items-center rounded-full transition',
          checked ? 'bg-brand-600' : 'bg-slate-300',
        )}
      >
        <span className={cx('size-4 rounded-full bg-white shadow transition', checked ? 'translate-x-4.5' : 'translate-x-0.5')} />
      </button>
      {label}
    </label>
  )
}

/** Integer field with − / + buttons. Empty input shows the placeholder instead of a sticky 0. */
export function Stepper({ value, onChange, min = 0, max = 1000, className }: { value: number; onChange: (v: number) => void; min?: number; max?: number; className?: string }) {
  const clamp = (v: number) => Math.max(min, Math.min(max, Math.round(v)))
  return (
    <div className={cx('inline-flex h-8 items-center rounded-lg border border-slate-200 bg-white shadow-[0_1px_1px_rgb(16_24_40/0.03)] focus-within:border-brand-400 focus-within:ring-3 focus-within:ring-brand-100', className)}>
      <button type="button" aria-label="Меньше" className="flex h-full w-7 cursor-pointer items-center justify-center rounded-l-lg text-slate-400 hover:bg-slate-50 hover:text-slate-700 disabled:opacity-30" disabled={value <= min} onClick={() => onChange(clamp(value - 1))}>
        <Minus className="size-3.5" />
      </button>
      <input
        type="number"
        inputMode="numeric"
        className="h-full w-11 bg-transparent text-center text-sm font-semibold text-slate-900 tabular-nums outline-none placeholder:font-normal placeholder:text-slate-300"
        placeholder="0"
        value={value || ''}
        min={min}
        max={max}
        onFocus={(e) => e.target.select()}
        onChange={(e) => onChange(clamp(Number(e.target.value)))}
      />
      <button type="button" aria-label="Больше" className="flex h-full w-7 cursor-pointer items-center justify-center rounded-r-lg text-slate-400 hover:bg-slate-50 hover:text-slate-700 disabled:opacity-30" disabled={value >= max} onClick={() => onChange(clamp(value + 1))}>
        <Plus className="size-3.5" />
      </button>
    </div>
  )
}

export function Segmented<T extends string>({ value, options, onChange, disabled }: {
  value: T
  options: { value: T; label: string; icon?: ComponentType<{ className?: string }> }[]
  onChange: (v: T) => void
  disabled?: boolean
}) {
  return (
    <div className="inline-flex w-full rounded-lg bg-slate-100 p-0.5">
      {options.map(({ value: v, label, icon: Icon }) => (
        <button
          key={v}
          type="button"
          title={label}
          disabled={disabled}
          onClick={() => onChange(v)}
          className={cx(
            'flex h-7 flex-1 cursor-pointer items-center justify-center gap-1 rounded-md text-xs font-medium transition disabled:cursor-not-allowed',
            v === value ? 'bg-white text-slate-900 shadow-sm' : 'text-slate-500 hover:text-slate-800',
          )}
        >
          {Icon ? <Icon className="size-3.5" /> : label}
        </button>
      ))}
    </div>
  )
}

export function EmptyState({ icon: Icon, title, children, action }: { icon: ComponentType<{ className?: string }>; title: string; children?: ReactNode; action?: ReactNode }) {
  return (
    <div className="flex flex-col items-center justify-center px-6 py-14 text-center">
      <div className="mb-4 flex size-14 items-center justify-center rounded-2xl bg-brand-50 text-brand-600 ring-8 ring-brand-50/50">
        <Icon className="size-6" />
      </div>
      <h3 className="font-semibold text-slate-900">{title}</h3>
      {children && <p className="mt-1 max-w-sm text-sm text-slate-500">{children}</p>}
      {action && <div className="mt-5">{action}</div>}
    </div>
  )
}

export function Modal({ open, onClose, children, width = 'max-w-md' }: { open: boolean; onClose: () => void; children: ReactNode; width?: string }) {
  useEffect(() => {
    if (!open) return
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && onClose()
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [open, onClose])
  if (!open) return null
  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4">
      <div className="absolute inset-0 animate-fade-in bg-slate-900/40 backdrop-blur-[2px]" onClick={onClose} />
      <div className={cx('relative w-full animate-pop-in rounded-2xl bg-white p-6 shadow-2xl', width)}>{children}</div>
    </div>
  )
}
