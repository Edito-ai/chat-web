/**
 * Google Analytics 4 (GA4) integration for chat-web.
 *
 * Configured via `NEXT_PUBLIC_GA_MEASUREMENT_ID` (e.g. `G-XXXXXXXXXX`).
 * Safe no-op in SSR, tests, and environments where GA4 is not configured.
 */

import { GA_MEASUREMENT_ID } from './env'

declare global {
  interface Window {
    dataLayer?: unknown[]
    gtag?: (...args: unknown[]) => void
  }
}

function hasGtag(): boolean {
  return typeof window !== 'undefined' && typeof window.gtag === 'function'
}

/** Sends a custom or standard GA4 event when gtag is available. */
export function trackGAEvent(eventName: string, params?: Record<string, unknown>): void {
  if (!hasGtag()) return
  window.gtag!('event', eventName, params)
}

/** Records a SPA page_view on route changes (works for both anonymous and signed-in visitors). */
export function trackPageView(path: string, title?: string): void {
  if (!hasGtag()) return
  trackGAEvent('page_view', {
    page_path: path,
    ...(typeof document !== 'undefined' ? { page_title: title ?? document.title } : {}),
  })
}

/** Associates subsequent GA4 events with an opaque user id (no PII). */
export function identifyGAUser(userId: string, properties?: Record<string, unknown>): void {
  if (!hasGtag() || !userId) return
  if (GA_MEASUREMENT_ID) {
    window.gtag!('config', GA_MEASUREMENT_ID, {
      user_id: userId,
      send_page_view: false,
    })
  }
  if (properties && Object.keys(properties).length > 0) {
    window.gtag!('set', 'user_properties', properties)
  }
}

/** Clears the user_id association on logout. */
export function clearGAUser(): void {
  if (!hasGtag() || !GA_MEASUREMENT_ID) return
  window.gtag!('config', GA_MEASUREMENT_ID, {
    user_id: undefined,
    send_page_view: false,
  })
}

export function trackAuthEvent(action: 'login' | 'sign_up', method: 'email' | 'google'): void {
  trackGAEvent(action, { method })
}

export function trackChatEvent(
  action: 'ai_prompt_sent' | 'video_upload_start' | 'video_upload_complete' | 'video_edit_complete' | 'video_download' | 'video_share',
  params?: Record<string, unknown>,
): void {
  trackGAEvent(action, params)
}

export function trackBillingEvent(
  action:
    | 'view_pricing'
    | 'plan_select'
    | 'begin_checkout'
    | 'checkout_dismissed'
    | 'purchase'
    | 'payment_pending'
    | 'payment_failed'
    | 'subscription_cancel',
  params?: Record<string, unknown>,
): void {
  trackGAEvent(action, params)
}

/** Maps internal ActivityLog dot-names (e.g. `nav.chat`, `ui.click`, `error.api`) to GA4-safe event names. */
export function forwardActivityToGA(eventType: string, data?: Record<string, unknown>): void {
  if (!hasGtag()) return
  // nav.screen is already tracked as `page_view` in ActivityLog.tsx
  if (eventType === 'nav.screen' || eventType.startsWith('edit.')) return
  const gaName = eventType.replace(/[^a-zA-Z0-9_]/g, '_')
  trackGAEvent(gaName, data)
}
