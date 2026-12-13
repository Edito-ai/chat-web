import type { PlanCheckout, PlanPayment } from '../types'
import { loadCheckout } from './razorpayCheckout'

/** The popup script could not be loaded (offline, or a blocker): the caller falls back to the hosted page. */
export class RazorpayUnavailableError extends Error {
  constructor(readonly hostedUrl: string | null = null) {
    super('Razorpay checkout could not be loaded')
    this.name = 'RazorpayUnavailableError'
  }
}

type PopupCtor = new (options: Record<string, unknown>) => {
  open: () => void
  on: (event: 'payment.failed', cb: (r: { error?: { description?: string } }) => void) => void
}

/**
 * Razorpay's popup for a monthly plan. Resolves with the signed result, or `null` when the buyer closed it. After a failed
 * try the popup lets the buyer pay again, so a failure is only reported (rejected) once they close it without paying.
 */
export async function openPlanCheckout(session: PlanCheckout, planName: string): Promise<PlanPayment | null> {
  try {
    await loadCheckout()
  } catch {
    throw new RazorpayUnavailableError(session.url || null)
  }
  const Razorpay = window.Razorpay as unknown as PopupCtor | undefined
  if (!Razorpay) throw new RazorpayUnavailableError(session.url || null)
  return new Promise((resolve, reject) => {
    let failure: string | null = null
    const rzp = new Razorpay({
      key: session.keyId,
      subscription_id: session.subscriptionId,
      name: session.name,
      description: `${planName} plan, monthly`,
      prefill: { email: session.email },
      theme: { color: '#e11d2e', backdrop_color: 'rgba(0, 0, 0, 0.72)' },
      handler: (r: { razorpay_payment_id: string; razorpay_subscription_id: string; razorpay_signature: string }) =>
        resolve({ subscriptionId: r.razorpay_subscription_id, paymentId: r.razorpay_payment_id, signature: r.razorpay_signature }),
      modal: { ondismiss: () => (failure ? reject(new Error(failure)) : resolve(null)), confirm_close: true },
    })
    rzp.on('payment.failed', (r) => {
      failure = r.error?.description || 'The payment failed. Please try again.'
    })
    rzp.open()
  })
}
