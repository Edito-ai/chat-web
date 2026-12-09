'use client'

import { LifeBuoy } from 'lucide-react'
import { useT } from '@/i18n'
import { useHelp } from '../helpStore'
import { HelpDialog } from './HelpDialog'

/**
 * Always-visible "Help & feedback" button (a white circle in the bottom-right corner of the chat; the label is the tooltip) and the one Help dialog it opens.
 * White pill on the dark UI so it is the first thing the eye finds; works with the mobile drawer closed
 * and for signed-out visitors alike.
 */
export function HelpLauncher() {
  const { t } = useT()
  const open = useHelp((s) => s.open)
  const show = useHelp((s) => s.show)
  const hide = useHelp((s) => s.hide)
  return (
    <>
      <button
        type="button"
        data-testid="help-launcher"
        onClick={() => show('faq')}
        className="fixed bottom-5 right-5 z-30 grid h-11 w-11 place-items-center rounded-full bg-white text-black shadow-lift ring-1 ring-black/10 transition-transform hover:scale-[1.06] active:scale-100 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-white max-md:bottom-4 max-md:right-4"
        aria-label={t('acct.help.launch')}
        title={t('acct.help.launch')}
      >
        <LifeBuoy size={20} aria-hidden />
      </button>
      {open ? (
        <HelpDialog key={`${open.tab}:${open.prefill?.subject ?? ''}`} initialTab={open.tab} prefill={open.prefill} onClose={hide} returnFocusTo='[data-testid="help-launcher"]' />
      ) : null}
    </>
  )
}
