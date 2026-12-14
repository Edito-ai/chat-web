'use client'

import clsx from 'clsx'
import { useEffect, useId, useRef, type CSSProperties, type ReactNode } from 'react'
import { createPortal } from 'react-dom'
import { X, type LucideIcon } from 'lucide-react'
import { useT } from '@/i18n'

const FOCUSABLE =
  'a[href],button:not([disabled]),input:not([disabled]),select:not([disabled]),textarea:not([disabled]),[tabindex]:not([tabindex="-1"])'

/**
 * Modal dialog: portal to <body>, aria-modal + aria-labelledby, Tab wraps inside, Escape and the backdrop close,
 * page scroll locked, focus returns to what opened it (or `returnFocusTo` if that element is gone).
 * Bottom sheet below the sm breakpoint, centred card above.
 */
export function Dialog({
  title,
  subtitle,
  icon: Icon,
  size = 'default',
  style,
  onClose,
  children,
  headerExtra,
  returnFocusTo = '[data-testid="chat-profile-button"]',
  testId,
}: {
  title: string
  subtitle?: string
  icon?: LucideIcon
  /** `wide` (760px) has the desktop app's compact header: icon, small title and subtitle. */
  size?: 'default' | 'wide'
  style?: CSSProperties
  onClose: () => void
  children: ReactNode
  headerExtra?: ReactNode
  returnFocusTo?: string
  testId?: string
}) {
  const { t } = useT()
  const wide = size === 'wide'
  const titleId = useId()
  const panelRef = useRef<HTMLDivElement>(null)
  const closeRef = useRef(onClose)
  closeRef.current = onClose

  useEffect(() => {
    const opener = document.activeElement as HTMLElement | null
    const panel = panelRef.current
    // Start on the first control that is not the Close button, so a quick Enter never dismisses by accident.
    const start = panel?.querySelector<HTMLElement>(`${FOCUSABLE.split(',').map((s) => `[data-dialog-body] ${s}`).join(',')}`)
    ;(start ?? panel)?.focus()
    const prevOverflow = document.body.style.overflow
    document.body.style.overflow = 'hidden'

    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.stopPropagation()
        closeRef.current()
        return
      }
      if (e.key !== 'Tab' || !panel) return
      const items = Array.from(panel.querySelectorAll<HTMLElement>(FOCUSABLE)).filter((el) => el.offsetParent !== null || el === document.activeElement)
      if (items.length === 0) {
        e.preventDefault()
        return
      }
      const a = items[0]!
      const z = items[items.length - 1]!
      if (e.shiftKey && (document.activeElement === a || !panel.contains(document.activeElement))) {
        e.preventDefault()
        z.focus()
      } else if (!e.shiftKey && (document.activeElement === z || !panel.contains(document.activeElement))) {
        e.preventDefault()
        a.focus()
      }
    }
    document.addEventListener('keydown', onKey, true)
    return () => {
      document.removeEventListener('keydown', onKey, true)
      document.body.style.overflow = prevOverflow
      // A removed programmatic trigger leaves body focused before this effect runs.
      // Body is connected, but cannot restore meaningful keyboard focus.
      const back = opener && opener.isConnected && opener !== document.body && opener !== document.documentElement
        ? opener : document.querySelector<HTMLElement>(returnFocusTo)
      back?.focus()
    }
  }, [returnFocusTo])

  return createPortal(
    <div className="fixed inset-0 z-[80] flex items-end justify-center sm:items-center sm:p-4" data-testid={testId}>
      <div aria-hidden className="absolute inset-0 bg-black/70 backdrop-blur-[2px]" onMouseDown={onClose} />
      <div
        ref={panelRef}
        role="dialog"
        aria-modal="true"
        aria-labelledby={titleId}
        tabIndex={-1}
        style={style}
        className={clsx(
          'relative flex max-h-[92dvh] w-full flex-col overflow-hidden border border-line-strong shadow-lift outline-none',
          wide ? 'max-w-[760px] bg-surface-1' : 'max-w-[34rem] bg-surface-2',
          'rounded-t-2xl sm:max-h-[86dvh] sm:rounded-2xl',
        )}
      >
        <header className={clsx('flex shrink-0 items-center gap-2 border-b border-line', wide ? 'min-h-11 px-4 py-1.5' : 'px-5 py-3')}>
          {Icon ? <Icon size={14} strokeWidth={1.75} aria-hidden className="shrink-0 text-ink-3" /> : null}
          <div className="min-w-0 flex-1">
            <h2 id={titleId} className={clsx('truncate text-ink-0', wide ? 'text-body font-medium' : 'font-display text-title font-semibold tracking-[-0.01em]')}>
              {title}
            </h2>
            {subtitle ? <p className="truncate text-caption text-ink-3">{subtitle}</p> : null}
          </div>
          {headerExtra}
          <button
            type="button"
            onClick={onClose}
            aria-label={t('common.close')}
            className="grid h-8 w-8 shrink-0 place-items-center rounded-lg text-ink-3 transition-colors hover:bg-white/[0.06] hover:text-ink-0"
          >
            <X size={16} strokeWidth={1.75} aria-hidden />
          </button>
        </header>
        <div data-dialog-body className={clsx('scroll-thin min-h-0 flex-1 overflow-y-auto', wide ? 'p-4' : 'px-5 py-4')}>
          {children}
        </div>
      </div>
    </div>,
    document.body,
  )
}
