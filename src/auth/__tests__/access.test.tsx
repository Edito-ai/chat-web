// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'

const get = vi.fn()
vi.mock('@/lib/apiClient', async (orig) => ({
  ...(await orig<typeof import('@/lib/apiClient')>()),
  apiClient: { get: (...a: unknown[]) => get(...a) },
}))

import { ApiError, setAccessPendingHandler } from '@/lib/apiClient'
import { AccessPending } from '../AccessPending'
import { DEFAULT_CONTACT, useAccess } from '../access'
import { useAuth } from '../authStore'

beforeEach(() => {
  get.mockReset()
  useAccess.getState().reset()
})
afterEach(() => useAccess.getState().reset())

describe('the access check', () => {
  it('an approved account is let through', async () => {
    get.mockResolvedValue({ approved: true, plan: 'weekly', contact: DEFAULT_CONTACT })
    await useAccess.getState().check()
    expect(useAccess.getState()).toMatchObject({ status: 'approved', checked: true })
  })

  it('a waiting account is held back, with the contact the server sent', async () => {
    get.mockResolvedValue({ approved: false, contact: { email: 'a@b.c', phone: '123' } })
    await useAccess.getState().check()
    expect(useAccess.getState()).toMatchObject({ status: 'pending', checked: true, contact: { email: 'a@b.c', phone: '123' } })
  })

  it('a server without /access has no approval step: the person is let through', async () => {
    get.mockRejectedValue(new ApiError(404, '404 Not Found'))
    await useAccess.getState().check()
    expect(useAccess.getState().status).toBe('approved')
  })

  it('a failed check says nothing about the account: the screen stops waiting and the server still enforces access', async () => {
    get.mockRejectedValue(new Error("Can't reach the server"))
    await useAccess.getState().check()
    expect(useAccess.getState()).toMatchObject({ status: 'unknown', checked: true })
  })

  it('a request the server refuses as access_pending moves the person to the same screen', () => {
    useAccess.setState({ status: 'approved', checked: true })
    // the handler the store registered with the api client
    let handler: ((c: unknown) => void) | null = null
    const real = setAccessPendingHandler
    real((c) => handler?.(c))
    handler = (c) => useAccess.getState().markPending(c as { email: string })
    handler({ email: 'x@y.z' })
    expect(useAccess.getState()).toMatchObject({ status: 'pending', contact: { email: 'x@y.z', phone: DEFAULT_CONTACT.phone } })
  })
})

