// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from 'vitest'
import { setAccountApi } from '../accountApi'
import { openPlanCheckout } from '../lib/planCheckout'
import { payPlan } from '../services/planPayment'

const session = { subscriptionId: 'sub_1', keyId: 'rzp_test', name: 'Broll', email: 'a@b.c', url: 'https://rzp.io/x' }
const payment = { subscriptionId: 'sub_1', paymentId: 'pay_1', signature: 'sig' }

afterEach(() => {
  setAccountApi(null)
  delete window.Razorpay
})

describe('payPlan', () => {
  const api = (paid: typeof payment | null, ...statuses: string[]) => {
    const planConfirm = vi.fn().mockResolvedValue(undefined)
    const paymentStatus = vi.fn(async () => (statuses.length > 1 ? statuses.shift()! : statuses[0]!) as never)
    setAccountApi({ planCheckout: async () => session, openPlanCheckout: async () => paid, planConfirm, paymentStatus })
    return { planConfirm, paymentStatus }
  }
  it('confirms the signature, then waits for the webhook', async () => {
    const m = api(payment, 'pending', 'success')
    expect(await payPlan('creator', 'Pro', 0)).toBe('success')
    expect(m.planConfirm).toHaveBeenCalledWith(payment)
    expect(m.paymentStatus).toHaveBeenCalledTimes(2)
  })
  it('a webhook that stays slow is pending, not a failure', async () => {
    api(payment, 'pending')
    expect(await payPlan('creator', 'Pro', 0)).toBe('pending')
  })
  it('closing the popup confirms nothing', async () => {
    const m = api(null, 'success')
    expect(await payPlan('creator', 'Pro', 0)).toBe('dismissed')
    expect(m.planConfirm).not.toHaveBeenCalled()
  })
})

describe('openPlanCheckout', () => {
  type Opts = { handler: (r: object) => void; modal: { ondismiss: () => void } }
  const stub = (act: (o: Opts, fail: (r: object) => void) => void) => {
    window.Razorpay = class {
      fail: (r: object) => void = () => undefined
      constructor(private o: Opts) {}
      on(_: string, cb: (r: object) => void) {
        this.fail = cb
      }
      open() {
        act(this.o, this.fail)
      }
    } as never
  }
  it('a retry that works after a failed try is a payment', async () => {
    stub((o, fail) => {
      fail({ error: { description: 'declined' } })
      o.handler({ razorpay_payment_id: 'pay_1', razorpay_subscription_id: 'sub_1', razorpay_signature: 'sig' })
    })
    expect(await openPlanCheckout(session, 'Pro')).toEqual(payment)
  })
  it('closing after a failed try reports the reason; closing without one is null', async () => {
    stub((o, fail) => {
      fail({ error: { description: 'declined' } })
      o.modal.ondismiss()
    })
    await expect(openPlanCheckout(session, 'Pro')).rejects.toThrow('declined')
    stub((o) => o.modal.ondismiss())
    expect(await openPlanCheckout(session, 'Pro')).toBeNull()
  })
})
