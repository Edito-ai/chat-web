'use client'

import { CalendarClock, Mail, MessageSquare, UserRound } from 'lucide-react'
import { Button } from '@/components/ui'
import { useT } from '@/i18n'
import { useAccount } from '../accountStore'
import { useHelp } from '../helpStore'
import { managerLinks, openMail, openWhatsApp } from '../lib/manager'

/** Studio: the person (or, until one is named, our team) the customer writes to. Nothing on any other plan. */
export function ManagerCard() {
  const { t } = useT()
  const manager = useAccount((s) => s.plan?.manager ?? null)
  const closeDialog = useAccount((s) => s.closeDialog)
  if (!manager) return null
  const links = managerLinks(manager, t('pricing.manager.subject'))
  return (
    <section data-testid="billing-manager" aria-label={t('pricing.manager.title')} className="flex flex-wrap items-center gap-3 rounded-2xl border border-line bg-surface-2 p-4">
      <span className="grid h-9 w-9 shrink-0 place-items-center rounded-full bg-surface-3 text-ink-1">
        <UserRound size={17} strokeWidth={1.75} aria-hidden />
      </span>
      <div className="min-w-[12rem] flex-1">
        <p className="text-body font-medium text-ink-0">{manager.name ? t('pricing.manager.named', { name: manager.name }) : t('pricing.manager.title')}</p>
        <p className="text-label text-ink-3">{t(manager.name ? 'pricing.manager.blurb' : 'pricing.manager.team')}</p>
        <p className="mt-0.5 select-text text-label text-ink-2">{[manager.email, manager.phone].filter(Boolean).join(' · ')}</p>
      </div>
      <div className="flex flex-wrap gap-2">
        <Button variant="secondary" className="!h-9" onClick={() => openMail(links.email)}>
          <Mail size={14} aria-hidden /> {t('pricing.manager.email')}
        </Button>
        {links.whatsapp && (
          <Button variant="secondary" className="!h-9" onClick={() => openWhatsApp(links.whatsapp!)}>
            <MessageSquare size={14} aria-hidden /> {t('pricing.manager.whatsapp')}
          </Button>
        )}
        <Button
          variant="secondary"
          className="!h-9"
          onClick={() => {
            closeDialog()
            useHelp.getState().openFlow('meeting', 'hi')
          }}
        >
          <CalendarClock size={14} aria-hidden /> {t('pricing.manager.meet')}
        </Button>
      </div>
    </section>
  )
}
