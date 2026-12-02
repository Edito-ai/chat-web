'use client'

import { useLayoutEffect, useRef, type KeyboardEvent, type RefObject } from 'react'
import clsx from 'clsx'
import { ArrowUp, Check, Clapperboard, Clock, Paperclip, Square, X, AlertCircle } from 'lucide-react'
import { useT } from '@/i18n'
import { useTypewriter } from './useTypewriter'
import { IconButton } from '@/components/ui'
import type { ChatAttachment, ChatPicture } from './chatStore'
import type { QueuedMessage } from './chatTypes'

/** A small ring that fills with upload progress; a check when ready, an alert when failed. */
function ProgressRing({ item }: { item: ChatAttachment }) {
  const r = 8
  const c = 2 * Math.PI * r
  if (item.state === 'ready') return <Check size={14} strokeWidth={2.5} className="text-success" aria-hidden />
  if (item.state === 'failed') return <AlertCircle size={14} className="text-danger" aria-hidden />
  return (
    <svg width="18" height="18" viewBox="0 0 20 20" aria-hidden className="-rotate-90">
      <circle cx="10" cy="10" r={r} fill="none" stroke="currentColor" strokeOpacity="0.18" strokeWidth="2.5" />
      <circle
        cx="10" cy="10" r={r} fill="none" stroke="rgb(255 158 140)" strokeWidth="2.5" strokeLinecap="round"
        strokeDasharray={c} strokeDashoffset={c * (1 - Math.min(1, Math.max(0.04, item.progress)))}
        className="transition-[stroke-dashoffset] duration-300"
      />
    </svg>
  )
}

function AttachmentChip({ item, onRemove }: { item: ChatAttachment; onRemove: () => void }) {
  const { t } = useT()
  const pct = Math.round(item.progress * 100)
  const status =
    item.state === 'failed' ? t('chat.upload.failed') : item.state === 'ready' ? t('chat.upload.ready') : t('chat.upload.uploading', { pct })
  return (
    <li
      data-testid={`chat-attachment-${item.id}`}
      className={clsx(
        'flex max-w-full items-center gap-2 rounded-xl border bg-surface-2 py-1 pl-2.5 pr-1 text-label',
        item.state === 'failed' ? 'border-danger/40' : 'border-line',
      )}
    >
      <ProgressRing item={item} />
      <span className="min-w-0 truncate text-ink-1">{item.name}</span>
      <span className={clsx('shrink-0 font-mono text-caption tabular-nums', item.state === 'failed' ? 'text-danger' : 'text-ink-3')}>
        {status}
      </span>
      <IconButton icon={X} size="sm" aria-label={t('chat.remove', { name: item.name })} onClick={onRemove} className="h-6 w-6" />
    </li>
  )
}

export interface ComposerProps {
  text: string
  onText: (v: string) => void
  textareaRef: RefObject<HTMLTextAreaElement | null>
  placeholder: string
  /** Example prompts typed out in the empty box while nothing is happening, to invite the person to write one. */
  hints?: string[]
  attachments: ChatAttachment[]
  /** Pictures (logo, photo) for the next message. */
  pictures: ChatPicture[]
  onRemovePicture: (id: string) => void
  onRemoveAttachment: (id: string) => void
  onAttachClick: () => void
  /** Reel mode: the message makes a reel from the attached photos and clips. */
  reelMode?: boolean
  onToggleReel?: () => void
  attachDisabled: boolean
  running: boolean
  sendDisabled: boolean
  onSend: () => void
  onStop: () => void
  /** While a turn runs: send the typed message when it finishes (Enter does this). */
  onQueue?: () => void
  /** While a turn runs: stop it and do the typed message instead. */
  onInterrupt?: () => void
  /** Messages waiting for the running turn to finish. */
  queued?: QueuedMessage[]
  onRemoveQueued?: (id: string) => void
}

