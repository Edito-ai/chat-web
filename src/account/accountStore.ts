import { create } from 'zustand'
import { useAuth } from '@/auth/authStore'
import { accountApi } from './accountApi'
import { clearAccountCache, readAccountCache, writeAccountCache } from './lib/accountCache'
import { clearDismissed, readDismissed, writeDismissed, type CreditLoad } from './lib/freeCredit'
import { CheckoutDismissed } from './lib/razorpayCheckout'
import { userMessage } from '@/lib/friendlyError'
import type { CardVerifyStatus, Entitlement, FreeCreditStatus, MyPlan, TokenUsage } from './types'

export type AccountDialog = 'usage' | 'billing' | 'help' | 'legal'
export type HelpTab = 'faq' | 'bug' | 'feature' | 'call'

/** The card / UPI verification claim: `done` carries the server's answer in `result`, `error` a sentence for the person. */
export interface CardClaim {
  phase: 'idle' | 'opening' | 'verifying' | 'done' | 'error'
  result: string | null
  error: string | null
}

const NO_CLAIM: CardClaim = { phase: 'idle', result: null, error: null }

interface AccountState {
  entitlement: Entitlement | null
  /** What that plan includes, and Studio's manager. Null = not known (or an older backend): everything works without it. */
  plan: MyPlan | null
  /** The token allowance (a plan's, or the starter credit); read with the plan so the profile menu can show the credit left. */
  tokenUsage: TokenUsage | null
  /** `loading` only until the first answer; a later failed refresh keeps the plan we already know. */
  status: 'idle' | 'loading' | 'loaded' | 'error'
  dialog: AccountDialog | null
  /** Which tab of the Help dialog opens first (the visible Help button picks one). */
  helpTab: HelpTab
  /** Starter-credit offer, fetched once after login; never blocks anything. */
  credit: FreeCreditStatus | null
  creditLoad: CreditLoad
  /** Closed for this session (sessionStorage); the Usage dialog's Claim button brings it back. */
  creditDismissed: boolean
  dismissCredit: () => void
  showCredit: () => void
  refresh: () => Promise<void>
  loadFreeCredit: () => Promise<void>
  /** Throws on failure so the form can show why; on success updates the offer and the plan. */
  claimFreeCredit: (phone: string) => Promise<FreeCreditStatus>
  /** The card / UPI verification credit (India only). `eligible` comes from the server; null until loaded or when it failed. */
  cardVerify: CardVerifyStatus | null
  cardVerifyLoad: CreditLoad
  cardClaim: CardClaim
  loadCardVerify: (force?: boolean) => Promise<void>
  /** Order -> Razorpay modal -> confirm. Closing the modal is not an error; a failure leaves a sentence in `cardClaim.error`. */
  claimWithCard: (email?: string | null) => Promise<void>
  clearCardClaim: () => void
  openDialog: (d: AccountDialog, opts?: { tab?: HelpTab }) => void
  closeDialog: () => void
  reset: () => void
}

type Field = 'entitlement' | 'tokenUsage' | 'plan'

/** Refreshes asked within this time share one round of calls; a later one (after a payment) always asks again. */
const SHARE_MS = 300
let inFlight: { at: number; done: Promise<void> } | null = null
let runs = 0
/** Runs up to this one belong to an account that has left. */
let dropped = 0
let applied: Record<Field, number> = { entitlement: 0, tokenUsage: 0, plan: 0 }

