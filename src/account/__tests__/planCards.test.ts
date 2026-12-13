import { describe, expect, it } from 'vitest'
import { currentPlanName, isPaidPlan, nothingBuyable, planCards, type BackendPlan, type PlanCard } from '../lib/planCards'

const byId = (cards: PlanCard[], id: string) => cards.find((c) => c.id === id)!

const BACKEND: BackendPlan[] = [
  { id: 'studio', kind: 'subscription', name: 'Studio', price: 59, currency: 'USD', interval: 'month' },
  { id: 'starter', kind: 'subscription', name: 'Starter', price: 15, currency: 'USD', interval: 'month', features: ['5 hours of footage'] },
  { id: 'pro', kind: 'subscription', name: 'Pro', price: 29, currency: 'USD', interval: 'month', popular: true },
  { id: 'enterprise', kind: 'custom', name: 'Enterprise' },
  { id: 'topup_25', kind: 'topup', name: '$25 pack', price: 25, currency: 'USD' },
  { id: 'topup_5', kind: 'topup', name: '$5 pack', price: 5, currency: 'USD' },
  { id: 'topup_10', kind: 'topup', name: '$10 pack', price: 10, currency: 'USD' },
]

describe('planCards: backend plans -> pricing cards', () => {
  it('orders the cards Starter, Pro, Studio, Enterprise, Pay as you go whatever order the backend sends', () => {
    expect(planCards(BACKEND).map((c) => c.id)).toEqual(['starter', 'pro', 'studio', 'enterprise', 'payg'])
  })

  it('takes ids, prices, the popular flag and features from the backend, so each is buyable', () => {
    const cards = planCards(BACKEND)
    expect(byId(cards, 'starter')).toMatchObject({ kind: 'subscription', price: 15, planId: 'starter', popular: false, features: ['5 hours of footage'] })
    expect(byId(cards, 'pro')).toMatchObject({ kind: 'subscription', price: 29, planId: 'pro', popular: true })
    expect(byId(cards, 'studio')).toMatchObject({ kind: 'subscription', price: 59, planId: 'studio' })
    expect(nothingBuyable(cards)).toBe(false)
  })

  it('maps Enterprise to a custom card (no price: it books a meeting)', () => {
    const ent = byId(planCards(BACKEND), 'enterprise')
    expect(ent).toEqual({ kind: 'enterprise', id: 'enterprise', name: 'Enterprise' })
  })

  it('maps pay-as-you-go top-ups to packs, cheapest first, with "from" the cheapest', () => {
    const payg = byId(planCards(BACKEND), 'payg')
    expect(payg).toMatchObject({ kind: 'payg', fromPrice: 5, currency: 'USD' })
    expect(payg.kind === 'payg' && payg.packs).toEqual([
      { packId: 'topup_5', price: 5, currency: 'USD' },
      { packId: 'topup_10', price: 10, currency: 'USD' },
      { packId: 'topup_25', price: 25, currency: 'USD' },
    ])
  })

  it('without the plans route (null) shows the layout fallback and nothing can be bought', () => {
    const cards = planCards(null)
    expect(cards.map((c) => c.id)).toEqual(['starter', 'pro', 'studio', 'enterprise', 'payg'])
    expect(byId(cards, 'starter')).toMatchObject({ price: 15, planId: null })
    expect(byId(cards, 'pro')).toMatchObject({ price: 29, planId: null, popular: true })
    expect(byId(cards, 'studio')).toMatchObject({ price: 59, planId: null })
    const payg = byId(cards, 'payg')
    expect(payg.kind === 'payg' && payg.packs.map((p) => [p.price, p.packId])).toEqual([[5, null], [10, null], [25, null]])
    expect(nothingBuyable(cards)).toBe(true)
  })

  it('a plan the backend lacks is not shown once the backend sells something (no preview price beside real ones)', () => {
    const cards = planCards([{ id: 'pro', kind: 'subscription', name: 'Pro', price: 29, currency: 'USD' }])
    expect(byId(cards, 'pro')).toMatchObject({ planId: 'pro' })
    expect(byId(cards, 'starter')).toBeUndefined()
    expect(byId(cards, 'studio')).toBeUndefined()
    expect(nothingBuyable(cards)).toBe(false)
  })

  it('the backend tier "creator" fills the Pro card and keeps its own id, name and price', () => {
    const cards = planCards([
      { id: 'creator', kind: 'subscription', name: 'Creator', price: 50, currency: 'INR' },
      { id: 'studio', kind: 'subscription', name: 'Studio', price: 100, currency: 'INR' },
    ])
    expect(byId(cards, 'pro')).toMatchObject({ planId: 'creator', name: 'Creator', price: 50, currency: 'INR' })
    expect(byId(cards, 'studio')).toMatchObject({ planId: 'studio', price: 100 })
    expect(byId(cards, 'starter')).toBeUndefined()
  })

  it('matches by name too and keeps the backend currency', () => {
    const cards = planCards([{ id: 'plan_X1', kind: 'subscription', name: 'Pro', price: 2499, currency: 'INR' }])
    expect(byId(cards, 'pro')).toMatchObject({ planId: 'plan_X1', price: 2499, currency: 'INR' })
  })
})

describe('billing card plan name', () => {
  it('free (no entitlement, or only the onboarding credit) has no plan name and is not paid', () => {
    expect(currentPlanName(null)).toBeNull()
    expect(isPaidPlan({ kind: 'monthly', tier: 'beta', isTrial: false, expiresAt: null })).toBe(false)
  })
  it('a subscription or Weekly Pass is paid and named', () => {
    expect(currentPlanName({ kind: 'monthly', tier: 'pro', isTrial: false, expiresAt: null })).toBe('Pro')
    expect(currentPlanName({ kind: 'weekly', tier: 'weekly', isTrial: false, expiresAt: null })).toBe('Weekly Pass')
    expect(isPaidPlan({ kind: 'monthly', tier: 'creator', isTrial: true, expiresAt: null })).toBe(true)
  })
})
