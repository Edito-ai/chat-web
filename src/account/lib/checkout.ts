/** Vets and opens the hosted Razorpay page: only the fallback for when the in-page popup script cannot load. */
const RAZORPAY_HOSTS = ['razorpay.com', 'rzp.io']

/** Only an https URL on a Razorpay host may be opened (it came from the backend, but a navigation is cheap to vet). */
export function isSafeCheckoutUrl(url: string): boolean {
  try {
    const u = new URL(url)
    const host = u.hostname.toLowerCase()
    return u.protocol === 'https:' && RAZORPAY_HOSTS.some((d) => host === d || host.endsWith(`.${d}`))
  } catch {
    return false
  }
}

/** Opens the page in a new, detached tab. `blocked` (popup blocker) means the caller should offer a link. Throws on an unsafe URL. */
export function launchCheckout(url: string, open: typeof window.open = (...a) => window.open(...a)): 'opened' | 'blocked' {
  if (!isSafeCheckoutUrl(url)) throw new Error('The checkout link is not valid. Please try again.')
  const w = open(url, '_blank')
  if (!w) return 'blocked'
  try {
    w.opener = null
  } catch {
    // already cross-origin: nothing to detach
  }
  return 'opened'
}
