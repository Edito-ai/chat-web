import { create } from 'zustand'
import { ApiError, apiClient, setAccessPendingHandler } from '@/lib/apiClient'
import { useAuth } from './authStore'

/** Who to ask for access. The server sends its own copy (`/access`); this one is shown until it answers. */
export interface AccessContact {
  email: string
  phone: string
}
export const DEFAULT_CONTACT: AccessContact = { email: 'hello@trybroll.com', phone: '8595851170' }

/** `unknown` = not asked yet (or the server could not say: the server enforces access either way). */
export type AccessStatus = 'unknown' | 'approved' | 'pending'

interface AccessState {
  status: AccessStatus
  contact: AccessContact
  /** The first check of this sign-in has finished (whatever it said), so the screen can stop waiting for it. */
  checked: boolean
  check: () => Promise<void>
  markPending: (contact?: Partial<AccessContact>) => void
  reset: () => void
}

const INITIAL = { status: 'unknown' as AccessStatus, contact: DEFAULT_CONTACT, checked: false }

function contactOf(raw: unknown): AccessContact {
  const c = (raw ?? {}) as Partial<AccessContact>
  return {
    email: typeof c.email === 'string' && c.email ? c.email : DEFAULT_CONTACT.email,
    phone: typeof c.phone === 'string' && c.phone ? c.phone : DEFAULT_CONTACT.phone,
  }
}

/**
 * The last approval, remembered in this browser for the person it was given to, so that their next visit opens the chat at
 * once while `/access` is asked again in the background. Only a hint for the screen, never a sign-in: the server still enforces
 * access on every request, and a pending answer or the end of the session forgets it. Holds nothing but the account id.
 */
const REMEMBERED_KEY = 'edito.chat-web.access.v1'

function storage(): Storage | null {
  try {
    return typeof window === 'undefined' ? null : window.localStorage
  } catch {
    return null // storage blocked: nothing is remembered, the check runs as before
  }
}

function rememberedFor(userId: string): boolean {
  try {
    const raw = JSON.parse(storage()?.getItem(REMEMBERED_KEY) ?? 'null') as { v?: unknown; userId?: unknown; approved?: unknown } | null
    return typeof raw === 'object' && raw !== null && raw.v === 1 && raw.approved === true && raw.userId === userId
  } catch {
    return false
  }
}

function remember(userId: string | null): void {
  if (!userId) return
  try {
    storage()?.setItem(REMEMBERED_KEY, JSON.stringify({ v: 1, userId, approved: true }))
  } catch {
    // not remembered: the next visit checks first, as before
  }
}

function forget(): void {
  try {
    storage()?.removeItem(REMEMBERED_KEY)
  } catch {
    // storage blocked: there is nothing stored to forget
  }
}

/** The signed-in person the state is about (null while nobody is signed in). */
let boundUser: string | null = null
/** Bumped when that person changes or the state is reset: an answer to a question asked before is then dropped. */
let generation = 0
/** Questions and answers in order: an answer to an older question never replaces a newer one (or a refusal since). */
let asked = 0
let applied = 0

/**
 * Whether the signed-in account has been approved by an admin yet (backend `GET /access`). A server that has no such route
 * (the first backend before this feature) means "no approval step": the person is let through.
 */
export const useAccess = create<AccessState>()((set) => ({
  ...INITIAL,
  check: async () => {
    const gen = generation
    const seq = ++asked
    const userId = boundUser
    const apply = (next: Partial<AccessState>): boolean => {
      if (gen !== generation || seq < applied) return false
      applied = seq
      set(next)
      return true
    }
    try {
      const raw = (await apiClient.get('/access')) as { approved?: boolean; contact?: unknown }
      if (raw.approved === false) {
        if (apply({ status: 'pending', contact: contactOf(raw.contact), checked: true })) forget()
      } else if (apply({ status: 'approved', checked: true })) remember(userId)
    } catch (e) {
      if (e instanceof ApiError && (e.status === 404 || e.status === 405)) {
        if (apply({ status: 'approved', checked: true })) remember(userId)
      }
      // pending (403) is handled by the handler below; anything else (network, 5xx) says nothing about the account
      else apply({ checked: true })
    }
  },
  markPending: (contact) => {
    applied = ++asked
    forget()
    set((s) => ({ status: 'pending', contact: contactOf({ ...s.contact, ...contact }), checked: true }))
  },
  reset: () => {
    generation++
    set({ ...INITIAL })
  },
}))

// Any request the server refuses with `access_pending` (an approval revoked while the page was open) sends the person to the same
// screen; a refusal of a request made for someone else (signed out or switched since) says nothing about the person signed in now.
setAccessPendingHandler((contact, requestedBy) => {
  if (boundUser === null || (requestedBy !== undefined && requestedBy !== boundUser)) return
  useAccess.getState().markPending(contact as Partial<AccessContact>)
})

type AuthSnapshot = ReturnType<typeof useAuth.getState>

/**
 * Keeps the access state about the person signed in, synchronously with every sign-in change (before the screen renders it):
 * the same person comes back already approved when that was remembered; signing out or switching account starts over; and a
 * session that ended (signed out, account deleted, refused by the server) takes its remembered approval with it.
 */
function follow(auth: AuthSnapshot, prev?: AuthSnapshot): void {
  if (!auth.refreshToken && (!prev || prev.refreshToken)) forget()
  const id = auth.status === 'authenticated' ? auth.user?.id ?? null : null
  if (id === boundUser) return
  const previous = boundUser
  boundUser = id
  generation++
  if (id && rememberedFor(id)) useAccess.setState({ ...INITIAL, status: 'approved', checked: true })
  else if (previous !== null) useAccess.setState({ ...INITIAL })
}
follow(useAuth.getState())
useAuth.subscribe(follow)
