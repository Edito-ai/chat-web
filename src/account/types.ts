/** Wire shapes of the backend billing / support / legal routes (camelCase on the wire). */

import type { PlanLimits } from './lib/planFeatures'

export type BillingTier = 'starter' | 'creator' | 'studio'

export interface Entitlement {
  kind: 'weekly' | 'monthly'
  tier: string
  isTrial: boolean
  expiresAt: string | null
}

export interface SubscriptionInfo {
  id: string
  tier: string
  status: string
  currentPeriodStart: string | null
  currentPeriodEnd: string | null
  trialEnd: string | null
  cancelAtPeriodEnd: boolean
  lastPaymentError: string | null
  isTrial: boolean
}

export interface SubscriptionUsage {
  subscription: SubscriptionInfo | null
  footageHoursUsed: number
  footageHoursCap: number | null
  promptCountToday: number
  promptSoftCapPerDay: number | null
}

export interface TokenUsage {
  usedTokens: number
  limitTokens: number
  percentageUsed: number
  periodStart: string
  periodEnd: string
  isWeekly: boolean
  isExceeded: boolean
  /** The allowance is a granted credit (the $1 for finishing onboarding), not a paid plan. */
  isCredit?: boolean
}

export interface FreeCreditStatus {
  enabled: boolean
  claimed: boolean
  tokens: number
  usd: number
  phoneMasked: string | null
}

/** `GET /billing/card-verify/status`: the card / UPI verification credit (India only; `eligible` is decided by the server). */
export interface CardVerifyStatus {
  enabled: boolean
  eligible: boolean
  claimed: boolean
  tokens: number
  amountInr: number
}

/** The Razorpay order the checkout modal pays (amount in paise). */
export interface CardVerifyOrder {
  orderId: string
  keyId: string
  amount: number
  currency: string
}

/** What Razorpay Checkout hands back after a paid checkout. */
export interface CardVerifyPayment {
  razorpayOrderId: string
  razorpayPaymentId: string
  razorpaySignature: string
}

/** `granted` = tokens added; the rest say why not: already_claimed, card_in_use, invalid, not_paid, off. */
export interface CardVerifyResult {
  status: string
  tokens: number
}

export interface WeeklyPassPricing {
  currency: string
  baseAmount: number
  gstAmount: number
  totalAmount: number
  isIndianPricing: boolean
  resolvedCountryCode: string | null
}

export interface WeeklyPassOrder {
  orderId: string
  checkoutUrl: string
  pricing: WeeklyPassPricing
}

export type WeeklyPassStatus = 'pending' | 'active' | 'failed' | 'cancelled' | 'expired'

export interface WeeklyPass {
  id: string
  status: WeeklyPassStatus
  currency: string
  totalAmount: number
  startedAt: string | null
  expiresAt: string | null
  lastPaymentError: string | null
  createdAt: string
  isActive: boolean
}

export interface LegalDocumentSummary {
  slug: string
  title: string
  version: string
  effectiveDate: string | null
}

export interface LegalDocument extends LegalDocumentSummary {
  markdown: string
}

export const TICKET_CATEGORIES = ['bug', 'ai_quality', 'export', 'performance', 'billing', 'account', 'privacy_legal', 'feature_request', 'other'] as const
export type TicketCategory = (typeof TICKET_CATEGORIES)[number]
export const TICKET_SEVERITIES = ['low', 'normal', 'high', 'urgent'] as const
export type TicketSeverity = (typeof TICKET_SEVERITIES)[number]

export interface CreateTicketInput {
  category: TicketCategory
  severity: TicketSeverity
  subject: string
  message: string
  /** Free-form extras stored on the ticket (page, browser, a meeting request). Max 32 KB on the server. */
  diagnostics?: Record<string, unknown>
}

export interface TicketReceipt {
  id: string
  reference: string
}

/** `POST /billing/razorpay/checkout {tier}`: a new subscription for Razorpay's popup; `url` is its hosted page. */
export interface PlanCheckout {
  subscriptionId: string
  keyId: string
  name: string
  email: string
  url: string
}

/** What the popup hands back after a paid checkout; the server checks the signature. */
export interface PlanPayment {
  subscriptionId: string
  paymentId: string
  signature: string
}

export type PaymentResultStatus = 'pending' | 'success' | 'failed' | 'cancelled' | 'expired' | 'not_found'

/** `GET /billing/plan`: what the account's plan includes now. `manager` is Studio's; its `name` is null until someone is named. */
export interface MyPlan {
  tier: string | null
  name: string | null
  oldTerms: boolean
  limits: PlanLimits
  manager: { name: string | null; email: string; phone: string } | null
}
