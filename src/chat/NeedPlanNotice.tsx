'use client'

import { Mail, MessageSquare } from 'lucide-react'
import { useT } from '@/i18n'
import { useAuth } from '@/auth/authStore'
import { TID } from './testIds'

/** Who to ask for a plan (the same contact the server's `/access` used to send). */
const CONTACT = { email: 'hello@trybroll.com', phone: '8595851170' }

/** A WhatsApp chat with `phone` (digits only; a bare 10-digit number is Indian, so 91 goes in front) and a first message ready to send. */
function whatsappLink(phone: string, text: string): string {
  const digits = phone.replace(/\D/g, '')
  const full = digits.length === 10 ? `91${digits}` : digits
  return `https://wa.me/${full}${text ? `?text=${encodeURIComponent(text)}` : ''}`
}

/**
 * Shown when the server refused an edit because the account has no plan or credit left. There is no self-serve free
 * credit any more: plans are given by our team, so this says who to ask (mail or WhatsApp) instead of offering a claim form.
 */
export function NeedPlanNotice({ show }: { show: boolean }) {
  const { t } = useT()
  const contact = CONTACT
  const email = useAuth((s) => s.user?.email ?? '')
  if (!show) return null
  return (
    <div className="shrink-0">
      <section
        role="region"
        aria-label={t('plan.need.region')}
        data-testid={TID.needCredit}
        className="border-b border-accent-line bg-gradient-to-r from-accent/45 via-accent/15 to-warning/40 px-3 py-2.5 sm:px-4"
      >
        <div className="mx-auto flex w-full max-w-5xl flex-wrap items-center gap-x-4 gap-y-2">
          <p className="min-w-0 flex-1 basis-56 text-body font-semibold text-ink-0">{t('plan.need')}</p>
          <div className="flex shrink-0 items-center gap-2">
            <a
              href={`mailto:${contact.email}`}
              className="inline-flex h-9 items-center gap-1.5 rounded-lg border border-accent-line bg-surface-0/70 px-3 text-label text-ink-0 hover:bg-surface-0"
            >
              <Mail size={14} aria-hidden /> {contact.email}
            </a>
            <a
              href={whatsappLink(contact.phone, t('plan.need.whatsappText', { email }))}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex h-9 items-center gap-1.5 rounded-lg bg-white px-3 text-label font-semibold text-black"
            >
              <MessageSquare size={14} aria-hidden /> {t('access.message')}
            </a>
          </div>
        </div>
      </section>
    </div>
  )
}
