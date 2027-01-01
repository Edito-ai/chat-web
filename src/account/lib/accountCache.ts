import type { Entitlement, MyPlan, TokenUsage } from '../types'

/** What the plan and the allowance were last time, kept in the browser so a reload shows them at once while the server is asked again. */
export interface AccountSnapshot {
  entitlement: Entitlement | null
  tokenUsage: TokenUsage | null
  plan: MyPlan | null
}

export const ACCOUNT_CACHE_KEY = 'edito.chat-web.account.v1'

/** The snapshot of this account only. A paid window that has ended says nothing about the new one, so its usage is dropped. */
export function readAccountCache(userId: string, now = Date.now()): AccountSnapshot | null {
  try {
    const raw = JSON.parse(localStorage.getItem(ACCOUNT_CACHE_KEY) ?? 'null') as (AccountSnapshot & { userId: string }) | null
    if (!raw || raw.userId !== userId) return null
    const usage = raw.tokenUsage ?? null
    // A credit has no window that renews: the server's `periodEnd` for it is only an estimate.
    const over = usage !== null && !usage.isCredit && Date.parse(usage.periodEnd) <= now
    return { entitlement: raw.entitlement ?? null, tokenUsage: over ? null : usage, plan: raw.plan ?? null }
  } catch {
    return null
  }
}

export function writeAccountCache(userId: string, snap: AccountSnapshot): void {
  try {
    localStorage.setItem(ACCOUNT_CACHE_KEY, JSON.stringify({ userId, ...snap }))
  } catch {
    // storage blocked or full: the next reload just waits for the server
  }
}

export function clearAccountCache(): void {
  try {
    localStorage.removeItem(ACCOUNT_CACHE_KEY)
  } catch {
    // nothing stored
  }
}
