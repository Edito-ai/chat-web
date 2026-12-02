'use client'

import { useState } from 'react'
import { ThumbsDown, ThumbsUp } from 'lucide-react'
import { useT } from '@/i18n'
import { sendFeedback } from './chatApi'
import { useChat } from './chatStore'
import type { ChatAssistantMessage } from './chatTypes'

const TAGS = ['length', 'captions', 'music', 'cuts', 'style', 'other'] as const

/** Under a finished edit: thumbs up / down. A thumbs down asks what was wrong (chips and an optional line). A tap on the
 *  same thumb again takes the rating back. A failed save is silent: feedback must never get in the way of the edit. */
export function FeedbackBar({ msg }: { msg: ChatAssistantMessage }) {
  const { t } = useT()
  const [rating, setRating] = useState<'up' | 'down' | null>(msg.feedback?.rating ?? null)
  const [open, setOpen] = useState(false)
  const [tags, setTags] = useState<string[]>(msg.feedback?.tags ?? [])
  const [reason, setReason] = useState(msg.feedback?.reason ?? '')
  const [sent, setSent] = useState(Boolean(msg.feedback?.reason || msg.feedback?.tags?.length))

  const remember = useChat((s) => s.setFeedback)
  const [failed, setFailed] = useState(false)
  // A rating that did not reach the server must not look saved: go back to what was kept and say so.
  const save = (r: 'up' | 'down' | null, why = '', tg: string[] = [], back?: () => void) => {
    setFailed(false)
    sendFeedback(msg.jobId, msg.turn, r, why, tg).then(() => remember(msg.id, r ? { rating: r, reason: why, tags: tg } : null)).catch(() => {
      setFailed(true)
      back?.()
    })
  }
  const tap = (r: 'up' | 'down') => {
    const was = rating
    if (rating === r) {
      setRating(null); setOpen(false); setSent(false); save(null, '', [], () => setRating(was))
      return
    }
    setRating(r); setSent(false)
    setOpen(r === 'down')
    save(r, '', [], () => { setRating(was); setOpen(false) })
  }
  const submit = () => {
    save('down', reason, tags, () => { setSent(false); setOpen(true) })
    setOpen(false); setSent(true)
  }
  const btn = (on: boolean) =>
    `inline-flex min-h-[32px] items-center gap-1.5 rounded-full border px-3 text-label font-medium transition-colors ${
      on ? 'border-accent-line bg-white/[0.12] text-ink-0' : 'border-white/15 bg-white/[0.05] text-ink-2 hover:border-accent-line hover:bg-white/[0.09]'}`

  return (
    <div className="space-y-2" data-testid="chat-feedback">
      <div className="flex flex-wrap items-center gap-2">
        <span className="text-label text-ink-3">{t('chat.fb.ask')}</span>
        <button type="button" data-testid="chat-fb-up" aria-pressed={rating === 'up'} onClick={() => tap('up')} className={btn(rating === 'up')}>
          <ThumbsUp size={13} aria-hidden /> {t('chat.fb.up')}
        </button>
        <button type="button" data-testid="chat-fb-down" aria-pressed={rating === 'down'} onClick={() => tap('down')} className={btn(rating === 'down')}>
          <ThumbsDown size={13} aria-hidden /> {t('chat.fb.down')}
        </button>
        {failed && <span role="alert" data-testid="chat-fb-failed" className="text-label text-warning">{t('chat.fb.failed')}</span>}
        {sent && rating && !failed && <span className="text-label text-ink-3">{t('chat.fb.thanks')}</span>}
      </div>
      {open && rating === 'down' && (
        <div className="max-w-md space-y-2 rounded-2xl border border-white/10 bg-white/[0.03] p-3" data-testid="chat-fb-why">
          <p className="text-label text-ink-2">{t('chat.fb.why')}</p>
          <div className="flex flex-wrap gap-2">
            {TAGS.map((k) => (
              <button
                key={k} type="button" aria-pressed={tags.includes(k)} data-testid={`chat-fb-tag-${k}`}
                onClick={() => setTags((a) => (a.includes(k) ? a.filter((x) => x !== k) : [...a, k]))}
                className={btn(tags.includes(k))}
              >
                {t(`chat.fb.tag.${k}`)}
              </button>
            ))}
          </div>
          <textarea
            value={reason} maxLength={500} rows={2} onChange={(e) => setReason(e.target.value)} placeholder={t('chat.fb.note')}
            className="w-full resize-none rounded-xl border border-white/10 bg-transparent p-2 text-label text-ink-0 outline-none focus:border-accent-line"
          />
          <button type="button" data-testid="chat-fb-send" onClick={submit} className={btn(true)}>{t('chat.fb.send')}</button>
        </div>
      )}
    </div>
  )
}
