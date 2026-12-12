'use client'

import clsx from 'clsx'
import { CreditCard, Sparkles } from 'lucide-react'
import { useEffect } from 'react'
import { useT } from '@/i18n'
import { useAccount } from '@/account/accountStore'
import { planView, tierLabel } from '@/account/lib/planView'

/**
 * The sidebar's billing card, just above the account row: the one highlighted thing in the rail (a thin white gradient
 * edge and a soft glow). It shows the plan the account is on and opens "Plan & billing". `compact` is the collapsed
 * sidebar's version: only the highlighted icon, with the plan in its tooltip.
 */
export function BillingCard({ compact = false }: { compact?: boolean }) {
  const { t } = useT()
  const entitlement = useAccount((s) => s.entitlement)
  const status = useAccount((s) => s.status)
  const openDialog = useAccount((s) => s.openDialog)
  useEffect(() => {
    if (useAccount.getState().status === 'idle') void useAccount.getState().refresh()
  }, [])

  // The onboarding credit (tier "beta") is the free plan.
  const view = planView(entitlement)
  const paid = view.kind !== 'free' && view.tier !== 'beta'
  const plan =
    status === 'idle' || (status === 'loading' && !entitlement)
      ? t('nav.billing.checking')
      : paid
        ? t('nav.billing.plan', { plan: tierLabel(view.tier ?? '') })
        : t('nav.billing.free')
  const cta = paid ? t('nav.billing.manage') : t('nav.billing.explore')
  const open = () => openDialog('billing', paid ? undefined : { focus: 'plans' })

  if (compact) {
    const label = `${t('nav.billing.label')}: ${plan}. ${cta}`
    return (
      <span className="inline-flex rounded-lg bg-billing-edge p-px shadow-glow">
        <button
          type="button"
          data-testid="chat-billing-icon"
          aria-label={label}
          title={label}
          onClick={open}
          className="grid h-8 w-8 place-items-center rounded-[7px] bg-surface-2 text-ink-0 transition-colors hover:bg-surface-3"
        >
          <CreditCard size={16} strokeWidth={1.75} aria-hidden />
        </button>
      </span>
    )
  }

  return (
    <div className="rounded-xl bg-billing-edge p-px shadow-glow">
      <button
        type="button"
        data-testid="chat-billing-card"
        onClick={open}
        aria-label={`${t('nav.billing.label')}: ${plan}. ${cta}`}
        className="group flex w-full flex-col gap-2 rounded-[11px] bg-surface-2 px-3 py-2.5 text-left transition-colors hover:bg-surface-3"
      >
        <span className="flex items-center gap-2">
          <span className="grid h-6 w-6 shrink-0 place-items-center rounded-md bg-white/[0.08] text-ink-0">
            {paid ? <CreditCard size={13} strokeWidth={1.9} aria-hidden /> : <Sparkles size={13} strokeWidth={1.9} aria-hidden />}
          </span>
          <span className="min-w-0 flex-1">
            <span className="block text-caption text-ink-3">{t('nav.billing.label')}</span>
            <span className="block truncate text-body font-medium text-ink-0">{plan}</span>
          </span>
        </span>
        <span
          className={clsx(
            'flex h-8 w-full items-center justify-center rounded-lg text-label font-semibold transition-colors',
            paid ? 'bg-white/[0.08] text-ink-0 group-hover:bg-white/[0.12]' : 'bg-ink-0 text-surface-0 group-hover:bg-ink-1',
          )}
        >
          {cta}
        </span>
      </button>
    </div>
  )
}
