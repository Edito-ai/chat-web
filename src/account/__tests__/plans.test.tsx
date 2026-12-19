// @vitest-environment jsdom
import { act } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { accountFixtureApi } from '@/app/dev/preview/accountFixtures'
import { setAccountApi } from '../accountApi'
import { useAccount } from '../accountStore'
import { PricingDialog } from '../components/PricingDialog'
import { SupportMenuHost } from '../components/SupportMenu'
import { useHelp } from '../helpStore'

;(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true
let root: Root
let host: HTMLDivElement
const draw = async (ui: React.ReactNode) => act(async () => root.render(ui))
const byId = (id: string) => document.querySelector<HTMLElement>(`[data-testid="${id}"]`)
const button = (text: string) => [...document.querySelectorAll('button')].find((b) => b.textContent?.trim() === text)!

beforeEach(() => {
  host = document.createElement('div')
  document.body.append(host)
  root = createRoot(host)
})
afterEach(async () => {
  await act(async () => root.unmount())
  host.remove()
  setAccountApi(null)
  useAccount.getState().reset()
  useHelp.setState({ menu: null, flow: null })
  vi.restoreAllMocks()
})

describe('the plans', () => {
  it('are one comparison with price and button on top, the rest on request', async () => {
    setAccountApi(accountFixtureApi('acct-free'))
    await draw(<PricingDialog />)
    const table = byId('billing-compare')!
    expect(table.querySelectorAll('thead th')).toHaveLength(3)
    expect(byId('billing-plan-pro')!.textContent).toContain('$29')
    expect(table.textContent).toContain('100M')
    expect(table.textContent).toContain('Limited')
    expect(table.textContent).not.toContain('Webhooks')
    await act(async () => button('See all details').click())
    expect(table.textContent).toContain('Webhooks')
    expect(byId('billing-manager')).toBeNull()
  })

  it('still sell on a backend that does not say what they include', async () => {
    setAccountApi({ ...accountFixtureApi('acct-free'), plans: async () => [{ id: 'starter', kind: 'subscription', name: 'Starter', price: 15, currency: 'USD' }], myPlan: async () => null })
    await draw(<PricingDialog />)
    expect(byId('billing-compare')).toBeNull()
    expect(byId('billing-plan-buy-starter')).not.toBeNull()
  })

  it('show Studio its manager', async () => {
    setAccountApi(accountFixtureApi('acct-exceeded'))
    await draw(<PricingDialog />)
    expect(byId('billing-manager')).not.toBeNull()
    await act(async () => button('Schedule a meet').click())
    expect(useHelp.getState()).toMatchObject({ flow: 'meeting', topic: 'hi' })
  })
})

describe('Cancel AutoPay', () => {
  const studio = accountFixtureApi('acct-exceeded') // an active Studio month, AutoPay on
  const off = async () => {
    const s = (await studio.subscription!()).subscription!
    return { ...s, cancelAtPeriodEnd: true }
  }

  it('asks first, stops future payments and keeps the paid plan on the screen', async () => {
    const cancelAutoPay = vi.fn(off)
    setAccountApi({ ...studio, cancelAutoPay })
    await draw(<PricingDialog />)
    await act(async () => byId('billing-cancel-plan')!.click())
    expect(byId('billing-cancel-confirm')!.textContent).toContain('until the end of the period you have already paid for')
    expect(cancelAutoPay).not.toHaveBeenCalled()
    await act(async () => byId('billing-cancel-yes')!.click())
    expect(cancelAutoPay).toHaveBeenCalledTimes(1)
    expect(byId('billing-cancel-plan')).toBeNull()
    expect(byId('billing-cancelled')!.textContent).toMatch(/AutoPay is off\. Studio stays active until \S+/)
    expect(byId('billing-current-summary')!.textContent).toContain('Studio')
  })

  it('sends one request for a double click', async () => {
    let done!: () => void
    const cancelAutoPay = vi.fn(() => new Promise<Awaited<ReturnType<typeof off>>>((ok) => (done = () => void off().then(ok))))
    setAccountApi({ ...studio, cancelAutoPay })
    await draw(<PricingDialog />)
    await act(async () => byId('billing-cancel-plan')!.click())
    const yes = byId('billing-cancel-yes')!
    await act(async () => {
      yes.click()
      yes.click()
    })
    expect(byId('billing-cancel-plan')!.hasAttribute('disabled')).toBe(true)
    await act(async () => done())
    expect(cancelAutoPay).toHaveBeenCalledTimes(1)
  })

  it('keeps AutoPay on when the person changes their mind or the request fails', async () => {
    const cancelAutoPay = vi.fn(async () => {
      throw new Error('The payment provider rejected this request.')
    })
    setAccountApi({ ...studio, cancelAutoPay })
    await draw(<PricingDialog />)
    await act(async () => byId('billing-cancel-plan')!.click())
    await act(async () => button('Keep AutoPay').click())
    expect(byId('billing-cancel-confirm')).toBeNull()
    expect(cancelAutoPay).not.toHaveBeenCalled()
    await act(async () => byId('billing-cancel-plan')!.click())
    await act(async () => byId('billing-cancel-yes')!.click())
    expect(document.querySelector('[role="alert"]')).not.toBeNull()
    expect(byId('billing-cancel-plan')).not.toBeNull()
    expect(byId('billing-cancelled')).toBeNull()
  })

  it('says AutoPay is off when the dialog is opened again', async () => {
    setAccountApi(accountFixtureApi('acct-cancelend'))
    await draw(<PricingDialog />)
    expect(byId('billing-cancel-plan')).toBeNull()
    expect(byId('billing-cancelled')!.textContent).toContain('AutoPay is off. Pro stays active until')
  })

  it('is not offered without an active paid month', async () => {
    for (const s of ['acct-free', 'acct-weekly', 'acct-trial', 'acct-failed'] as const) {
      setAccountApi(accountFixtureApi(s))
      useAccount.getState().reset()
      await draw(<PricingDialog />)
      expect(byId('billing-plans'), s).not.toBeNull()
      expect(byId('billing-cancel-plan'), s).toBeNull()
      await act(async () => root.unmount())
      root = createRoot(host)
    }
  })
})

describe('the dedicated manager menu', () => {
  const open = async () => {
    await draw(<SupportMenuHost />)
    await act(async () => useHelp.getState().openMenu({ x: 0, y: 0 }))
  }

  it('offers email, WhatsApp and a meet to every account', async () => {
    await open()
    for (const id of ['manager-email', 'manager-whatsapp', 'meeting', 'bug', 'feature', 'center']) expect(byId(`support-menu-${id}`), id).not.toBeNull()
    expect(byId('support-menu')!.textContent).toContain('comes with Studio')
    const win = vi.spyOn(window, 'open').mockReturnValue(null)
    await act(async () => byId('support-menu-manager-whatsapp')!.click())
    expect(win.mock.calls[0]![0]).toBe('https://wa.me/918595851170')
  })
})
