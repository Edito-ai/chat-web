import { accountApi } from '../accountApi'
import type { PaymentResultStatus } from '../types'

export type InlineOutcome = 'dismissed' | PaymentResultStatus

const POLL_MS = 2000
const POLL_TRIES = 8

/**
 * Monthly plan, paid in the page: server makes the subscription -> Razorpay's popup -> server checks the signature -> the
 * outcome is read from the payment status. The webhook may take a moment, so `pending` is polled for ~16 s and then
 * reported as `pending`, not as a failure: the plan appears by itself.
 */
export async function payPlan(tier: string, planName: string, pollMs = POLL_MS): Promise<InlineOutcome> {
  const api = accountApi()
  const session = await api.planCheckout(tier)
  const paid = await api.openPlanCheckout(session, planName)
  if (paid === null) return 'dismissed'
  await api.planConfirm(paid)
  for (let i = 0; i < POLL_TRIES; i++) {
    const status = await api.paymentStatus(session.subscriptionId)
    if (status !== 'pending') return status
    await new Promise((r) => setTimeout(r, pollMs))
  }
  return 'pending'
}
