// @vitest-environment jsdom
import { act } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { useAccount } from '@/account/accountStore'
import { isUpgradeNeeded } from '@/account/lib/freeCredit'
import { useAuth } from '@/auth/authStore'
import { ApiError } from '@/lib/apiClient'
import { ChatScreen } from '../ChatScreen'
import { useChat } from '../chatStore'

vi.mock('next/navigation', () => ({ useRouter: () => ({ push: vi.fn(), replace: vi.fn() }), usePathname: () => '/chat' }))

;(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true
let root: Root
let host: HTMLDivElement
const refresh = vi.fn(async () => undefined)
const send = vi.fn(async () => null)
const realSend = useChat.getState().send
const realRefresh = useAccount.getState().refresh
const byId = (id: string) => document.querySelector<HTMLElement>(`[data-testid="${id}"]`)
const plansOpen = () => useAccount.getState().dialog === 'billing'
const shutPlans = () => act(async () => useAccount.setState({ dialog: null }))
const refuse = (reason: string) => new ApiError(402, '402 limit', { reason })
const usage = (isExceeded: boolean, limitTokens = 100) => ({
  usedTokens: 100, limitTokens, percentageUsed: 100, periodStart: '2026-12-01T00:00:00Z', periodEnd: '2027-01-01T00:00:00Z',
  isWeekly: false, isExceeded, isCredit: false,
})
const enter = () =>
  act(async () => {
    byId('chat-input')!.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true, cancelable: true }))
  })

beforeEach(async () => {
  vi.clearAllMocks()
  vi.stubGlobal('fetch', vi.fn(async () => new Response('{}', { status: 200 })))
  window.matchMedia ??= (() => ({ matches: false, addEventListener: () => undefined, removeEventListener: () => undefined })) as never
  useAuth.setState({ status: 'authenticated', user: { id: 'u1', name: 'A', email: 'a@example.com' } } as never)
  useAccount.setState({ status: 'loaded', refresh, tokenUsage: null, dialog: null })
  useChat.setState({ send, messages: [], actionError: null, busy: false, loadHistory: async () => undefined })
  host = document.createElement('div')
  document.body.append(host)
  root = createRoot(host)
  await act(async () => root.render(<ChatScreen />))
})
afterEach(async () => {
  await shutPlans()
  await act(async () => root.unmount())
  host.remove()
  useAccount.getState().reset()
  useAccount.setState({ refresh: realRefresh })
  useChat.setState({ send: realSend, actionError: null })
  vi.unstubAllGlobals()
})

describe('isUpgradeNeeded', () => {
  it.each(['subscription_required', 'token_limit', 'token_limit_exceeded', 'weekly_token_limit_exceeded', 'plan_limit'])('%s', (r) => {
    expect(isUpgradeNeeded(refuse(r))).toBe(true)
  })
  it('nothing else', () => {
    expect(isUpgradeNeeded(refuse('ai_budget_exceeded'))).toBe(false)
    expect(isUpgradeNeeded(new ApiError(429, 'x', { reason: 'token_limit' }))).toBe(false)
    expect(isUpgradeNeeded(null)).toBe(false)
  })
})

describe('the plan limit in the chat', () => {
  it('shows no Upgrade card while there is allowance left, and Enter sends', async () => {
    expect(byId('chat-upgrade')).toBeNull()
    await enter()
    expect(send).toHaveBeenCalledTimes(1)
    expect(plansOpen()).toBe(false)
  })

  it('used up: the card sits above the box, and both the button and every Enter open the plans', async () => {
    await act(async () => useAccount.setState({ tokenUsage: usage(true) }))
    const card = byId('chat-upgrade')!
    expect(card.compareDocumentPosition(byId('chat-input')!) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy()
    await act(async () => byId('chat-upgrade-button')!.click())
    expect(plansOpen()).toBe(true)
    for (let i = 0; i < 2; i++) {
      await shutPlans()
      expect(plansOpen()).toBe(false)
      await enter()
      expect(plansOpen()).toBe(true)
    }
    expect(send).not.toHaveBeenCalled()
  })

  it('each refusal by the server opens the plans again', async () => {
    for (let i = 0; i < 2; i++) {
      await act(async () => useChat.setState({ actionError: refuse('token_limit_exceeded') }))
      expect(plansOpen()).toBe(true)
      expect(byId('chat-upgrade')).not.toBeNull()
      await shutPlans()
    }
  })

  it('a bigger plan lifts it without a reload', async () => {
    await act(async () => useAccount.setState({ tokenUsage: usage(true) }))
    await act(async () => useChat.setState({ actionError: refuse('token_limit_exceeded') }))
    await act(async () => useAccount.setState({ tokenUsage: usage(false, 500) }))
    expect(byId('chat-upgrade')).toBeNull()
    await shutPlans()
    await enter()
    expect(send).toHaveBeenCalledTimes(1)
  })
})
