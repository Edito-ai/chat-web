'use client'

import { useEffect, useRef, useState } from 'react'
import { Loader2 } from 'lucide-react'
import { useT } from '@/i18n'
import { GOOGLE_CLIENT_ID } from '@/lib/env'

/** The slice of Google Identity Services this app uses (https://accounts.google.com/gsi/client). */
interface GoogleId {
  initialize: (cfg: {
    client_id: string
    callback: (r: { credential?: string }) => void
    use_fedcm_for_prompt?: boolean
    auto_select?: boolean
  }) => void
  renderButton: (el: HTMLElement, opts: Record<string, unknown>) => void
  prompt?: (momentListener?: (notification: { isNotDisplayed: () => boolean; isSkippedMoment: () => boolean }) => void) => void
}
declare global {
  interface Window {
    google?: { accounts: { id: GoogleId } }
  }
}

const SRC = 'https://accounts.google.com/gsi/client'
let loading: Promise<void> | null = null

/** Loads Google's script once. Rejects when it is blocked or offline: the button then simply does not show. */
export function loadGoogleScript(): Promise<void> {
  if (typeof window === 'undefined') return Promise.reject(new Error('no window'))
  if (window.google?.accounts?.id) return Promise.resolve()
  loading ??= new Promise<void>((resolve, reject) => {
    const existing = document.querySelector(`script[src="${SRC}"]`) as HTMLScriptElement | null
    if (existing) {
      if (window.google?.accounts?.id) return resolve()
      existing.addEventListener('load', () => resolve(), { once: true })
      existing.addEventListener('error', () => {
        loading = null
        reject(new Error('Google could not be loaded'))
      }, { once: true })
      return
    }
    const el = document.createElement('script')
    el.src = SRC
    el.async = true
    el.defer = true
    el.onload = () => resolve()
    el.onerror = () => {
      loading = null
      el.remove()
      reject(new Error('Google could not be loaded'))
    }
    document.head.appendChild(el)
  })
  return loading
}

function GoogleLogo() {
  return (
    <svg width="18" height="18" viewBox="0 0 48 48" aria-hidden>
      <path fill="#FFC107" d="M43.6 20.1H42V20H24v8h11.3C33.7 32.7 29.2 36 24 36c-6.6 0-12-5.4-12-12s5.4-12 12-12c3.1 0 5.8 1.2 8 3l5.7-5.7C34 6.1 29.3 4 24 4 13 4 4 13 4 24s9 20 20 20 20-9 20-20c0-1.3-.1-2.6-.4-3.9z" />
      <path fill="#FF3D00" d="M6.3 14.7l6.6 4.8C14.7 15.1 19 12 24 12c3.1 0 5.8 1.2 8 3l5.7-5.7C34 6.1 29.3 4 24 4 16.3 4 9.7 8.3 6.3 14.7z" />
      <path fill="#4CAF50" d="M24 44c5.2 0 9.9-2 13.4-5.2l-6.2-5.2C29.2 35.1 26.7 36 24 36c-5.2 0-9.6-3.3-11.3-8l-6.5 5C9.5 39.6 16.2 44 24 44z" />
      <path fill="#1976D2" d="M43.6 20.1H42V20H24v8h11.3c-.8 2.2-2.2 4.1-4.1 5.6l6.2 5.2C37 39.2 44 34 44 24c0-1.3-.1-2.6-.4-3.9z" />
    </svg>
  )
}

/**
 * "Continue with Google". With a client id it is Google's own button (it must be Google's: that is what hands over a signed ID
 * token). Without one, or when Google's script cannot load, the same-looking button is still there and says why it does not work,
 * instead of leaving a gap: the email code below it is always the way in. `busy` = Google answered and the sign-in is being
 * finished: Google's button cannot show that, so ours takes its place and says so.
 */
