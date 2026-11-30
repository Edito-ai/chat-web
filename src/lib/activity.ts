/**
 * Activity log: where a person went and what they did, so support can see what happened before a problem and the team can
 * see what is used. It goes to the backend's existing `POST /sessions/{id}/events` (one id per run of the app) and the admin
 * panel reads it.
 *
 * Rules: never throws, never blocks the app, and NEVER reads what is typed into a field. A click is recorded by the
 * control's own label. The one typed text that is kept is a message sent to the AI (`ai.prompt`, recorded by its sender).
 *
 * This file imports nothing from the app (the API client reports errors into it); `components/ActivityLog.tsx` connects the stores. The same file is in Frontend `src/shared/services/activity.ts`: keep them alike.
 */

import { forwardActivityToGA } from './analytics'

export interface ActivityAuth {
  userId: string
  token: string
}

export interface ActivityConfig {
  apiBase: string
  surface: 'desktop' | 'web' | 'chat-web'
  version: string
  /** null while nobody is signed in: events wait in the queue (and are dropped if another person signs in). */
  getAuth: () => ActivityAuth | null
  /** Where the person is right now; added to every event. */
  getContext?: () => { screen?: string; projectId?: string; project?: string }
}

interface Queued {
  eventType: string
  payload: Record<string, unknown>
  /** whose it is; null = recorded before sign-in finished */
  userId: string | null
}

const FLUSH_MS = 10_000
const FLUSH_AT = 25
const MAX_QUEUE = 400
const BATCH = 50
const MAX_TEXT = 1500
const MAX_PAYLOAD = 7000
/** a stuck loop (a failing poll, a key held down) must not fill the database */
const MAX_PER_MINUTE = 120
const IDLE_NEW_SESSION_MS = 30 * 60_000

let config: ActivityConfig | null = null
let queue: Queued[] = []
let sessionId = ''
let sessionUser = ''
let lastEventAt = 0
let windowStart = 0
let inWindow = 0
let sending = false

const newSessionId = () => `act-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 10)}`

const EMAIL = /[\w.+-]+@[\w-]+\.[\w.-]+/g

/** Short, one line, no email addresses. */
export function clean(value: unknown, max = MAX_TEXT): string {
  return String(value ?? '')
    .replace(/\s+/g, ' ')
    .trim()
    .replace(EMAIL, '[email]')
    .slice(0, max)
}

/** Ids, codes and signed links out of a path: `/projects/<uuid>/media?sig=...` -> `/projects/:id/media`. */
export function cleanPath(path: string): string {
  return path.split('?')[0]!.replace(/\/[0-9a-f]{8}-[0-9a-f-]{27,}|\/[A-Za-z0-9_-]{20,}/gi, '/:id').slice(0, 200)
}

/** The server's size of a payload: it counts every non-ASCII letter (all of Hindi) as 6 bytes. */
const wireSize = (v: unknown) => JSON.stringify(v).replace(/[^\x00-\x7f]/g, '______').length

/** The server refuses a whole batch if one payload is over 8 KB, so the longest text is cut until this one fits. */
function fit(payload: Record<string, unknown>): Record<string, unknown> {
  while (wireSize(payload) > MAX_PAYLOAD) {
    const [key, text] = Object.entries(payload)
      .filter((e): e is [string, string] => typeof e[1] === 'string')
      .sort((a, b) => b[1].length - a[1].length)[0] ?? ['', '']
    if (text.length < 40) return { at: payload.at, surface: payload.surface, version: payload.version }
    payload[key] = text.slice(0, Math.floor(text.length * 0.7))
  }
  return payload
}

export function logActivity(eventType: string, data: Record<string, unknown> = {}): void {
  if (!config) return
  try {
    const now = Date.now()
    if (now - windowStart > 60_000) {
      windowStart = now
      inWindow = 0
    }
    if (++inWindow > MAX_PER_MINUTE) return
    const payload: Record<string, unknown> = { at: new Date(now).toISOString(), surface: config.surface, version: config.version, ...config.getContext?.() }
    for (const [k, v] of Object.entries(data)) {
      if (v === undefined || v === null || v === '') continue
      payload[k] = typeof v === 'string' ? clean(v) : v
    }
    forwardActivityToGA(eventType, data)
    queue.push({ eventType, payload: fit(payload), userId: config.getAuth()?.userId ?? null })
    if (queue.length > MAX_QUEUE) queue.splice(0, queue.length - MAX_QUEUE)
    if (queue.length >= FLUSH_AT) void flushActivity()
  } catch {
    /* the log must never break the app */
  }
}

