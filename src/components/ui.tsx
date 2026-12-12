'use client'

import clsx from 'clsx'
import { forwardRef, type ButtonHTMLAttributes, type ReactNode } from 'react'
import { AlertCircle, ChevronRight, RefreshCw, type LucideIcon } from 'lucide-react'
import { friendlyError, isDevMode, type FriendlyError } from '@/lib/friendlyError'
import { useT } from '@/i18n'
const logoUrl = '/broll-logo.png'

interface IconButtonProps extends ButtonHTMLAttributes<HTMLButtonElement> {
  icon: LucideIcon
  size?: 'sm' | 'md' | 'lg'
}

/** Icon-only button; callers must pass `aria-label`. Emphasis by elevation and ink weight, never hue. */
export const IconButton = forwardRef<HTMLButtonElement, IconButtonProps>(
  ({ icon: Icon, size = 'md', className, ...props }, ref) => {
    const dims = size === 'sm' ? 'h-7 w-7' : size === 'lg' ? 'h-10 w-10' : 'h-9 w-9'
    return (
      <button
        ref={ref}
        type="button"
        className={clsx(
          'inline-flex shrink-0 items-center justify-center rounded-lg text-ink-3 transition-colors hover:bg-white/[0.06] hover:text-ink-0 active:scale-95 disabled:pointer-events-none disabled:opacity-30',
          dims,
          className,
        )}
        {...props}
      >
        <Icon size={size === 'sm' ? 14 : size === 'lg' ? 20 : 16} strokeWidth={1.75} aria-hidden />
      </button>
    )
  },
)
IconButton.displayName = 'IconButton'

interface ButtonProps extends ButtonHTMLAttributes<HTMLButtonElement> {
  variant?: 'primary' | 'secondary' | 'ghost'
  icon?: LucideIcon
  children?: ReactNode
}

export function Button({ variant = 'secondary', icon: Icon, className, children, type = 'button', ...props }: ButtonProps) {
  return (
    <button
      type={type}
      className={clsx(
        'inline-flex h-9 shrink-0 items-center justify-center gap-2 rounded-lg px-3.5 text-body font-semibold transition-colors disabled:pointer-events-none disabled:opacity-40',
        variant === 'primary' && 'bg-white text-black',
        variant === 'secondary' && 'border border-line bg-surface-3 text-ink-0 hover:bg-surface-4',
        variant === 'ghost' && 'text-ink-1 hover:bg-white/[0.06] hover:text-ink-0',
        className,
      )}
      {...props}
    >
      {Icon && <Icon size={15} strokeWidth={1.75} aria-hidden />}
      {children}
    </button>
  )
}

/** The Broll AI mark is white on transparency, so it is a CSS mask filled with currentColor (or any background class). */
export function LogoMark({ size = 28, className = 'bg-current' }: { size?: number; className?: string }) {
  return (
    <span
      role="img"
      aria-label="Broll AI"
      className={`inline-block shrink-0 ${className}`}
      style={{
        width: size,
        height: size,
        maskImage: `url(${logoUrl})`,
        WebkitMaskImage: `url(${logoUrl})`,
        maskSize: 'contain',
        WebkitMaskSize: 'contain',
        maskRepeat: 'no-repeat',
        WebkitMaskRepeat: 'no-repeat',
        maskPosition: 'center',
        WebkitMaskPosition: 'center',
      }}
    />
  )
}

export function Wordmark({ height = 16 }: { height?: number }) {
  return (
    <span
      role="img"
      aria-label="Broll AI"
      className="inline-block shrink-0 bg-current"
      style={{
        height,
        width: Math.round((height * 570) / 127),
        mask: 'url(/brand/broll-ai-wordmark.png) center / contain no-repeat',
        WebkitMask: 'url(/brand/broll-ai-wordmark.png) center / contain no-repeat',
      }}
    />
  )
}

/** The app icon (the rounded gradient B): the one logo picture, the same on every screen. */
export function AppIcon({ size = 28, className }: { size?: number; className?: string }) {
  return (
    <img
      src="/brand/app-icon.png"
      alt="Broll AI"
      width={size}
      height={size}
      draggable={false}
      className={clsx('shrink-0 select-none', className)}
      style={{ width: size, height: size, borderRadius: Math.round(size * 0.24) }}
    />
  )
}

/** THE logo, the same as the desktop app's: icon and wordmark side by side. `size` is the icon's height. */
export function Logo({ size = 28 }: { size?: number }) {
  return (
    <div className="flex items-center text-ink-0" style={{ gap: Math.round(size * 0.4) }}>
      <AppIcon size={size} />
      <Wordmark height={Math.max(11, Math.round(size * 0.5))} />
    </div>
  )
}

/** A plain-language failure with an optional Retry and the technical reason behind "Details". */
export function InlineError({
  error,
  message,
  onRetry,
  className,
}: {
  error?: unknown
  message?: string
  onRetry?: () => void
  className?: string
}) {
  const { t } = useT()
  const f: FriendlyError = error !== undefined ? friendlyError(error) : { message: message ?? friendlyError(null).message }
  return (
    <div role="alert" className={clsx('space-y-1 text-label text-danger', className)}>
      <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
        <span className="flex items-center gap-1.5">
          <AlertCircle size={12} className="shrink-0" aria-hidden /> {f.message}
        </span>
        {onRetry && (
          <button
            type="button"
            onClick={onRetry}
            className="inline-flex h-7 items-center gap-1 rounded-md px-2 font-medium text-ink-1 underline-offset-2 hover:bg-white/[0.08] hover:text-ink-0"
          >
            <RefreshCw size={11} strokeWidth={2} aria-hidden /> {t('common.retry')}
          </button>
        )}
      </div>
      {f.reference && (
        <p data-testid="error-reference" className="text-caption text-ink-4">
          {t('common.reference', { id: f.reference.slice(0, 12) })}
        </p>
      )}
      {f.details && isDevMode() && (
        <details className="group text-ink-4">
          <summary className="flex cursor-pointer list-none items-center gap-0.5 text-ink-3 hover:text-ink-1 [&::-webkit-details-marker]:hidden">
            <ChevronRight size={11} className="transition-transform group-open:rotate-90" aria-hidden />
            {t('common.details')}
          </summary>
          <p className="mt-0.5 break-words">{f.details}</p>
        </details>
      )}
    </div>
  )
}
