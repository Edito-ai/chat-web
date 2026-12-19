'use client'

import '@fontsource-variable/inter'
import clsx from 'clsx'
import { useEffect, useId, useRef, useState, type ComponentProps } from 'react'
import { createPortal } from 'react-dom'
import { Building2, Check, CreditCard, Loader2, ShieldCheck, Zap } from 'lucide-react'
import { useT } from '@/i18n'
import { Button, InlineError } from '@/components/ui'
import { Dialog } from '@/components/Dialog'
import { trackBillingEvent } from '@/lib/analytics'
import { accountApi } from '../accountApi'
import { useAccount } from '../accountStore'
import { useHelp } from '../helpStore'
import { launchCheckout } from '../lib/checkout'
import { formatPrice, nothingBuyable, planCards, type PlanCard } from '../lib/planCards'
import { RazorpayUnavailableError } from '../lib/planCheckout'
import { ManagerCard } from './ManagerCard'
import { PlanCompare } from './PlanCompare'
import { payPlan, type InlineOutcome } from '../services/planPayment'
import type { SubscriptionInfo } from '../types'

/** The app's plans dialog is set in Inter; the chat around it is not. */
const FONT = { fontFamily: "'Inter Variable', 'Noto Sans Devanagari', 'Segoe UI', system-ui, sans-serif" }

/** The editor's button look (a little different from the chat's own). */
function PlanButton({ className, ...props }: ComponentProps<typeof Button>) {
  return (
    <Button
      className={clsx(
        'transition-all duration-150 active:scale-[0.98] disabled:!opacity-30',
        props.variant === 'primary' ? '!bg-ink-0 !text-surface-0 shadow-lift hover:!bg-white' : '!font-medium hover:border-line-strong',
        className,
      )}
      {...props}
    />
  )
}

/** "Cancel AutoPay?" over the plans. Starts on Keep, so a stray Enter does no harm. */
function ConfirmCancel({ onKeep, onConfirm }: { onKeep: () => void; onConfirm: () => void }) {
  const { t } = useT()
  const titleId = useId()
  const keepRef = useRef<HTMLButtonElement>(null)
  const confirmRef = useRef<HTMLButtonElement>(null)
  const keep = useRef(onKeep)
  keep.current = onKeep
  useEffect(() => {
    const opener = document.activeElement as HTMLElement | null
    keepRef.current?.focus()
    // On window, so it runs before the plans dialog's own document listener: Escape closes only this one, Tab stays here.
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== 'Escape' && e.key !== 'Tab') return
      e.preventDefault()
      e.stopPropagation()
      if (e.key === 'Escape') keep.current()
      else (document.activeElement === keepRef.current ? confirmRef : keepRef).current?.focus()
    }
    window.addEventListener('keydown', onKey, true)
    return () => {
      window.removeEventListener('keydown', onKey, true)
      opener?.focus()
    }
  }, [])
  return createPortal(
    <div className="fixed inset-0 z-[90] grid place-items-center bg-black/60 p-4" style={FONT}>
      <div
        role="alertdialog"
        aria-modal="true"
        aria-labelledby={titleId}
        data-testid="billing-cancel-confirm"
        className="w-full max-w-[420px] rounded-2xl border border-line-strong bg-surface-2 p-5 shadow-lift"
      >
        <h2 id={titleId} className="text-title font-semibold text-ink-0">{t('pricing.cancel.title')}</h2>
        <p className="mt-2 text-label leading-relaxed text-ink-2">{t('pricing.cancel.body')}</p>
        <div className="mt-5 flex justify-end gap-2">
          <button ref={keepRef} type="button" onClick={onKeep} className="rounded-lg border border-line px-3.5 py-1.5 text-label text-ink-1 hover:bg-white/[0.07]">
            {t('pricing.cancel.keep')}
          </button>
          <button
            ref={confirmRef}
            type="button"
            onClick={onConfirm}
            data-testid="billing-cancel-yes"
            className="rounded-lg bg-danger px-3.5 py-1.5 text-label font-medium text-white hover:opacity-90"
          >
            {t('pricing.cancel.confirm')}
          </button>
        </div>
      </div>
    </div>,
    document.body,
  )
}

/** The plans: the same dialog as the desktop app's (Frontend `modules/organization/components/PricingDialog.tsx`). Keep the two in step. */
export function PricingDialog() {
  const { t } = useT()
  const close = useAccount((s) => s.closeDialog)
  return (
    <Dialog title={t('pricing.title')} subtitle={t('pricing.subtitle')} icon={CreditCard} size="wide" style={FONT} onClose={close} testId="dialog-billing">
      <PricingContent />
    </Dialog>
  )
}

type PlansLoad = { state: 'loading' } | { state: 'error'; error: unknown } | { state: 'ready'; cards: PlanCard[] }

