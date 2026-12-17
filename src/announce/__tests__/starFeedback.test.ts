import { afterEach, describe, expect, it, vi } from 'vitest'
import { apiClient } from '@/lib/apiClient'
import { getStarsDue, sendStars } from '@/chat/chatApi'
import { isBusyPage } from '../StarFeedback'
import { isDesktopComputer } from '@/chat/software'

const page = (o: { dialog?: boolean; videos?: object[]; active?: object | null }) =>
  ({ querySelector: () => (o.dialog ? {} : null), querySelectorAll: () => o.videos ?? [], activeElement: o.active ?? null }) as unknown as Document

describe('the one-time star question', () => {
  afterEach(() => vi.restoreAllMocks())

  it('waits for a dialog, a playing video and half-typed text', () => {
    expect(isBusyPage(page({}))).toBe(false)
    expect(isBusyPage(page({ dialog: true }))).toBe(true)
    expect(isBusyPage(page({ videos: [{ paused: false, muted: false }] }))).toBe(true)
    expect(isBusyPage(page({ videos: [{ paused: false, muted: true }, { paused: true, muted: false }] }))).toBe(false)
    expect(isBusyPage(page({ active: { tagName: 'TEXTAREA', value: 'make it' } }))).toBe(true)
    expect(isBusyPage(page({ active: { tagName: 'TEXTAREA', value: ' ' } }))).toBe(false)
  })

  it('asks the server who is due, and an older server means nobody', async () => {
    vi.spyOn(apiClient, 'get').mockResolvedValueOnce({ ask: true } as never).mockResolvedValueOnce({} as never)
    expect(await getStarsDue()).toBe(true)
    expect(await getStarsDue()).toBe(false)
  })

  it('sends the stars, or null when it was closed', async () => {
    const post = vi.spyOn(apiClient, 'post').mockResolvedValue({} as never)
    await sendStars(2, ['slow'])
    await sendStars(null)
    expect(post.mock.calls.map((c) => c.slice(0, 2))).toEqual([['/chat/stars', { stars: 2, reasons: ['slow'] }], ['/chat/stars', { stars: null, reasons: [] }]])
  })
})

it('the software is offered on a PC and a Mac, never on a phone or iPad', () => {
  expect(isDesktopComputer('Mozilla/5.0 (Windows NT 10.0; Win64)', 10)).toBe(true)
  expect(isDesktopComputer('Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7)', 0)).toBe(true)
  expect(isDesktopComputer('Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7)', 5)).toBe(false)
  expect(isDesktopComputer('Mozilla/5.0 (Linux; Android 14)', 5)).toBe(false)
  expect(isDesktopComputer('Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X)', 5)).toBe(false)
})