describe('the remembered approval', () => {
  const KEY = 'edito.chat-web.access.v1'
  const A = { id: 'user-a', email: 'a@example.test', name: 'A' }
  const B = { id: 'user-b', email: 'b@example.test', name: 'B' }
  const signIn = (user: typeof A) => useAuth.setState({ status: 'authenticated', user, accessToken: 't', refreshToken: 'r' })
  const signOut = () => useAuth.getState().logout()
  const stored = () => localStorage.getItem(KEY)
  const remember = (userId: string) => localStorage.setItem(KEY, JSON.stringify({ v: 1, userId, approved: true }))
  const deferred = () => {
    let resolve!: (v: unknown) => void
    let reject!: (e: unknown) => void
    const promise = new Promise((res, rej) => ((resolve = res), (reject = rej)))
    return { promise, resolve, reject }
  }

  beforeEach(() => {
    vi.stubGlobal('fetch', async () => new Response('{}', { status: 200, headers: { 'content-type': 'application/json' } }))
    useAuth.setState({ status: 'unauthenticated', user: null, accessToken: null, refreshToken: null })
    localStorage.clear()
  })
  afterEach(() => {
    useAuth.setState({ status: 'unauthenticated', user: null, accessToken: null, refreshToken: null })
    localStorage.clear()
    vi.unstubAllGlobals()
  })

  it('an approved answer is remembered for that person only, with nothing else in it', async () => {
    signIn(A)
    get.mockResolvedValue({ approved: true, contact: DEFAULT_CONTACT })
    await useAccess.getState().check()
    expect(JSON.parse(stored()!)).toEqual({ v: 1, userId: 'user-a', approved: true })
  })

  it('the same person signing in again starts approved and checked, before any answer', () => {
    remember('user-a')
    signIn(A)
    expect(useAccess.getState()).toMatchObject({ status: 'approved', checked: true })
  })

  it('another person is never let through on someone else\'s approval', () => {
    remember('user-a')
    signIn(B)
    expect(useAccess.getState()).toMatchObject({ status: 'unknown', checked: false })
  })

  it('a remembered approval never signs anyone in', () => {
    remember('user-a')
    useAuth.setState({ status: 'restoring', user: A, accessToken: 't', refreshToken: 'r' })
    expect(useAccess.getState()).toMatchObject({ status: 'unknown', checked: false })
    useAuth.setState({ status: 'unauthenticated' })
    expect(useAccess.getState()).toMatchObject({ status: 'unknown', checked: false })
  })

  it.each([
    ['not JSON', '{nope'],
    ['an older format', JSON.stringify({ v: 0, userId: 'user-a', approved: true })],
    ['not an approval', JSON.stringify({ v: 1, userId: 'user-a', approved: false })],
    ['no person', JSON.stringify({ v: 1, approved: true })],
    ['a list', JSON.stringify([1])],
  ])('a stored entry that is %s is ignored', (_, raw) => {
    localStorage.setItem(KEY, raw)
    signIn(A)
    expect(useAccess.getState()).toMatchObject({ status: 'unknown', checked: false })
  })

  it('blocked browser storage changes nothing: the normal check runs and its answer still counts', async () => {
    remember('user-a')
    // what a browser with site data blocked does: reading `localStorage` itself throws
    const blocked = vi.spyOn(window, 'localStorage', 'get').mockImplementation(() => { throw new DOMException('denied', 'SecurityError') })
    try {
      expect(() => signIn(A)).not.toThrow()
      expect(useAccess.getState()).toMatchObject({ status: 'unknown', checked: false })
      get.mockResolvedValue({ approved: true })
      await useAccess.getState().check()
      expect(useAccess.getState()).toMatchObject({ status: 'approved', checked: true })
      expect(() => signOut()).not.toThrow()
    } finally {
      blocked.mockRestore()
    }
  })

  it('a pending answer forgets the approval and holds the person back', async () => {
    remember('user-a')
    signIn(A)
    get.mockResolvedValue({ approved: false, contact: { email: 'c@d.e', phone: '1' } })
    await useAccess.getState().check()
    expect(useAccess.getState()).toMatchObject({ status: 'pending', checked: true })
    expect(stored()).toBeNull()
  })

  it('a server that cannot be reached keeps the remembered approval and the session', async () => {
    remember('user-a')
    signIn(A)
    get.mockRejectedValue(new Error("Can't reach the server"))
    await useAccess.getState().check()
    expect(useAccess.getState()).toMatchObject({ status: 'approved', checked: true })
    expect(JSON.parse(stored()!).userId).toBe('user-a')
    expect(useAuth.getState()).toMatchObject({ status: 'authenticated', user: A })
  })

  it('a failed check never turns an unknown account into an approved one, and nothing is remembered', async () => {
    signIn(A)
    get.mockRejectedValue(new Error("Can't reach the server"))
    await useAccess.getState().check()
    expect(useAccess.getState()).toMatchObject({ status: 'unknown', checked: true })
    expect(stored()).toBeNull()
  })

  it.each([404, 405])('a server without /access (%i) still lets the person through, as before', async (status) => {
    signIn(A)
    get.mockRejectedValue(new ApiError(status, `${status}`))
    await useAccess.getState().check()
    expect(useAccess.getState()).toMatchObject({ status: 'approved', checked: true })
    expect(JSON.parse(stored()!).userId).toBe('user-a')
  })

  it('signing out forgets the approval, and signing in again as the same person does not bring it back', async () => {
    signIn(A)
    get.mockResolvedValue({ approved: true })
    await useAccess.getState().check()
    expect(stored()).not.toBeNull()
    signOut()
    expect(stored()).toBeNull()
    expect(useAccess.getState()).toMatchObject({ status: 'unknown', checked: false })
    signIn(A)
    expect(useAccess.getState()).toMatchObject({ status: 'unknown', checked: false })
  })

  it('an answer that arrives after signing out is ignored', async () => {
    signIn(A)
    const late = deferred()
    get.mockReturnValue(late.promise)
    const pending = useAccess.getState().check()
    signOut()
    late.resolve({ approved: true })
    await pending
    expect(useAccess.getState()).toMatchObject({ status: 'unknown', checked: false })
    expect(stored()).toBeNull()
  })

  it('an answer about the previous person is ignored after switching account', async () => {
    signIn(A)
    const late = deferred()
    get.mockReturnValue(late.promise)
    const pending = useAccess.getState().check()
    signIn(B)
    late.resolve({ approved: true })
    await pending
    expect(useAccess.getState()).toMatchObject({ status: 'unknown', checked: false })
    expect(stored()).toBeNull()
  })

  it('an older approval cannot overwrite a newer pending answer', async () => {
    remember('user-a')
    signIn(A)
    const older = deferred()
    const newer = deferred()
    get.mockReturnValueOnce(older.promise).mockReturnValueOnce(newer.promise)
    const first = useAccess.getState().check()
    const second = useAccess.getState().check()
    newer.resolve({ approved: false })
    await second
    older.resolve({ approved: true })
    await first
    expect(useAccess.getState().status).toBe('pending')
    expect(stored()).toBeNull()
  })

  it('an approval that started before a refused request does not undo it', async () => {
    remember('user-a')
    signIn(A)
    const older = deferred()
    get.mockReturnValueOnce(older.promise)
    const first = useAccess.getState().check()
    useAccess.getState().markPending()
    older.resolve({ approved: true })
    await first
    expect(useAccess.getState().status).toBe('pending')
    expect(stored()).toBeNull()
  })
})

describe('the access-pending screen', () => {
  it('tells the person how to get access: mail, call and message', () => {
    useAccess.getState().markPending()
    const out = renderToStaticMarkup(createElement(AccessPending))
    expect(out).toContain('href="mailto:hello@trybroll.com"')
    expect(out).toContain('href="tel:8595851170"')
    expect(out).toContain('href="https://wa.me/918595851170?text=')  // WhatsApp, with the Indian country code
    expect(out).toContain('target="_blank"')
    expect(out).not.toContain('sms:')
    expect(out).toContain('hello@trybroll.com')
    expect(out).toContain('8595851170')
    for (const id of ['access-check', 'access-signout']) expect(out).toContain(`data-testid="${id}"`)
  })
})
