import type { Entitlement } from '../types'
import type { PlanLimits } from './planFeatures'

/**
 * The plans dialog's cards, built from what the backend says it sells.
 *
 * Wire shape of `GET /billing/plans` (camelCase, like every billing route). On a backend
 * without this route `fetchPlans()` returns `null` and every card below is a LAYOUT FALLBACK only: shown, but with no
 * buy button, because a price or plan id the backend never sent must not reach checkout.
 *
 * - `kind: 'subscription'`: a monthly plan, bought through `POST /billing/checkout-session { tier: id, provider }`.
 * - `kind: 'topup'`: a one-off pay-as-you-go pack, bought through `POST /billing/topup/checkout-session { packId: id, provider }`.
 * - `kind: 'custom'`: Enterprise, no price; "Talk to sales" books a meeting.
 */
export interface BackendPlan {
  id: string
  kind: 'subscription' | 'topup' | 'custom'
  name: string
  /** Whole currency units (15 = $15). Absent for `custom`. */
  price?: number
  currency?: string
  /** `month` for subscriptions; absent for top-ups and custom. */
  interval?: 'month'
  popular?: boolean
  /** Short selling points, already translated by the backend or empty. */
  features?: string[]
  /** What the plan includes, as the backend enforces it. Absent on an older backend. */
  limits?: PlanLimits
}

export type PlanCardId = 'starter' | 'pro' | 'studio' | 'enterprise' | 'payg'

export interface TopUpPack {
  /** The backend pack id to buy, or null when the backend has not sent this pack. */
  packId: string | null
  price: number
  currency: string
}

export type PlanCard =
  | {
      kind: 'subscription'
      id: PlanCardId
      name: string
      price: number
      currency: string
      popular: boolean
      features: string[]
      limits: PlanLimits | null
      /** The backend plan id to check out, or null: shown for layout only, cannot be bought. */
      planId: string | null
    }
  | { kind: 'enterprise'; id: 'enterprise'; name: string }
  | { kind: 'payg'; id: 'payg'; name: string; fromPrice: number; currency: string; packs: TopUpPack[] }

/** Layout fallback, used only for what the backend does not send. Never sent to checkout. */
const FALLBACK_SUBSCRIPTIONS: { id: PlanCardId; name: string; price: number; popular: boolean }[] = [
  { id: 'starter', name: 'Starter', price: 15, popular: false },
  { id: 'pro', name: 'Pro', price: 29, popular: true },
  { id: 'studio', name: 'Studio', price: 59, popular: false },
]
const FALLBACK_PACKS = [5, 10, 25]
const FALLBACK_CURRENCY = 'USD'

const norm = (s: string) => s.trim().toLowerCase()

/** The backend's tier ids that fill a card slot besides the slot's own id ("creator" is what the "pro" card sells). */
const SLOT_ALIASES: Partial<Record<PlanCardId, string[]>> = { pro: ['creator'] }

/**
 * Backend plans -> the cards, always in the order Starter, Pro, Studio, Enterprise, Pay as you go.
 * `plans === null` means the plans route is missing: every card is the fallback and none is buyable.
 * A backend subscription is matched to its card by id or name ("pro" / "Pro"); one that matches no card is ignored
 * (the dialog has a fixed layout). Enterprise and Pay as you go are always shown.
 */
export function planCards(plans: BackendPlan[] | null): PlanCard[] {
  const subs = (plans ?? []).filter((p) => p.kind === 'subscription' && typeof p.price === 'number' && p.price > 0)
  const topups = (plans ?? [])
    .filter((p) => p.kind === 'topup' && typeof p.price === 'number' && p.price > 0)
    .sort((a, b) => (a.price ?? 0) - (b.price ?? 0))
  const custom = (plans ?? []).find((p) => p.kind === 'custom')

  const slots: PlanCard[] = FALLBACK_SUBSCRIPTIONS.map((f) => {
    const real = subs.find((p) => [f.id, ...(SLOT_ALIASES[f.id] ?? [])].some((k) => norm(p.id) === k || norm(p.name) === k))
    return real
      ? {
          kind: 'subscription' as const,
          id: f.id,
          name: real.name,
          price: real.price!,
          currency: real.currency ?? FALLBACK_CURRENCY,
          popular: real.popular ?? f.popular,
          features: real.features ?? [],
          limits: real.limits ?? null,
          planId: real.id,
        }
      : { kind: 'subscription' as const, id: f.id, name: f.name, price: f.price, currency: FALLBACK_CURRENCY, popular: f.popular, features: [], limits: null, planId: null }
  })

  // The backend sells something: show only what it sells (a preview price next to real ones is misleading).
  // With nothing sold (route missing) every slot stays as a preview, with no buy button.
  const cards: PlanCard[] = slots.some((c) => c.kind === 'subscription' && c.planId !== null)
    ? slots.filter((c) => c.kind !== 'subscription' || c.planId !== null)
    : slots

  cards.push({ kind: 'enterprise', id: 'enterprise', name: custom?.name ?? 'Enterprise' })

  const packs: TopUpPack[] =
    topups.length > 0
      ? topups.map((p) => ({ packId: p.id, price: p.price!, currency: p.currency ?? FALLBACK_CURRENCY }))
      : FALLBACK_PACKS.map((price) => ({ packId: null, price, currency: FALLBACK_CURRENCY }))
  cards.push({ kind: 'payg', id: 'payg', name: 'Pay as you go', fromPrice: packs[0]!.price, currency: packs[0]!.currency, packs })
  return cards
}

/** True when nothing on the cards can be bought (the backend sent no plan we can sell). */
export function nothingBuyable(cards: PlanCard[]): boolean {
  return cards.every((c) => (c.kind === 'subscription' ? c.planId === null : c.kind === 'payg' ? c.packs.every((p) => p.packId === null) : true))
}

const TIER_NAMES: Record<string, string> = {
  starter: 'Starter',
  pro: 'Pro',
  studio: 'Studio',
  creator: 'Pro',
  enterprise: 'Enterprise',
  weekly: 'Weekly Pass',
}

/** The plan name on the billing card. `null` (no subscription, no pass) and the onboarding credit ("beta") are the free plan. */
export function currentPlanName(entitlement: Entitlement | null): string | null {
  if (!entitlement || entitlement.tier === 'beta') return null
  return TIER_NAMES[entitlement.tier] ?? entitlement.tier.charAt(0).toUpperCase() + entitlement.tier.slice(1)
}

/** A paid plan (subscription, trial included, or a Weekly Pass): the card says "Manage billing" instead of "Explore plans". */
export function isPaidPlan(entitlement: Entitlement | null): boolean {
  return currentPlanName(entitlement) !== null
}

export function formatPrice(amount: number, currency: string): string {
  return new Intl.NumberFormat(currency === 'INR' ? 'en-IN' : 'en-US', {
    style: 'currency',
    currency,
    maximumFractionDigits: Number.isInteger(amount) ? 0 : 2,
  }).format(amount)
}