export function GoogleButton({ onCredential, disabled = false, busy = false }: { onCredential: (idToken: string) => void; disabled?: boolean; busy?: boolean }) {
  const { t } = useT()
  const root = useRef<HTMLDivElement | null>(null)
  // Google's button takes a width in pixels (200-400), not "100%": it is measured so it lines up with the fields below it.
  const [width, setWidth] = useState(0)
  const box = useRef<HTMLDivElement | null>(null)
  const [state, setState] = useState<'loading' | 'ready' | 'failed'>('loading')
  const [said, setSaid] = useState<string | null>(null)
  const [isPrompting, setIsPrompting] = useState(false)
  const cb = useRef(onCredential)
  cb.current = onCredential

  useEffect(() => {
    const el = root.current
    if (!el) return
    const measure = () => setWidth(Math.min(400, Math.max(200, Math.floor(el.clientWidth))))
    measure()
    if (typeof ResizeObserver === 'undefined') return
    const watch = new ResizeObserver(measure)
    watch.observe(el)
    return () => watch.disconnect()
  }, [])

  useEffect(() => {
    if (!GOOGLE_CLIENT_ID || !width) return
    let alive = true
    loadGoogleScript()
      .then(() => {
        const id = window.google?.accounts?.id
        if (!alive || !id || !box.current) return
        id.initialize({
          client_id: GOOGLE_CLIENT_ID,
          callback: (r) => {
            setIsPrompting(false)
            if (r.credential) cb.current(r.credential)
          },
          use_fedcm_for_prompt: false,
          auto_select: false,
        })
        id.renderButton(box.current, {
          type: 'standard',
          theme: 'outline', // the white pill: the black one puts the logo in a white circle that looks stuck on
          size: 'large',
          shape: 'pill',
          text: 'continue_with',
          logo_alignment: 'center',
          width,
        })
        setState('ready')
      })
      .catch(() => alive && setState('failed'))
    return () => {
      alive = false
    }
  }, [width])

  const real = GOOGLE_CLIENT_ID !== ''

  const handleClickFallback = async () => {
    if (!real) {
      setSaid(t('auth.google.notSetUp'))
      return
    }
    if (state === 'failed') {
      setSaid(t('auth.google.blocked'))
      return
    }
    setIsPrompting(true)
    try {
      await loadGoogleScript()
      const id = window.google?.accounts?.id
      if (id) {
        id.initialize({
          client_id: GOOGLE_CLIENT_ID,
          callback: (r) => {
            setIsPrompting(false)
            if (r.credential) cb.current(r.credential)
          },
          use_fedcm_for_prompt: false,
          auto_select: false,
        })
        id.prompt?.((notification) => {
          if (notification.isNotDisplayed() || notification.isSkippedMoment()) {
            setIsPrompting(false)
          }
        })
      }
    } catch {
      setSaid(t('auth.google.blocked'))
      setIsPrompting(false)
    }
  }

  return (
    <div ref={root} data-testid="auth-google" className="relative space-y-2">
      {real && (
        <div
          className={`flex justify-center transition-opacity duration-150 ${
            state === 'ready' && !busy ? 'opacity-100' : 'pointer-events-none absolute inset-0 opacity-0'
          } ${disabled || isPrompting ? 'pointer-events-none opacity-50' : ''}`}
        >
          {/* light on purpose: in a dark colour scheme the browser paints a white box behind Google's iframe */}
          <div ref={box} className="min-h-10 [color-scheme:light]" />
        </div>
      )}
      {(!real || state !== 'ready' || busy) && (
        <>
          <button
            type="button"
            data-testid="auth-google-button"
            disabled={disabled || busy || isPrompting}
            aria-busy={busy || (real && (state === 'loading' || isPrompting))}
            onClick={handleClickFallback}
            className="inline-flex h-11 w-full items-center justify-center gap-3 rounded-full border border-white/15 bg-white/[0.06] px-4 text-body font-semibold text-ink-0 transition-colors hover:bg-white/[0.11] disabled:opacity-50"
          >
            {busy || isPrompting ? <Loader2 size={18} className="animate-spin text-ink-2" /> : <GoogleLogo />}
            {t(busy ? 'auth.google.busy' : 'auth.google')}
          </button>
          {said && (
            <p role="status" data-testid="auth-google-note" className="text-center text-label text-ink-3">
              {said}
            </p>
          )}
        </>
      )}
    </div>
  )
}