export const useAccount = create<AccountState>()((set, get) => ({
  entitlement: null,
  plan: null,
  tokenUsage: null,
  status: 'idle',
  dialog: null,
  helpTab: 'faq',
  credit: null,
  creditLoad: 'idle',
  creditDismissed: false,
  cardVerify: null,
  cardVerifyLoad: 'idle',
  cardClaim: NO_CLAIM,
  loadCardVerify: async (force = false) => {
    const { cardVerifyLoad } = get()
    if (cardVerifyLoad === 'loading' || (cardVerifyLoad === 'loaded' && !force)) return
    set({ cardVerifyLoad: 'loading' })
    try {
      set({ cardVerify: await accountApi().cardVerifyStatus(), cardVerifyLoad: 'loaded' })
    } catch {
      set({ cardVerify: null, cardVerifyLoad: 'error' }) // never blocks anything: the button just stays hidden
    }
  },
  claimWithCard: async (email) => {
    const { phase } = get().cardClaim
    if (phase === 'opening' || phase === 'verifying') return
    set({ cardClaim: { phase: 'opening', result: null, error: null } })
    try {
      const order = await accountApi().cardVerifyOrder()
      const paid = await accountApi().openCardCheckout({ order, email })
      set({ cardClaim: { phase: 'verifying', result: null, error: null } })
      const out = await accountApi().cardVerifyConfirm(paid)
      set({ cardClaim: { phase: 'done', result: out.status, error: null } })
      void get().loadCardVerify(true)
      void get().refresh()
    } catch (e) {
      if (e instanceof CheckoutDismissed) {
        set({ cardClaim: NO_CLAIM })
        return
      }
      set({ cardClaim: { phase: 'error', result: null, error: userMessage(e, 'We could not verify your card. Please try again.') } })
    }
  },
  clearCardClaim: () => set({ cardClaim: NO_CLAIM }),
  dismissCredit: () => {
    writeDismissed()
    set({ creditDismissed: true })
  },
  showCredit: () => {
    clearDismissed()
    set({ creditDismissed: false })
  },
  refresh: () => {
    // The sidebar and the menu both ask while the page opens: one round of calls answers both.
    if (inFlight && Date.now() - inFlight.at < SHARE_MS) return inFlight.done
    const run = ++runs
    /** Never lets a slow older answer replace a newer one, or another account's. */
    const load = async <K extends Field>(field: K, get: () => Promise<AccountState[K]>): Promise<void> => {
      const value = await get()
      if (run <= applied[field]) return
      applied[field] = run
      set({ [field]: value } as Pick<AccountState, K>)
      remember()
    }
    if (get().status !== 'loaded') set({ status: 'loading' })
    // All at once: asked one after the other, each waits a full round trip to the server for nothing.
    void load('tokenUsage', () => accountApi().tokenUsage()).catch(() => undefined) // the badge works without it
    void load('plan', () => accountApi().myPlan()).catch(() => undefined)
    const done = load('entitlement', () => accountApi().entitlement())
      .then(
        () => run > dropped && set({ status: 'loaded' }),
        () => run > dropped && set((s) => ({ status: s.status === 'loaded' ? 'loaded' : 'error' })),
      )
      .then(() => {
        if (inFlight?.done === done) inFlight = null
      })
    inFlight = { at: Date.now(), done }
    return done
  },
  loadFreeCredit: async () => {
    if (get().creditLoad === 'loading') return
    set({ creditLoad: 'loading', creditDismissed: readDismissed() })
    try {
      set({ credit: await accountApi().freeCredit(), creditLoad: 'loaded' })
    } catch {
      set({ credit: null, creditLoad: 'error' })
    }
  },
  claimFreeCredit: async (phone) => {
    const credit = await accountApi().claimFreeCredit(phone)
    set({ credit, creditLoad: 'loaded' })
    void get().refresh()
    return credit
  },
  openDialog: (dialog, opts) => set({ dialog, helpTab: opts?.tab ?? 'faq' }),
  closeDialog: () => set({ dialog: null }),
  reset: () => {
    inFlight = null
    dropped = runs
    applied = { entitlement: runs, tokenUsage: runs, plan: runs }
    set({ entitlement: null, plan: null, tokenUsage: null, status: 'idle', dialog: null, credit: null, creditLoad: 'idle', creditDismissed: false, cardVerify: null, cardVerifyLoad: 'idle', cardClaim: NO_CLAIM })
  },
}))

/** Saves what is known for the next reload; only once the server has answered for this account. */
function remember(): void {
  const id = useAuth.getState().user?.id
  const { entitlement, tokenUsage, plan, status } = useAccount.getState()
  if (id && (status === 'loaded' || applied.entitlement > 0)) writeAccountCache(id, { entitlement, tokenUsage, plan })
}

/** The account that signed in (or was restored): show what it had last time straight away. Another one, or none: forget it all. */
function onAccount(id: string | null, before: string | null): void {
  if (id === before) return
  if (before !== null) {
    useAccount.getState().reset()
    if (id === null) clearAccountCache()
  }
  const known = id === null ? null : readAccountCache(id)
  if (known && useAccount.getState().status === 'idle') useAccount.setState({ ...known, status: 'loaded' })
}
useAuth.subscribe((s, prev) => onAccount(s.user?.id ?? null, prev.user?.id ?? null))
onAccount(useAuth.getState().user?.id ?? null, null)
