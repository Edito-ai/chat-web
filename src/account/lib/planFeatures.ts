import type { MessageKey } from '@/i18n'

/**
 * What a plan includes, as the backend sends and enforces it (`limits` of `GET /billing/plans` and `GET /billing/plan`,
 * backend2 `b2/billing_prices.py` Limits). `null` = no limit. Nothing is listed here that the backend did not send.
 */
export interface PlanLimits {
  tokens: number | null
  atOnce: number | null
  storageGb: number | null
  templates: number | null
  motionSeconds: number | null
  seats: number | null
  uhd: boolean
  drama: boolean
  review: boolean
  webhooks: boolean
  priority: boolean
  manager: boolean
}

type T = (key: MessageKey, params?: Record<string, string | number>) => string

/** 15000000 -> "15M" */
export const millions = (n: number): string => `${Math.round((n / 1_000_000) * 10) / 10}M`

export type CompareCell = { kind: 'text'; text: string } | { kind: 'yes' } | { kind: 'no' }
export interface CompareRow {
  label: string
  cells: CompareCell[]
}

/**
 * What differs between the plans, one cell per plan: `main` = what people choose by, `more` = the rest, shown on request. What every
 * plan has is said once, beside the table's head.
 */
export function compareRows(plans: readonly PlanLimits[], t: T): { main: CompareRow[]; more: CompareRow[] } {
  const amount = (n: number | null, show: (n: number) => string = String): CompareCell => ({
    kind: 'text',
    text: n === null ? t('pricing.c.unlimited') : show(n),
  })
  const flag = (on: boolean): CompareCell => ({ kind: on ? 'yes' : 'no' })
  const row = (label: MessageKey, cell: (l: PlanLimits) => CompareCell): CompareRow => ({ label: t(label), cells: plans.map(cell) })
  return {
    main: [
      row('pricing.c.tokens', (l) => amount(l.tokens, millions)),
      row('pricing.c.seats', (l) => amount(l.seats)),
      row('pricing.c.export', (l) => ({ kind: 'text', text: l.uhd ? '4K' : '1080p' })),
      row('pricing.c.templates', (l) => amount(l.templates, () => t('pricing.c.limited'))),
      row('pricing.c.drama', (l) => flag(l.drama)),
      row('pricing.c.review', (l) => flag(l.review)),
      row('pricing.c.manager', (l) => flag(l.manager)),
    ],
    more: [
      row('pricing.c.atOnce', (l) => amount(l.atOnce)),
      row('pricing.c.storage', (l) => amount(l.storageGb, (n) => `${n} GB`)),
      row('pricing.c.motion', (l) => ({ kind: 'text', text: l.motionSeconds === null ? t('pricing.c.fullLength') : t('pricing.c.upToSec', { count: l.motionSeconds }) })),
      row('pricing.c.priority', (l) => flag(l.priority)),
      row('pricing.c.webhooks', (l) => flag(l.webhooks)),
    ],
  }
}
