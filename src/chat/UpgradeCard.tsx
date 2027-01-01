'use client'

import { Sparkles } from 'lucide-react'
import { useT } from '@/i18n'
import { isSubscriptionRequired } from '@/account/lib/freeCredit'
import { userMessage } from '@/lib/friendlyError'
import { TID } from './testIds'

const FEATURE_TITLES: Record<string, string> = {
  uhd: 'Export quality limit',
  motion_seconds: 'Video length limit',
  at_once: 'Concurrent edit limit',
  drama: 'Pro & Studio feature',
  review: 'Client review links',
  webhooks: 'Studio feature',
  seats: 'Team seat limit',
  templates: 'Saved style limit',
  storage_quota_exceeded: 'Storage limit reached',
}

/** Just above the chat box once the plan's limit is reached: what happened, and the button to the plans. */
export function UpgradeCard({ error, onUpgrade }: { error: unknown; onUpgrade: () => void }) {
  const { t } = useT()
  const details = (error as { details?: { reason?: unknown; feature?: unknown } } | null)?.details
  const reason = typeof details?.reason === 'string' ? details.reason : ''
  const feature = typeof details?.feature === 'string' ? details.feature : ''
  const useServerMsg = reason === 'plan_limit' || reason === 'storage_quota_exceeded'
  const text = useServerMsg
    ? userMessage(error).replace(/^\d{3}\s+/, '')
    : t(isSubscriptionRequired(error) ? 'chat.upgrade.noPlan' : 'chat.upgrade.limit')
  const heading =
    FEATURE_TITLES[feature] ??
    FEATURE_TITLES[reason] ??
    (isSubscriptionRequired(error) ? 'Upgrade to continue' : 'Plan limit reached')

  return (
    <div
      role="alert"
      data-testid={TID.upgrade}
      className="flex flex-wrap items-center gap-x-4 gap-y-2.5 rounded-2xl border border-white/15 bg-surface-2 px-4 py-3 shadow-lift"
    >
      <div className="min-w-0 flex-1 basis-56 space-y-0.5">
        <p className="text-label font-semibold text-ink-0">{heading}</p>
        <p className="text-caption leading-relaxed text-ink-2">{text}</p>
      </div>
      <button
        type="button"
        data-testid={TID.upgradeButton}
        onClick={onUpgrade}
        className="inline-flex h-9 shrink-0 items-center gap-1.5 rounded-full bg-white px-4 text-label font-semibold text-black transition-transform hover:-translate-y-px"
      >
        <Sparkles size={14} aria-hidden /> {t('acct.plan.upgrade')}
      </button>
    </div>
  )
}
