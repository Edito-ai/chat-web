import { useCallback, useEffect, useRef } from 'react'
import { useAccount } from '@/account/accountStore'
import { isUpgradeNeeded } from '@/account/lib/freeCredit'
import { useChat } from './chatStore'

const openPlans = () => useAccount.getState().openDialog('billing')
const usePlansOpen = () => useAccount((s) => s.dialog === 'billing')

export interface UpgradeGate {
  /** Show the Upgrade card above the box. */
  needed: boolean
  /** The allowance is known to be used up: sending opens the plans instead of asking the server again. */
  exhausted: boolean
  open: () => void
}

/**
 * What happens once the plan's limit is reached: every refused message opens the plans, and the card stays until the account
 * can work again. The usage is read again when a run ends (it may have used the last tokens) and when the plans close or the
 * window comes back (the person may have paid), so a new plan lifts it without a reload.
 */
export function useUpgradeGate(running: boolean): UpgradeGate {
  const actionError = useChat((s) => s.actionError)
  const exhausted = useAccount((s) => s.tokenUsage?.isExceeded === true)
  const entitlement = useAccount((s) => s.entitlement)
  const limitTokens = useAccount((s) => s.tokenUsage?.limitTokens ?? null)
  const loaded = useAccount((s) => s.status === 'loaded')
  const plansOpen = usePlansOpen()
  const refused = isUpgradeNeeded(actionError)
  const needed = refused || exhausted

  const open = useCallback(() => {
    openPlans()
    void useAccount.getState().refresh()
  }, [])

  // Each refusal is a new error object, so each one opens the plans again.
  const seen = useRef<unknown>(actionError)
  useEffect(() => {
    if (seen.current === actionError) return
    seen.current = actionError
    if (isUpgradeNeeded(actionError)) open()
  }, [actionError, open])

  const was = useRef({ running, plansOpen })
  useEffect(() => {
    const ended = was.current.running && !running
    const closed = was.current.plansOpen && !plansOpen
    was.current = { running, plansOpen }
    if (ended || (closed && needed)) void useAccount.getState().refresh()
  }, [running, plansOpen, needed])

  useEffect(() => {
    if (!needed) return
    const onFocus = () => void useAccount.getState().refresh()
    window.addEventListener('focus', onFocus)
    return () => window.removeEventListener('focus', onFocus)
  }, [needed])

  // A new or bigger plan makes an old refusal untrue.
  const plan = entitlement ? `${entitlement.kind}|${entitlement.tier}|${entitlement.expiresAt}` : null
  const known = useRef({ loaded, plan, limitTokens })
  useEffect(() => {
    const prev = known.current
    known.current = { loaded, plan, limitTokens }
    const newPlan = prev.loaded && plan !== null && plan !== prev.plan
    const more = prev.limitTokens !== null && limitTokens !== null && limitTokens > prev.limitTokens
    if ((newPlan || more) && isUpgradeNeeded(useChat.getState().actionError)) useChat.getState().clearActionError()
  }, [loaded, plan, limitTokens])

  return { needed, exhausted, open }
}
