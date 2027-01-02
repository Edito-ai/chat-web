import type { ReactNode } from 'react'
import { useT } from '@/i18n'
import { LogoMark, Wordmark } from '@/components/ui'

/**
 * The page every signed-out screen sits on: the sunset gradient, the big faded logo, the wordmark on top and the tagline under
 * the card. The sign-in screen and the onboarding screen share it, so they read as one place.
 */
export function AuthShell({ children, wide = false }: { children: ReactNode; wide?: boolean }) {
  const { t } = useT()
  return (
    <main className={wide ? 'relative isolate flex h-dvh w-full flex-col overflow-x-hidden overflow-y-auto bg-black text-ink-1' : 'relative isolate flex min-h-full w-full flex-col overflow-hidden bg-black text-ink-1'}>
      <div aria-hidden className="absolute -right-32 -top-32 -z-10 h-[34rem] w-[34rem] rounded-full bg-[radial-gradient(closest-side,rgb(255_226_210/0.5),transparent)] blur-2xl" />
      <div aria-hidden className={wide ? 'pointer-events-none fixed -bottom-24 -left-16 -z-10 hidden animate-orb-idle opacity-[0.10] lg:block' : 'pointer-events-none absolute -bottom-24 -left-16 -z-10 hidden animate-orb-idle opacity-[0.10] lg:block'}>
        <LogoMark size={520} className="bg-white" />
      </div>

      <header className={wide ? 'relative flex shrink-0 items-center justify-between px-5 py-5 sm:px-8 sm:py-6' : 'relative flex items-center justify-between px-5 py-5 sm:px-8 sm:py-6'}>
        <span className="text-white">
          <Wordmark height={20} />
        </span>
      </header>

      <div className={wide ? 'relative flex min-h-fit flex-1 flex-col items-center px-4 pb-6 pt-2 sm:px-6 sm:pb-10 sm:pt-4' : 'relative flex flex-1 flex-col items-center justify-center px-4 pb-8 sm:px-5'}>
        <div
          className={wide ? 'relative my-auto w-full max-w-[30rem] shrink-0 overflow-hidden rounded-[1.75rem] border border-white/15 bg-surface-1 p-5 shadow-[0_32px_100px_-32px_rgb(0_0_0/0.85)] sm:p-8' : 'w-full max-w-sm rounded-3xl border border-white/15 bg-surface-1 p-6 shadow-[0_40px_100px_-30px_rgb(0_0_0/0.9)] backdrop-blur-xl sm:p-8'}
        >
          {children}
        </div>
        <p className="mt-6 max-w-sm text-center font-display text-caption font-medium leading-relaxed text-white/85">{t('chat.empty.title')}</p>
      </div>
    </main>
  )
}
