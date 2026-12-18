'use client'

import clsx from 'clsx'
import { Bug, CalendarClock, LifeBuoy, Lightbulb, Mail, MessageSquare, type LucideIcon } from 'lucide-react'
import { useEffect, useMemo, useRef, useState, type FormEvent, type KeyboardEvent } from 'react'
import { createPortal } from 'react-dom'
import { useAuth } from '@/auth/authStore'
import { Dialog } from '@/components/Dialog'
import { Button, InlineError } from '@/components/ui'
import { useT, type MessageKey } from '@/i18n'
import { accountApi } from '../accountApi'
import { useAccount } from '../accountStore'
import { managerLinks, openMail, openWhatsApp, TEAM_CONTACT } from '../lib/manager'
import { useHelp, type SupportFlow } from '../helpStore'
import { MEETING_TOPICS, buildFeatureTicket, buildMeetingTicket, type MeetingTopic } from '../lib/supportTickets'
import { browserTimezone, isFutureSlot } from '../lib/ticketPayload'
import type { CreateTicketInput } from '../types'
import { FeedbackForm } from './HelpDialog'

/** How long "Thanks, we got it" stays before the dialog closes by itself. */
const THANKS_MS = 1800
const FIELD = 'w-full rounded-lg bg-black/30 px-2.5 text-label text-ink-0 outline-none ring-1 ring-line focus:ring-line-strong'

/** The sidebar's "Dedicated manager" popover: email, WhatsApp, a meeting (Studio: with its own manager, else with our team), then the bug
 *  and feature forms and the help center. Opens beside the rail. */
function HelpPopover({ at }: { at: { x: number; y: number } }) {
  const { t } = useT()
  const close = useHelp((s) => s.closeMenu)
  const openFlow = useHelp((s) => s.openFlow)
  const show = useHelp((s) => s.show)
  const manager = useAccount((s) => s.plan?.manager ?? null)
  const contact = manager ?? TEAM_CONTACT
  const links = managerLinks(contact, t('pricing.manager.subject'))
  const ref = useRef<HTMLDivElement>(null)
  const [pos, setPos] = useState({ left: at.x, top: at.y })

  useEffect(() => {
    const trigger = document.activeElement as HTMLElement | null
    const el = ref.current
    if (el) {
      // the card sits at the bottom of the rail, so the popover is pulled up to stay on screen
      setPos({
        left: Math.max(8, Math.min(at.x, window.innerWidth - el.offsetWidth - 8)),
        top: Math.max(8, Math.min(at.y, window.innerHeight - el.offsetHeight - 8)),
      })
      el.querySelector<HTMLButtonElement>('[role="menuitem"]')?.focus({ preventScroll: true })
    }
    return () => {
      if (trigger?.isConnected) trigger.focus({ preventScroll: true })
    }
  }, [at])

  const onKeyDown = (e: KeyboardEvent) => {
    if (e.key === 'Escape' || e.key === 'Tab') {
      e.preventDefault()
      e.stopPropagation()
      close()
      return
    }
    if (e.key !== 'ArrowDown' && e.key !== 'ArrowUp') return
    e.preventDefault()
    const items = Array.from(ref.current?.querySelectorAll<HTMLButtonElement>('[role="menuitem"]') ?? [])
    const i = items.indexOf(document.activeElement as HTMLButtonElement)
    items[(i + (e.key === 'ArrowDown' ? 1 : -1) + items.length) % items.length]?.focus()
  }

  const items: { id: string; Icon: LucideIcon; label: string; sub?: string; accent?: boolean; separator?: boolean; run: () => void }[] = [
    { id: 'manager-email', Icon: Mail, label: t('pricing.manager.email'), sub: contact.email, run: () => openMail(links.email) },
    ...(links.whatsapp ? [{ id: 'manager-whatsapp', Icon: MessageSquare, label: t('pricing.manager.whatsapp'), sub: contact.phone, run: () => openWhatsApp(links.whatsapp!) }] : []),
    { id: 'meeting', Icon: CalendarClock, label: t('pricing.manager.meet'), sub: t('support.menu.meeting.desc'), accent: true, run: () => openFlow('meeting') },
    { id: 'bug', Icon: Bug, label: t('support.menu.bug'), sub: t('support.menu.bug.desc'), separator: true, run: () => openFlow('bug') },
    { id: 'feature', Icon: Lightbulb, label: t('support.menu.feature'), sub: t('support.menu.feature.desc'), run: () => openFlow('feature') },
    { id: 'center', Icon: LifeBuoy, label: t('support.menu.helpCenter'), separator: true, run: () => show('faq') },
  ]

  return createPortal(
    <div className="fixed inset-0 z-[90]" onMouseDown={close}>
      <div
        ref={ref}
        role="menu"
        aria-label={t('pricing.manager.short')}
        data-testid="support-menu"
        onMouseDown={(e) => e.stopPropagation()}
        onKeyDown={onKeyDown}
        style={pos}
        className="absolute w-[19rem] max-w-[calc(100vw-1rem)] animate-fade-in overflow-hidden rounded-2xl border border-white/15 bg-surface-2 p-2 shadow-lift"
      >
        <div role="presentation" className="px-2.5 pb-2 pt-1.5">
          <p className="text-title font-semibold text-ink-0">{manager?.name ?? t('pricing.manager.short')}</p>
          <p className="mt-0.5 text-label text-ink-3">{t(manager?.name ? 'pricing.manager.title' : manager ? 'pricing.manager.team' : 'pricing.manager.others')}</p>
        </div>
        {items.map(({ id, Icon, label, sub, accent, separator, run }) => (
          <div key={id} role="none">
            {separator ? <div role="separator" className="my-1 h-px bg-line" /> : null}
            <button
              role="menuitem"
              type="button"
              tabIndex={-1}
              data-testid={`support-menu-${id}`}
              onClick={() => {
                close()
                run()
              }}
              className="flex min-h-[52px] w-full items-center gap-3 rounded-xl px-2.5 py-2 text-left text-ink-1 transition-colors hover:bg-white/[0.07] focus-visible:bg-white/[0.1]"
            >
              <span className={clsx('grid h-9 w-9 shrink-0 place-items-center rounded-lg', accent ? 'bg-gradient-to-br from-brand to-brand-deep text-white' : 'bg-white/[0.08] text-ink-1')}>
                <Icon size={17} strokeWidth={1.75} aria-hidden />
              </span>
              <span className="min-w-0">
                <span className="block text-body font-medium text-ink-0">{label}</span>
                {sub ? <span className="block text-caption text-ink-3">{sub}</span> : null}
              </span>
            </button>
          </div>
        ))}
      </div>
    </div>,
    document.body,
  )
}