/** Pill-shaped composer: attach chips on top, auto-growing textarea, attach on the left, send/stop on the right. */
export function Composer(p: ComposerProps) {
  const { t } = useT()
  const innerRef = useRef<HTMLTextAreaElement | null>(null)
  const setRef = (el: HTMLTextAreaElement | null) => {
    innerRef.current = el
    p.textareaRef.current = el
  }
  // Auto-grow up to ~8 lines.
  useLayoutEffect(() => {
    const el = innerRef.current
    if (!el) return
    el.style.height = 'auto'
    el.style.height = `${Math.min(el.scrollHeight, 176)}px`
  }, [p.text])

  const onKeyDown = (e: KeyboardEvent<HTMLTextAreaElement>) => {
    if (e.key === 'Enter' && !e.shiftKey && !e.nativeEvent.isComposing) {
      e.preventDefault()
      if (p.running) p.onQueue?.()
      else p.onSend()
    }
  }
  const typed = useTypewriter(p.hints ?? [], p.text === '' && !p.running)
  const canSend = !p.sendDisabled && (p.text.trim().length > 0 || p.attachments.length > 0 || p.pictures.length > 0)
  const typedWhileRunning = p.running && p.text.trim().length > 0
  return (
    <div data-tour="composer" className="rounded-[1.75rem] border border-white/10 bg-surface-1 shadow-[0_24px_60px_-24px_rgb(0_0_0/1)] hover:border-white/20 transition-[border-color,box-shadow] duration-200 focus-within:border-white/30 focus-within:shadow-[0_0_0_4px_rgb(255_255_255/0.06),0_20px_50px_-20px_rgb(0_0_0/0.9)]">
      {(p.queued?.length ?? 0) > 0 && (
        <ul data-testid="chat-queue" aria-label={t('chat.queued')} className="flex flex-col gap-1.5 px-3 pt-3">
          {p.queued!.map((q) => (
            <li key={q.id} data-testid="chat-queued" className="flex items-center gap-2 rounded-xl border border-dashed border-line-strong bg-surface-2/70 py-1 pl-2.5 pr-1 text-label">
              <Clock size={13} className="shrink-0 text-ink-3" aria-hidden />
              <span className="sr-only">{t('chat.queued')}: </span>
              <span className="min-w-0 flex-1 truncate text-ink-1">{q.text}</span>
              <IconButton icon={X} size="sm" aria-label={t('chat.queue.remove', { text: q.text })} onClick={() => p.onRemoveQueued?.(q.id)} className="h-6 w-6" />
            </li>
          ))}
        </ul>
      )}
      {(p.attachments.length > 0 || p.pictures.length > 0) && (
        <ul className="flex flex-wrap gap-2 px-3 pt-3">
          {p.pictures.map((pic) => (
            <li
              key={pic.id}
              data-testid="chat-picture-chip"
              className={clsx(
                'flex max-w-full items-center gap-2 rounded-xl border bg-surface-2 py-1 pl-2.5 pr-1 text-label',
                pic.state === 'failed' ? 'border-danger/60' : 'border-line-strong',
              )}
            >
              <span className="min-w-0 max-w-[16rem] truncate text-ink-1">{pic.name}</span>
              <span className="shrink-0 text-caption text-ink-3">
                {pic.state === 'uploading' ? t('chat.picture.uploading') : pic.state === 'failed' ? (pic.error ? `${t('chat.picture.failed')} (${pic.error})` : t('chat.picture.failed')) : t('chat.picture.label')}
              </span>
              <IconButton icon={X} size="sm" aria-label={t('chat.remove', { name: pic.name })} onClick={() => p.onRemovePicture(pic.id)} className="h-6 w-6" />
            </li>
          ))}
          {p.attachments.map((a) => (
            <AttachmentChip key={a.id} item={a} onRemove={() => p.onRemoveAttachment(a.id)} />
          ))}
        </ul>
      )}
      <div className="flex flex-wrap items-end gap-1.5 p-2 sm:flex-nowrap">
        {/* One button: photos and videos both open the file picker. What to do with them is the backend's call. */}
        <button
          type="button"
          data-testid="chat-attach"
          disabled={p.attachDisabled}
          aria-label={t('chat.attach')}
          title={t('chat.attach')}
          onClick={p.onAttachClick}
          className="inline-flex h-10 w-10 shrink-0 items-center justify-center rounded-full text-ink-3 transition-colors hover:bg-white/[0.06] hover:text-ink-0 active:scale-95 disabled:pointer-events-none disabled:opacity-30"
        >
          <Paperclip size={20} strokeWidth={1.75} aria-hidden />
        </button>
        {p.onToggleReel && (
          <button
            type="button"
            data-testid="chat-reel-toggle"
            disabled={p.attachDisabled}
            aria-pressed={p.reelMode ?? false}
            aria-label={t('chat.reel.toggle')}
            title={t('chat.reel.hint')}
            onClick={p.onToggleReel}
            className={clsx(
              'inline-flex h-10 shrink-0 items-center justify-center gap-1.5 rounded-full px-2.5 text-label font-medium transition-colors active:scale-95 disabled:pointer-events-none disabled:opacity-30',
              p.reelMode ? 'bg-white text-black' : 'text-ink-3 hover:bg-white/[0.06] hover:text-ink-0',
            )}
          >
            <Clapperboard size={18} strokeWidth={1.75} aria-hidden />
            <span className="hidden sm:inline">{t('chat.reel.toggle')}</span>
          </button>
        )}
        <textarea
          ref={setRef}
          data-testid="chat-input"
          aria-label={t('chat.composer.aria')}
          value={p.text}
          rows={1}
          onChange={(e) => p.onText(e.target.value)}
          onKeyDown={onKeyDown}
          placeholder={typed || p.placeholder}
          className="scroll-thin order-first block max-h-44 min-h-[44px] w-full min-w-0 basis-full resize-none self-center bg-transparent px-2.5 py-2.5 text-[16px] leading-[1.5] text-ink-0 placeholder:text-ink-4 focus:!outline-none focus-visible:!outline-none sm:order-none sm:min-h-[40px] sm:w-auto sm:basis-0 sm:flex-1 sm:px-1 sm:text-prose"
        />
        {typedWhileRunning && p.onQueue && p.onInterrupt ? (
          <div className="ml-auto flex shrink-0 items-center gap-1.5 sm:ml-0">
            <button
              type="button"
              data-testid="chat-queue-send"
              title={t('chat.queue.hint')}
              onClick={p.onQueue}
              className="inline-flex h-10 items-center gap-1.5 rounded-full border border-line-strong bg-surface-3 px-3.5 text-label font-medium text-ink-0 transition-colors hover:bg-surface-4"
            >
              <Clock size={14} aria-hidden /> {t('chat.queue')}
            </button>
            <button
              type="button"
              data-testid="chat-stop-send"
              title={t('chat.stopAndSend.hint')}
              onClick={p.onInterrupt}
              className="inline-flex h-10 items-center gap-1.5 rounded-full bg-white px-3.5 text-label font-semibold text-black transition-all"
            >
              <Square size={11} fill="currentColor" aria-hidden /> {t('chat.stopAndSend')}
            </button>
          </div>
        ) : p.running ? (
          <button
            type="button"
            data-testid="chat-stop"
            onClick={p.onStop}
            className="ml-auto inline-flex h-10 shrink-0 items-center gap-2 rounded-full border border-line-strong bg-surface-3 pl-3.5 pr-4 text-body font-medium text-ink-0 transition-colors hover:bg-surface-4 sm:ml-0"
          >
            <Square size={12} fill="currentColor" aria-hidden /> {t('chat.stop')}
          </button>
        ) : (
          <button
            type="button"
            data-testid="chat-send"
            disabled={p.sendDisabled}
            aria-disabled={!canSend}
            onClick={p.onSend}
            className={clsx(
              'ml-auto inline-flex h-10 w-10 shrink-0 items-center justify-center rounded-full transition-all active:scale-95 disabled:pointer-events-none disabled:opacity-30 sm:ml-0',
              canSend ? 'bg-white text-black hover:-translate-y-px' : 'bg-white/[0.08] text-ink-3',
            )}
          >
            <ArrowUp size={18} strokeWidth={2.25} aria-hidden />
            <span className="sr-only">{t('chat.send')}</span>
          </button>
        )}
      </div>
    </div>
  )
}
