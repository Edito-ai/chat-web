'use client'

import { useEffect, useState } from 'react'
import { Download, X } from 'lucide-react'
import { useT } from '@/i18n'
import { IconButton } from '@/components/ui'
import { SOFTWARE_URL, isWindowsComputer } from './software'

/** What the server says while an edit stands behind others. */
export const IN_LINE = 'Waiting for its turn'
/** An edit that starts at once passes through "queued" for a moment: only a wait this long counts as a line. */
export const QUEUE_NOTICE_AFTER_MS = 8000
const DISMISSED = 'edito.chat-web.software-banner.closed'

/** True only on a computer that can run the software. False on the first render, so the server's HTML matches. */
export function useCanRunSoftware(): boolean {
  const [can, setCan] = useState(false)
  useEffect(() => setCan(isWindowsComputer()), [])
  return can
}

export function DownloadSoftwareLink({ testId }: { testId: string }) {
  const { t } = useT()
  return (
    <a
      data-testid={testId}
      href={SOFTWARE_URL}
      target="_blank"
      rel="noopener noreferrer"
      className="inline-flex h-8 shrink-0 items-center gap-1.5 rounded-lg bg-white px-3 text-label font-semibold text-black"
    >
      <Download size={14} aria-hidden /> {t('software.download')}
    </a>
  )
}

/** The line under the chat's header. Closing it hides it until the next visit. */
export function SoftwareBanner() {
  const { t } = useT()
  const can = useCanRunSoftware()
  const [closed, setClosed] = useState(false)
  useEffect(() => {
    try {
      if (sessionStorage.getItem(DISMISSED) === '1') setClosed(true)
    } catch {
      // storage blocked: the banner just shows again next time
    }
  }, [])
  if (!can || closed) return null
  const close = () => {
    setClosed(true)
    try {
      sessionStorage.setItem(DISMISSED, '1')
    } catch {
      // storage blocked: nothing to keep
    }
  }
  return (
    <div data-testid="software-banner" role="note" className="flex shrink-0 items-center gap-2 border-b border-white/[0.06] bg-surface-2 px-3 py-2 sm:px-5">
      <p className="min-w-0 flex-1 text-label text-ink-1">{t('software.banner')}</p>
      <DownloadSoftwareLink testId="software-banner-download" />
      <IconButton data-testid="software-banner-close" size="sm" icon={X} aria-label={t('common.close')} onClick={close} />
    </div>
  )
}

/** Above the message box while the person's edit has been standing in line. `status` / `message` are the running turn's. */
export function QueueNotice({ status, message }: { status?: string; message?: string | null }) {
  const { t } = useT()
  const can = useCanRunSoftware()
  const waiting = status === 'queued' && message === IN_LINE
  const [long, setLong] = useState(false)
  useEffect(() => {
    if (!waiting) {
      setLong(false)
      return
    }
    const timer = setTimeout(() => setLong(true), QUEUE_NOTICE_AFTER_MS)
    return () => clearTimeout(timer)
  }, [waiting])
  if (!can || !waiting || !long) return null
  return (
    <div data-testid="software-queue" role="status" className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-line-strong bg-surface-2 px-3 py-2">
      <p className="min-w-0 flex-1 text-label text-ink-1">{t('software.queue')}</p>
      <DownloadSoftwareLink testId="software-queue-download" />
    </div>
  )
}
