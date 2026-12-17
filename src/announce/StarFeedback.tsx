'use client'

import { useEffect, useRef, useState } from 'react'
import clsx from 'clsx'
import { Star } from 'lucide-react'
import { useT, type MessageKey } from '@/i18n'
import { useAuth } from '@/auth/authStore'
import { Button } from '@/components/ui'
import { Dialog } from '@/components/Dialog'
import { getStarsDue, sendStars } from '@/chat/chatApi'
import { useChat } from '@/chat/chatStore'
import { lastCompleted } from '@/chat/chatState'
import { useTour } from '@/tour/tourStore'

const STARS = [1, 2, 3, 4, 5] as const
/** Someone who already has an edit is asked shortly after the app opens; after a fresh edit they get time to see the video first. */
export const WAIT_ON_OPEN_MS = 3_000
export const WAIT_AFTER_EDIT_MS = 20_000
/** This many stars or fewer: ask what they did not like. The ids are the backend's (b2/chat/stars.py). */
const LOW = 3
const REASONS = ['slow', 'captions', 'cuts', 'request'] as const
const TRY_AGAIN_MS = 5_000

/** Not a good moment: another dialog is open, a video is playing, or the person is in the middle of typing. */
export function isBusyPage(doc: Document): boolean {
  if (doc.querySelector('[role="dialog"]')) return true
  if (Array.from(doc.querySelectorAll('video')).some((v) => !v.paused && !v.muted)) return true
  const el = doc.activeElement as HTMLTextAreaElement | null
  return el?.tagName === 'TEXTAREA' && el.value.trim() !== ''
}

/**
 * The one-time question "how do you like Broll?": 1 to 5 stars, and for 3 or fewer what they did not like (tap, no typing). The server decides who is asked (an
 * account with a finished edit that was never asked), so it is once per person, not per browser. Closing it counts as asked.
 */
export function StarFeedback() {
  const ready = useAuth((s) => s.status === 'authenticated' && !!s.user && s.user.needsOnboarding !== true)
  const userId = useAuth((s) => s.user?.id ?? null)
  const touring = useTour((s) => s.active || s.queued)
  const finished = useChat((s) => lastCompleted(s.messages)?.id ?? null)
  const running = useChat((s) => s.messages.some((m) => m.role === 'assistant' && m.status !== 'complete' && m.status !== 'failed' && m.status !== 'cancelled'))
  const [open, setOpen] = useState(false)
  const asked = useRef<string | null>(null) // the account this page already asked
  const sawRunning = useRef(false)
  if (running) sawRunning.current = true

  useEffect(() => {
    if (!ready || !userId || touring || running || asked.current === userId) return
    let timer: ReturnType<typeof setTimeout> | undefined
    let gone = false
    const show = () => {
      if (gone) return
      if (isBusyPage(document)) {
        timer = setTimeout(show, TRY_AGAIN_MS)
        return
      }
      asked.current = userId
      setOpen(true)
    }
    getStarsDue().then((due) => {
      if (due && !gone) timer = setTimeout(show, sawRunning.current ? WAIT_AFTER_EDIT_MS : WAIT_ON_OPEN_MS)
    }).catch(() => undefined) // a question that could not be asked is never an error on screen
    return () => {
      gone = true
      clearTimeout(timer)
    }
  }, [ready, userId, touring, running, finished])

  if (!open || !ready) return null
  return <StarForm onClose={() => setOpen(false)} />
}

export function StarForm({ onClose }: { onClose: () => void }) {
  const { t } = useT()
  const [stars, setStars] = useState(0)
  const [hover, setHover] = useState(0)
  const [reasons, setReasons] = useState<string[]>([])
  const [state, setState] = useState<'idle' | 'sending' | 'failed' | 'sent'>('idle')
  const shown = hover || stars
  const low = stars > 0 && stars <= LOW
  const ready = stars > 0 && (!low || reasons.length > 0)

  useEffect(() => {
    if (state !== 'sent') return
    const timer = setTimeout(onClose, 2_000)
    return () => clearTimeout(timer)
  }, [state, onClose])

  const close = () => {
    if (state === 'idle' || state === 'failed') void sendStars(null).catch(() => undefined)
    onClose()
  }
  const submit = () => {
    if (!ready || state === 'sending') return
    setState('sending')
    sendStars(stars, low ? reasons : []).then(() => setState('sent')).catch(() => setState('failed'))
  }

  return (
    <Dialog title={t('stars.title')} onClose={close} testId="dialog-stars">
      {state === 'sent' ? (
        <p role="status" data-testid="stars-thanks" className="py-6 text-center text-body text-ink-0">{t('stars.thanks')}</p>
      ) : (
        <form
          className="space-y-4"
          onSubmit={(e) => {
            e.preventDefault()
            submit()
          }}
        >
          <fieldset>
            <legend className="text-body text-ink-1">{t('stars.ask')}</legend>
            <div className="mt-3 flex justify-center gap-1" onMouseLeave={() => setHover(0)}>
              {STARS.map((n) => (
                <label
                  key={n}
                  onMouseEnter={() => setHover(n)}
                  className="cursor-pointer rounded-lg p-1.5 has-[:focus-visible]:outline has-[:focus-visible]:outline-2 has-[:focus-visible]:outline-accent"
                >
                  <input
                    type="radio" name="stars" value={n} checked={stars === n} onChange={() => setStars(n)}
                    aria-label={t(`stars.${n}` as MessageKey)} data-testid={`stars-${n}`} className="sr-only"
                  />
                  <Star
                    size={34} strokeWidth={1.5} aria-hidden
                    className={clsx('transition-colors', n <= shown ? 'fill-warning text-warning' : 'text-ink-3')}
                  />
                </label>
              ))}
            </div>
            <p aria-hidden className="mt-1 h-5 text-center text-label text-ink-2">{shown ? t(`stars.${shown}` as MessageKey) : ''}</p>
          </fieldset>
          {low && (
            <div role="group" aria-label={t('stars.why')} data-testid="stars-why">
              <p className="text-body text-ink-1">{t('stars.why')}</p>
              <div className="mt-2 flex flex-wrap gap-2">
                {REASONS.map((r) => (
                  <button
                    key={r} type="button" aria-pressed={reasons.includes(r)} data-testid={`stars-why-${r}`}
                    onClick={() => setReasons((a) => (a.includes(r) ? a.filter((x) => x !== r) : [...a, r]))}
                    className={clsx(
                      'min-h-[36px] rounded-full border px-3.5 text-label font-medium transition-colors',
                      reasons.includes(r) ? 'border-white bg-white text-black' : 'border-white/15 bg-white/[0.05] text-ink-1 hover:border-accent-line',
                    )}
                  >
                    {t(`stars.why.${r}`)}
                  </button>
                ))}
              </div>
            </div>
          )}
          {state === 'failed' && <p role="alert" className="text-label text-warning">{t('chat.fb.failed')}</p>}
          <div className="flex justify-end gap-2">
            <Button type="button" variant="ghost" onClick={close} data-testid="stars-close">{t('stars.close')}</Button>
            <Button type="submit" variant="primary" disabled={!ready || state === 'sending'} data-testid="stars-send">{t('chat.fb.send')}</Button>
          </div>
        </form>
      )}
    </Dialog>
  )
}
