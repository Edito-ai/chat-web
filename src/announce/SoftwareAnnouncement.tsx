'use client'

import { useEffect, useState } from 'react'
import { Download } from 'lucide-react'
import { useT } from '@/i18n'
import { useAuth } from '@/auth/authStore'
import { Button } from '@/components/ui'
import { Dialog } from '@/components/Dialog'
import { SOFTWARE_URL, isDesktopComputer } from '@/chat/software'
import { hasSeenTour } from '@/tour/persistence'
import { useTour } from '@/tour/tourStore'

/** v1: bump the number to show a new announcement to everyone again. */
export const announceKey = (userId: string) => `edito.chat-web.announce.software.v1.${userId}`

function seen(userId: string): boolean {
  try {
    return localStorage.getItem(announceKey(userId)) === '1'
  } catch {
    return true // storage blocked: never nag on every visit
  }
}

function remember(userId: string): void {
  try {
    localStorage.setItem(announceKey(userId), '1')
  } catch {
    // storage blocked: nothing to keep
  }
}

/**
 * One-time notice, for every signed-in account that has not seen it in this browser (existing and new): the Broll AI desktop
 * software, with a button to its download page. Only on a computer that can run it, never on a phone. A new account sees the product tour first and this after it; it never shows over
 * onboarding or the tour. Closing it in any way (button, Escape, backdrop) counts as seen.
 */
export function SoftwareAnnouncement() {
  const { t } = useT()
  const authed = useAuth((s) => s.status === 'authenticated')
  const user = useAuth((s) => s.user)
  const touring = useTour((s) => s.active || s.queued)
  const [open, setOpen] = useState(false)
  const userId = user?.id ?? null
  const ready = authed && !!user && user.needsOnboarding !== true && !touring && hasSeenTour(user)

  useEffect(() => {
    if (!ready || !userId || seen(userId) || !isDesktopComputer()) return
    const timer = setTimeout(() => setOpen(true), 1500)
    return () => clearTimeout(timer)
  }, [ready, userId])

  if (!open || !userId) return null
  const close = () => {
    remember(userId)
    setOpen(false)
  }
  return (
    <Dialog title={t('announce.software.title')} onClose={close} testId="dialog-software-announcement">
      <div className="space-y-4">
        <p className="text-body text-ink-1">{t('announce.software.body')}</p>
        <ul className="space-y-1.5 text-label text-ink-2">
          <li>• {t('announce.software.p1')}</li>
          <li>• {t('announce.software.p2')}</li>
        </ul>
        <div className="flex flex-wrap justify-end gap-2 pt-1">
          <Button variant="ghost" onClick={close} data-testid="software-announcement-later">
            {t('announce.software.later')}
          </Button>
          <Button
            variant="primary"
            icon={Download}
            data-testid="software-announcement-download"
            onClick={() => {
              window.open(SOFTWARE_URL, '_blank', 'noopener,noreferrer')
              close()
            }}
          >
            {t('software.download')}
          </Button>
        </div>
      </div>
    </Dialog>
  )
}
