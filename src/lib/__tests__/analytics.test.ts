// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import {
  clearGAUser,
  forwardActivityToGA,
  identifyGAUser,
  trackAuthEvent,
  trackBillingEvent,
  trackChatEvent,
  trackGAEvent,
  trackPageView,
} from '../analytics'

describe('analytics (GA4)', () => {
  const originalGtag = window.gtag

  beforeEach(() => {
    window.gtag = vi.fn()
  })

  afterEach(() => {
    window.gtag = originalGtag
  })

  it('tracks page_view on route change', () => {
    trackPageView('/chat', 'Broll Chat')
    expect(window.gtag).toHaveBeenCalledWith('event', 'page_view', {
      page_path: '/chat',
      page_title: 'Broll Chat',
    })
  })

  it('tracks auth, chat, and billing journey events', () => {
    trackAuthEvent('sign_up', 'google')
    expect(window.gtag).toHaveBeenCalledWith('event', 'sign_up', { method: 'google' })

    trackChatEvent('ai_prompt_sent', { attachments: 1 })
    expect(window.gtag).toHaveBeenCalledWith('event', 'ai_prompt_sent', { attachments: 1 })

    trackBillingEvent('begin_checkout', { item: 'pro-monthly' })
    expect(window.gtag).toHaveBeenCalledWith('event', 'begin_checkout', { item: 'pro-monthly' })
  })

  it('forwards internal activity events except nav.screen', () => {
    forwardActivityToGA('nav.screen', { to: '/chat' })
    expect(window.gtag).not.toHaveBeenCalled()

    forwardActivityToGA('nav.chat', { chatId: 'job-1' })
    expect(window.gtag).toHaveBeenCalledWith('event', 'nav_chat', { chatId: 'job-1' })
  })

  it('no-ops safely when window.gtag is undefined', () => {
    delete window.gtag
    expect(() => {
      trackGAEvent('custom_event')
      trackPageView('/')
      identifyGAUser('user-1')
      clearGAUser()
    }).not.toThrow()
  })
})