/** Sends one ticket and reports back; shared by the two short forms. */
function useSend(onSent: () => void) {
  const [sending, setSending] = useState(false)
  const [error, setError] = useState<unknown>(null)
  const send = async (input: CreateTicketInput) => {
    setSending(true)
    setError(null)
    try {
      await accountApi().createTicket(input)
      onSent()
    } catch (err) {
      setError(err)
      setSending(false)
    }
  }
  return { sending, error, send }
}

/** Name and email come from the account; the time is in the person's own timezone. */
function MeetingForm({ onSent }: { onSent: () => void }) {
  const { t } = useT()
  const user = useAuth((s) => s.user)
  const timezone = useMemo(browserTimezone, [])
  const [name, setName] = useState(user?.name ?? '')
  const [email, setEmail] = useState(user?.email ?? '')
  const [preferredAt, setPreferredAt] = useState('')
  const [topic, setTopic] = useState<MeetingTopic>(() => useHelp.getState().topic ?? 'technical')
  const [note, setNote] = useState('')
  const { sending, error, send } = useSend(onSent)
  const slotOk = isFutureSlot(preferredAt)
  const canSend = !sending && !!name.trim() && /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email.trim()) && slotOk

  const submit = (e: FormEvent) => {
    e.preventDefault()
    if (canSend) void send(buildMeetingTicket({ name, email, preferredAt, timezone, topic, note }))
  }

  return (
    <form onSubmit={submit} data-testid="support-meeting-form" className="space-y-3">
      <p className="text-label text-ink-3">{t('support.meeting.intro')}</p>
      <div className="grid gap-3 sm:grid-cols-2">
        <label className="space-y-1 text-caption text-ink-3">
          {t('support.meeting.name')}
          <input value={name} maxLength={120} autoComplete="name" onChange={(e) => setName(e.target.value)} className={`${FIELD} h-8`} />
        </label>
        <label className="space-y-1 text-caption text-ink-3">
          {t('support.meeting.email')}
          <input type="email" value={email} maxLength={254} autoComplete="email" onChange={(e) => setEmail(e.target.value)} className={`${FIELD} h-8`} />
        </label>
      </div>
      <label className="block space-y-1 text-caption text-ink-3">
        {t('acct.call.when', { tz: timezone })}
        <input type="datetime-local" value={preferredAt} onChange={(e) => setPreferredAt(e.target.value)} className={`${FIELD} h-8`} aria-invalid={preferredAt !== '' && !slotOk} />
        {preferredAt !== '' && !slotOk ? <span className="block text-caption text-danger">{t('acct.call.past')}</span> : null}
      </label>
      <label className="block space-y-1 text-caption text-ink-3">
        {t('support.meeting.topic')}
        <select value={topic} onChange={(e) => setTopic(e.target.value as MeetingTopic)} className={`${FIELD} h-8`}>
          {MEETING_TOPICS.map((x) => (
            <option key={x} value={x}>
              {t(`support.meeting.topic.${x}` as MessageKey)}
            </option>
          ))}
        </select>
      </label>
      <label className="block space-y-1 text-caption text-ink-3">
        {t('support.meeting.note')}
        <textarea value={note} maxLength={2000} rows={3} onChange={(e) => setNote(e.target.value)} className={`${FIELD} resize-y py-2`} />
      </label>
      {error !== null ? <InlineError error={error} /> : null}
      <Button type="submit" variant="primary" disabled={!canSend} data-testid="support-meeting-submit">
        {sending ? t('acct.contact.sending') : t('support.meeting.submit')}
      </Button>
    </form>
  )
}