/**
 * Starter, Pro (most popular), Studio, Enterprise and Pay as you go, from `GET /billing/plans` through `planCards`. A plan
 * is paid in Razorpay's popup over the page; the hosted page opens in a new tab only when the popup cannot load.
 */
function PricingContent() {
  const { t, locale } = useT()
  const entitlement = useAccount((s) => s.entitlement)
  const refreshEntitlement = useAccount((s) => s.refresh)
  const closeDialog = useAccount((s) => s.closeDialog)
  const [load, setLoad] = useState<PlansLoad>({ state: 'loading' })
  const [pending, setPending] = useState<string | null>(null)
  /** The hosted page that was opened in a new tab. */
  const [opened, setOpened] = useState<string | null>(null)
  const [paid, setPaid] = useState<InlineOutcome | null>(null)
  const [error, setError] = useState<unknown>(null)
  const [confirming, setConfirming] = useState(false)
  const [cancelling, setCancelling] = useState(false)
  /** The monthly subscription behind the plan: whether AutoPay is still on (`cancelAtPeriodEnd`). */
  const [sub, setSub] = useState<SubscriptionInfo | null>(null)
  const monthly = entitlement?.kind === 'monthly' && !entitlement.isTrial ? entitlement.tier : null
  /** One cancel request at a time, even for two clicks before React re-renders. */
  const cancelBusy = useRef(false)

  const loadPlans = () => {
    setLoad({ state: 'loading' })
    accountApi()
      .plans()
      .then((plans) => setLoad({ state: 'ready', cards: planCards(plans) }))
      .catch((e: unknown) => setLoad({ state: 'error', error: e }))
  }

  useEffect(() => {
    trackBillingEvent('view_pricing', { context: 'dialog' })
    loadPlans()
    // Coming back from a payment tab: show the plan that was just bought.
    const onFocus = () => void refreshEntitlement()
    onFocus()
    window.addEventListener('focus', onFocus)
    return () => window.removeEventListener('focus', onFocus)
  }, [refreshEntitlement])

  useEffect(() => {
    setSub(null)
    if (!monthly) return
    let live = true
    accountApi()
      .subscription()
      .then((r) => live && setSub(r.subscription))
      .catch(() => undefined) // no AutoPay button without it
    return () => {
      live = false
    }
  }, [monthly])

  const talkToSales = () => {
    closeDialog()
    useHelp.getState().openFlow('meeting', 'enterprise')
  }

  const start = (key: string) => {
    setPending(key)
    setError(null)
    setOpened(null)
    setPaid(null)
  }

  const openHosted = (url: string) => {
    launchCheckout(url)
    setOpened(url)
  }

  const buy = async (key: string, createUrl: () => Promise<string>) => {
    start(key)
    try {
      openHosted(await createUrl())
    } catch (e) {
      setError(e)
    } finally {
      setPending(null)
    }
  }

  /** Turns AutoPay off (asked first): no more charges, the plan stays on until the paid period ends. */
  const cancelPlan = async () => {
    if (cancelBusy.current) return
    cancelBusy.current = true
    setConfirming(false)
    setCancelling(true)
    setError(null)
    try {
      setSub(await accountApi().cancelAutoPay())
      trackBillingEvent('subscription_cancel', { plan: entitlement?.tier ?? 'unknown' })
      await refreshEntitlement()
    } catch (e) {
      setError(e)
    } finally {
      cancelBusy.current = false
      setCancelling(false)
    }
  }

  const buyPlan = async (key: string, planId: string, planName: string, price: number, currency: string) => {
    trackBillingEvent('plan_select', { plan: planId, price, currency })
    start(key)
    try {
      trackBillingEvent('begin_checkout', { mode: 'popup', provider: 'razorpay', plan: planId, price, currency })
      const outcome = await payPlan(planId, planName)
      if (outcome === 'dismissed') {
        trackBillingEvent('checkout_dismissed', { plan: planId })
        return
      }
      setPaid(outcome)
      if (outcome === 'success') trackBillingEvent('purchase', { plan: planId, value: price, currency, provider: 'razorpay' })
      else if (outcome === 'pending') trackBillingEvent('payment_pending', { plan: planId })
      else trackBillingEvent('payment_failed', { plan: planId, outcome })
      if (outcome === 'success' || outcome === 'pending') void refreshEntitlement()
    } catch (e) {
      if (e instanceof RazorpayUnavailableError && e.hostedUrl) {
        try {
          openHosted(e.hostedUrl)
        } catch (e2) {
          setError(e2)
        }
        return
      }
      trackBillingEvent('payment_failed', { plan: planId, outcome: 'error' })
      setError(e)
    } finally {
      setPending(null)
    }
  }

  if (load.state === 'loading') {
    return (
      <p role="status" data-testid="billing-plans-loading" className="flex items-center justify-center gap-2 py-10 text-label text-ink-3">
        <Loader2 size={14} className="animate-spin" aria-hidden /> {t('pricing.loading')}
      </p>
    )
  }
  if (load.state === 'error') return <InlineError error={load.error} onRetry={loadPlans} />

  const cards = load.cards
  const current = entitlement?.tier ?? null
  const subs = cards.filter((c): c is Extract<PlanCard, { kind: 'subscription' }> => c.kind === 'subscription')
  const enterprise = cards.find((c): c is Extract<PlanCard, { kind: 'enterprise' }> => c.kind === 'enterprise')
  const payg = cards.find((c): c is Extract<PlanCard, { kind: 'payg' }> => c.kind === 'payg')
  const showPayg = payg !== undefined && payg.packs.some((p) => p.packId !== null || nothingBuyable(cards))
  const currentCard = subs.find((c) => c.planId !== null && c.planId === current) ?? null
  const renewsOn = entitlement?.expiresAt ? new Date(entitlement.expiresAt) : null
  const renewText = renewsOn && !Number.isNaN(renewsOn.getTime()) ? new Intl.DateTimeFormat(locale, { day: 'numeric', month: 'short', year: 'numeric' }).format(renewsOn) : null
  const subActive = currentCard !== null && sub?.status === 'active' && sub.tier === current
  const canCancel = subActive && !sub.cancelAtPeriodEnd
  const autoPayOff = subActive && sub.cancelAtPeriodEnd

  const planHead = (c: (typeof subs)[number]) => {
    const isCurrent = c.planId !== null && current === c.planId
    const move = !currentCard ? 'choose' : c.price < currentCard.price ? 'switchTo' : 'upgradeTo'
    return (
      <div className="flex flex-col items-center gap-2">
        <div className="flex flex-wrap items-center justify-center gap-x-2 gap-y-1">
          <span className="text-title font-medium text-ink-0">{c.name}</span>
          {(isCurrent || (c.popular && !currentCard)) && (
            <span className={clsx('hidden whitespace-nowrap rounded-full px-2 py-0.5 text-caption font-semibold sm:inline', isCurrent ? 'bg-brand text-white' : 'bg-ink-0 text-surface-0')}>
              {t(isCurrent ? 'pricing.yours' : 'pricing.popular')}
            </span>
          )}
        </div>
        <div className="text-heading font-semibold tabular-nums text-ink-0 sm:text-display">
          {formatPrice(c.price, c.currency)}
          <span className="text-label font-normal text-ink-3">{t('pricing.perMonth')}</span>
        </div>
        {c.planId !== null && (
          <PlanButton
            variant={!isCurrent && (currentCard ? move === 'upgradeTo' : c.popular) ? 'primary' : 'secondary'}
            className="!h-9 w-full !px-1.5"
            aria-label={isCurrent ? t('pricing.current') : t(`pricing.${move}`, { name: c.name })}
            disabled={isCurrent || pending !== null}
            data-testid={`billing-plan-buy-${c.id}`}
            onClick={() => void buyPlan(c.id, c.planId!, c.name, c.price, c.currency)}
          >
            {pending === c.id ? <Loader2 size={13} className="animate-spin" /> : t(isCurrent ? 'pricing.current' : `pricing.${move}.short`)}
          </PlanButton>
        )}
      </div>
    )
  }
  const compared = subs.flatMap((c) =>
    c.limits ? [{ id: c.id, name: c.name, limits: c.limits, highlight: currentCard ? c === currentCard : c.popular, head: planHead(c) }] : [],
  )

  return (
    <div data-testid="billing-plans" className="space-y-4">
      {nothingBuyable(cards) && (
        <p role="note" data-testid="billing-plans-not-live" className="rounded-lg border border-line bg-surface-2 px-3 py-2 text-label text-ink-2">
          {t('pricing.notLive')}
        </p>
      )}

      {currentCard && (
        <div
          role="status"
          data-testid="billing-current-summary"
          className="flex flex-wrap items-center gap-x-3 gap-y-1 rounded-xl border border-brand/50 bg-brand/10 px-3.5 py-2.5"
        >
          <span className="grid h-6 w-6 place-items-center rounded-full bg-brand text-white">
            <Check size={14} strokeWidth={2.5} aria-hidden />
          </span>
          <span className="text-body font-semibold text-ink-0">{t('pricing.youAreOn', { plan: currentCard.name })}</span>
          <span className="text-label text-ink-2">
            {formatPrice(currentCard.price, currentCard.currency)}
            {t('pricing.perMonth')}
            {renewText ? ` · ${t(entitlement?.isTrial ? 'pricing.trialEnds' : 'pricing.activeUntil', { date: renewText })}` : ''}
          </span>
        </div>
      )}

      {compared.length === subs.length ? (
        <>
          <PlanCompare plans={compared} />
          <p className="px-2 text-center text-label text-ink-3 sm:hidden">
            {t('pricing.every')}: {t('pricing.every.list')}
          </p>
        </>
      ) : (
        // a backend that does not send what the plans include: names, prices and buttons only
        <div className="grid gap-3 sm:grid-cols-3">
          {subs.map((c) => (
            <div key={c.id} data-testid={`billing-plan-${c.id}`} className="rounded-2xl border border-line bg-surface-2 p-4">
              {planHead(c)}
            </div>
          ))}
        </div>
      )}

      <ManagerCard />

      <div className={clsx('grid gap-3', showPayg && 'sm:grid-cols-2')}>
        {enterprise && (
          <div data-testid="billing-plan-enterprise" className="flex flex-wrap items-center gap-3 rounded-2xl border border-line bg-surface-2 p-4">
            <Building2 size={17} strokeWidth={1.75} className="shrink-0 text-ink-2" aria-hidden />
            <div className="min-w-[12rem] flex-1">
              <p className="text-body font-medium text-ink-0">{enterprise.name}</p>
              <p className="text-label text-ink-3">{t('pricing.enterprise.blurb')}</p>
            </div>
            <PlanButton variant="secondary" className="!h-9" data-testid="billing-talk-to-sales" onClick={() => talkToSales()}>
              {t('pricing.enterprise.cta')}
            </PlanButton>
          </div>
        )}
        {showPayg && (
          <div data-testid="billing-plan-payg" className="flex flex-col gap-3 rounded-2xl border border-line bg-surface-2 p-4">
            <div className="flex items-center gap-2">
              <Zap size={15} strokeWidth={1.75} className="text-ink-2" aria-hidden />
              <span className="text-title font-medium text-ink-0">{payg.name}</span>
            </div>
            <p className="text-label text-ink-3">{t('pricing.payg.blurb')}</p>
            <div className="text-heading font-semibold text-ink-0">{t('pricing.payg.from', { price: formatPrice(payg.fromPrice, payg.currency) })}</div>
            <div className="!mt-auto flex gap-2">
              {payg.packs.map((p) => {
                const label = formatPrice(p.price, p.currency)
                return (
                  <PlanButton
                    key={label}
                    variant="secondary"
                    className="!h-9 flex-1"
                    disabled={p.packId === null || pending !== null}
                    data-testid={`billing-topup-${p.price}`}
                    onClick={() => p.packId && void buy(`topup-${p.packId}`, () => accountApi().topUp(p.packId!))}
                  >
                    {pending === `topup-${p.packId}` ? <Loader2 size={13} className="animate-spin" /> : t('pricing.payg.pack', { price: label })}
                  </PlanButton>
                )
              })}
            </div>
          </div>
        )}
      </div>

      {canCancel && (
        <div className="flex items-center justify-center">
          <button
            type="button"
            data-testid="billing-cancel-plan"
            onClick={() => setConfirming(true)}
            disabled={cancelling || pending !== null}
            className="rounded-md px-2 py-1 text-label text-ink-3 underline-offset-2 transition-colors hover:text-danger hover:underline disabled:opacity-50"
          >
            {cancelling ? <Loader2 size={12} className="inline animate-spin" aria-hidden /> : t('pricing.cancel.cta')}
          </button>
        </div>
      )}
      {autoPayOff && (
        <p role="status" data-testid="billing-cancelled" className="text-center text-label text-ink-2">
          {renewText ? t('pricing.cancelled', { plan: currentCard.name, date: renewText }) : t('pricing.cancelledNoDate', { plan: currentCard.name })}
        </p>
      )}

      {opened !== null && (
        <p role="status" data-testid="billing-checkout-opened" className="text-center text-label text-ink-2">
          {t('pricing.opened')}{' '}
          <a href={opened} target="_blank" rel="noopener noreferrer" className="underline underline-offset-2 hover:text-ink-0">
            {t('pricing.openAgain')}
          </a>
        </p>
      )}
      {paid !== null && (
        <p role="status" data-testid="billing-paid" className="text-center text-label text-ink-2">
          {t(paid === 'success' ? 'pricing.paid' : paid === 'pending' ? 'pricing.paidPending' : 'pricing.payNotDone')}
        </p>
      )}
      {error !== null && <InlineError error={error} />}
      <p className="flex items-center justify-center gap-1.5 text-center text-caption text-ink-4">
        <ShieldCheck size={12} strokeWidth={1.75} aria-hidden /> {t('pricing.secure')}
      </p>
      {confirming && <ConfirmCancel onKeep={() => setConfirming(false)} onConfirm={() => void cancelPlan()} />}
    </div>
  )
}
