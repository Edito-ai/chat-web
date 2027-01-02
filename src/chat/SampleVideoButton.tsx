import { useEffect, useState } from 'react'
import { Clapperboard, LoaderCircle } from 'lucide-react'
import { useT } from '@/i18n'
import { getSampleOffer } from './chatApi'

/**
 * "Try with a sample video", for a person with no chats and nothing to edit at hand. Shown only when the server offers it; a server that
 * cannot say (or has no such route yet) means no button.
 */
export function SampleVideoButton({ busy, onStart }: { busy: boolean; onStart: () => Promise<void> }) {
  const { t } = useT()
  const [offered, setOffered] = useState(false)
  const [starting, setStarting] = useState(false)
  useEffect(() => {
    const ctl = new AbortController()
    getSampleOffer(ctl.signal).then((on) => !ctl.signal.aborted && setOffered(on), () => undefined)
    return () => ctl.abort()
  }, [])
  if (!offered) return null
  return (
    <div className="flex flex-col items-center gap-1.5 pt-2 text-center">
      <button
        type="button"
        data-testid="chat-sample-start"
        disabled={busy || starting}
        aria-busy={starting}
        onClick={() => {
          setStarting(true)
          void onStart().finally(() => setStarting(false))
        }}
        className="inline-flex min-h-11 max-w-full items-center justify-center gap-2 rounded-full border border-white/15 bg-surface-1 px-5 py-2 text-body font-semibold text-ink-0 transition-colors hover:border-white/30 hover:bg-surface-2 disabled:opacity-60"
      >
        {starting ? <LoaderCircle size={16} className="shrink-0 animate-spin" aria-hidden /> : <Clapperboard size={16} className="shrink-0" aria-hidden />}
        <span>{t(starting ? 'chat.sample.starting' : 'chat.sample.start')}</span>
      </button>
      <p className="px-2 text-label text-ink-3">{t('chat.sample.hint')}</p>
    </div>
  )
}