/** "Suggest a feature": one question. */
function FeatureForm({ onSent }: { onSent: () => void }) {
  const { t } = useT()
  const [message, setMessage] = useState('')
  const { sending, error, send } = useSend(onSent)
  const submit = (e: FormEvent) => {
    e.preventDefault()
    if (!sending && message.trim()) void send(buildFeatureTicket(message))
  }
  return (
    <form onSubmit={submit} data-testid="support-feature-form" className="space-y-3">
      <label className="block space-y-1 text-caption text-ink-3">
        {t('support.feature.prompt')}
        <textarea value={message} maxLength={10000} rows={5} onChange={(e) => setMessage(e.target.value)} className={`${FIELD} resize-y py-2`} />
      </label>
      {error !== null ? <InlineError error={error} /> : null}
      <Button type="submit" variant="primary" disabled={sending || !message.trim()} data-testid="support-feature-submit">
        {sending ? t('acct.contact.sending') : t('acct.feature.submit')}
      </Button>
    </form>
  )
}

const TITLE: Record<SupportFlow, MessageKey> = { meeting: 'support.menu.meeting', bug: 'support.menu.bug', feature: 'support.menu.feature' }

/** The Help menu's three short forms in one small dialog. The meeting and feature forms say thanks and close themselves. */
function FlowDialog({ flow }: { flow: SupportFlow }) {
  const { t } = useT()
  const close = useHelp((s) => s.closeFlow)
  const [thanks, setThanks] = useState(false)
  useEffect(() => {
    if (!thanks) return
    const id = window.setTimeout(close, THANKS_MS)
    return () => window.clearTimeout(id)
  }, [thanks, close])

  return (
    <Dialog title={t(TITLE[flow])} onClose={close} testId="support-flow" returnFocusTo='[data-testid="chat-sidebar-help"]'>
      {thanks ? (
        <p role="status" data-testid="support-thanks" className="py-6 text-center text-title font-medium text-ink-0">
          {t('support.thanks')}
        </p>
      ) : flow === 'meeting' ? (
        <MeetingForm onSent={() => setThanks(true)} />
      ) : flow === 'feature' ? (
        <FeatureForm onSent={() => setThanks(true)} />
      ) : (
        <FeedbackForm kind="bug" />
      )}
    </Dialog>
  )
}

/** Mounted once by the chat screen: the sidebar's Help popover and the dialog its items open. */
export function SupportMenuHost() {
  const at = useHelp((s) => s.menu)
  const flow = useHelp((s) => s.flow)
  return (
    <>
      {at ? <HelpPopover at={at} /> : null}
      {flow ? <FlowDialog key={flow} flow={flow} /> : null}
    </>
  )
}
