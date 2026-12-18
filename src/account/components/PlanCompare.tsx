'use client'

import { Fragment, useState, type ReactNode } from 'react'
import clsx from 'clsx'
import { Check, ChevronDown, Minus } from 'lucide-react'
import { useT } from '@/i18n'
import { compareRows, type CompareCell, type PlanLimits } from '../lib/planFeatures'

export interface ComparedPlan {
  id: string
  name: string
  limits: PlanLimits
  /** The column to look at first: the account's own plan, else the popular one. */
  highlight: boolean
  /** Name, price and button of the plan. */
  head: ReactNode
}

/**
 * The plans themselves: every plan is a column with its price and button on top and what it includes below. The few rows people choose
 * by are always there, the rest opens on request. On a narrow screen a row's name sits above its values, so nothing scrolls sideways.
 */
export function PlanCompare({ plans }: { plans: readonly ComparedPlan[] }) {
  const { t } = useT()
  const [all, setAll] = useState(false)
  const { main, more } = compareRows(plans.map((p) => p.limits), t)
  const tint = (p: ComparedPlan) => p.highlight && 'bg-white/[0.045]'

  const value = (c: CompareCell) =>
    c.kind === 'text' ? (
      <span className="font-medium">{c.text}</span>
    ) : c.kind === 'yes' ? (
      <Check size={17} strokeWidth={2.25} className="inline" role="img" aria-label={t('pricing.c.yes')} />
    ) : (
      <Minus size={17} strokeWidth={1.75} className="inline text-ink-4" role="img" aria-label={t('pricing.c.no')} />
    )

  return (
    <div data-testid="billing-compare" className="overflow-hidden rounded-2xl border border-line bg-surface-2">
      <table className="w-full table-fixed border-collapse text-center text-body">
        <caption className="sr-only">{t('pricing.compare')}</caption>
        <thead>
          <tr className="align-top">
            <td className="hidden w-[28%] px-5 py-5 text-left sm:table-cell">
              <p className="text-body font-medium text-ink-0">{t('pricing.every')}</p>
              <p className="mt-1 text-label leading-relaxed text-ink-3">{t('pricing.every.list')}</p>
            </td>
            {plans.map((p) => (
              <th key={p.id} scope="col" data-testid={`billing-plan-${p.id}`} className={clsx('px-2 py-5 font-normal sm:px-4', tint(p))}>
                {p.head}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {(all ? [...main, ...more] : main).map((r) => (
            <Fragment key={r.label}>
              <tr aria-hidden className="border-t border-line sm:hidden">
                <td colSpan={plans.length} className="px-2 pt-2.5 text-label text-ink-3">{r.label}</td>
              </tr>
              <tr className="sm:border-t sm:border-line">
                <th scope="row" className="hidden px-5 py-2.5 text-left font-normal text-ink-2 sm:table-cell">{r.label}</th>
                {r.cells.map((c, i) => (
                  <td key={plans[i]!.id} className={clsx('px-2 pb-2.5 pt-1 tabular-nums text-ink-0 sm:px-4 sm:py-2.5', plans[i]!.highlight && 'sm:bg-white/[0.045]')}>
                    {value(c)}
                  </td>
                ))}
              </tr>
            </Fragment>
          ))}
        </tbody>
      </table>
      <button
        type="button"
        aria-expanded={all}
        onClick={() => setAll((on) => !on)}
        className="flex h-10 w-full items-center justify-center gap-1.5 border-t border-line text-label text-ink-2 transition-colors hover:bg-white/[0.04] hover:text-ink-0"
      >
        {t(all ? 'pricing.details.less' : 'pricing.details.more')}
        <ChevronDown size={14} className={clsx('transition-transform', all && 'rotate-180')} aria-hidden />
      </button>
    </div>
  )
}
