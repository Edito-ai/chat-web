'use client'

import { Sparkles } from 'lucide-react'
import { useT } from '@/i18n'
import { isSubscriptionRequired } from '@/account/lib/freeCredit'
import { userMessage } from '@/lib/friendlyError'
import { TID } from './testIds'

/** Just above the chat box once the plan's limit is reached: what happened, and the button to the plans. */
export function UpgradeCard({ error, onUpgrade }: { error: unknown; onUpgrade: () => void }) {
  const { t } = useT()
  // A single feature's limit ("one edit at a time") is only clear in the server's own words.
  const feature = (error as { details?: { reason?: unknown } } | null)?.details?.reason === 'plan_limit'
  const text = feature ? userMessage(error) : t(isSubscriptionRequired(error) ? 'chat.upgrade.noPlan' : 'chat.upgrade.limit')
  return (
    <div
      role="alert"
      data-testid={TID.upgrade}
      className="flex flex-wrap items-center gap-x-3 gap-y-2 rounded-2xl border border-accent-line bg-surface-2 py-2.5 pl-4 pr-2.5"
    >
      <p className="min-w-0 flex-1 basis-52 text-body text-ink-0">{text}</p>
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