/** A request that failed. Calls about the log itself are skipped, so a failing log cannot feed itself. */
export function logApiError(method: string, path: string, status: number, message: string, code?: string): void {
  if (path.startsWith('/sessions') || status === 401 || code === 'feature_retired') return
  logActivity('error.api', { method, path: cleanPath(path), status, message: clean(message, 300), code })
}

/** `keepalive` = the window is closing: the request must outlive it. */
export async function flushActivity(keepalive = false): Promise<void> {
  if (!config || sending || queue.length === 0) return
  const auth = config.getAuth()
  if (!auth) return
  queue = queue.filter((e) => e.userId === null || e.userId === auth.userId)
  if (queue.length === 0) return
  const now = Date.now()
  if (!sessionId || sessionUser !== auth.userId || (lastEventAt && now - lastEventAt > IDLE_NEW_SESSION_MS)) {
    sessionId = newSessionId()
    sessionUser = auth.userId
  }
  lastEventAt = now
  const batch = queue.slice(0, BATCH)
  queue = queue.slice(batch.length)
  sending = true
  try {
    const res = await fetch(`${config.apiBase}/sessions/${sessionId}/events`, {
      method: 'POST',
      keepalive,
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${auth.token}` },
      body: JSON.stringify({ events: batch.map(({ eventType, payload }) => ({ eventType, payload })) }),
    })
    // an expired token or a busy server: try again later. Any other refusal would be refused again, so it is dropped.
    if (res.status === 401 || res.status === 429 || res.status >= 500) queue = [...batch, ...queue].slice(-MAX_QUEUE)
    if (res.status === 404) sessionId = '' // the id belongs to someone else: a new one next time
  } catch {
    queue = [...batch, ...queue].slice(-MAX_QUEUE) // offline
  } finally {
    sending = false
  }
}

const CLICKABLE = 'button,a,summary,[role="button"],[role="menuitem"],[role="menuitemcheckbox"],[role="menuitemradio"],[role="tab"],[role="option"],[role="switch"],input[type="checkbox"],input[type="radio"]'

/** What was clicked, in the control's own words. A field's value is never read. */
export function describeClick(target: EventTarget | null): { label: string; testId?: string; area?: string } | null {
  if (!(target instanceof Element)) return null
  const el = target.closest(CLICKABLE)
  if (!el || el.closest('[data-no-track]')) return null
  const testId = el.getAttribute('data-testid') ?? undefined
  const text = el instanceof HTMLInputElement ? el.labels?.[0]?.textContent : el.textContent
  const label = clean(el.getAttribute('aria-label') || el.getAttribute('title') || el.getAttribute('data-title') || text || testId, 80)
  if (!label) return null
  const dialog = el.closest('[role="dialog"]')
  const parent = el.parentElement?.closest('[data-testid]')
  const area = clean(dialog?.getAttribute('aria-label') || parent?.getAttribute('data-testid'), 60)
  return { label, ...(testId ? { testId } : {}), ...(area ? { area } : {}) }
}

/** Starts the log: clicks, crashes, a timer and a last send when the window is hidden. Returns the stop function. */
export function startActivityLog(next: ActivityConfig): () => void {
  config = next
  const onClick = (e: Event) => {
    const hit = describeClick(e.target)
    if (hit) logActivity('ui.click', hit)
  }
  const onError = (e: ErrorEvent) => logActivity('error.js', { message: clean(e.message, 400), where: e.filename ? `${e.filename.split('/').pop()}:${e.lineno}` : undefined })
  const onRejection = (e: PromiseRejectionEvent) => logActivity('error.js', { message: clean((e.reason as Error | undefined)?.message ?? e.reason, 400) })
  const onHidden = () => {
    if (document.visibilityState === 'hidden') void flushActivity(true)
  }
  document.addEventListener('click', onClick, true)
  window.addEventListener('error', onError)
  window.addEventListener('unhandledrejection', onRejection)
  document.addEventListener('visibilitychange', onHidden)
  const timer = window.setInterval(() => void flushActivity(), FLUSH_MS)
  logActivity('app.open')
  return () => {
    document.removeEventListener('click', onClick, true)
    window.removeEventListener('error', onError)
    window.removeEventListener('unhandledrejection', onRejection)
    document.removeEventListener('visibilitychange', onHidden)
    window.clearInterval(timer)
    config = null
    queue = []
    sessionId = ''
    sessionUser = ''
    inWindow = 0
    windowStart = 0
  }
}
