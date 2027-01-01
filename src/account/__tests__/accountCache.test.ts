// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { useAuth } from '@/auth/authStore'
import { setAccountApi } from '../accountApi'
import { useAccount } from '../accountStore'
import { ACCOUNT_CACHE_KEY, readAccountCache, writeAccountCache } from '../lib/accountCache'

const ent = { kind: 'monthly' as const, tier: 'creator', isTrial: false, expiresAt: null }
const usage = (over: object = {}) => ({
  usedTokens: 100, limitTokens: 100, percentageUsed: 100, periodStart: '2026-01-01T00:00:00Z', periodEnd: '2999-01-01T00:00:00Z',
  isWeekly: false, isExceeded: true, isCredit: false, ...over,
})
const signIn = (id: string | null) => useAuth.setState({ user: id ? { id, email: `${id}@example.com`, name: null } : null } as never)
const api = (over: object = {}) =>
  setAccountApi({ entitlement: async () => ent, tokenUsage: async () => usage(), myPlan: async () => null, ...over } as never)
const flush = () => new Promise((r) => setTimeout(r, 0))

beforeEach(() => {
  signIn(null)
  localStorage.clear()
  useAccount.getState().reset()
  api()
})
afterEach(() => {
  signIn(null)
  setAccountApi(null)
})

describe('the plan and allowance on a reload', () => {
  it('are there the moment the account is known, before the server answers', () => {
    writeAccountCache('a', { entitlement: ent, tokenUsage: usage(), plan: null })
    signIn('a')
    expect(useAccount.getState()).toMatchObject({ status: 'loaded', entitlement: ent, tokenUsage: { isExceeded: true } })
  })

  it('are saved after a refresh, and the server corrects an old copy', async () => {
    writeAccountCache('a', { entitlement: ent, tokenUsage: usage(), plan: null })
    signIn('a')
    api({ tokenUsage: async () => usage({ isExceeded: false, limitTokens: 500 }) })
    await useAccount.getState().refresh()
    await flush()
    expect(useAccount.getState().tokenUsage?.isExceeded).toBe(false)
    expect(readAccountCache('a')?.tokenUsage?.limitTokens).toBe(500)
  })

  it('never show another account, and signing out removes them', async () => {
    signIn('a')
    await useAccount.getState().refresh()
    await flush()
    signIn('b')
    expect(useAccount.getState()).toMatchObject({ status: 'idle', entitlement: null, tokenUsage: null })
    signIn(null)
    expect(localStorage.getItem(ACCOUNT_CACHE_KEY)).toBeNull()
  })

  it('an answer for the account that left is ignored', async () => {
    let answer!: (v: unknown) => void
    api({ tokenUsage: () => new Promise((r) => (answer = r)) })
    signIn('a')
    await useAccount.getState().refresh()
    signIn('b')
    answer(usage())
    await flush()
    expect(useAccount.getState().tokenUsage).toBeNull()
  })

  it('drop the usage of a paid window that ended, but keep a credit', () => {
    const past = { periodEnd: '2020-01-01T00:00:00Z' }
    writeAccountCache('a', { entitlement: ent, tokenUsage: usage(past), plan: null })
    expect(readAccountCache('a')?.tokenUsage).toBeNull()
    writeAccountCache('a', { entitlement: ent, tokenUsage: usage({ ...past, isCredit: true }), plan: null })
    expect(readAccountCache('a')?.tokenUsage?.isExceeded).toBe(true)
  })

  it('asks for everything at once, and two askers share one round', async () => {
    const entitlement = vi.fn(() => new Promise(() => undefined))
    const tokenUsage = vi.fn(async () => usage())
    api({ entitlement, tokenUsage })
    void useAccount.getState().refresh()
    void useAccount.getState().refresh()
    await flush()
    expect(entitlement).toHaveBeenCalledTimes(1)
    expect(tokenUsage).toHaveBeenCalledTimes(1)
    expect(useAccount.getState().tokenUsage?.isExceeded).toBe(true)
  })
})
