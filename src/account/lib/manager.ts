import type { MyPlan } from '../types'

export type Manager = NonNullable<MyPlan['manager']>

/** Our team's own address: what accounts without a manager of their own write to (the same as backend2 `access_gate.CONTACT`). */
export const TEAM_CONTACT: Manager = { name: null, email: 'hello@trybroll.com', phone: '8595851170' }

/** Ready-to-open links. An Indian number saved without its country code gets it: WhatsApp needs the full number. */
export function managerLinks(m: Manager, subject: string): { email: string; whatsapp: string | null } {
  const digits = m.phone.replace(/\D/g, '')
  return {
    email: `mailto:${m.email}?subject=${encodeURIComponent(subject)}`,
    whatsapp: digits.length < 8 ? null : `https://wa.me/${digits.length === 10 ? `91${digits}` : digits}`,
  }
}

/** The mail app opens like from a mailto link: `window.open` would leave an empty tab behind. */
export const openMail = (mailto: string): void => window.location.assign(mailto)

export const openWhatsApp = (url: string): void => void window.open(url, '_blank', 'noopener,noreferrer')
