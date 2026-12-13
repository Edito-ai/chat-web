// @vitest-environment jsdom
import { act, StrictMode } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

const replace = vi.fn()
vi.mock('next/navigation', () => ({ useRouter: () => ({ replace, push: vi.fn() }) }))
vi.mock('@/chat/ChatScreen', () => ({ ChatScreen: () => <div data-testid="chat-screen" /> }))
vi.mock('../useSession', () => ({ useSession: () => useAuth.getState().status }))

import { HomeGate } from '@/app/HomeGate'
import { LoginGate } from '@/app/LoginGate'
import { useAccess } from '../access'
import { useAuth } from '../authStore'
import { apiClient } from '@/lib/apiClient'

;(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true

let host: HTMLDivElement
let root: Root
const $ = (id: string) => host.querySelector(`[data-testid="${id}"]`)
const PENDING = { signupToken: 'a.' + btoa(JSON.stringify({ exp: Math.floor(Date.now() / 1000) + 3000 })) + '.b', email: 'n@u.com', name: null, via: 'email' as const }
const SIGNED_IN = { status: 'authenticated' as const, accessToken: 't', refreshToken: 'r', pendingSignup: null, celebration: null }

beforeEach(() => {
  replace.mockClear()
  host = document.createElement('div')
  document.body.appendChild(host)
  root = createRoot(host)
  useAccess.setState({ status: 'approved', checked: true })
  vi.stubGlobal('fetch', async () => new Response('[]', { status: 200, headers: { 'content-type': 'application/json' } }))
})
afterEach(async () => {
  await act(async () => root.unmount())
  host.remove()
  vi.unstubAllGlobals()
})

describe('HomeGate', () => {
  it('shows the chat to a signed-in person who has done the onboarding', async () => {
    useAuth.setState({ ...SIGNED_IN, user: { id: 'u', email: 'a@b.c', name: 'A', needsOnboarding: false } })
    await act(async () => root.render(<HomeGate />))
    expect($('chat-screen')).not.toBeNull()
    expect($('onboarding')).toBeNull()
  })

  it('shows the onboarding first to an account that never did it (before the access check, so finishing can approve it)', async () => {
    useAccess.setState({ status: 'pending', checked: true })
    useAuth.setState({ ...SIGNED_IN, user: { id: 'u', email: 'a@b.c', name: 'A', needsOnboarding: true } })
    await act(async () => root.render(<HomeGate />))
    expect($('onboarding')).not.toBeNull()
    expect($('chat-screen')).toBeNull()
  })

  it('keeps the party popup on screen after onboarding, even though the account no longer needs it', async () => {
    useAuth.setState({ ...SIGNED_IN, user: { id: 'u', email: 'a@b.c', name: 'A', needsOnboarding: false }, celebration: { status: 'granted', usd: 1, tokens: 750000 } })
    await act(async () => root.render(<HomeGate />))
    expect($('onboarding-done')).not.toBeNull()
    expect($('chat-screen')).toBeNull()
    await act(async () => void useAuth.getState().dismissCelebration())
    expect($('chat-screen')).not.toBeNull()
  })

  it('a visitor who is not signed in still sees the chat', async () => {
    useAuth.setState({ status: 'unauthenticated', user: null, accessToken: null, refreshToken: null, pendingSignup: null, celebration: null })
    await act(async () => root.render(<HomeGate />))
    expect($('chat-screen')).not.toBeNull()
  })
})

describe('HomeGate with a remembered approval', () => {
  const KEY = 'edito.chat-web.access.v1'
  const A = { id: 'user-a', email: 'a@example.test', name: 'A', needsOnboarding: false }
  const B = { id: 'user-b', email: 'b@example.test', name: 'B', needsOnboarding: false }
  const remember = (userId: string) => localStorage.setItem(KEY, JSON.stringify({ v: 1, userId, approved: true }))
  const signIn = (user: typeof A) => useAuth.setState({ ...SIGNED_IN, user })
  const restoring = () => host.textContent?.includes('Restoring your session') === true
  const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json' } })
  /** /access answers only when the test says so; every other request answers at once. */
  let accessCalls: { resolve: (r: Response) => void }[]
  let other: (url: string) => Promise<Response>
  const answerAccess = async (body: unknown) => {
    await act(async () => {
      accessCalls.shift()!.resolve(json(body))
    })
  }

  beforeEach(() => {
    accessCalls = []
    other = async () => json([])
    vi.stubGlobal('fetch', (url: string) =>
      String(url).endsWith('/access') ? new Promise<Response>((resolve) => accessCalls.push({ resolve })) : other(String(url)),
    )
    useAuth.setState({ status: 'unauthenticated', user: null, accessToken: null, refreshToken: null, pendingSignup: null, celebration: null })
    useAccess.getState().reset() // the file's own beforeEach seeds an approval: start these from nothing
    localStorage.clear()
  })
  afterEach(() => {
    useAuth.setState({ status: 'unauthenticated', user: null, accessToken: null, refreshToken: null, pendingSignup: null, celebration: null })
    localStorage.clear()
  })

  it('the same person reloading sees the chat at once, while /access is asked once in the background', async () => {
    remember('user-a')
    signIn(A)
    await act(async () => root.render(<StrictMode><HomeGate /></StrictMode>))
    expect($('chat-screen')).not.toBeNull()
    expect(restoring()).toBe(false)
    expect(accessCalls).toHaveLength(1) // still unanswered, and not asked twice by StrictMode
    await answerAccess({ approved: true })
    expect($('chat-screen')).not.toBeNull()
    expect(JSON.parse(localStorage.getItem(KEY)!)).toEqual({ v: 1, userId: 'user-a', approved: true })
  })

  it('a background answer of pending shows the access screen and forgets the approval', async () => {
    remember('user-a')
    signIn(A)
    await act(async () => root.render(<HomeGate />))
    expect($('chat-screen')).not.toBeNull()
    await answerAccess({ approved: false, contact: { email: 'x@y.z', phone: '1' } })
    expect($('access-pending')).not.toBeNull()
    expect($('chat-screen')).toBeNull()
    expect(localStorage.getItem(KEY)).toBeNull()
  })

  it('without a remembered approval the screen waits for /access, as before', async () => {
    signIn(A)
    await act(async () => root.render(<HomeGate />))
    expect(restoring()).toBe(true)
    expect($('chat-screen')).toBeNull()
    await answerAccess({ approved: true })
    expect($('chat-screen')).not.toBeNull()
  })

  it('someone else\'s approval is not used: the next person waits for their own answer', async () => {
    remember('user-a')
    signIn(B)
    await act(async () => root.render(<HomeGate />))
    expect(restoring()).toBe(true)
    await answerAccess({ approved: false })
    expect($('access-pending')).not.toBeNull()
  })

  it('switching account while the page is open asks /access again, for the new person', async () => {
    remember('user-a')
    signIn(A)
    await act(async () => root.render(<HomeGate />))
    await answerAccess({ approved: true })
    await act(async () => signIn(B))
    expect(restoring()).toBe(true)
    expect(accessCalls).toHaveLength(1)
    await answerAccess({ approved: false })
    expect($('access-pending')).not.toBeNull()
  })

  it('the onboarding and the party popup still come first', async () => {
    remember('user-a')
    useAuth.setState({ ...SIGNED_IN, user: { ...A, needsOnboarding: true } })
    await act(async () => root.render(<HomeGate />))
    expect($('onboarding')).not.toBeNull()
    expect($('chat-screen')).toBeNull()
    await act(async () => root.unmount())
    root = createRoot(host)
    useAuth.setState({ ...SIGNED_IN, user: A, celebration: { status: 'off', usd: 0, tokens: 0 } })
    await act(async () => root.render(<HomeGate />))
    expect($('onboarding-done')).not.toBeNull()
    expect($('chat-screen')).toBeNull()
  })

  it('any request the server refuses as access_pending forgets that person\'s approval', async () => {
    remember('user-a')
    signIn(A)
    other = async () => json({ error: 'pending', code: 'access_pending', contact: { email: 'x@y.z' } }, 403)
    await act(async () => root.render(<HomeGate />))
    await act(async () => {
      await expect(apiClient.get('/chat/jobs')).rejects.toMatchObject({ status: 403, code: 'access_pending' })
    })
    expect($('access-pending')).not.toBeNull()
    expect(localStorage.getItem(KEY)).toBeNull()
  })

  it('an access_pending refusal of a request made by the previous person does not touch the next one', async () => {
    signIn(A)
    let refuse!: (r: Response) => void
    other = (url) => (url.endsWith('/chat/jobs') ? new Promise<Response>((resolve) => (refuse = resolve)) : Promise.resolve(json({})))
    const request = apiClient.get('/chat/jobs').catch((e: unknown) => e)
    useAuth.getState().logout()
    remember('user-b')
    signIn(B)
    await act(async () => root.render(<HomeGate />))
    expect($('chat-screen')).not.toBeNull()
    await act(async () => {
      refuse(json({ error: 'pending', code: 'access_pending' }, 403))
      await request
    })
    expect($('chat-screen')).not.toBeNull()
    expect(useAccess.getState().status).toBe('approved')
    expect(JSON.parse(localStorage.getItem(KEY)!).userId).toBe('user-b')
  })
})

describe('LoginGate', () => {
  it('a confirmed address with no account goes to the onboarding, not back to the chat', async () => {
    useAuth.setState({ status: 'unauthenticated', user: null, accessToken: null, refreshToken: null, pendingSignup: PENDING, celebration: null })
    await act(async () => root.render(<LoginGate />))
    expect($('onboarding')).not.toBeNull()
    expect(replace).not.toHaveBeenCalled()
  })

  it('a session goes back to the chat at / , but only after the popup was closed', async () => {
    useAuth.setState({ ...SIGNED_IN, user: { id: 'u', email: 'a@b.c', name: 'A' }, celebration: { status: 'off', usd: 0, tokens: 0 } })
    await act(async () => root.render(<LoginGate />))
    expect($('onboarding-done')).not.toBeNull()
    expect(replace).not.toHaveBeenCalled()
    await act(async () => void useAuth.getState().dismissCelebration())
    expect(replace).toHaveBeenCalledWith('/')
  })

  it('signed out with nothing pending shows the sign-in screen', async () => {
    useAuth.setState({ status: 'unauthenticated', user: null, accessToken: null, refreshToken: null, pendingSignup: null, celebration: null })
    await act(async () => root.render(<LoginGate />))
    expect($('auth-title')).not.toBeNull()
  })
})
